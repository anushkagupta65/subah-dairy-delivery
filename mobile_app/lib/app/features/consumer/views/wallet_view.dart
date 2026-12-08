import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/routes/app_routes.dart';
import '../../../core/theme/theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/widgets/widgets.dart';
import '../controllers/consumer_controllers.dart';

class WalletView extends StatelessWidget {
  const WalletView({super.key});

  @override
  Widget build(BuildContext context) {
    final c = Get.find<WalletController>();
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Wallet')),
      body: Obx(() => AsyncBody<Map<String, dynamic>>(
            loading: c.loading.value,
            error: c.error.value,
            data: c.data.value,
            onRetry: c.load,
            builder: (d) {
              final recent = (d['recent'] as List).cast<Map<String, dynamic>>();
              return RefreshIndicator(
                onRefresh: c.load,
                child: ListView(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  children: [
                    AppCard(
                      color: AppColors.primaryDark,
                      borderColor: AppColors.primaryDark,
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('Available balance', style: t.labelLarge?.copyWith(color: Colors.white70)),
                        const SizedBox(height: AppSpacing.xs),
                        Text(inr(d['balance'] as num, paise: true), style: t.displaySmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w700)),
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          d['dailySpend'] == 0 ? 'No active subscription' : 'Daily spend ≈ ${inr(d['dailySpend'] as num)} · ${d['daysCovered']} days covered',
                          style: t.bodySmall?.copyWith(color: AppColors.accent),
                        ),
                        const SizedBox(height: AppSpacing.lg),
                        FilledButton.icon(
                          style: FilledButton.styleFrom(backgroundColor: Colors.white, foregroundColor: AppColors.primaryDark, minimumSize: const Size.fromHeight(48)),
                          onPressed: () async {
                            await Get.toNamed(AppRoutes.recharge);
                            c.load();
                          },
                          icon: const Icon(Icons.add),
                          label: const Text('Recharge wallet'),
                        ),
                      ]),
                    ),
                    if (d['lowBalance'] == true) ...[const SizedBox(height: AppSpacing.md), NoticeBanner.warning(d['lowBalanceMessage'] as String)],
                    const SizedBox(height: AppSpacing.md),
                    NoticeBanner(message: 'You are charged only when a delivery is made. Skipped and not-delivered days are never charged.'),
                    const SizedBox(height: AppSpacing.xl),
                    AppSectionHeader(title: 'Recent transactions', actionLabel: 'See all', onAction: () => Get.toNamed(AppRoutes.transactions)),
                    if (recent.isEmpty) Text('No transactions yet.', style: t.bodyMedium?.copyWith(color: AppColors.textSecondary)),
                    ...recent.take(8).map((tx) => TransactionTile(tx: tx)),
                  ],
                ),
              );
            },
          )),
    );
  }
}

class TransactionTile extends StatelessWidget {
  const TransactionTile({super.key, required this.tx});
  final Map<String, dynamic> tx;

  static IconData iconFor(String category) => switch (category) {
        'TOP_UP' => Icons.account_balance,
        'DELIVERY_CHARGE' => Icons.local_shipping_outlined,
        'OFFER_CASHBACK' => Icons.local_offer_outlined,
        'REWARD_REDEMPTION' => Icons.emoji_events_outlined,
        'REFUND' => Icons.replay,
        'ADMIN_CREDIT' || 'ADMIN_DEBIT' => Icons.admin_panel_settings_outlined,
        _ => Icons.receipt_long,
      };

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final credit = tx['type'] == 'CREDIT';
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: CircleAvatar(
        backgroundColor: credit ? AppColors.successLight : AppColors.surfaceMuted,
        child: Icon(iconFor(tx['category'] as String), color: credit ? AppColors.success : AppColors.textSecondary, size: 20),
      ),
      title: Text(tx['description'] as String? ?? humanize(tx['category'] as String), maxLines: 2, overflow: TextOverflow.ellipsis),
      subtitle: Text('${humanize(tx['category'] as String)} · ${dateTimeIst(tx['createdAt'] as String)}\nRef: ${tx['reference']}', style: t.bodySmall?.copyWith(color: AppColors.textMuted)),
      isThreeLine: true,
      trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
        Text('${credit ? '+' : '−'}${inr(tx['amount'] as num, paise: true)}', style: t.titleSmall?.copyWith(color: credit ? AppColors.success : AppColors.textPrimary)),
        Text(inr(tx['balanceAfter'] as num, paise: true), style: t.bodySmall?.copyWith(color: AppColors.textMuted)),
      ]),
    );
  }
}
