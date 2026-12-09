import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/routes/app_routes.dart';
import '../../../core/theme/theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/widgets/widgets.dart';
import '../controllers/consumer_controllers.dart';

class HomeView extends StatelessWidget {
  const HomeView({super.key});

  @override
  Widget build(BuildContext context) {
    final c = Get.find<HomeController>();
    final t = Theme.of(context).textTheme;
    return Scaffold(
      body: SafeArea(
        child: Obx(() => AsyncBody<Map<String, dynamic>>(
              loading: c.loading.value,
              error: c.error.value,
              data: c.data.value,
              onRetry: c.load,
              builder: (d) {
                final subs = (d['activeSubscriptions'] as List).cast<Map<String, dynamic>>();
                final wallet = d['wallet'] as Map<String, dynamic>;
                final tomorrow = d['tomorrow'] as Map<String, dynamic>;
                final streak = d['streak'] as Map<String, dynamic>;
                final cutoff = d['cutoff'] as Map<String, dynamic>;
                final offers = (d['offers'] as List).cast<Map<String, dynamic>>();
                final recent = (d['recentDeliveries'] as List).cast<Map<String, dynamic>>();
                return RefreshIndicator(
                  onRefresh: c.load,
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.lg, AppSpacing.lg, AppSpacing.xl),
                    children: [
                      Text(d['greeting'] as String, style: t.headlineMedium),
                      const SizedBox(height: AppSpacing.xs),
                      Text('Freshness, delivered every morning.', style: t.bodyMedium?.copyWith(color: AppColors.textSecondary)),
                      const SizedBox(height: AppSpacing.lg),
                      if (wallet['lowBalance'] == true) ...[
                        NoticeBanner.warning(wallet['lowBalanceMessage'] as String,
                            action: TextButton(onPressed: () => Get.toNamed(AppRoutes.recharge), child: const Text('Recharge'))),
                        const SizedBox(height: AppSpacing.md),
                      ],
                      _TomorrowCard(tomorrow: tomorrow, cutoff: cutoff, hasSubs: subs.isNotEmpty, controller: c),
                      const SizedBox(height: AppSpacing.md),
                      Row(children: [
                        Expanded(child: _WalletTile(wallet: wallet)),
                        const SizedBox(width: AppSpacing.md),
                        Expanded(child: _StreakTile(streak: streak)),
                      ]),
                      const SizedBox(height: AppSpacing.xl),
                      // Catalogue entry (subscribe or buy once). Previously also a floating button, which
                      // covered the "Offers for you → All" link (QA BUG-05); one entry point is enough.
                      AppSectionHeader(
                        title: 'Your subscriptions',
                        actionLabel: 'Products',
                        onAction: () async {
                          await Get.toNamed(AppRoutes.catalogue);
                          c.load();
                        },
                      ),
                      if (subs.isEmpty)
                        AppCard(
                          child: Column(children: [
                            const Icon(Icons.local_drink_outlined, size: 40, color: AppColors.primary),
                            const SizedBox(height: AppSpacing.sm),
                            Text('No subscriptions yet', style: t.titleMedium),
                            const SizedBox(height: AppSpacing.xs),
                            Text('Pick a product and choose daily, alternate days or specific weekdays.', textAlign: TextAlign.center, style: t.bodyMedium?.copyWith(color: AppColors.textSecondary)),
                            const SizedBox(height: AppSpacing.md),
                            AppButton(label: 'Start a subscription', onPressed: () async {
                              await Get.toNamed(AppRoutes.catalogue);
                              c.load();
                            }),
                          ]),
                        )
                      else
                        ...subs.map((s) => Padding(
                              padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                              child: AppCard(
                                onTap: () async {
                                  await Get.toNamed(AppRoutes.subscription, arguments: s['id']);
                                  c.load();
                                },
                                child: Row(children: [
                                  const CircleAvatar(backgroundColor: AppColors.primaryLight, child: Icon(Icons.water_drop, color: AppColors.primary)),
                                  const SizedBox(width: AppSpacing.md),
                                  Expanded(
                                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                      Text('${s['quantity']} × ${s['product']['name']}', style: t.titleMedium),
                                      Text('${frequencyLabel(s['frequency'] as String, s['weekdays'] as List)} · ${s['product']['unitLabel']}', style: t.bodySmall?.copyWith(color: AppColors.textSecondary)),
                                      if (s['nextDelivery'] != null) Text('Next: ${prettyDate(s['nextDelivery'] as String)}', style: t.bodySmall?.copyWith(color: AppColors.primary)),
                                    ]),
                                  ),
                                  AppStatusBadge(label: humanize(s['status'] as String), tone: s['status'] == 'ACTIVE' ? AppBadgeTone.success : AppBadgeTone.warning),
                                ]),
                              ),
                            )),
                      if (offers.isNotEmpty) ...[
                        const SizedBox(height: AppSpacing.lg),
                        AppSectionHeader(title: 'Offers for you', actionLabel: 'All', onAction: () => Get.toNamed(AppRoutes.offers)),
                        SizedBox(
                          height: 120,
                          child: ListView.separated(
                            scrollDirection: Axis.horizontal,
                            itemCount: offers.length,
                            separatorBuilder: (_, _) => const SizedBox(width: AppSpacing.sm),
                            itemBuilder: (_, i) => _OfferChip(offer: offers[i]),
                          ),
                        ),
                      ],
                      const SizedBox(height: AppSpacing.lg),
                      const AppSectionHeader(title: 'Recent deliveries'),
                      if (recent.isEmpty) Text('No deliveries yet.', style: t.bodyMedium?.copyWith(color: AppColors.textSecondary)),
                      ...recent.map((r) => ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: _statusIcon(r['status'] as String),
                            title: Text(prettyDate(r['date'] as String)),
                            subtitle: Text(r['status'] == 'NOT_DELIVERED'
                                ? 'Not delivered · ${humanize(r['failureReason'] as String?)} · not charged'
                                : r['status'] == 'SKIPPED'
                                    ? 'Skipped'
                                    : '${r['items']} · ${timeIst(r['completedAt'] as String?)}'),
                            trailing: r['status'] == 'DELIVERED' ? Text(inr(r['amount'] as num)) : null,
                          )),
                    ],
                  ),
                );
              },
            )),
      ),
    );
  }
}

