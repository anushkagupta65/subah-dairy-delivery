import 'package:flutter/material.dart';

/// Subah brand palette. Mirrors `web_panel/src/styles/tokens.css`.
/// See docs/DESIGN_SYSTEM.md before adding new colours.
abstract final class AppColors {
  // Brand
  static const Color primary = Color(0xFF2F9E5B); // Fresh green
  static const Color primaryDark = Color(0xFF1E4D36); // Deep forest green
  static const Color primaryLight = Color(0xFFE3F3E9); // Tinted green surface
  static const Color accent = Color(0xFFDCE8A0); // Soft lime
  static const Color accentWarm = Color(0xFFF3DE8A); // Muted morning yellow

  // Neutrals
  static const Color background = Color(0xFFFAF8F3); // Warm off-white
  static const Color surface = Color(0xFFFFFFFF);
  static const Color surfaceMuted = Color(0xFFF3F1EA);
  static const Color border = Color(0xFFE5E1D6);
  static const Color divider = Color(0xFFEDEAE2);

  // Text
  static const Color textPrimary = Color(0xFF1F2421); // Dark charcoal
  static const Color textSecondary = Color(0xFF5C635E);
  static const Color textMuted = Color(0xFF8A908B);
  static const Color textOnPrimary = Color(0xFFFFFFFF);

  // Semantic
  static const Color success = Color(0xFF2E7D32);
  static const Color successLight = Color(0xFFE6F4E7);
  static const Color warning = Color(0xFFB7791F);
  static const Color warningLight = Color(0xFFFDF3DC);
  static const Color error = Color(0xFFC0392B);
  static const Color errorLight = Color(0xFFFBE9E7);
  static const Color info = Color(0xFF2B6CB0);
  static const Color infoLight = Color(0xFFE6F0FA);
}
