import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:get/get.dart';
import 'package:razorpay_flutter/razorpay_flutter.dart';

import '../../../core/services/api_client.dart';
import '../../../core/services/session_service.dart';
import '../../../core/theme/theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../core/widgets/widgets.dart';
import '../controllers/consumer_controllers.dart';

/// Wallet recharge via Razorpay Checkout (test mode). The app only opens
/// checkout with a server-created order; the wallet is credited by the
/// backend after it verifies the payment signature.
class RechargeView extends StatefulWidget {
  const RechargeView({super.key});
  @override
  State<RechargeView> createState() => _RechargeViewState();
}

class _RechargeViewState extends State<RechargeView> {
  final amountCtrl = TextEditingController(text: '2000');
  List<Map<String, dynamic>> offers = [];
  String? selectedCode = Get.arguments as String?;
  Map<String, dynamic>? preview;
  Map<String, dynamic>? config;
  bool busy = false;
  String? previewError;
  Razorpay? _razorpay;
  String? _orderId;

  int get amount => int.tryParse(amountCtrl.text) ?? 0;

  @override
  void initState() {
    super.initState();
    consumerRepo.paymentConfig().then((c) => setState(() => config = c)).catchError((_) {});
    _refresh();
    if (!kIsWeb && (defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS)) {
      _razorpay = Razorpay()
        ..on(Razorpay.EVENT_PAYMENT_SUCCESS, _onSuccess)
        ..on(Razorpay.EVENT_PAYMENT_ERROR, _onError)
        ..on(Razorpay.EVENT_EXTERNAL_WALLET, (_) {});
    }
  }

  @override
  void dispose() {
    _razorpay?.clear();
    amountCtrl.dispose();
    super.dispose();
  }

  Future<void> _refresh() async {
    final a = amount;
    try {
      final o = (await consumerRepo.offers(amount: a > 0 ? a : null)).cast<Map<String, dynamic>>().where((x) => x['appliesTo'] == 'RECHARGE').toList();
      if (selectedCode != null && !o.any((x) => x['code'] == selectedCode && x['eligible'] == true)) selectedCode = null;
      selectedCode ??= o.where((x) => x['eligible'] == true).map((x) => x['code'] as String).firstOrNull;
      Map<String, dynamic>? p;
      String? err;
      if (a >= 100) {
        try {
          p = await consumerRepo.rechargePreview(a, selectedCode);
        } catch (e) {
          err = ApiClient.toApiException(e).message;
        }
      }
      if (mounted) {
        setState(() {
          offers = o;
          preview = p;
          previewError = err;
        });
      }
    } catch (_) {}
  }

  Future<void> _pay() async {
    if (config?['enabled'] != true) {
      showError(ApiException('Online recharge is not configured on this server (Razorpay test keys missing).'));
      return;
    }
    if (_razorpay == null) {
      showError(ApiException('Razorpay checkout is available in the Android/iOS app.'));
      return;
    }
    setState(() => busy = true);
    try {
      final order = await consumerRepo.createOrder(amount, selectedCode);
      _orderId = order['orderId'] as String;
      final user = Get.find<SessionService>().user.value;
      _razorpay!.open({
        'key': order['keyId'],
        'order_id': order['orderId'],
        'amount': order['amountPaise'],
        'currency': 'INR',
        'name': 'Subah',
        'description': 'Wallet recharge',
        'prefill': {'contact': user?.phone ?? ''},
        'theme': {'color': '#2F9E5B'},
      });
    } catch (e) {
      showError(e);
      setState(() => busy = false);
    }
  }