Widget _statusIcon(String s) => switch (s) {
      'DELIVERED' => const Icon(Icons.check_circle, color: AppColors.success),
      'NOT_DELIVERED' => const Icon(Icons.cancel, color: AppColors.error),
      _ => const Icon(Icons.remove_circle_outline, color: AppColors.textMuted),
    };

class _TomorrowCard extends StatelessWidget {
  const _TomorrowCard({required this.tomorrow, required this.cutoff, required this.hasSubs, required this.controller});
  final Map<String, dynamic> tomorrow;
  final Map<String, dynamic> cutoff;
  final bool hasSubs;
  final HomeController controller;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final status = tomorrow['status'] as String;
    final items = (tomorrow['items'] as List).cast<Map<String, dynamic>>();
    final locked = cutoff['tomorrowLocked'] == true;
    return AppCard(
      color: AppColors.primaryDark,
      borderColor: AppColors.primaryDark,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          const Icon(Icons.wb_twilight, color: AppColors.accentWarm),
          const SizedBox(width: AppSpacing.sm),
          Text('Tomorrow · ${prettyDate(tomorrow['date'] as String)}', style: t.titleMedium?.copyWith(color: Colors.white)),
          const Spacer(),
          if (locked) const Icon(Icons.lock, color: Colors.white70, size: 18),
        ]),
        const SizedBox(height: AppSpacing.md),
        if (status == 'SKIPPED')
          Text('Skipped — no delivery, no charge.', style: t.bodyLarge?.copyWith(color: Colors.white))
        else if (items.isEmpty)
          Text(hasSubs ? 'Nothing scheduled.' : 'No deliveries yet — start a subscription.', style: t.bodyLarge?.copyWith(color: Colors.white))
        else ...[
          ...items.map((i) => Text('${i['quantity']} × ${i['productName']} (${i['unitLabel']})', style: t.bodyLarge?.copyWith(color: Colors.white))),
          const SizedBox(height: AppSpacing.xs),
          Text('${inr(tomorrow['amount'] as num)} · arrives 5–7 AM', style: t.bodySmall?.copyWith(color: Colors.white70)),
        ],
        const SizedBox(height: AppSpacing.md),
        Text(cutoff['message'] as String, style: t.bodySmall?.copyWith(color: AppColors.accent)),
        if (hasSubs) ...[
          const SizedBox(height: AppSpacing.md),
          Obx(() => status == 'SKIPPED' && !locked
              ? OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(foregroundColor: Colors.white, side: const BorderSide(color: Colors.white54)),
                  onPressed: () => controller.undoSkip(tomorrow['date'] as String),
                  icon: const Icon(Icons.undo),
                  label: const Text('Undo skip'),
                )
              : FilledButton.icon(
                  style: FilledButton.styleFrom(backgroundColor: Colors.white, foregroundColor: AppColors.primaryDark),
                  onPressed: controller.skipping.value ? null : controller.skipTomorrow,
                  icon: controller.skipping.value ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.event_busy),
                  label: Text(locked ? 'Skip next delivery' : 'Skip tomorrow'),
                )),
        ],
      ]),
    );
  }
}

