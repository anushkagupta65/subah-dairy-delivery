import 'package:flutter/material.dart';

import '../../../core/theme/theme.dart';

/// High-contrast dark theme for pre-dawn, one-handed use: large type,
/// 56 dp+ touch targets, no low-contrast greys.
abstract final class RiderTheme {
  static const bg = Color(0xFF0E1411);
  static const card = Color(0xFF18211C);
  static const line = Color(0xFF2A362F);
  static const text = Color(0xFFF2F5F3);
  static const muted = Color(0xFFB4BFB8);
  static const green = Color(0xFF3DDC84);
  static const red = Color(0xFFFF6B5B);
  static const amber = Color(0xFFFFC857);
  static const blue = Color(0xFF7CB7FF);

  static ThemeData get data {
    final base = ThemeData(brightness: Brightness.dark, useMaterial3: true, colorSchemeSeed: AppColors.primary);
    return base.copyWith(
      scaffoldBackgroundColor: bg,
      cardColor: card,
      appBarTheme: const AppBarTheme(backgroundColor: bg, foregroundColor: text, elevation: 0, centerTitle: false),
      textTheme: base.textTheme.apply(bodyColor: text, displayColor: text, fontSizeFactor: 1.08),
      dividerColor: line,
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(60), textStyle: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(56), foregroundColor: text, side: const BorderSide(color: line, width: 1.5), textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14))),
      ),
    );
  }
}
