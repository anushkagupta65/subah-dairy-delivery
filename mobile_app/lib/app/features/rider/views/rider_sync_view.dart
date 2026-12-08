import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/utils/formatters.dart';
import '../controllers/rider_controller.dart';
import 'rider_theme.dart';

class RiderSyncView extends StatelessWidget {
  const RiderSyncView({super.key});

  @override
  Widget build(BuildContext context) {
    final c = Get.find<RiderController>();
    return Theme(
      data: RiderTheme.data,
      child: Scaffold(
        appBar: AppBar(title: const Text('Sync status'), actions: [TextButton(onPressed: c.clearSettled, child: const Text('Clear synced'))]),
        body: Obx(() {
          final items = c.pending.toList().reversed.toList();
          final shift = c.shift.value;
          return ListView(padding: const EdgeInsets.all(16), children: [
            ListTile(
              leading: Icon(c.online ? Icons.wifi : Icons.wifi_off, color: c.online ? RiderTheme.green : RiderTheme.amber),
              title: Text(c.online ? 'Online' : 'Offline'),
              subtitle: Text(c.lastSync.value == null ? 'Not synced yet this session' : 'Last sync ${c.lastSync.value!.toLocal().toString().substring(11, 16)}'),
            ),
            ListTile(
              leading: Icon(shift == null ? Icons.gpp_maybe_outlined : Icons.verified_user_outlined, color: shift == null ? RiderTheme.red : RiderTheme.green),
              title: Text(shift == null ? 'No shift authorization' : 'Shift authorized for ${prettyDate(shift['deliveryDate'] as String)}'),
              subtitle: Text(shift == null
                  ? 'Open your route once while online to enable offline deliveries.'
                  : 'Offline actions before ${timeIst(shift['windowEndsAt'] as String)} can sync until ${timeIst(shift['syncDeadline'] as String)}'),
            ),
            const SizedBox(height: 8),
            FilledButton.icon(
              onPressed: c.syncing.value ? null : () => c.syncNow(),
              icon: c.syncing.value ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.sync),
              label: Text(c.syncing.value ? 'Syncing…' : 'Sync now'),
            ),
            const SizedBox(height: 16),
            if (items.isEmpty) const Padding(padding: EdgeInsets.all(24), child: Text('No offline actions recorded.', textAlign: TextAlign.center)),
            ...items.map((a) {
              final s = a['status'] as String;
              final color = switch (s) { 'APPLIED' || 'DUPLICATE' => RiderTheme.green, 'PENDING' => RiderTheme.amber, _ => RiderTheme.red };
              return Card(
                child: ListTile(
                  leading: Icon(s == 'PENDING' ? Icons.schedule : s == 'APPLIED' || s == 'DUPLICATE' ? Icons.check_circle : Icons.error, color: color),
                  title: Text('${a['action'] == 'DELIVERED' ? 'Delivered' : 'Not delivered'}${a['reason'] != null ? ' · ${humanize(a['reason'] as String)}' : ''}'),
                  subtitle: Text('Recorded ${timeIst(a['device_recorded_at'] as String)} (device clock)\n${s == 'PENDING' ? 'Waiting for network' : '${humanize(s)}${a['message'] != null ? ': ${a['message']}' : ''}'}'),
                  isThreeLine: true,
                ),
              );
            }),
          ]);
        }),
      ),
    );
  }
}