class _WalletTile extends StatelessWidget {
  const _WalletTile({required this.wallet});
  final Map<String, dynamic> wallet;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final low = wallet['lowBalance'] == true;
    return AppCard(
      onTap: () => Get.toNamed(AppRoutes.recharge),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Wallet', style: t.labelMedium?.copyWith(color: AppColors.textSecondary)),
        const SizedBox(height: AppSpacing.xs),
        Text(inr(wallet['balance'] as num, paise: true), style: t.titleLarge?.copyWith(color: low ? AppColors.warning : AppColors.textPrimary)),
        Text(wallet['daysCovered'] == null ? 'Tap to recharge' : '≈ ${wallet['daysCovered']} days left', style: t.bodySmall?.copyWith(color: AppColors.textMuted)),
      ]),
    );
  }
}

class _StreakTile extends StatelessWidget {
  const _StreakTile({required this.streak});
  final Map<String, dynamic> streak;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final next = streak['nextMilestone'] as Map<String, dynamic>?;
    final current = streak['current'] as int;
    return AppCard(
      onTap: () => Get.toNamed(AppRoutes.offers),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Delivery streak', style: t.labelMedium?.copyWith(color: AppColors.textSecondary)),
        const SizedBox(height: AppSpacing.xs),
        Row(children: [
          const Icon(Icons.local_fire_department, color: AppColors.warning),
          Text(' $current days', style: t.titleLarge),
        ]),
        if (next != null) ...[
          const SizedBox(height: AppSpacing.xs),
          LinearProgressIndicator(value: current / (next['days'] as int), backgroundColor: AppColors.surfaceMuted, minHeight: 4, borderRadius: AppRadius.pillAll),
          const SizedBox(height: 2),
          Text('${(next['days'] as int) - current} to ${inr(next['walletCredit'] as num)} reward', style: t.bodySmall?.copyWith(color: AppColors.textMuted)),
        ],
      ]),
    );
  }
}

class _OfferChip extends StatelessWidget {
  const _OfferChip({required this.offer});
  final Map<String, dynamic> offer;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return SizedBox(
      width: 240,
      child: AppCard(
        color: AppColors.accent.withValues(alpha: 0.35),
        borderColor: AppColors.accent,
        onTap: () => Get.toNamed(offer['appliesTo'] == 'RECHARGE' ? AppRoutes.recharge : AppRoutes.offers),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(offer['title'] as String, style: t.titleSmall, maxLines: 2, overflow: TextOverflow.ellipsis),
          const Spacer(),
          if (offer['estimatedSavings'] != null) Text('Save up to ${inr(offer['estimatedSavings'] as num)}', style: t.bodySmall?.copyWith(color: AppColors.primaryDark, fontWeight: FontWeight.w600)),
          Text(offer['code'] as String, style: t.labelSmall?.copyWith(color: AppColors.textSecondary)),
        ]),
      ),
    );
  }
}
