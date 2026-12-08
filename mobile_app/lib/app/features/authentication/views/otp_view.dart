import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';

import '../../../core/theme/theme.dart';
import '../../../core/widgets/widgets.dart';
import '../controllers/auth_controller.dart';

class OtpView extends StatelessWidget {
  const OtpView({super.key});

  @override
  Widget build(BuildContext context) {
    final c = Get.find<AuthController>();
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(AppSpacing.xl),
          children: [
            Text('Verify your number', style: t.headlineMedium),
            const SizedBox(height: AppSpacing.sm),
            Text('Enter the 6-digit code sent to +91 ${c.phone}', style: t.bodyLarge?.copyWith(color: AppColors.textSecondary)),
            Obx(() => c.isNewUser.value
                ? Padding(
                    padding: const EdgeInsets.only(top: AppSpacing.sm),
                    child: Text('New here? We\'ll create your account.', style: t.bodySmall?.copyWith(color: AppColors.primary)),
                  )
                : const SizedBox.shrink()),
            const SizedBox(height: AppSpacing.xl),
            AppTextField(
              controller: c.otpCtrl,
              label: 'OTP',
              hint: '••••••',
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
              autofocus: true,
              onSubmitted: (_) => c.verify(),
            ),
            const SizedBox(height: AppSpacing.sm),
            Text('Demo build: no SMS is sent. Use the mock OTP from the README.', style: t.bodySmall?.copyWith(color: AppColors.textMuted)),
            Obx(() => c.error.value == null
                ? const SizedBox(height: AppSpacing.lg)
                : Padding(
                    padding: const EdgeInsets.symmetric(vertical: AppSpacing.md),
                    child: Text(c.error.value!, style: t.bodyMedium?.copyWith(color: AppColors.error)),
                  )),
            Obx(() => AppButton(label: 'Verify & continue', isLoading: c.loading.value, onPressed: c.verify)),
            TextButton(onPressed: c.loading.value ? null : c.requestOtp, child: const Text('Resend OTP')),
          ],
        ),
      ),
    );
  }
}
