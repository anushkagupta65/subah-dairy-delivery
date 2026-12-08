import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/routes/app_routes.dart';
import '../../../core/theme/theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/widgets/widgets.dart';
import '../controllers/consumer_controllers.dart';

IconData productIcon(String category) => switch (category.toLowerCase()) {
      'milk' => Icons.water_drop,
      'curd' => Icons.icecream_outlined,
      'paneer' => Icons.square_rounded,
      'ghee' => Icons.opacity,
      'butter' => Icons.breakfast_dining,
      _ => Icons.local_grocery_store,
    };

class CatalogueView extends StatefulWidget {
  const CatalogueView({super.key});
  @override
  State<CatalogueView> createState() => _CatalogueViewState();
}

class _CatalogueViewState extends State<CatalogueView> {
  late Future<List<dynamic>> _future = consumerRepo.products();

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Products')),
      body: FutureBuilder<List<dynamic>>(
        future: _future,
        builder: (context, snap) => AsyncBody<List<dynamic>>(
          loading: snap.connectionState != ConnectionState.done,
          error: snap.hasError ? snap.error.toString() : null,
          data: snap.data,
          onRetry: () => setState(() => _future = consumerRepo.products()),
          builder: (products) => ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: products.length,
            separatorBuilder: (_, _) => const SizedBox(height: AppSpacing.md),
            itemBuilder: (_, i) {
              final p = products[i] as Map<String, dynamic>;
              return AppCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Container(
                      width: 56,
                      height: 56,
                      decoration: BoxDecoration(color: AppColors.primaryLight, borderRadius: AppRadius.mdAll),
                      child: Icon(productIcon(p['category'] as String), color: AppColors.primary, size: 28),
                    ),
                    const SizedBox(width: AppSpacing.md),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(p['name'] as String, style: t.titleMedium),
                      Text(p['unitLabel'] as String, style: t.bodySmall?.copyWith(color: AppColors.textSecondary)),
                    ])),
                    Text(inr(p['unitPrice'] as num), style: t.titleLarge?.copyWith(color: AppColors.primaryDark)),
                  ]),
                  if (p['description'] != null) ...[const SizedBox(height: AppSpacing.sm), Text(p['description'] as String, style: t.bodyMedium?.copyWith(color: AppColors.textSecondary))],
                  const SizedBox(height: AppSpacing.md),
                  Row(children: [
                    if (p['isSubscribable'] == true)
                      Expanded(child: AppButton(label: 'Subscribe', compact: true, onPressed: () => Get.toNamed(AppRoutes.subscribe, arguments: p))),
                    if (p['isSubscribable'] == true && p['isAddonAvailable'] == true) const SizedBox(width: AppSpacing.sm),
                    if (p['isAddonAvailable'] == true)
                      Expanded(child: AppButton(label: 'Buy once', variant: AppButtonVariant.secondary, compact: true, onPressed: () => Get.toNamed(AppRoutes.addon, arguments: p['id']))),
                  ]),
                ]),
              );
            },
          ),
        ),
      ),
    );
  }
}
