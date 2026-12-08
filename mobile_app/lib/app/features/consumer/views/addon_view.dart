import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/theme/theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/widgets/widgets.dart';
import '../../../data/repositories/consumer_repository.dart';
import '../controllers/consumer_controllers.dart';
import 'subscribe_view.dart';

/// One-time add-on for tomorrow (or the next eligible day after cutoff).
class AddonView extends StatefulWidget {
  const AddonView({super.key});
  @override
  State<AddonView> createState() => _AddonViewState();
}

class _AddonViewState extends State<AddonView> {
  List<Map<String, dynamic>> products = [];
  final qty = <String, int>{};
  Map<String, dynamic>? cutoff;
  bool saving = false;
  String? error;
  // One key per order attempt so a retried tap can never place it twice.
  String idempotencyKey = ConsumerRepository.newKey();

  @override
  void initState() {
    super.initState();
    final preselect = Get.arguments as String?;
    Future.wait([consumerRepo.products(), consumerRepo.cutoff()]).then((r) {
      setState(() {
        products = (r[0] as List).cast<Map<String, dynamic>>().where((p) => p['isAddonAvailable'] == true).toList();
        cutoff = r[1] as Map<String, dynamic>;
        if (preselect != null) qty[preselect] = 1;
      });
    }).catchError((Object e) => setState(() => error = e.toString()));
  }

  double get total => products.fold(0, (s, p) => s + (qty[p['id']] ?? 0) * (p['unitPrice'] as num).toDouble());

  Future<void> _place() async {
    final items = qty.entries.where((e) => e.value > 0).map((e) => {'productId': e.key, 'quantity': e.value}).toList();
    setState(() => saving = true);
    final r = await runWithCutoffConfirmation(action: (c) => consumerRepo.addon(items, idempotencyKey, confirm: c), confirmLabel: 'Deliver on');
    if (mounted) setState(() => saving = false);
    if (r != null) {
      idempotencyKey = ConsumerRepository.newKey();
      showSuccess(r['message'] as String);
      refreshConsumerTabs();
      Get.back();
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final locked = cutoff?['tomorrowLocked'] == true;
    return Scaffold(
      appBar: AppBar(title: const Text('One-time add-on')),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: AppButton(label: total == 0 ? 'Choose products' : 'Add for ${inr(total)}', isLoading: saving, onPressed: total == 0 ? null : _place),
        ),
      ),
      body: error != null
          ? Center(child: Text(error!))
          : cutoff == null
              ? const Center(child: CircularProgressIndicator())
              : ListView(padding: const EdgeInsets.all(AppSpacing.lg), children: [
                  locked
                      ? NoticeBanner.warning('Tomorrow\'s order is locked (cutoff ${cutoff!['cutoffLabel']} IST). Add-ons placed now arrive on ${longDate(cutoff!['earliestEditableDate'] as String)}.')
                      : NoticeBanner(message: 'Arrives tomorrow (${prettyDate(cutoff!['tomorrow'] as String)}) with your regular delivery. Order before ${cutoff!['cutoffLabel']} IST tonight.'),
                  const SizedBox(height: AppSpacing.lg),
                  ...products.map((p) => ListTile(
                        contentPadding: EdgeInsets.zero,
                        title: Text(p['name'] as String, style: t.titleMedium),
                        subtitle: Text('${p['unitLabel']} · ${inr(p['unitPrice'] as num)}'),
                        trailing: QuantityStepper(value: qty[p['id']] ?? 0, min: 0, onChanged: (v) => setState(() => qty[p['id'] as String] = v)),
                      )),
                  const SizedBox(height: AppSpacing.md),
                  Text('Charged from your wallet only when delivered.', style: t.bodySmall?.copyWith(color: AppColors.textMuted)),
                ]),
    );
  }
}
