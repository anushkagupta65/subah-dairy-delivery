import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import '../../../core/config/app_config.dart';
import '../../../core/theme/theme.dart';
import '../../../core/widgets/widgets.dart';
import '../controllers/auth_controller.dart';

class LoginView extends StatelessWidget {
  const LoginView({super.key});

  @override
  Widget build(BuildContext context) {
    final c = Get.put(AuthController());
    final t = Theme.of(context).textTheme;
    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(AppSpacing.xl),
          children: [
            const SizedBox(height: AppSpacing.xxxl),
            Text('Welcome to ${AppConfig.brand}', style: t.headlineLarge),
            const SizedBox(height: AppSpacing.sm),
            Text(AppConfig.tagline, style: t.bodyLarge?.copyWith(color: AppColors.textSecondary)),
            const SizedBox(height: AppSpacing.xxl),
            AppTextField(
              controller: c.phoneCtrl,
              label: 'Mobile number',
              hint: '98765 43210',
              prefixIcon: Icons.phone_outlined,
              keyboardType: TextInputType.phone,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
              autofocus: true,
              onSubmitted: (_) => c.requestOtp(),
            ),
            const SizedBox(height: AppSpacing.sm),
            Text('Customers and delivery partners sign in with the same app.', style: t.bodySmall?.copyWith(color: AppColors.textMuted)),
            Obx(() => c.error.value == null
                ? const SizedBox(height: AppSpacing.lg)
                : Padding(
                    padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
                    child: Text(c.error.value!, style: t.bodyMedium?.copyWith(color: AppColors.error)),
                  )),
            Obx(() => AppButton(label: 'Send OTP', isLoading: c.loading.value, onPressed: c.requestOtp)),
          ],
        ),
      ),
    );
  }
}
