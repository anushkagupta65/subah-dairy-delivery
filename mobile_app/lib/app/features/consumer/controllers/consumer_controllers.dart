import 'package:get/get.dart';

import '../../../core/routes/app_routes.dart';
import '../../../core/utils/async_controller.dart';
import '../../../core/widgets/widgets.dart';
import '../../../data/repositories/auth_repository.dart';
import '../../../data/repositories/consumer_repository.dart';

final consumerRepo = ConsumerRepository();

class HomeController extends AsyncController<Json> {
  final skipping = false.obs;
  @override
  Future<Json> fetch() => consumerRepo.home();

  /// "Skip tomorrow" for the whole household. After cutoff the server
  /// explains the locked date and the customer must confirm the new date.
  Future<void> skipTomorrow() async {
    skipping.value = true;
    final r = await runWithCutoffConfirmation(action: (confirm) => consumerRepo.skipDay(confirm: confirm), confirmLabel: 'Skip');
    skipping.value = false;
    if (r != null) {
      showSuccess(r['message'] as String);
      await load();
    }
  }

  Future<void> undoSkip(String date) async {
    try {
      final r = await consumerRepo.unskipDay(date);
      showSuccess(r['message'] as String);
      await load();
    } catch (e) {
      showError(e);
    }
  }
}

class CalendarController extends AsyncController<Json> {
  late String from;
  late String to;
  @override
  Future<Json> fetch() {
    final today = DateTime.now().toUtc().add(const Duration(hours: 5, minutes: 30));
    final start = DateTime.utc(today.year, today.month, today.day).subtract(const Duration(days: 21));
    from = start.toIso8601String().substring(0, 10);
    to = start.add(const Duration(days: 41)).toIso8601String().substring(0, 10);
    return consumerRepo.calendar(from, to);
  }
}

class WalletController extends AsyncController<Json> {
  @override
  Future<Json> fetch() async {
    final w = await consumerRepo.wallet();
    final t = await consumerRepo.transactions();
    return {...w, 'recent': t['items']};
  }
}

class ProfileController extends AsyncController<Json> {
  @override
  Future<Json> fetch() => consumerRepo.profile();

  Future<void> logout() async {
    await AuthRepository().logout();
    Get.offAllNamed(AppRoutes.login);
  }
}

class OffersController extends AsyncController<Json> {
  @override
  Future<Json> fetch() async => {'offers': await consumerRepo.offers(), 'rewards': await consumerRepo.rewards()};
}

/// Refresh the shell tabs after a mutation elsewhere.
void refreshConsumerTabs() {
  for (final c in [
    if (Get.isRegistered<HomeController>()) Get.find<HomeController>(),
    if (Get.isRegistered<CalendarController>()) Get.find<CalendarController>(),
    if (Get.isRegistered<WalletController>()) Get.find<WalletController>(),
  ]) {
    c.load();
  }
}
