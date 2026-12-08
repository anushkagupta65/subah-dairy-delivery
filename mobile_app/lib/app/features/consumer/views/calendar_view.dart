import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/theme/theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/widgets/widgets.dart';
import '../controllers/consumer_controllers.dart';

const _palette = <String, (Color, Color, String)>{
  'DELIVERED': (AppColors.success, AppColors.successLight, 'Delivered'),
  'NOT_DELIVERED': (AppColors.error, AppColors.errorLight, 'Not delivered'),
  'SKIPPED': (AppColors.textMuted, AppColors.surfaceMuted, 'Skipped'),
  'PAUSED': (AppColors.warning, AppColors.warningLight, 'Paused'),
  'SCHEDULED': (AppColors.info, AppColors.infoLight, 'Scheduled'),
  'UPCOMING': (AppColors.info, AppColors.infoLight, 'Scheduled'),
};

class CalendarView extends StatelessWidget {
  const CalendarView({super.key});

  @override
  Widget build(BuildContext context) {
    final c = Get.find<CalendarController>();
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Delivery calendar')),
      body: Obx(() => AsyncBody<Map<String, dynamic>>(
            loading: c.loading.value,
            error: c.error.value,
            data: c.data.value,
            onRetry: c.load,
            builder: (d) {
              final days = {for (final x in (d['days'] as List).cast<Map<String, dynamic>>()) x['date'] as String: x};
              final today = d['today'] as String;
              final start = DateTime.parse(c.from);
              final firstMonday = start.subtract(Duration(days: start.weekday - 1));
              final cells = List.generate(42, (i) => firstMonday.add(Duration(days: i)));
              return RefreshIndicator(
                onRefresh: c.load,
                child: ListView(
                  padding: const EdgeInsets.all(AppSpacing.lg),
                  children: [
                    Wrap(spacing: 12, runSpacing: 6, children: [
                      for (final k in ['DELIVERED', 'NOT_DELIVERED', 'SKIPPED', 'PAUSED', 'SCHEDULED'])
                        Row(mainAxisSize: MainAxisSize.min, children: [
                          Container(width: 10, height: 10, decoration: BoxDecoration(color: _palette[k]!.$1, shape: BoxShape.circle)),
                          const SizedBox(width: 4),
                          Text(_palette[k]!.$3, style: t.bodySmall),
                        ]),
                    ]),
                    const SizedBox(height: AppSpacing.md),
                    Row(children: [for (final w in ['M', 'T', 'W', 'T', 'F', 'S', 'S']) Expanded(child: Center(child: Text(w, style: t.labelSmall?.copyWith(color: AppColors.textMuted))))]),
                    const SizedBox(height: AppSpacing.xs),
                    GridView.count(
                      crossAxisCount: 7,
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      mainAxisSpacing: 4,
                      crossAxisSpacing: 4,
                      children: cells.map((day) {
                        final key = ymd(day);
                        final entry = days[key];
                        final p = entry == null ? null : _palette[entry['status']];
                        final isToday = key == today;
                        return InkWell(
                          borderRadius: AppRadius.smAll,
                          onTap: entry == null ? null : () => _showDay(context, entry),
                          child: Container(
                            decoration: BoxDecoration(
                              color: p?.$2 ?? Colors.transparent,
                              borderRadius: AppRadius.smAll,
                              border: isToday ? Border.all(color: AppColors.primary, width: 2) : null,
                            ),
                            child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                              Text('${day.day}', style: t.bodyMedium?.copyWith(fontWeight: isToday ? FontWeight.w700 : null, color: p == null ? AppColors.textMuted : AppColors.textPrimary)),
                              if (p != null) Container(width: 6, height: 6, margin: const EdgeInsets.only(top: 2), decoration: BoxDecoration(color: p.$1, shape: BoxShape.circle)),
                            ]),
                          ),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: AppSpacing.xl),
                    const AppSectionHeader(title: 'Recent history'),
                    ...days.values.where((e) => (e['date'] as String).compareTo(today) <= 0).toList().reversed.take(10).map((e) {
                      final p = _palette[e['status']] ?? _palette['SCHEDULED']!;
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        onTap: () => _showDay(context, e),
                        leading: CircleAvatar(radius: 6, backgroundColor: p.$1),
                        title: Text(prettyDate(e['date'] as String)),
                        subtitle: Text(_subtitle(e)),
                        trailing: AppStatusBadge(label: p.$3, tone: _tone(e['status'] as String)),
                      );
                    }),
                  ],
                ),
              );
            },
          )),
    );
  }

  static String _subtitle(Map<String, dynamic> e) {
    final items = (e['items'] as List).map((i) => '${i['quantity']}× ${i['productName']}').join(', ');
    if (e['status'] == 'NOT_DELIVERED') return '${humanize(e['failureReason'] as String?)} · not charged';
    return items.isEmpty ? '—' : items;
  }

  static AppBadgeTone _tone(String s) => switch (s) {
        'DELIVERED' => AppBadgeTone.success,
        'NOT_DELIVERED' => AppBadgeTone.error,
        'PAUSED' => AppBadgeTone.warning,
        'SKIPPED' => AppBadgeTone.neutral,
        _ => AppBadgeTone.info,
      };

  void _showDay(BuildContext context, Map<String, dynamic> e) {
    final p = _palette[e['status']] ?? _palette['SCHEDULED']!;
    showModalBottomSheet<void>(
      context: context,
      builder: (_) => Padding(
        padding: const EdgeInsets.all(AppSpacing.xl),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(longDate(e['date'] as String), style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: AppSpacing.sm),
          AppStatusBadge(label: p.$3, tone: _tone(e['status'] as String)),
          const SizedBox(height: AppSpacing.md),
          ...(e['items'] as List).map((i) => Text('${i['quantity']} × ${i['productName']} (${i['unitLabel']})')),
          if (e['status'] == 'NOT_DELIVERED') Text('Reason: ${humanize(e['failureReason'] as String?)}. You were not charged.'),
          if ((e['amount'] as num) > 0) ...[const SizedBox(height: AppSpacing.sm), Text('Amount: ${inr(e['amount'] as num)}')],
        ]),
      ),
    );
  }
}
