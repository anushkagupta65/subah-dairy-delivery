import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:subah/app/core/services/api_client.dart';
import 'package:subah/app/core/services/session_service.dart';
import 'package:subah/app/core/utils/formatters.dart';
import 'package:subah/app/core/widgets/ui_helpers.dart';

void main() {
  group('formatters', () {
    test('times are shown in IST regardless of device timezone', () {
      // 01:25 UTC = 06:55 IST
      expect(timeIst('2026-12-08T01:25:00.000Z'), '6:55 AM');
      expect(dateTimeIst('2026-12-08T14:30:00.000Z'), '8 Dec, 8:00 PM');
    });
    test('currency and labels', () {
      expect(inr(2000), '₹2,000');
      expect(inr(27.5), '₹27.50');
      expect(humanize('MISSED_DELIVERY_WINDOW'), 'Missed delivery window');
      expect(frequencyLabel('CUSTOM_WEEKDAYS', ['WEDNESDAY', 'SATURDAY']), 'Wed, Sat');
    });
  });

  group('session roles', () {
    test('maps backend roles to app roles', () {
      expect(SessionUser.fromJson({'id': '1', 'phone': '+91', 'role': 'RIDER'}).role, UserRole.rider);
      expect(SessionUser.fromJson({'id': '1', 'phone': '+91', 'role': 'CONSUMER'}).role, UserRole.consumer);
      expect(SessionUser.fromJson({'id': '1', 'phone': '+91', 'role': 'ADMIN'}).role, UserRole.admin);
    });
  });

  group('ApiClient.toApiException', () {
    final req = RequestOptions(path: '/consumer/skip-day');
    test('keeps CUTOFF_PASSED details so the app can ask for confirmation', () {
      final e = ApiClient.toApiException(DioException(
        requestOptions: req,
        response: Response(requestOptions: req, statusCode: 409, data: {
          'success': false,
          'code': 'CUTOFF_PASSED',
          'message': 'Past cutoff',
          'details': {'requestedDate': '2026-12-09', 'effectiveDate': '2026-12-10'},
        }),
      ));
      expect(e.code, 'CUTOFF_PASSED');
      expect(e.details?['effectiveDate'], '2026-12-10');
      expect(e.isNetwork, isFalse);
    });
    test('connection failures are flagged as network errors (rider offline queue relies on this)', () {
      final e = ApiClient.toApiException(DioException(requestOptions: req, type: DioExceptionType.connectionError));
      expect(e.isNetwork, isTrue);
    });
  });

  testWidgets('NoticeBanner renders its message', (tester) async {
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: NoticeBanner.warning('Balance covers less than 2 days'))));
    expect(find.text('Balance covers less than 2 days'), findsOneWidget);
  });
}
