import 'package:get/get.dart';

import '../../core/services/api_client.dart';

class RiderRepository {
  ApiClient get _api => Get.find<ApiClient>();

  Future<Map<String, dynamic>> route(String day) => _api.get<Map<String, dynamic>>('/rider/route', query: {'day': day});
  Future<Map<String, dynamic>> startShift(DateTime deviceTime) =>
      _api.post<Map<String, dynamic>>('/rider/shift/start', {'deviceTime': deviceTime.toUtc().toIso8601String()});
  Future<Map<String, dynamic>> mark(Map<String, dynamic> body) => _api.post<Map<String, dynamic>>('/rider/deliveries/status', body);
  Future<Map<String, dynamic>> sync(String deviceId, String shiftToken, List<Map<String, dynamic>> actions) =>
      _api.post<Map<String, dynamic>>('/rider/sync', {'deviceId': deviceId, 'shiftToken': shiftToken, 'actions': actions});
}
