import 'package:intl/intl.dart';

final _inr = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
final _inr2 = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 2);

String inr(num? v, {bool paise = false}) => v == null ? '—' : (paise || v % 1 != 0 ? _inr2 : _inr).format(v);

DateTime parseDate(String ymd) => DateTime.parse(ymd);
String prettyDate(String ymd) => DateFormat('EEE, d MMM').format(DateTime.parse(ymd));
String longDate(String ymd) => DateFormat('EEEE, d MMMM').format(DateTime.parse(ymd));
String ymd(DateTime d) => DateFormat('yyyy-MM-dd').format(d);

/// Formats an instant in IST regardless of the device's timezone.
String timeIst(String? iso) {
  if (iso == null) return '—';
  final t = DateTime.parse(iso).toUtc().add(const Duration(hours: 5, minutes: 30));
  return DateFormat('h:mm a').format(t);
}

String dateTimeIst(String? iso) {
  if (iso == null) return '—';
  final t = DateTime.parse(iso).toUtc().add(const Duration(hours: 5, minutes: 30));
  return DateFormat('d MMM, h:mm a').format(t);
}

String humanize(String? s) {
  if (s == null || s.isEmpty) return '—';
  final t = s.toLowerCase().replaceAll('_', ' ');
  return t[0].toUpperCase() + t.substring(1);
}

String frequencyLabel(String f, List<dynamic> weekdays) => switch (f) {
      'DAILY' => 'Daily',
      'ALTERNATE_DAYS' => 'Alternate days',
      _ => weekdays.map((w) => (w as String).substring(0, 1) + w.substring(1, 3).toLowerCase()).join(', '),
    };

const notDeliveredReasons = {
  'CUSTOMER_UNAVAILABLE': 'Customer unavailable',
  'GATE_LOCKED': 'Gate locked',
  'ADDRESS_NOT_FOUND': 'Address not found',
};
