import 'package:flutter/material.dart';
import 'package:get/get.dart';

import 'app/core/config/app_config.dart';
import 'app/core/routes/app_pages.dart';
import 'app/core/routes/app_routes.dart';
import 'app/core/services/api_client.dart';
import 'app/core/services/connectivity_service.dart';
import 'app/core/services/session_service.dart';
import 'app/core/theme/app_theme.dart';
import 'app/data/local/offline_store.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (!AppConfig.isConfigured) {
    runApp(const _MissingConfigApp());
    return;
  }
  await Get.putAsync(() => SessionService().init(), permanent: true);
  await Get.putAsync(() => ConnectivityService().init(), permanent: true);
  Get.put(ApiClient(), permanent: true);
  await Get.putAsync(() => OfflineStore().init(), permanent: true);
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
      initialRoute: AppRoutes.splash,
      getPages: AppPages.pages,
    );
  }
}

/// Shown only by a release build made without --dart-define=API_BASE_URL.
class _MissingConfigApp extends StatelessWidget {
  const _MissingConfigApp();

  @override
  Widget build(BuildContext context) {
    return const MaterialApp(
      debugShowCheckedModeBanner: false,
      home: Scaffold(
        body: Center(
          child: Padding(
            padding: EdgeInsets.all(24),
            child: Text(
              'This build has no server address.\nRebuild with --dart-define=API_BASE_URL=https://<your-api>/api',
              textAlign: TextAlign.center,
            ),
          ),
        ),
      ),
    );
  }
}