  Future<void> _onSuccess(PaymentSuccessResponse r) async {
    try {
      final v = await consumerRepo.verifyPayment(r.orderId ?? _orderId!, r.paymentId!, r.signature!);
      refreshConsumerTabs();
      await Get.dialog<void>(AlertDialog(
        icon: const Icon(Icons.check_circle, color: AppColors.success, size: 48),
        title: const Text('Wallet recharged'),
        content: Text([
          '${inr(v['credited'] as num)} added after server verification.',
          if ((v['bonus'] as num) > 0) 'Offer bonus: +${inr(v['bonus'] as num)}',
          'New balance: ${inr(v['balance'] as num, paise: true)}',
        ].join('\n')),
        actions: [FilledButton(onPressed: Get.back, child: const Text('Done'))],
      ));
      Get.back();
    } catch (e) {
      showError(e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _onError(PaymentFailureResponse r) async {
    final cancelled = r.code == Razorpay.PAYMENT_CANCELLED;
    if (_orderId != null) {
      try {
        await consumerRepo.paymentFailed(_orderId!, r.message ?? (cancelled ? 'Cancelled by customer' : 'Payment failed'), cancelled: cancelled);
      } catch (_) {}
    }
    showError(ApiException(cancelled ? 'Payment cancelled. No money was added.' : 'Payment failed: ${r.message ?? 'unknown error'}'));
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: const Text('Recharge wallet')),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: AppButton(label: amount < 100 ? 'Minimum ₹100' : 'Pay ${inr(amount)}', isLoading: busy, onPressed: amount < 100 ? null : _pay),
        ),
      ),
      body: ListView(padding: const EdgeInsets.all(AppSpacing.lg), children: [
        if (config != null && config!['enabled'] != true) ...[
          NoticeBanner.warning('Online recharge is not configured on this server yet (Razorpay test keys missing). You can still browse offers.'),
          const SizedBox(height: AppSpacing.md),
        ],
        AppTextField(
          controller: amountCtrl,
          label: 'Amount (₹)',
          keyboardType: TextInputType.number,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(5)],
          onChanged: (_) => _refresh(),
        ),
        const SizedBox(height: AppSpacing.sm),
        Wrap(spacing: 8, children: [500, 1000, 2000, 5000].map((v) => ChoiceChip(
              label: Text(inr(v)),
              selected: amount == v,
              onSelected: (_) {
                amountCtrl.text = '$v';
                _refresh();
              },
            )).toList()),
        const SizedBox(height: AppSpacing.xl),
        const AppSectionHeader(title: 'Apply an offer'),
        if (offers.isEmpty) Text('No recharge offers right now.', style: t.bodyMedium),
        ...offers.map((o) {
          final eligible = o['eligible'] == true;
          return Card(
            child: ListTile(
              enabled: eligible,
              leading: Icon(selectedCode == o['code'] ? Icons.radio_button_checked : Icons.radio_button_unchecked, color: eligible ? AppColors.primary : AppColors.textMuted),
              onTap: eligible
                  ? () {
                      setState(() => selectedCode = o['code'] as String);
                      _refresh();
                    }
                  : null,
              title: Text(o['title'] as String),
              subtitle: Text(eligible ? 'You get +${inr(o['estimatedSavings'] as num)} · used ${o['usedCount']}/${o['perCustomerLimit']}' : (o['ineligibleReason'] as String? ?? 'Not eligible')),
            ),
          );
        }),
        if (selectedCode != null) TextButton(onPressed: () { setState(() => selectedCode = null); _refresh(); }, child: const Text('Recharge without an offer')),
        const SizedBox(height: AppSpacing.lg),
        if (preview != null)
          AppCard(
            color: AppColors.primaryLight,
            borderColor: AppColors.primaryLight,
            child: Column(children: [
              _row(t, 'You pay', inr(preview!['amount'] as num)),
              _row(t, 'Offer bonus ${preview!['offerCode'] ?? ''}', '+${inr(preview!['bonus'] as num)}'),
              const Divider(),
              _row(t, 'Wallet credit', inr(preview!['totalCredit'] as num), bold: true),
            ]),
          ),
        if (previewError != null) NoticeBanner.warning(previewError!),
        const SizedBox(height: AppSpacing.md),
        Text('Secured by Razorpay (test mode). Your wallet is credited only after the server verifies the payment.', style: t.bodySmall?.copyWith(color: AppColors.textMuted)),
      ]),
    );
  }

  Widget _row(TextTheme t, String a, String b, {bool bold = false}) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(children: [Text(a, style: bold ? t.titleMedium : t.bodyMedium), const Spacer(), Text(b, style: bold ? t.titleMedium : t.bodyMedium)]),
      );
}
