import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/routes/app_routes.dart';
import '../../../core/theme/theme.dart';
import '../../../core/widgets/widgets.dart';
import '../controllers/consumer_controllers.dart';

class ProfileView extends StatelessWidget {
  const ProfileView({super.key});

  @override
  Widget build(BuildContext context) {
    final c = Get.find<ProfileController>();
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: Obx(() => AsyncBody<Map<String, dynamic>>(
            loading: c.loading.value,
            error: c.error.value,
            data: c.data.value,
            onRetry: c.load,
            builder: (d) {
              final a = d['address'] as Map<String, dynamic>?;
              return ListView(padding: const EdgeInsets.all(AppSpacing.lg), children: [
                Row(children: [
                  CircleAvatar(radius: 28, backgroundColor: AppColors.primaryLight, child: Text(((d['fullName'] as String?) ?? '?').substring(0, 1), style: t.titleLarge?.copyWith(color: AppColors.primary))),
                  const SizedBox(width: AppSpacing.md),
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text((d['fullName'] as String?) ?? 'Add your name', style: t.titleLarge),
                    Text(d['phone'] as String, style: t.bodyMedium?.copyWith(color: AppColors.textSecondary)),
                  ])),
                ]),
                const SizedBox(height: AppSpacing.xl),
                AppCard(
                  onTap: () async {
                    await Get.toNamed(AppRoutes.profileEdit, arguments: d);
                    c.load();
                    refreshConsumerTabs();
                  },
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Text('Delivery address', style: t.titleMedium),
                      const Spacer(),
                      const Icon(Icons.edit_outlined, size: 18, color: AppColors.primary),
                    ]),
                    const SizedBox(height: AppSpacing.sm),
                    if (a == null)
                      Text('No address yet — add one to start deliveries.', style: t.bodyMedium?.copyWith(color: AppColors.warning))
                    else ...[
                      Text([a['line1'], a['line2'], a['landmark'], a['city'], a['pincode']].where((x) => x != null && '$x'.isNotEmpty).join(', ')),
                      const SizedBox(height: AppSpacing.sm),
                      Row(children: [
                        const Icon(Icons.notifications_active_outlined, size: 18, color: AppColors.primary),
                        const SizedBox(width: 6),
                        Expanded(child: Text(a['deliveryInstructions'] as String? ?? 'No delivery instructions', style: t.bodyMedium?.copyWith(color: AppColors.textSecondary))),
                      ]),
                    ],
                  ]),
                ),
                const SizedBox(height: AppSpacing.lg),
                ListTile(leading: const Icon(Icons.local_offer_outlined), title: const Text('Offers & rewards'), trailing: const Icon(Icons.chevron_right), onTap: () => Get.toNamed(AppRoutes.offers)),
                ListTile(leading: const Icon(Icons.receipt_long_outlined), title: const Text('Transaction history'), trailing: const Icon(Icons.chevron_right), onTap: () => Get.toNamed(AppRoutes.transactions)),
                ListTile(leading: const Icon(Icons.shopping_basket_outlined), title: const Text('One-time add-on'), trailing: const Icon(Icons.chevron_right), onTap: () => Get.toNamed(AppRoutes.addon)),
                const Divider(),
                ListTile(leading: const Icon(Icons.logout, color: AppColors.error), title: const Text('Log out', style: TextStyle(color: AppColors.error)), onTap: c.logout),
              ]);
            },
          )),
    );
  }
}
