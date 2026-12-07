import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:subah/app/core/theme/theme.dart';
import 'package:subah/app/core/widgets/widgets.dart';

Widget _wrap(Widget child) => MaterialApp(
  theme: AppTheme.light,
  home: Scaffold(body: child),
);

void main() {
  testWidgets('AppButton ignores taps and shows spinner while loading', (
    tester,
  ) async {
    var taps = 0;
    await tester.pumpWidget(
      _wrap(AppButton(label: 'Pay', isLoading: true, onPressed: () => taps++)),
    );
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    expect(find.text('Pay'), findsNothing);
    await tester.tap(find.byType(ElevatedButton));
    expect(taps, 0);
  });

  testWidgets('AppMessageView.error shows retry action', (tester) async {
    var retried = false;
    await tester.pumpWidget(
      _wrap(AppMessageView.error(onAction: () => retried = true)),
    );
    await tester.tap(find.text('Try again'));
    expect(retried, isTrue);
  });
}
