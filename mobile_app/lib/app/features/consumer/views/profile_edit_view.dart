import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/theme/theme.dart';
import '../../../core/widgets/widgets.dart';
import '../controllers/consumer_controllers.dart';

class ProfileEditView extends StatefulWidget {
  const ProfileEditView({super.key});
  @override
  State<ProfileEditView> createState() => _ProfileEditViewState();
}

class _ProfileEditViewState extends State<ProfileEditView> {
  final _form = GlobalKey<FormState>();
  final _c = <String, TextEditingController>{};
  List<String> _presets = const [];
  bool _saving = false;

  TextEditingController ctrl(String k) => _c.putIfAbsent(k, TextEditingController.new);

  @override
  void initState() {
    super.initState();
    final d = (Get.arguments as Map<String, dynamic>?) ?? {};
    final a = (d['address'] as Map<String, dynamic>?) ?? {};
    ctrl('fullName').text = d['fullName'] as String? ?? '';
    ctrl('email').text = d['email'] as String? ?? '';
    for (final k in ['line1', 'line2', 'landmark', 'city', 'state', 'pincode', 'deliveryInstructions']) {
      ctrl(k).text = a[k] as String? ?? (k == 'city' ? 'Bengaluru' : k == 'state' ? 'Karnataka' : '');
    }
    _presets = ((d['instructionPresets'] as List?) ?? const []).cast<String>();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    setState(() => _saving = true);
    String? opt(String k) => ctrl(k).text.trim().isEmpty ? null : ctrl(k).text.trim();
    try {
      await consumerRepo.saveProfile({
        'fullName': ctrl('fullName').text.trim(),
        'email': ctrl('email').text.trim(),
        'address': {
          'line1': ctrl('line1').text.trim(),
          if (opt('line2') != null) 'line2': opt('line2'),
          if (opt('landmark') != null) 'landmark': opt('landmark'),
          'city': ctrl('city').text.trim(),
          'state': ctrl('state').text.trim(),
          'pincode': ctrl('pincode').text.trim(),
          if (opt('deliveryInstructions') != null) 'deliveryInstructions': opt('deliveryInstructions'),
        },
      });
      showSuccess('Profile saved');
      Get.back(result: true);
    } catch (e) {
      showError(e);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  String? _req(String? v) => (v == null || v.trim().length < 2) ? 'Required' : null;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Profile & delivery instructions')),
      body: Form(
        key: _form,
        child: ListView(padding: const EdgeInsets.all(AppSpacing.lg), children: [
          AppTextField(controller: ctrl('fullName'), label: 'Full name', validator: _req),
          const SizedBox(height: AppSpacing.md),
          AppTextField(controller: ctrl('email'), label: 'Email (optional)', keyboardType: TextInputType.emailAddress),
          const SizedBox(height: AppSpacing.xl),
          Text('Delivery address', style: t.titleMedium),
          const SizedBox(height: AppSpacing.md),
          AppTextField(controller: ctrl('line1'), label: 'Flat / house, building', validator: (v) => (v == null || v.trim().length < 3) ? 'Required' : null),
          const SizedBox(height: AppSpacing.md),
          AppTextField(controller: ctrl('line2'), label: 'Street, area'),
          const SizedBox(height: AppSpacing.md),
          AppTextField(controller: ctrl('landmark'), label: 'Landmark'),
          const SizedBox(height: AppSpacing.md),
          Row(children: [
            Expanded(child: AppTextField(controller: ctrl('city'), label: 'City', validator: _req)),
            const SizedBox(width: AppSpacing.md),
            Expanded(child: AppTextField(controller: ctrl('pincode'), label: 'Pincode', keyboardType: TextInputType.number, validator: (v) => RegExp(r'^\d{6}$').hasMatch(v ?? '') ? null : '6 digits')),
          ]),
          const SizedBox(height: AppSpacing.md),
          AppTextField(controller: ctrl('state'), label: 'State', validator: _req),
          const SizedBox(height: AppSpacing.xl),
          Text('Delivery instructions', style: t.titleMedium),
          const SizedBox(height: AppSpacing.sm),
          Wrap(spacing: 8, runSpacing: 4, children: _presets.map((p) => ActionChip(
                label: Text(p),
                avatar: ctrl('deliveryInstructions').text == p ? const Icon(Icons.check, size: 16) : null,
                onPressed: () => setState(() => ctrl('deliveryInstructions').text = p),
              )).toList()),
          const SizedBox(height: AppSpacing.sm),
          AppTextField(controller: ctrl('deliveryInstructions'), label: 'Or write your own', maxLines: 2, maxLength: 500),
          const SizedBox(height: AppSpacing.sm),
          Text('Your rider sees these instructions on every delivery.', style: t.bodySmall?.copyWith(color: AppColors.textMuted)),
          const SizedBox(height: AppSpacing.xl),
          AppButton(label: 'Save', isLoading: _saving, onPressed: _save),
        ]),
      ),
    );
  }
}
