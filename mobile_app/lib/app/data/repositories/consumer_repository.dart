import 'package:get/get.dart';
import 'package:uuid/uuid.dart';

import '../../core/services/api_client.dart';

typedef Json = Map<String, dynamic>;

/// Thin typed-ish wrapper over the consumer API. All money, eligibility and
/// date decisions are made by the server; the app only displays them.
class ConsumerRepository {
  ApiClient get _api => Get.find<ApiClient>();

  Future<Json> home() => _api.get<Json>('/consumer/home');
  Future<Json> cutoff() => _api.get<Json>('/consumer/cutoff');
  Future<List<dynamic>> products() => _api.get<List<dynamic>>('/products');

  Future<List<dynamic>> subscriptions() => _api.get<List<dynamic>>('/consumer/subscriptions');
  Future<Json> subscription(String id) => _api.get<Json>('/consumer/subscriptions/$id');
  Future<Json> createSubscription(Json body) => _api.post<Json>('/consumer/subscriptions', body);
  Future<Json> updateQuantity(String id, int q, {String? confirm}) =>
      _api.patch<Json>('/consumer/subscriptions/$id', {'quantity': q, 'confirmEffectiveDate': ?confirm});
  Future<Json> skip(String id, {String? date, String? confirm}) =>
      _api.post<Json>('/consumer/subscriptions/$id/skip', {'date': ?date, 'confirmEffectiveDate': ?confirm});
  Future<Json> unskip(String id, String date) => _api.delete<Json>('/consumer/subscriptions/$id/skip/$date');
  Future<Json> skipDay({String? date, String? confirm}) =>
      _api.post<Json>('/consumer/skip-day', {'date': ?date, 'confirmEffectiveDate': ?confirm});
  Future<Json> unskipDay(String date) => _api.delete<Json>('/consumer/skip-day/$date');
  Future<Json> pause(String id, String start, String end, {String? confirm}) =>
      _api.post<Json>('/consumer/subscriptions/$id/pause', {'startDate': start, 'endDate': end, 'confirmEffectiveDate': ?confirm});
  Future<Json> resume(String id, String pauseId) => _api.delete<Json>('/consumer/subscriptions/$id/pause/$pauseId');
  Future<Json> cancel(String id) => _api.post<Json>('/consumer/subscriptions/$id/cancel');

  Future<Json> addon(List<Json> items, String idempotencyKey, {String? confirm}) =>
      _api.post<Json>('/consumer/addons', {'items': items, 'idempotencyKey': idempotencyKey, 'confirmEffectiveDate': ?confirm});

  Future<Json> calendar(String from, String to) => _api.get<Json>('/consumer/calendar', query: {'from': from, 'to': to});
  Future<Json> wallet() => _api.get<Json>('/consumer/wallet');
  Future<Json> transactions({String? cursor}) => _api.get<Json>('/consumer/wallet/transactions', query: {'cursor': ?cursor});
  Future<List<dynamic>> offers({num? amount}) => _api.get<List<dynamic>>('/consumer/offers', query: {'amount': ?amount});
  Future<Json> rewards() => _api.get<Json>('/consumer/rewards');
  Future<Json> profile() => _api.get<Json>('/consumer/profile');
  Future<Json> saveProfile(Json body) => _api.put<Json>('/consumer/profile', body);

  Future<Json> paymentConfig() => _api.get<Json>('/payments/config');
  Future<Json> rechargePreview(int amount, String? offerCode) =>
      _api.get<Json>('/payments/preview', query: {'amount': amount, 'offerCode': ?offerCode});
  Future<Json> createOrder(int amount, String? offerCode) => _api.post<Json>('/payments/orders', {'amount': amount, 'offerCode': ?offerCode});
  Future<Json> verifyPayment(String orderId, String paymentId, String signature) =>
      _api.post<Json>('/payments/verify', {'razorpay_order_id': orderId, 'razorpay_payment_id': paymentId, 'razorpay_signature': signature});
  Future<void> paymentFailed(String orderId, String reason, {bool cancelled = false}) =>
      _api.post<dynamic>('/payments/failed', {'orderId': orderId, 'reason': reason, 'cancelled': cancelled});

  static String newKey() => const Uuid().v4();
}
