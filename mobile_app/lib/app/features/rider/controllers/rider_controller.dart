import 'dart:async';
import 'dart:convert';

import 'package:get/get.dart';
import 'package:uuid/uuid.dart';

import '../../../core/routes/app_routes.dart';
import '../../../core/services/api_client.dart';
import '../../../core/services/connectivity_service.dart';
import '../../../data/local/offline_store.dart';
import '../../../data/repositories/auth_repository.dart';
import '../../../data/repositories/rider_repository.dart';

/// Rider workflow with an offline-first action queue.
///
/// Every action gets a unique clientMutationId. Online, it is sent straight
/// away (server clock decides the 7 AM lockout). If the request cannot reach
/// the server, the action is stored in SQLite with the device time and sent
/// later through /rider/sync together with the signed shift token obtained at
/// shift start — the server then reconstructs when the action happened from
/// its own clock and rejects anything after the window.
class RiderController extends GetxController {
  final _repo = RiderRepository();
  final _store = Get.find<OfflineStore>();
  final _conn = Get.find<ConnectivityService>();

  final day = 'today'.obs;
  final route = Rxn<Map<String, dynamic>>();
  final loading = false.obs;
  final error = RxnString();
  final usingCache = false.obs;
  final pending = <Map<String, dynamic>>[].obs;
  final syncing = false.obs;
  final lastSync = Rxn<DateTime>();
  final shift = Rxn<Map<String, dynamic>>();
  final serverOffset = Duration.zero.obs;
  final now = DateTime.now().obs;

  late final String deviceId;
  Timer? _tick;
  StreamSubscription<bool>? _connSub;

  bool get online => _conn.online.value;

  @override
  void onInit() {
    super.onInit();
    deviceId = 'device-${const Uuid().v4().substring(0, 8)}';
    _connSub = _conn.online.listen((on) {
      if (on) syncNow();
    });
    _tick = Timer.periodic(const Duration(seconds: 30), (_) {
      now.value = DateTime.now();
      if (pending.any((p) => p['status'] == 'PENDING')) syncNow(silent: true);
    });
    _init();
  }

  Future<void> _init() async {
    shift.value = await _store.getJson('shift');
    await _reloadPending();
    await load();
    await syncNow(silent: true);
  }

  @override
  void onClose() {
    _tick?.cancel();
    _connSub?.cancel();
    super.onClose();
  }

  DateTime get serverNow => DateTime.now().add(serverOffset.value);

  Future<void> _reloadPending() async => pending.assignAll(await _store.actions());

  Future<void> load() async {
    loading.value = true;
    error.value = null;
    try {
      final r = await _repo.route(day.value);
      route.value = r;
      usingCache.value = false;
      serverOffset.value = DateTime.parse(r['serverTime'] as String).difference(DateTime.now());
      if (day.value == 'today') {
        await _store.putJson('route_today', r);
        if (r['lockedOut'] != true) await _ensureShift(r['date'] as String);
      }
    } on ApiException catch (e) {
      if (e.isNetwork && day.value == 'today') {
        final cached = await _store.getJson('route_today');
        if (cached != null) {
          route.value = cached;
          usingCache.value = true;
        } else {
          error.value = 'Offline and no saved route yet. Connect once to download today\'s route.';
        }
      } else {
        error.value = e.message;
      }
    } finally {
      loading.value = false;
    }
  }

  /// Shift authorization is fetched online at shift start and kept for offline use.
  Future<void> _ensureShift(String date) async {
    final s = shift.value;
    if (s != null && s['deliveryDate'] == date) return;
    try {
      final r = await _repo.startShift(DateTime.now());
      shift.value = r;
      await _store.putJson('shift', r);
    } catch (_) {
      // Not fatal online; offline marking will explain it needs a shift.
    }
  }

  /// Effective status of a stop, including queued-but-unsynced actions.
  Map<String, dynamic>? pendingFor(String deliveryId) =>
      pending.firstWhereOrNull((p) => p['delivery_id'] == deliveryId && (p['status'] == 'PENDING' || p['status'] == 'REJECTED' || p['status'] == 'CONFLICT'));

  Future<String> mark({required Map<String, dynamic> stop, required String action, String? reason, required Map<String, dynamic> proof}) async {
    final id = const Uuid().v4();
    final body = {
      'deliveryId': stop['deliveryId'],
      'action': action,
      'reason': ?reason,
      'clientMutationId': id,
      'proof': proof,
    };
    try {
      await _repo.mark(body);
      await load();
      return action == 'DELIVERED' ? 'Marked delivered' : 'Marked not delivered';
    } on ApiException catch (e) {
      if (!e.isNetwork) {
        await load();
        rethrow;
      }
      // Offline: queue with device time and the shift evidence.
      final s = shift.value;
      final date = (route.value?['date'] as String?) ?? '';
      if (s == null || s['deliveryDate'] != date) {
        throw ApiException('You are offline and today\'s shift was not started online. Connect once to start your shift.');
      }
      await _store.enqueue({
        'client_mutation_id': id,
        'delivery_id': stop['deliveryId'],
        'delivery_date': date,
        'action': action,
        'reason': reason,
        'device_recorded_at': DateTime.now().toUtc().toIso8601String(),
        'proof': jsonEncode(proof),
        'status': 'PENDING',
        'message': null,
        'created_at': DateTime.now().toUtc().toIso8601String(),
      });
      await _reloadPending();
      return 'Saved offline — will sync automatically';
    }
  }

  Future<void> syncNow({bool silent = false}) async {
    if (syncing.value) return;
    final queued = (await _store.actions(status: 'PENDING'));
    if (queued.isEmpty) return;
    final s = shift.value ?? await _store.getJson('shift');
    if (s == null) return;
    syncing.value = true;
    try {
      final r = await _repo.sync(
        deviceId,
        s['token'] as String,
        queued
            .map((a) => {
                  'deliveryId': a['delivery_id'],
                  'action': a['action'],
                  'reason': ?a['reason'],
                  'clientMutationId': a['client_mutation_id'],
                  'deviceRecordedAt': a['device_recorded_at'],
                  if (a['proof'] != null) 'proof': jsonDecode(a['proof'] as String),
                })
            .toList(),
      );
      for (final res in (r['results'] as List).cast<Map<String, dynamic>>()) {
        await _store.updateStatus(res['clientMutationId'] as String, res['status'] as String, res['message'] as String?);
      }
      lastSync.value = DateTime.now();
      await _reloadPending();
      await load();
      if (!silent) {
        final rejected = (r['results'] as List).where((x) => x['status'] == 'REJECTED' || x['status'] == 'CONFLICT').length;
        Get.snackbar('Sync complete', rejected == 0 ? 'All queued actions accepted.' : '$rejected action(s) were rejected — see Sync status.', snackPosition: SnackPosition.BOTTOM);
      }
    } on ApiException catch (e) {
      if (!e.isNetwork && !silent) Get.snackbar('Sync failed', e.message, snackPosition: SnackPosition.BOTTOM);
    } finally {
      syncing.value = false;
    }
  }

  Future<void> clearSettled() async {
    await _store.clearSettled();
    await _reloadPending();
  }

  Future<void> logout() async {
    if (pending.any((p) => p['status'] == 'PENDING')) {
      Get.snackbar('Unsynced actions', 'Sync your pending deliveries before logging out.', snackPosition: SnackPosition.BOTTOM);
      return;
    }
    await _store.clearAll();
    await AuthRepository().logout();
    Get.offAllNamed(AppRoutes.login);
  }
}
