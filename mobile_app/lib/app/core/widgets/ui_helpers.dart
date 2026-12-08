import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../services/api_client.dart';
import '../theme/theme.dart';
import '../utils/formatters.dart';

void showSuccess(String message) => Get.showSnackbar(GetSnackBar(
      message: message,
      backgroundColor: AppColors.primaryDark,
      duration: const Duration(seconds: 3),
      snackPosition: SnackPosition.BOTTOM,
      margin: const EdgeInsets.all(12),
      borderRadius: 10,
      icon: const Icon(Icons.check_circle, color: Colors.white),
    ));

void showError(Object e) => Get.showSnackbar(GetSnackBar(
      message: ApiClient.toApiException(e).message,
      backgroundColor: AppColors.error,
      duration: const Duration(seconds: 4),
      snackPosition: SnackPosition.BOTTOM,
      margin: const EdgeInsets.all(12),
      borderRadius: 10,
      icon: const Icon(Icons.error_outline, color: Colors.white),
    ));

/// Runs a cutoff-sensitive action. If the server replies CUTOFF_PASSED, the
/// customer sees *why* and *which date* it would apply to, and must confirm
/// before anything is changed. Nothing is ever silently moved.
Future<Map<String, dynamic>?> runWithCutoffConfirmation({
  required Future<Map<String, dynamic>> Function(String? confirmDate) action,
  required String confirmLabel,
}) async {
  try {
    return await action(null);
  } on ApiException catch (e) {
    if (e.code != 'CUTOFF_PASSED' || e.details?['effectiveDate'] == null) {
      showError(e);
      return null;
    }
    final effective = e.details!['effectiveDate'] as String;
    final ok = await Get.dialog<bool>(
      AlertDialog(
        icon: const Icon(Icons.schedule, color: AppColors.warning, size: 36),
        title: const Text("Tomorrow's order is locked"),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(e.message),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(color: AppColors.warningLight, borderRadius: AppRadius.mdAll),
              child: Row(children: [
                const Icon(Icons.event, color: AppColors.warning),
                const SizedBox(width: 8),
                Expanded(child: Text('Will apply to ${longDate(effective)}', style: const TextStyle(fontWeight: FontWeight.w600))),
              ]),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Get.back(result: false), child: const Text('Keep as is')),
          FilledButton(onPressed: () => Get.back(result: true), child: Text('$confirmLabel ${prettyDate(effective)}')),
        ],
      ),
    );
    if (ok != true) return null;
    try {
      return await action(effective);
    } catch (e2) {
      showError(e2);
      return null;
    }
  } catch (e) {
    showError(e);
    return null;
  }
}

/// Small coloured info strip used for cutoff/low-balance notices.
class NoticeBanner extends StatelessWidget {
  const NoticeBanner({super.key, required this.message, this.icon = Icons.info_outline, this.tone = AppColors.info, this.background = AppColors.infoLight, this.action});
  final String message;
  final IconData icon;
  final Color tone;
  final Color background;
  final Widget? action;

  factory NoticeBanner.warning(String message, {Widget? action}) =>
      NoticeBanner(message: message, icon: Icons.warning_amber_rounded, tone: AppColors.warning, background: AppColors.warningLight, action: action);

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(color: background, borderRadius: AppRadius.mdAll),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: tone, size: 20),
          const SizedBox(width: AppSpacing.sm),
          Expanded(child: Text(message, style: TextStyle(color: AppColors.textPrimary, height: 1.35))),
          ?action,
        ],
      ),
    );
  }
}

/// Generic async-load scaffold body: loading / error with retry / content.
class AsyncBody<T> extends StatelessWidget {
  const AsyncBody({super.key, required this.loading, required this.error, required this.data, required this.builder, required this.onRetry});
  final bool loading;
  final String? error;
  final T? data;
  final Widget Function(T data) builder;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    if (data == null && loading) return const Center(child: CircularProgressIndicator());
    if (data == null && error != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.cloud_off, size: 48, color: AppColors.textMuted),
            const SizedBox(height: 12),
            Text(error!, textAlign: TextAlign.center),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: onRetry, child: const Text('Try again')),
          ]),
        ),
      );
    }
    if (data == null) return const SizedBox.shrink();
    return builder(data as T);
  }
}
