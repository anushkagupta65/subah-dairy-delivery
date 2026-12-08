import 'package:flutter/material.dart';

import '../../../core/widgets/widgets.dart';
import '../controllers/consumer_controllers.dart';
import 'wallet_view.dart';

class TransactionsView extends StatefulWidget {
  const TransactionsView({super.key});
  @override
  State<TransactionsView> createState() => _TransactionsViewState();
}

class _TransactionsViewState extends State<TransactionsView> {
  final _items = <Map<String, dynamic>>[];
  String? _cursor;
  bool _loading = false;
  bool _done = false;
  String? _error;
  String _filter = 'ALL';

  @override
  void initState() {
    super.initState();
    _more();
  }

  Future<void> _more() async {
    if (_loading || _done) return;
    setState(() => _loading = true);
    try {
      final r = await consumerRepo.transactions(cursor: _cursor);
      _items.addAll((r['items'] as List).cast<Map<String, dynamic>>());
      _cursor = r['nextCursor'] as String?;
      _done = _cursor == null;
      _error = null;
    } catch (e) {
      _error = e.toString();
    }
    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _items.where((t) => switch (_filter) {
          'CREDITS' => t['type'] == 'CREDIT',
          'DEBITS' => t['type'] == 'DEBIT',
          'OFFERS' => t['category'] == 'OFFER_CASHBACK' || t['category'] == 'REWARD_REDEMPTION',
          _ => true,
        });
    return Scaffold(
      appBar: AppBar(title: const Text('Transaction history')),
      body: Column(children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: Row(children: [
            for (final f in ['ALL', 'CREDITS', 'DEBITS', 'OFFERS'])
              Padding(padding: const EdgeInsets.only(right: 8), child: ChoiceChip(label: Text(f[0] + f.substring(1).toLowerCase()), selected: _filter == f, onSelected: (_) => setState(() => _filter = f))),
          ]),
        ),
        Expanded(
          child: NotificationListener<ScrollNotification>(
            onNotification: (n) {
              if (n.metrics.pixels > n.metrics.maxScrollExtent - 200) _more();
              return false;
            },
            child: ListView(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              children: [
                ...filtered.map((t) => TransactionTile(tx: t)),
                if (_loading) const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator())),
                if (_error != null) Padding(padding: const EdgeInsets.all(16), child: NoticeBanner.warning(_error!)),
                if (_done && _items.isEmpty) const Padding(padding: EdgeInsets.all(32), child: Center(child: Text('No transactions yet'))),
              ],
            ),
          ),
        ),
      ]),
    );
  }
}
