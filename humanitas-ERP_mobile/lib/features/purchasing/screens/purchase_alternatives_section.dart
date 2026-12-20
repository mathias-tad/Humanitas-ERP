import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/printing/print_format.dart' show money;
import '../../../core/providers/auth_provider.dart';
import '../models/purchase_alternatives.dart';
import '../providers/purchasing_providers.dart';
import 'purchase_orders_screen.dart' show PurchaseOrderDetailScreen;

final _day = DateFormat.yMMMd();

/// Alternatives of a request for quotation on its detail screen: the other vendors asked, Create
/// alternative and Compare. [pickVendor] opens the vendor picker of the purchasing screens.
class PurchaseAlternativesSection extends ConsumerStatefulWidget {
  final String orderId;
  final String state;
  final String vendorId;
  final Future<({String id, String name})?> Function() pickVendor;
  final VoidCallback onChanged;
  const PurchaseAlternativesSection({super.key, required this.orderId, required this.state, required this.vendorId, required this.pickVendor, required this.onChanged});

  @override
  ConsumerState<PurchaseAlternativesSection> createState() => _PurchaseAlternativesSectionState();
}

class _PurchaseAlternativesSectionState extends ConsumerState<PurchaseAlternativesSection> {
  bool _busy = false;

  Future<void> _create() async {
    final v = await widget.pickVendor();
    if (v == null || !mounted) return;
    if (v.id == widget.vendorId) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text("Choose another vendor than this request's")));
      return;
    }
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    try {
      final name = await ref.read(purchasingRepositoryProvider).createAlternative(widget.orderId, v.id);
      messenger.showSnackBar(SnackBar(content: Text('Alternative $name asked from ${v.name}')));
      ref.invalidate(purchaseAlternativesProvider(widget.orderId));
      widget.onChanged();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e'), backgroundColor: errorColor));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final open = isOpenRequest(widget.state);
    final mayCreate = open && auth.hasPermission('create_purchase_orders');
    final alts = ref.watch(purchaseAlternativesProvider(widget.orderId));
    final others = (alts.valueOrNull ?? const <PurchaseAlternative>[]).where((a) => a.id != widget.orderId).toList();
    if (others.isEmpty && !mayCreate) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      SizedBox(height: 16),
      Text('Alternatives', style: Theme.of(context).textTheme.titleMedium),
      if (alts.isLoading) LinearProgressIndicator(),
      if (alts.hasError) Text('${alts.error}', style: TextStyle(color: Theme.of(context).colorScheme.error)),
      if (!alts.isLoading && others.isEmpty)
        const Padding(padding: EdgeInsets.symmetric(vertical: 6), child: Text('Ask other vendors for the same products, then compare their offers.')),
      for (final a in others)
        ListTile(
          dense: true,
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.compare_arrows),
          title: Text('${a.name} · ${a.vendorName}'),
          subtitle: Text(a.stateLabel),
          trailing: Text('${money(a.amountUntaxed)} ${a.currency}'),
          onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => PurchaseOrderDetailScreen(id: a.id))),
        ),
      Wrap(spacing: 8, children: [
        if (mayCreate)
          OutlinedButton.icon(onPressed: _busy ? null : _create, icon: const Icon(Icons.add), label: const Text('Create alternative')),
        if (others.isNotEmpty)
          OutlinedButton.icon(
            onPressed: () async {
              final chosen = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => PurchaseCompareScreen(orderId: widget.orderId)));
              if (chosen == true) {
                ref.invalidate(purchaseAlternativesProvider(widget.orderId));
                widget.onChanged();
              }
            },
            icon: const Icon(Icons.table_chart_outlined),
            label: const Text('Compare'),
          ),
      ]),
    ]);
  }
}

/// The offers side by side: one card per product with each vendor's price, best marked; then each
/// request's total with Choose.
class PurchaseCompareScreen extends ConsumerStatefulWidget {
  final String orderId;
  const PurchaseCompareScreen({super.key, required this.orderId});

  @override
  ConsumerState<PurchaseCompareScreen> createState() => _PurchaseCompareScreenState();
}

class _PurchaseCompareScreenState extends ConsumerState<PurchaseCompareScreen> {
  bool _busy = false;

  Future<void> _choose(CompareOffer o) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Choose ${o.vendorName}?'),
        content: Text('${o.name} is confirmed and the other open requests are cancelled.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Not now')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Choose')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    final nav = Navigator.of(context);
    try {
      final cancelled = await ref.read(purchasingRepositoryProvider).chooseAlternative(o.orderId);
      messenger.showSnackBar(SnackBar(content: Text('${o.name} chosen${cancelled.isEmpty ? '' : '; ${cancelled.join(', ')} cancelled'}')));
      nav.pop(true);
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e'), backgroundColor: errorColor));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final mayChoose = ref.watch(authProvider).hasPermission('confirm_purchase_orders');
    final data = ref.watch(purchaseComparisonProvider(widget.orderId));
    return Scaffold(
      appBar: AppBar(title: Text('Compare offers')),
      body: data.when(
        loading: () => Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('$e', style: TextStyle(color: Theme.of(context).colorScheme.error))),
        data: (c) => ListView(padding: const EdgeInsets.all(16), children: [
          for (final r in c.rows)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(r.name, style: Theme.of(context).textTheme.titleSmall),
                  for (final o in c.offers)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Row(children: [
                        Expanded(child: Text(o.vendorName, overflow: TextOverflow.ellipsis)),
                        if (r.cells[o.orderId] == null)
                          Text('Not offered', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))
                        else ...[
                          if (r.cells[o.orderId]!.best)
                            Padding(padding: EdgeInsets.only(right: 6), child: Icon(Icons.star, size: 16, color: Colors.green, semanticLabel: 'Best price')),
                          Text(money(r.cells[o.orderId]!.netUnitPrice),
                              style: TextStyle(fontWeight: r.cells[o.orderId]!.best ? FontWeight.bold : FontWeight.normal, color: r.cells[o.orderId]!.best ? Colors.green.shade700 : null)),
                          if (r.cells[o.orderId]!.datePlanned != null)
                            Text('  ${_day.format(r.cells[o.orderId]!.datePlanned!)}', style: Theme.of(context).textTheme.bodySmall),
                        ],
                      ]),
                    ),
                ]),
              ),
            ),
          const SizedBox(height: 8),
          for (final o in c.offers)
            Card(
              child: ListTile(
                title: Text('${o.vendorName} · ${o.name}'),
                subtitle: Text([
                  'Untaxed ${money(o.amountUntaxed)} ${o.currency}',
                  if (c.noteFor(o.orderId).isNotEmpty) c.noteFor(o.orderId),
                ].join('\n')),
                isThreeLine: c.noteFor(o.orderId).isNotEmpty,
                trailing: mayChoose && isOpenRequest(o.state)
                    ? FilledButton(onPressed: _busy ? null : () => _choose(o), child: const Text('Choose'))
                    : null,
              ),
            ),
          Padding(
            padding: EdgeInsets.only(top: 8),
            child: Text('Prices are per unit after discount, before tax.', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant)),
          ),
        ]),
      ),
    );
  }
}
