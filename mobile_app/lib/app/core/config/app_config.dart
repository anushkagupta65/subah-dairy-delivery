import 'package:flutter/foundation.dart';

/// Build-time configuration. Override with
/// `flutter run --dart-define=API_BASE_URL=https://api.example.com/api`.
abstract final class AppConfig {
  static const String _fromEnv = String.fromEnvironment('API_BASE_URL');

  /// Release builds must be given API_BASE_URL; they never fall back to a
  /// local development address (kReleaseMode is const, so the fallback code is
  /// compiled out of release builds).
  static bool get isConfigured => _fromEnv.isNotEmpty || !kReleaseMode;

  static String get apiBaseUrl {
    if (_fromEnv.isNotEmpty) return _fromEnv;
    if (kReleaseMode) return '';
    // Debug/profile only. The Android emulator reaches the host machine via 10.0.2.2.
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) return 'http://10.0.2.2:5001/api';
    return 'http://localhost:5001/api';
  }

  static const String brand = 'Subah';
  static const String tagline = 'Freshness, delivered every morning.';
}
