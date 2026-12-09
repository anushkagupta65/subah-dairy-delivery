import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/routes/app_routes.dart';
import '../../../core/utils/formatters.dart';
import '../controllers/rider_controller.dart';
import 'rider_theme.dart';

class RiderRouteView extends StatelessWidget {
  const RiderRouteView({super.key});

  @override
  Widget build(BuildContext context) {
    final c = Get.put(RiderController());
    return Theme(
      data: RiderTheme.data,
      child: Builder(builder: (context) {
        final t = Theme.of(context).textTheme;
        return Scaffold(
          appBar: AppBar(
            title: const Text('My route', style: TextStyle(fontWeight: FontWeight.w700)),
            actions: [
              const _SyncChip(),
              IconButton(onPressed: c.logout, icon: const Icon(Icons.logout), tooltip: 'Log out'),
            ],
          ),
          body: RefreshIndicator(
            onRefresh: () async {
              await c.syncNow(silent: true);
              await c.load();
            },
            child: Obx(() {
              final r = c.route.value;
              return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 32), children: [
                SegmentedButton<String>(
                  segments: const [ButtonSegment(value: 'today', label: Text('Today')), ButtonSegment(value: 'tomorrow', label: Text('Tomorrow (preview)'))],
                  selected: {c.day.value},
                  onSelectionChanged: (s) {
                    c.day.value = s.first;
                    c.load();
                  },
                ),
                const SizedBox(height: 12),
                if (c.usingCache.value) const _Banner(icon: Icons.cloud_off, color: RiderTheme.amber, text: 'Offline — showing saved route. Your actions are queued and sync automatically.'),
                if (c.error.value != null) _Banner(icon: Icons.error_outline, color: RiderTheme.red, text: c.error.value!),
                if (c.loading.value && r == null) const Padding(padding: EdgeInsets.all(48), child: Center(child: CircularProgressIndicator())),
                if (r != null) ...[
                  if (c.day.value == 'today') _WindowBanner(route: r, controller: c),
                  if (c.day.value == 'tomorrow') _Banner(icon: Icons.visibility, color: RiderTheme.blue, text: 'Preview of ${prettyDate(r['date'] as String)}. Changes customers make before the 8 PM cutoff appear here.'),
                  const SizedBox(height: 8),
                  _Counts(counts: r['counts'] as Map<String, dynamic>),
                  const SizedBox(height: 12),
                  _LoadSummary(items: (r['loadSummary'] as List).cast<Map<String, dynamic>>()),
                  const SizedBox(height: 16),
                  Text('${(r['stops'] as List).length} stops${r['route'] != null ? ' · ${r['route']['code']} ${r['route']['name']}' : ''}', style: t.titleMedium?.copyWith(color: RiderTheme.muted)),
                  const SizedBox(height: 8),
                  if ((r['stops'] as List).isEmpty) Padding(padding: const EdgeInsets.all(32), child: Text('No stops assigned.', textAlign: TextAlign.center, style: t.titleMedium)),
                  ...(r['stops'] as List).cast<Map<String, dynamic>>().map((s) => _StopCard(stop: s, controller: c, readOnly: c.day.value != 'today')),
                ],
              ]);
            }),
          ),
        );
      }),
    );
  }
}

class _SyncChip extends StatelessWidget {
  const _SyncChip();
  @override
  Widget build(BuildContext context) {
    final c = Get.find<RiderController>();
    return Obx(() {
      final queued = c.pending.where((p) => p['status'] == 'PENDING').length;
      final problems = c.pending.where((p) => p['status'] == 'REJECTED' || p['status'] == 'CONFLICT').length;
      final online = c.online;
      final color = problems > 0 ? RiderTheme.red : queued > 0 ? RiderTheme.amber : online ? RiderTheme.green : RiderTheme.amber;
      final label = c.syncing.value ? 'Syncing…' : problems > 0 ? '$problems rejected' : queued > 0 ? '$queued pending' : online ? 'Synced' : 'Offline';
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: ActionChip(
          avatar: Icon(online ? Icons.cloud_done : Icons.cloud_off, size: 18, color: color),
          label: Text(label, style: TextStyle(color: color, fontWeight: FontWeight.w600)),
          side: BorderSide(color: color),
          backgroundColor: RiderTheme.card,
          onPressed: () => Get.toNamed(AppRoutes.riderSync),
        ),
      );
    });
  }
}

class _Banner extends StatelessWidget {
  const _Banner({required this.icon, required this.color, required this.text});
  final IconData icon;
  final Color color;
  final String text;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12), border: Border.all(color: color.withValues(alpha: 0.6))),
        child: Row(children: [Icon(icon, color: color), const SizedBox(width: 10), Expanded(child: Text(text, style: const TextStyle(fontSize: 15, height: 1.3)))]),
      );
}

class _WindowBanner extends StatelessWidget {
  const _WindowBanner({required this.route, required this.controller});
  final Map<String, dynamic> route;
  final RiderController controller;
  @override
  Widget build(BuildContext context) {
    return Obx(() {
      controller.now.value; // tick
      final lockAt = DateTime.parse(route['lockoutAt'] as String);
      final left = lockAt.difference(controller.serverNow);
      if (route['lockedOut'] == true || left.isNegative) {
        return _Banner(icon: Icons.lock_clock, color: RiderTheme.red, text: 'Delivery window closed at ${route['lockoutLabel']} IST. Open stops were marked Not Delivered (missed delivery window).');
      }
      final h = left.inHours;
      final m = left.inMinutes % 60;
      return _Banner(icon: Icons.timer_outlined, color: left.inMinutes < 30 ? RiderTheme.amber : RiderTheme.green, text: 'Window closes at ${route['lockoutLabel']} IST · ${h > 0 ? '${h}h ' : ''}${m}m left');
    });
  }
}

