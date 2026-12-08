import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:get/get.dart';

enum UserRole { consumer, rider, admin }

class SessionUser {
  SessionUser({required this.id, required this.phone, required this.role, this.fullName});
  final String id;
  final String phone;
  final String? fullName;
  final UserRole role;

  factory SessionUser.fromJson(Map<String, dynamic> j) => SessionUser(
        id: j['id'] as String,
        phone: j['phone'] as String,
        fullName: j['fullName'] as String?,
        role: switch (j['role']) { 'RIDER' => UserRole.rider, 'ADMIN' => UserRole.admin, _ => UserRole.consumer },
      );
}

/// Holds tokens in the platform keystore (Keychain / EncryptedSharedPreferences).
class SessionService extends GetxService {
  final _storage = const FlutterSecureStorage();
  String? accessToken;
  String? refreshToken;
  final Rxn<SessionUser> user = Rxn<SessionUser>();

  Future<SessionService> init() async {
    accessToken = await _storage.read(key: 'access');
    refreshToken = await _storage.read(key: 'refresh');
    final id = await _storage.read(key: 'uid');
    final phone = await _storage.read(key: 'phone');
    final role = await _storage.read(key: 'role');
    if (id != null && phone != null && role != null && accessToken != null) {
      user.value = SessionUser(id: id, phone: phone, role: UserRole.values.byName(role), fullName: await _storage.read(key: 'name'));
    }
    return this;
  }

  bool get isLoggedIn => accessToken != null && user.value != null;

  Future<void> save({required String access, required String refresh, required SessionUser u}) async {
    accessToken = access;
    refreshToken = refresh;
    user.value = u;
    await _storage.write(key: 'access', value: access);
    await _storage.write(key: 'refresh', value: refresh);
    await _storage.write(key: 'uid', value: u.id);
    await _storage.write(key: 'phone', value: u.phone);
    await _storage.write(key: 'role', value: u.role.name);
    if (u.fullName != null) await _storage.write(key: 'name', value: u.fullName);
  }

  Future<void> updateTokens(String access, String refresh) async {
    accessToken = access;
    refreshToken = refresh;
    await _storage.write(key: 'access', value: access);
    await _storage.write(key: 'refresh', value: refresh);
  }

  Future<void> clear() async {
    accessToken = null;
    refreshToken = null;
    user.value = null;
    for (final k in ['access', 'refresh', 'uid', 'phone', 'role', 'name']) {
      await _storage.delete(key: k);
    }
  }
}
