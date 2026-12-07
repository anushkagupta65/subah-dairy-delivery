import 'package:flutter/material.dart';

import '../theme/theme.dart';

enum AppBadgeTone { neutral, success, warning, error, info, brand }

/// Small pill used for statuses (e.g. Delivered, Paused, Low balance).
class AppStatusBadge extends StatelessWidget {
  const AppStatusBadge({
    super.key,
    required this.label,
    this.tone = AppBadgeTone.neutral,
  });

  final String label;
  final AppBadgeTone tone;

  (Color, Color) get _colors => switch (tone) {
    AppBadgeTone.neutral => (AppColors.surfaceMuted, AppColors.textSecondary),
    AppBadgeTone.success => (AppColors.successLight, AppColors.success),
    AppBadgeTone.warning => (AppColors.warningLight, AppColors.warning),
    AppBadgeTone.error => (AppColors.errorLight, AppColors.error),
    AppBadgeTone.info => (AppColors.infoLight, AppColors.info),
    AppBadgeTone.brand => (AppColors.primaryLight, AppColors.primaryDark),
  };

  @override
  Widget build(BuildContext context) {
    final (background, foreground) = _colors;
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: AppSpacing.xxs + 1,
      ),
      decoration: BoxDecoration(
        color: background,
        borderRadius: AppRadius.pillAll,
      ),
      child: Text(
        label,
        style: Theme.of(context).textTheme.labelSmall
            ?.copyWith(color: foreground),
      ),
    );
  }
}