class _Counts extends StatelessWidget {
  const _Counts({required this.counts});
  final Map<String, dynamic> counts;
  @override
  Widget build(BuildContext context) {
    Widget box(String label, Object v, Color c) => Expanded(
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 12),
            decoration: BoxDecoration(color: RiderTheme.card, borderRadius: BorderRadius.circular(12)),
            child: Column(children: [Text('$v', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: c)), Text(label, style: const TextStyle(color: RiderTheme.muted))]),
          ),
        );
    return Row(children: [
      box('Pending', counts['pending'] as Object, RiderTheme.blue),
      const SizedBox(width: 8),
      box('Delivered', counts['delivered'] as Object, RiderTheme.green),
      const SizedBox(width: 8),
      box('Not deliv.', counts['notDelivered'] as Object, RiderTheme.red),
    ]);
  }
}

class _LoadSummary extends StatelessWidget {
  const _LoadSummary({required this.items});
  final List<Map<String, dynamic>> items;
  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(color: RiderTheme.card, borderRadius: BorderRadius.circular(14), border: Border.all(color: RiderTheme.line)),
      child: ExpansionTile(
        initiallyExpanded: true,
        shape: const Border(),
        leading: const Icon(Icons.inventory_2_outlined, color: RiderTheme.amber),
        title: const Text('Load from hub', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 18)),
        subtitle: Text('${items.fold<int>(0, (s, i) => s + (i['totalQuantity'] as int))} units total', style: const TextStyle(color: RiderTheme.muted)),
        children: [
          for (final i in items)
            ListTile(
              title: Text('${i['productName']}', style: const TextStyle(fontSize: 17)),
              subtitle: Text('${i['unitLabel']}', style: const TextStyle(color: RiderTheme.muted)),
              trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                Text('× ${i['totalQuantity']}', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800)),
                Text('${i['remainingQuantity']} to deliver', style: const TextStyle(color: RiderTheme.muted, fontSize: 12)),
                if (((i['returnQuantity'] ?? 0) as int) > 0)
                  Text('${i['returnQuantity']} to return to hub', style: const TextStyle(color: RiderTheme.amber, fontSize: 12)),
              ]),
            ),
        ],
      ),
    );
  }
}

class _StopCard extends StatelessWidget {
  const _StopCard({required this.stop, required this.controller, required this.readOnly});
  final Map<String, dynamic> stop;
  final RiderController controller;
  final bool readOnly;

  @override
  Widget build(BuildContext context) {
    final pending = controller.pendingFor(stop['deliveryId'] as String);
    var status = stop['status'] as String;
    String? note;
    if (pending != null && pending['status'] == 'PENDING') {
      status = pending['action'] == 'DELIVERED' ? 'DELIVERED' : 'FAILED';
      note = 'Waiting to sync';
    } else if (pending != null) {
      note = 'Sync rejected: ${pending['message'] ?? pending['status']}';
    }
    final (color, label) = switch (status) {
      'DELIVERED' => (RiderTheme.green, 'Delivered'),
      'FAILED' => (RiderTheme.red, humanize(stop['failureReason'] as String? ?? pending?['reason'] as String?)),
      _ => (RiderTheme.blue, 'Pending'),
    };
    final done = status == 'DELIVERED' || status == 'FAILED';
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: done ? RiderTheme.line : color.withValues(alpha: 0.5))),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: () => Get.toNamed(AppRoutes.riderStop, arguments: {'stop': stop, 'readOnly': readOnly}),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            CircleAvatar(radius: 20, backgroundColor: done ? RiderTheme.line : color, child: Text('${stop['sequence'] ?? '-'}', style: TextStyle(fontWeight: FontWeight.w800, color: done ? RiderTheme.muted : RiderTheme.bg))),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${stop['customerName']}', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: done ? RiderTheme.muted : RiderTheme.text)),
                const SizedBox(height: 2),
                Text('${stop['address']}', style: const TextStyle(color: RiderTheme.muted, fontSize: 14), maxLines: 2, overflow: TextOverflow.ellipsis),
                const SizedBox(height: 6),
                Text((stop['items'] as List).map((i) => '${i['quantity']}× ${i['productName']}').join(' · '), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
                if (stop['deliveryInstructions'] != null) ...[
                  const SizedBox(height: 4),
                  Row(children: [const Icon(Icons.info_outline, size: 16, color: RiderTheme.amber), const SizedBox(width: 4), Expanded(child: Text('${stop['deliveryInstructions']}', style: const TextStyle(color: RiderTheme.amber)))]),
                ],
                if (note != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(note, style: TextStyle(color: pending?['status'] == 'PENDING' ? RiderTheme.amber : RiderTheme.red, fontSize: 13))),
              ]),
            ),
            const SizedBox(width: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(color: color.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(999)),
              child: Text(label, style: TextStyle(color: color, fontWeight: FontWeight.w700, fontSize: 12)),
            ),
          ]),
        ),
      ),
    );
  }
}
