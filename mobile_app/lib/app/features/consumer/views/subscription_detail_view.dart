import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/theme/theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/widgets/widgets.dart';
import '../controllers/consumer_controllers.dart';
import 'subscribe_view.dart';

class SubscriptionDetailView extends StatefulWidget {
  const SubscriptionDetailView({super.key});
  @override
  State<SubscriptionDetailView> createState() => _SubscriptionDetailViewState();
}

class _SubscriptionDetailViewState extends State<SubscriptionDetailView> {
  final id = Get.arguments as String;
  Map<String, dynamic>? data;
  String? error;
  int? qty;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final d = await consumerRepo.subscription(id);
      setState(() {
        data = d;
        qty = d['quantity'] as int;
        error = null;
      });
    } catch (e) {
      setState(() => error = e.toString());
    }
  }

  Future<void> _do(Future<Map<String, dynamic>?> Function() f) async {
    setState(() => busy = true);
    final r = await f();
    if (r != null) {
      showSuccess(r['message'] as String);
      refreshConsumerTabs();
      await _load();
    }
    if (mounted) setState(() => busy = false);
  }

  Future<Map<String, dynamic>?> _catching(Future<Map<String, dynamic>> Function() f) async {
    try {
      return await f();
    } catch (e) {
      showError(e);
      return null;
    }
  }

  Future<void> _pause() async {
    final cutoff = data!['cutoff'] as Map<String, dynamic>;
    final first = DateTime.parse(cutoff['tomorrow'] as String);
    final range = await showDateRangePicker(
      context: context,
      firstDate: first,
      lastDate: first.add(const Duration(days: 90)),
      helpText: 'Pause deliveries (vacation)',
    );
    if (range == null) return;
    await _do(() => runWithCutoffConfirmation(
          action: (confirm) => consumerRepo.pause(id, ymd(range.start), ymd(range.end), confirm: confirm),
          confirmLabel: 'Start pause',
        ));
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final d = data;
    return Scaffold(
      appBar: AppBar(title: const Text('Subscription')),
      body: d == null
          ? AsyncBody<int>(loading: error == null, error: error, data: null, builder: (_) => const SizedBox(), onRetry: _load)
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(padding: const EdgeInsets.all(AppSpacing.lg), children: [
                Text('${d['product']['name']}', style: t.headlineSmall),
                Text('${d['product']['unitLabel']} · ${inr(d['product']['unitPrice'] as num)} each', style: t.bodyMedium?.copyWith(color: AppColors.textSecondary)),
                const SizedBox(height: AppSpacing.sm),
                Wrap(spacing: 8, children: [
                  AppStatusBadge(label: humanize(d['status'] as String), tone: d['status'] == 'ACTIVE' ? AppBadgeTone.success : AppBadgeTone.warning),
                  AppStatusBadge(label: frequencyLabel(d['frequency'] as String, d['weekdays'] as List), tone: AppBadgeTone.info),
                  AppStatusBadge(label: 'Since ${prettyDate(d['startDate'] as String)}'),
                ]),
                const SizedBox(height: AppSpacing.lg),
                NoticeBanner(message: (d['cutoff'] as Map)['message'] as String, icon: Icons.schedule),
                if (d['status'] != 'ENDED') ...[
                  const SizedBox(height: AppSpacing.xl),
                  const AppSectionHeader(title: 'Quantity per delivery'),
                  Row(children: [
                    QuantityStepper(value: qty!, onChanged: (v) => setState(() => qty = v)),
                    const Spacer(),
                    AppButton(
                      label: 'Update',
                      expand: false,
                      compact: true,
                      isLoading: busy,
                      onPressed: qty == d['quantity']
                          ? null
                          : () => _do(() => runWithCutoffConfirmation(action: (c) => consumerRepo.updateQuantity(id, qty!, confirm: c), confirmLabel: 'Change from')),
                    ),
                  ]),
                  const SizedBox(height: AppSpacing.xl),
                  AppSectionHeader(title: 'Next 14 days', actionLabel: 'Pause dates', onAction: busy ? null : _pause),
                  ...(d['upcoming'] as List).cast<Map<String, dynamic>>().map((u) {
                    final state = u['state'] as String;
                    final locked = u['locked'] == true;
                    return ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: Icon(
                        state == 'SCHEDULED' ? Icons.local_shipping_outlined : state == 'PAUSED' ? Icons.pause_circle_outline : Icons.event_busy,
                        color: state == 'SCHEDULED' ? AppColors.primary : AppColors.textMuted,
                      ),
                      title: Text(prettyDate(u['date'] as String)),
                      subtitle: Text(locked ? '${humanize(state)} · locked (past cutoff)' : humanize(state)),
                      trailing: locked || state == 'PAUSED'
                          ? (locked ? const Icon(Icons.lock_outline, size: 18, color: AppColors.textMuted) : null)
                          : state == 'SKIPPED'
                              ? TextButton(onPressed: busy ? null : () => _do(() => _catching(() => consumerRepo.unskip(id, u['date'] as String))), child: const Text('Undo'))
                              : TextButton(
                                  onPressed: busy ? null : () => _do(() => runWithCutoffConfirmation(action: (c) => consumerRepo.skip(id, date: u['date'] as String, confirm: c), confirmLabel: 'Skip')),
                                  child: const Text('Skip'),
                                ),
                    );
                  }),
                  if ((d['pauses'] as List).isNotEmpty) ...[
                    const SizedBox(height: AppSpacing.lg),
                    const AppSectionHeader(title: 'Pauses'),
                    ...(d['pauses'] as List).cast<Map<String, dynamic>>().map((p) => ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: const Icon(Icons.beach_access_outlined),
                          title: Text('${prettyDate(p['startDate'] as String)} → ${p['endDate'] == null ? 'until resumed' : prettyDate(p['endDate'] as String)}'),
                          trailing: TextButton(onPressed: busy ? null : () => _do(() => _catching(() => consumerRepo.resume(id, p['id'] as String))), child: const Text('Resume')),
                        )),
                  ],
                  const SizedBox(height: AppSpacing.xl),
                  AppButton(
                    label: 'Cancel subscription',
                    variant: AppButtonVariant.danger,
                    onPressed: busy
                        ? null
                        : () async {
                            final ok = await Get.dialog<bool>(AlertDialog(
                              title: const Text('Cancel subscription?'),
                              content: const Text('Deliveries already locked by the 8 PM cutoff will still arrive and be charged.'),
                              actions: [
                                TextButton(onPressed: () => Get.back(result: false), child: const Text('Keep')),
                                FilledButton(onPressed: () => Get.back(result: true), child: const Text('Cancel it')),
                              ],
                            ));
                            if (ok == true) await _do(() => _catching(() => consumerRepo.cancel(id)));
                          },
                  ),
                ],
                const SizedBox(height: AppSpacing.xl),
                const AppSectionHeader(title: 'Change history'),
                ...(d['history'] as List).cast<Map<String, dynamic>>().map((h) => ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text(humanize(h['type'] as String)),
                      subtitle: Text('Effective ${prettyDate(h['effectiveDate'] as String)} · made ${dateTimeIst(h['at'] as String)}'),
                    )),
              ]),
            ),
    );
  }
}
