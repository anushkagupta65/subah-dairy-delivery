import 'package:dio/dio.dart';
import 'package:get/get.dart' hide Response;

import '../config/app_config.dart';
import '../routes/app_routes.dart';
import 'session_service.dart';

/// Error surfaced to the UI. `code` mirrors the backend's error codes
/// (e.g. CUTOFF_PASSED, LOCKOUT) and `details` carries structured data.
class ApiException implements Exception {
  ApiException(this.message, {this.code, this.status, this.details, this.isNetwork = false});
  final String message;
  final String? code;
  final int? status;
  final Map<String, dynamic>? details;
  final bool isNetwork;
  @override
  String toString() => message;
}

class ApiClient extends GetxService {
  late final Dio dio;
  SessionService get _session => Get.find<SessionService>();
  Future<bool>? _refreshing;

  ApiClient() {
    dio = Dio(BaseOptions(
      baseUrl: AppConfig.apiBaseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 20),
      sendTimeout: const Duration(seconds: 20),
      contentType: 'application/json',
    ));
    dio.interceptors.add(InterceptorsWrapper(
      onRequest: (o, h) {
        final t = _session.accessToken;
        if (t != null) o.headers['Authorization'] = 'Bearer $t';
        h.next(o);
      },
      onError: (e, h) async {
        final path = e.requestOptions.path;
        if (e.response?.statusCode == 401 && !path.startsWith('/auth/') && e.requestOptions.extra['retried'] != true) {
          if (await _refresh()) {
            final o = e.requestOptions..extra['retried'] = true;
            o.headers['Authorization'] = 'Bearer ${_session.accessToken}';
            try {
              return h.resolve(await dio.fetch(o));
            } on DioException catch (e2) {
              return h.next(e2);
            }
          }
          await _session.clear();
          Get.offAllNamed(AppRoutes.login);
        }
        h.next(e);
      },
    ));
  }

  Future<bool> _refresh() {
    return _refreshing ??= () async {
      try {
        final rt = _session.refreshToken;
        if (rt == null) return false;
        final r = await Dio(BaseOptions(baseUrl: AppConfig.apiBaseUrl)).post('/auth/refresh', data: {'refreshToken': rt});
        final data = r.data['data'] as Map<String, dynamic>;
        await _session.updateTokens(data['accessToken'] as String, data['refreshToken'] as String);
        return true;
      } catch (_) {
        return false;
      } finally {
        _refreshing = null;
      }
    }();
  }

  static ApiException toApiException(Object e) {
    if (e is ApiException) return e;
    if (e is DioException) {
      final body = e.response?.data;
      if (body is Map && body['message'] != null) {
        return ApiException(body['message'] as String,
            code: body['code'] as String?, status: e.response?.statusCode, details: body['details'] is Map ? Map<String, dynamic>.from(body['details'] as Map) : null);
      }
      final network = e.type == DioExceptionType.connectionError ||
          e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.sendTimeout ||
          e.type == DioExceptionType.receiveTimeout ||
          e.response == null;
      if (network) return ApiException('No connection to Subah servers. Check your internet.', isNetwork: true, code: 'NETWORK');
      return ApiException('Server error (${e.response?.statusCode})', status: e.response?.statusCode);
    }
    return ApiException(e.toString());
  }

  Future<T> _wrap<T>(Future<Response<dynamic>> Function() call) async {
    try {
      final r = await call();
      return (r.data as Map<String, dynamic>)['data'] as T;
    } catch (e) {
      throw toApiException(e);
    }
  }

  Future<T> get<T>(String path, {Map<String, dynamic>? query}) => _wrap(() => dio.get(path, queryParameters: query));
  Future<T> post<T>(String path, [Object? body]) => _wrap(() => dio.post(path, data: body ?? {}));
  Future<T> patch<T>(String path, [Object? body]) => _wrap(() => dio.patch(path, data: body ?? {}));
  Future<T> put<T>(String path, [Object? body]) => _wrap(() => dio.put(path, data: body ?? {}));
  Future<T> delete<T>(String path) => _wrap(() => dio.delete(path));
}
