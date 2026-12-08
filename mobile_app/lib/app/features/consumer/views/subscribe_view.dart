import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/routes/app_routes.dart';
import '../../../core/services/api_client.dart';
import '../../../core/theme/theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/widgets/widgets.dart';
import '../controllers/consumer_controllers.dart';

const _weekdays = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

class SubscribeView extends StatefulWidget {
  const SubscribeView({super.key});
  @override
  State<SubscribeView> createState() => _SubscribeViewState();
}

class _SubscribeViewState extends State<SubscribeView> {
  final product = Get.arguments as Map<String, dynamic>;
  int qty = 1;
  String frequency = 'DAILY';
  final weekdays = <String>{'MONDAY', 'WEDNESDAY', 'FRIDAY'};
  String? startDate;
  String? earliest;
  String? cutoffMessage;
  bool saving = false;
  List<Map<String, dynamic>> introOffers = [];

  @override
  void initState() {
    super.initState();
    consumerRepo.cutoff().then((c) => setState(() {
          earliest = c['earliestEditableDate'] as String;
          startDate = earliest;
          cutoffMessage = c['message'] as String;
        }));
    consumerRepo.offers().then((o) => setState(() => introOffers = o.cast<Map<String, dynamic>>().where((x) => x['appliesTo'] == 'DELIVERY' && x['eligible'] == true).toList()));
  }

  double get perDelivery => (product['unitPrice'] as num).toDouble() * qty;
  double get perWeek => perDelivery * (frequency == 'DAILY' ? 7 : frequency == 'ALTERNATE_DAYS' ? 3.5 : weekdays.length);

  Future<void> _submit() async {
    if (frequency == 'CUSTOM_WEEKDAYS' && weekdays.isEmpty) return showError(ApiException('Pick at least one weekday'));
    setState(() => saving = true);
    try {
      final r = await consumerRepo.createSubscription({
        'productId': product['id'],
        'quantity': qty,
        'frequency': frequency,
        if (frequency == 'CUSTOM_WEEKDAYS') 'weekdays': weekdays.toList(),
        'startDate': startDate,
      });
      showSuccess(r['message'] as String);
      refreshConsumerTabs();
      Get.until((route) => route.settings.name == AppRoutes.consumer);
    } on ApiException catch (e) {
      if (e.code == 'ADDRESS_REQUIRED') {
        showError(e);
        final p = await consumerRepo.profile();
        await Get.toNamed(AppRoutes.profileEdit, arguments: p);
      } else if (e.code == 'CUTOFF_PASSED' && e.details?['effectiveDate'] != null) {
        setState(() => startDate = earliest = e.details!['effectiveDate'] as String);
        showError(e);
      } else {
        showError(e);
      }
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: Text('Subscribe · ${product['name']}')),
      body: ListView(padding: const EdgeInsets.all(AppSpacing.lg), children: [
        Text('${product['name']} · ${product['unitLabel']} · ${inr(product['unitPrice'] as num)}', style: t.titleMedium),
        const SizedBox(height: AppSpacing.xl),
        Text('Quantity per delivery', style: t.titleSmall),
        const SizedBox(height: AppSpacing.sm),
        QuantityStepper(value: qty, onChanged: (v) => setState(() => qty = v)),
        const SizedBox(height: AppSpacing.xl),
        Text('Frequency', style: t.titleSmall),
        const SizedBox(height: AppSpacing.sm),
        SegmentedButton<String>(
          segments: const [
            ButtonSegment(value: 'DAILY', label: Text('Daily')),
            ButtonSegment(value: 'ALTERNATE_DAYS', label: Text('Alternate')),
            ButtonSegment(value: 'CUSTOM_WEEKDAYS', label: Text('Weekdays')),
          ],
          selected: {frequency},
          onSelectionChanged: (s) => setState(() => frequency = s.first),
        ),
        if (frequency == 'CUSTOM_WEEKDAYS') ...[
          const SizedBox(height: AppSpacing.md),
          Wrap(spacing: 6, children: _weekdays.map((w) => FilterChip(
                label: Text(w.substring(0, 3)),
                selected: weekdays.contains(w),
                onSelected: (v) => setState(() => v ? weekdays.add(w) : weekdays.remove(w)),
              )).toList()),
        ],
        if (frequency == 'ALTERNATE_DAYS') Padding(padding: const EdgeInsets.only(top: AppSpacing.sm), child: Text('Every other day, counted from your start date.', style: t.bodySmall)),
        const SizedBox(height: AppSpacing.xl),
        Text('Start date', style: t.titleSmall),
        const SizedBox(height: AppSpacing.sm),
        OutlinedButton.icon(
          icon: const Icon(Icons.event),
          label: Text(startDate == null ? 'Loading…' : longDate(startDate!)),
          onPressed: earliest == null
              ? null
              : () async {
                  final first = DateTime.parse(earliest!);
                  final picked = await showDatePicker(context: context, firstDate: first, lastDate: first.add(const Duration(days: 60)), initialDate: DateTime.parse(startDate!));
                  if (picked != null) setState(() => startDate = ymd(picked));
                },
        ),
        if (cutoffMessage != null) Padding(padding: const EdgeInsets.only(top: AppSpacing.sm), child: Text(cutoffMessage!, style: t.bodySmall?.copyWith(color: AppColors.textSecondary))),
        const SizedBox(height: AppSpacing.xl),
        AppCard(
          color: AppColors.surfaceMuted,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${inr(perDelivery)} per delivery', style: t.titleMedium),
            Text('≈ ${inr(perWeek)} per week · charged from your wallet only when delivered', style: t.bodySmall?.copyWith(color: AppColors.textSecondary)),
            for (final o in introOffers) ...[
              const SizedBox(height: AppSpacing.sm),
              Row(children: [
                const Icon(Icons.local_offer, size: 16, color: AppColors.primary),
                const SizedBox(width: 6),
                Expanded(child: Text('${o['title']} — applied automatically${o['estimatedSavings'] != null ? ', save up to ${inr(o['estimatedSavings'] as num)}' : ''}', style: t.bodySmall?.copyWith(color: AppColors.primaryDark))),
              ]),
            ],
          ]),
        ),
        const SizedBox(height: AppSpacing.xl),
        AppButton(label: 'Confirm subscription', isLoading: saving, onPressed: startDate == null ? null : _submit),
      ]),
    );
  }
}

class QuantityStepper extends StatelessWidget {
  const QuantityStepper({super.key, required this.value, required this.onChanged, this.min = 1, this.max = 10});
  final int value;
  final int min;
  final int max;
  final ValueChanged<int> onChanged;
  @override
  Widget build(BuildContext context) {
    return Row(mainAxisSize: MainAxisSize.min, children: [
      IconButton.filledTonal(onPressed: value > min ? () => onChanged(value - 1) : null, icon: const Icon(Icons.remove)),
      SizedBox(width: 48, child: Text('$value', textAlign: TextAlign.center, style: Theme.of(context).textTheme.titleLarge)),
      IconButton.filledTonal(onPressed: value < max ? () => onChanged(value + 1) : null, icon: const Icon(Icons.add)),
    ]);
  }
}
