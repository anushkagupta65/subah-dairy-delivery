import 'package:get/get.dart';

import '../../core/services/api_client.dart';
import '../../core/services/session_service.dart';

class AuthRepository {
  ApiClient get _api => Get.find<ApiClient>();
  SessionService get _session => Get.find<SessionService>();

  Future<Map<String, dynamic>> requestOtp(String phone) => _api.post<Map<String, dynamic>>('/auth/request-otp', {'phone': phone});

  Future<SessionUser> verifyOtp(String phone, String otp) async {
    final d = await _api.post<Map<String, dynamic>>('/auth/verify-otp', {'phone': phone, 'otp': otp});
    final user = SessionUser.fromJson(d['user'] as Map<String, dynamic>);
    await _session.save(access: d['accessToken'] as String, refresh: d['refreshToken'] as String, u: user);
    return user;
  }

  Future<void> logout() async {
    try {
      await _api.post<dynamic>('/auth/logout');
    } catch (_) {
      // Token may already be invalid; local logout still proceeds.
    }
    await _session.clear();
  }
}
