import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:get/get.dart';
import 'package:image_picker/image_picker.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:uuid/uuid.dart';

import '../../../core/services/api_client.dart';
import '../../../core/utils/formatters.dart';
import '../controllers/rider_controller.dart';
import 'rider_theme.dart';

class RiderStopView extends StatefulWidget {
  const RiderStopView({super.key});
  @override
  State<RiderStopView> createState() => _RiderStopViewState();
}

class _RiderStopViewState extends State<RiderStopView> {
  final args = Get.arguments as Map<String, dynamic>;
  late final Map<String, dynamic> stop = args['stop'] as Map<String, dynamic>;
  late final bool readOnly = args['readOnly'] == true;
  final c = Get.find<RiderController>();
  String? photoB64;
  bool busy = false;
  String? status;

  Future<Position?> _gps() async {
    try {
      var perm = await Geolocator.checkPermission();
      if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
      if (perm == LocationPermission.denied || perm == LocationPermission.deniedForever) return null;
      return await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 8)));
    } catch (_) {
      try {
        return await Geolocator.getLastKnownPosition();
      } catch (_) {
        return null;
      }
    }
  }

  Future<void> _photo() async {
    final x = await ImagePicker().pickImage(source: ImageSource.camera, imageQuality: 45, maxWidth: 1024);
    if (x == null) return;
    final bytes = await x.readAsBytes();
    setState(() => photoB64 = base64Encode(bytes));
  }

  Future<void> _submit(String action, {String? reason}) async {
    setState(() {
      busy = true;
      status = 'Capturing location…';
    });
    try {
      final pos = await _gps();
      if (action == 'DELIVERED' && pos == null && photoB64 == null) {
        setState(() => status = null);
        throw ApiException('Location unavailable. Take a photo as proof of delivery.');
      }
      final proof = {
        'clientProofId': const Uuid().v4(),
        'capturedAt': DateTime.now().toUtc().toIso8601String(),
        if (pos != null) 'latitude': pos.latitude,
        if (pos != null) 'longitude': pos.longitude,
        if (photoB64 != null) 'photoBase64': photoB64,
        if (photoB64 != null) 'photoMime': 'image/jpeg',
      };
      setState(() => status = 'Saving…');
      final msg = await c.mark(stop: stop, action: action, reason: reason, proof: (pos != null || photoB64 != null) ? proof : {...proof, 'latitude': 0, 'longitude': 0});
      Get.back();
      Get.snackbar(action == 'DELIVERED' ? 'Delivered' : 'Not delivered', msg, snackPosition: SnackPosition.BOTTOM, backgroundColor: RiderTheme.card, colorText: RiderTheme.text);
    } catch (e) {
      final ex = ApiClient.toApiException(e);
      Get.snackbar(ex.code == 'LOCKOUT' ? 'Window closed' : 'Could not save', ex.message, snackPosition: SnackPosition.BOTTOM, backgroundColor: RiderTheme.red, colorText: Colors.white, duration: const Duration(seconds: 5));
    } finally {
      if (mounted) {
        setState(() {
          busy = false;
          status = null;
        });
      }
    }
  }

  Future<void> _notDelivered() async {
    final reason = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: RiderTheme.card,
      builder: (_) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const Text('Why not delivered?', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            for (final e in notDeliveredReasons.entries)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: OutlinedButton(onPressed: () => Navigator.pop(context, e.key), child: Text(e.value)),
              ),
          ]),
        ),
      ),
    );
    if (reason != null) await _submit('NOT_DELIVERED', reason: reason);
  }

  Future<void> _navigate() async {
    final lat = stop['latitude'];
    final lng = stop['longitude'];
    final dest = lat != null && lng != null ? '$lat,$lng' : Uri.encodeComponent('${stop['address']}');
    final uri = Uri.parse('https://www.google.com/maps/dir/?api=1&destination=$dest&travelmode=two-wheeler');
    if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
      await launchUrl(Uri.parse('geo:0,0?q=$dest'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final final_ = stop['status'] == 'DELIVERED' || stop['status'] == 'FAILED' || c.pendingFor(stop['deliveryId'] as String)?['status'] == 'PENDING';
    return Theme(
      data: RiderTheme.data,
      child: Scaffold(
        appBar: AppBar(title: Text('Stop ${stop['sequence'] ?? ''}')),
        body: ListView(padding: const EdgeInsets.all(16), children: [
          Text('${stop['customerName']}', style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w800)),
          const SizedBox(height: 6),
          Text('${stop['address']}', style: const TextStyle(fontSize: 17, color: RiderTheme.muted, height: 1.3)),
          if (stop['deliveryInstructions'] != null) ...[
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(color: RiderTheme.amber.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(12), border: Border.all(color: RiderTheme.amber)),
              child: Row(children: [
                const Icon(Icons.campaign_outlined, color: RiderTheme.amber, size: 28),
                const SizedBox(width: 10),
                Expanded(child: Text('${stop['deliveryInstructions']}', style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: RiderTheme.amber))),
              ]),
            ),
          ],
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(color: RiderTheme.card, borderRadius: BorderRadius.circular(12)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Hand over', style: TextStyle(color: RiderTheme.muted)),
              const SizedBox(height: 6),
              for (final i in (stop['items'] as List))
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 3),
                  child: Row(children: [
                    Text('${i['quantity']}×', style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w800, color: RiderTheme.green)),
                    const SizedBox(width: 10),
                    Expanded(child: Text('${i['productName']} · ${i['unitLabel']}', style: const TextStyle(fontSize: 18))),
                  ]),
                ),
            ]),
          ),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: OutlinedButton.icon(onPressed: _navigate, icon: const Icon(Icons.navigation_outlined), label: const Text('Navigate'))),
            const SizedBox(width: 10),
            Expanded(child: OutlinedButton.icon(onPressed: () => launchUrl(Uri.parse('tel:${stop['phone']}')), icon: const Icon(Icons.call_outlined), label: const Text('Call'))),
          ]),
          const SizedBox(height: 20),
          if (readOnly)
            const Text('Preview only — stops can be marked on the delivery morning.', style: TextStyle(color: RiderTheme.muted))
          else if (final_)
            Text(
              stop['status'] == 'DELIVERED'
                  ? 'Delivered at ${timeIst(stop['completedAt'] as String?)}'
                  : stop['status'] == 'FAILED'
                      ? 'Not delivered: ${humanize(stop['failureReason'] as String?)}'
                      : 'Saved offline — waiting to sync',
              style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
            )
          else ...[
            OutlinedButton.icon(
              onPressed: busy ? null : _photo,
              icon: Icon(photoB64 == null ? Icons.photo_camera_outlined : Icons.check_circle, color: photoB64 == null ? null : RiderTheme.green),
              label: Text(photoB64 == null ? 'Add photo proof (optional)' : 'Photo attached — retake'),
            ),
            const SizedBox(height: 8),
            const Text('GPS location and time are recorded automatically.', style: TextStyle(color: RiderTheme.muted)),
            const SizedBox(height: 16),
            if (status != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(status!, style: const TextStyle(color: RiderTheme.amber))),
            FilledButton.icon(
              style: FilledButton.styleFrom(backgroundColor: RiderTheme.green, foregroundColor: RiderTheme.bg, minimumSize: const Size.fromHeight(72)),
              onPressed: busy ? null : () => _submit('DELIVERED'),
              icon: const Icon(Icons.check_circle, size: 30),
              label: const Text('DELIVERED', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w900)),
            ),
            const SizedBox(height: 12),
            FilledButton.icon(
              style: FilledButton.styleFrom(backgroundColor: RiderTheme.red, foregroundColor: Colors.white),
              onPressed: busy ? null : _notDelivered,
              icon: const Icon(Icons.cancel),
              label: const Text('NOT DELIVERED'),
            ),
          ],
        ]),
      ),
    );
  }
}
