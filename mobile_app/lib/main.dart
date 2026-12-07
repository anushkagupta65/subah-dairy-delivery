import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'app/core/theme/app_theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const SubahApp());
}

class SubahApp extends StatelessWidget {
  const SubahApp({super.key});

  @override
  Widget build(BuildContext context) {
    return GetMaterialApp(
      title: 'Subah',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      themeMode: ThemeMode.light,
      home: const Scaffold(
        body: Center(
          child: Text('Subah — Freshness, delivered every morning.'),
        ),
      ),
    );
  }
}
