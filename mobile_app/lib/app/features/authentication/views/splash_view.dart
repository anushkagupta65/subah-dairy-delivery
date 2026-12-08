import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/config/app_config.dart';
import '../../../core/routes/app_routes.dart';
import '../../../core/services/session_service.dart';
import '../../../core/theme/theme.dart';
import '../../../core/widgets/widgets.dart';
import '../controllers/auth_controller.dart';

/// Splash + onboarding. Signed-in users skip straight to their role's home.
class SplashView extends StatefulWidget {
  const SplashView({super.key});
  @override
  State<SplashView> createState() => _SplashViewState();
}

class _SplashViewState extends State<SplashView> {
  final _page = PageController();
  int _index = 0;
  bool _ready = false;

  static const _slides = [
    (Icons.wb_twilight_rounded, 'Fresh every morning', 'Milk, curd, paneer, ghee and butter at your door between 5 and 7 AM.'),
    (Icons.event_repeat_rounded, 'Subscribe your way', 'Daily, alternate days or chosen weekdays. Skip or pause any time before 8 PM.'),
    (Icons.account_balance_wallet_rounded, 'Pay only for what arrives', 'Prepaid wallet, charged only when a delivery is made. Earn streak rewards.'),
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final session = Get.find<SessionService>();
      if (session.isLoggedIn) {
        AuthController.routeForRole(session.user.value!.role);
      } else {
        setState(() => _ready = true);
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    if (!_ready) {
      return const Scaffold(backgroundColor: AppColors.primaryDark, body: Center(child: _Logo(light: true)));
    }
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.xl),
          child: Column(
            children: [
              const Align(alignment: Alignment.centerLeft, child: _Logo()),
              Expanded(
                child: PageView.builder(
                  controller: _page,
                  itemCount: _slides.length,
                  onPageChanged: (i) => setState(() => _index = i),
                  itemBuilder: (_, i) {
                    final (icon, title, body) = _slides[i];
                    return Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Container(
                          width: 120,
                          height: 120,
                          decoration: const BoxDecoration(color: AppColors.primaryLight, shape: BoxShape.circle),
                          child: Icon(icon, size: 56, color: AppColors.primary),
                        ),
                        const SizedBox(height: AppSpacing.xxl),
                        Text(title, style: t.headlineMedium, textAlign: TextAlign.center),
                        const SizedBox(height: AppSpacing.md),
                        Text(body, style: t.bodyLarge?.copyWith(color: AppColors.textSecondary), textAlign: TextAlign.center),
                      ],
                    );
                  },
                ),
              ),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(
                  _slides.length,
                  (i) => AnimatedContainer(
                    duration: const Duration(milliseconds: 200),
                    margin: const EdgeInsets.all(4),
                    width: i == _index ? 20 : 8,
                    height: 8,
                    decoration: BoxDecoration(color: i == _index ? AppColors.primary : AppColors.border, borderRadius: AppRadius.pillAll),
                  ),
                ),
              ),
              const SizedBox(height: AppSpacing.xl),
              AppButton(
                label: _index == _slides.length - 1 ? 'Get started' : 'Next',
                onPressed: () => _index == _slides.length - 1
                    ? Get.offAllNamed(AppRoutes.login)
                    : _page.nextPage(duration: const Duration(milliseconds: 250), curve: Curves.easeOut),
              ),
              TextButton(onPressed: () => Get.offAllNamed(AppRoutes.login), child: const Text('I already have an account')),
            ],
          ),
        ),
      ),
    );
  }
}

class _Logo extends StatelessWidget {
  const _Logo({this.light = false});
  final bool light;
  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 36,
          height: 36,
          alignment: Alignment.center,
          decoration: BoxDecoration(color: light ? Colors.white : AppColors.primary, borderRadius: AppRadius.mdAll),
          child: Text('S', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 20, color: light ? AppColors.primaryDark : Colors.white)),
        ),
        const SizedBox(width: AppSpacing.sm),
        Text(AppConfig.brand, style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: light ? Colors.white : AppColors.primaryDark)),
      ],
    );
  }
}
