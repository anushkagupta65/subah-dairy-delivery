import 'package:flutter_test/flutter_test.dart';
import 'package:subah/main.dart';

void main() {
  testWidgets('SubahApp renders initial shell', (WidgetTester tester) async {
    await tester.pumpWidget(const SubahApp());
    expect(
      find.text('Subah — Freshness, delivered every morning.'),
      findsOneWidget,
    );
  });
}
