import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/routes/app_routes.dart';
import '../../../core/theme/theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/widgets/widgets.dart';
import '../controllers/consumer_controllers.dart';

class OffersView extends StatelessWidget {
  const OffersView({super.key});

  @override
  Widget build(BuildContext context) {
    final c = Get.put(OffersController());
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Offers & rewards')),
      body: Obx(() => AsyncBody<Map<String, dynamic>>(
            loading: c.loading.value,
            error: c.error.value,
            data: c.data.value,
            onRetry: c.load,
            builder: (d) {
              final offers = (d['offers'] as List).cast<Map<String, dynamic>>();
              final r = d['rewards'] as Map<String, dynamic>;
              final milestones = (r['milestones'] as List).cast<Map<String, dynamic>>();
              final current = r['currentStreak'] as int;
              return ListView(padding: const EdgeInsets.all(AppSpacing.lg), children: [
                AppCard(
                  color: AppColors.warningLight,
                  borderColor: AppColors.accentWarm,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      const Icon(Icons.local_fire_department, color: AppColors.warning, size: 32),
                      const SizedBox(width: AppSpacing.sm),
                      Text('$current-day streak', style: t.headlineSmall),
                      const Spacer(),
                      Text('Best ${r['longestStreak']}', style: t.bodySmall),
                    ]),
                    const SizedBox(height: AppSpacing.sm),
                    Text(r['rules'] as String, style: t.bodySmall?.copyWith(color: AppColors.textSecondary)),
                    const SizedBox(height: AppSpacing.md),
                    ...milestones.map((m) => Padding(
                          padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                          child: Row(children: [
                            Icon(m['achieved'] == true ? Icons.emoji_events : Icons.emoji_events_outlined, color: m['achieved'] == true ? AppColors.warning : AppColors.textMuted),
                            const SizedBox(width: AppSpacing.sm),
                            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text('${m['name']} · ${inr(m['walletCredit'] as num)} credit', style: t.titleSmall),
                              if (m['achieved'] != true)
                                LinearProgressIndicator(value: (current / (m['days'] as int)).clamp(0, 1).toDouble(), minHeight: 4, borderRadius: AppRadius.pillAll, backgroundColor: Colors.white),
                            ])),
                            const SizedBox(width: AppSpacing.sm),
                            Text(m['achieved'] == true ? 'Earned' : '${(m['days'] as int) - current} to go', style: t.bodySmall),
                          ]),
                        )),
                  ]),
                ),
                const SizedBox(height: AppSpacing.xl),
                const AppSectionHeader(title: 'Offers'),
                if (offers.isEmpty) const Text('No live offers right now.'),
                ...offers.map((o) {
                  final eligible = o['eligible'] == true;
                  return Padding(
                    padding: const EdgeInsets.only(bottom: AppSpacing.md),
                    child: AppCard(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Expanded(child: Text(o['title'] as String, style: t.titleMedium)),
                          AppStatusBadge(label: eligible ? 'Eligible' : (o['startsInFuture'] == true ? 'Coming soon' : 'Not eligible'), tone: eligible ? AppBadgeTone.success : AppBadgeTone.neutral),
                        ]),
                        if (o['description'] != null) ...[const SizedBox(height: AppSpacing.xs), Text(o['description'] as String, style: t.bodyMedium?.copyWith(color: AppColors.textSecondary))],
                        const SizedBox(height: AppSpacing.sm),
                        Wrap(spacing: 8, runSpacing: 4, children: [
                          Chip(label: Text('Code ${o['code']}'), visualDensity: VisualDensity.compact),
                          if (o['estimatedSavings'] != null) Chip(label: Text('Save up to ${inr(o['estimatedSavings'] as num)}'), backgroundColor: AppColors.primaryLight, visualDensity: VisualDensity.compact),
                          Chip(label: Text('Used ${o['usedCount']}/${o['perCustomerLimit']}'), visualDensity: VisualDensity.compact),
                          Chip(label: Text('Till ${dateTimeIst(o['validUntil'] as String)}'), visualDensity: VisualDensity.compact),
                        ]),
                        if (!eligible && o['ineligibleReason'] != null) Text(o['ineligibleReason'] as String, style: t.bodySmall?.copyWith(color: AppColors.textMuted)),
                        if (o['appliesTo'] == 'RECHARGE') ...[
                          const SizedBox(height: AppSpacing.sm),
                          AppButton(label: 'Recharge with this offer', variant: AppButtonVariant.secondary, compact: true, onPressed: () => Get.toNamed(AppRoutes.recharge, arguments: o['code'])),
                        ] else
                          Text('Applied automatically when your deliveries are made.', style: t.bodySmall?.copyWith(color: AppColors.primary)),
                      ]),
                    ),
                  );
                }),
              ]);
            },
          )),
    );
  }
}
