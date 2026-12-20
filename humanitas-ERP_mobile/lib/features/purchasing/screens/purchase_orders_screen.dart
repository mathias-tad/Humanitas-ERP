import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:printing/printing.dart';

import '../../../core/printing/print_format.dart' show money;
import '../../../core/providers/auth_provider.dart';
import '../models/purchase_models.dart';
import '../providers/purchasing_providers.dart';
import '../services/purchase_order_pdf_builder.dart';
import '../../purchase_invoicing/purchase_bills_section.dart';
import 'purchase_alternatives_section.dart';

final _dateFmt = DateFormat('d MMM y');

Color purchaseStateColor(String state) => switch (state) {
      'sent' => Colors.blue,
      'to_approve' => Colors.amber.shade800,
      'purchase' => Colors.green,
      'done' => Colors.deepPurple,
      'cancel' => Colors.red,
      _ => Colors.blueGrey,
    };

/// Purchasing (Home -> Quick Actions -> Purchasing): requests for quotation, orders waiting for
/// approval, purchase orders and what is still to arrive; open one to confirm, approve, cancel,
/// lock or print it, and create a request priced from the vendor price list.
class PurchaseOrdersScreen extends ConsumerStatefulWidget {
  const PurchaseOrdersScreen({super.key});

  @override
  ConsumerState<PurchaseOrdersScreen> createState() => _PurchaseOrdersScreenState();
}

class _PurchaseOrdersScreenState extends ConsumerState<PurchaseOrdersScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _term = '';
  String _kind = 'rfqs';

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  ({String kind, String search}) get _query => (kind: _kind, search: _term);

  Future<void> _open(String id) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => PurchaseOrderDetailScreen(id: id)));
    if (mounted) ref.invalidate(purchasePagesProvider);
  }

  Future<void> _create() async {
    final id = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => const NewPurchaseRequestScreen()));
    if (!mounted) return;
    ref.invalidate(purchasePagesProvider);
    if (id != null) await _open(id);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('purchasing') || !auth.hasPermission('view_purchase_orders')) {
      return Scaffold(appBar: AppBar(title: const Text('Purchasing')), body: const Center(child: Text('Access denied')));
    }
    final pages = ref.watch(purchasePagesProvider(_query));
    final counts = pages.asData?.value;
    return Scaffold(
      appBar: AppBar(title: const Text('Purchasing')),
      floatingActionButton: auth.hasPermission('create_purchase_orders')
          ? FloatingActionButton.extended(onPressed: _create, icon: const Icon(Icons.add), label: const Text('New request'), tooltip: 'New request for quotation')
          : null,
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: Row(children: [
              for (final k in const [('rfqs', 'Requests'), ('to_approve', 'To approve'), ('orders', 'Orders'), ('to_receive', 'To receive'), ('all', 'All')])
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ChoiceChip(
                    label: Text(_chipLabel(k.$1, k.$2, counts)),
                    selected: _kind == k.$1,
                    onSelected: (_) => setState(() => _kind = k.$1),
                  ),
                ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            child: TextField(
              controller: _search,
              decoration: const InputDecoration(hintText: 'Number, vendor, reference or source', prefixIcon: Icon(Icons.search), isDense: true),
              onChanged: (v) {
                _debounce?.cancel();
                _debounce = Timer(const Duration(milliseconds: 400), () {
                  if (mounted) setState(() => _term = v.trim());
                });
              },
            ),
          ),
          Expanded(
            child: pages.when(
              loading: () => Center(child: CircularProgressIndicator()),
              error: (e, _) => Center(child: Padding(padding: EdgeInsets.all(16), child: Text('$e', style: TextStyle(color: Theme.of(context).colorScheme.error)))),
              data: (data) {
                if (data.items.isEmpty) {
                  return Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text(
                        _term.isNotEmpty
                            ? 'Nothing matches this search.'
                            : switch (_kind) {
                                'to_approve' => 'Nothing waits for approval.',
                                'to_receive' => 'Nothing to receive.',
                                'orders' => 'No purchase orders yet.',
                                _ => 'No requests for quotation yet.',
                              },
                        textAlign: TextAlign.center,
                      ),
                    ),
                  );
                }
                return RefreshIndicator(
                  onRefresh: () => ref.read(purchasePagesProvider(_query).notifier).refresh(),
                  child: NotificationListener<ScrollNotification>(
                    onNotification: (n) {
                      if (n is ScrollEndNotification && n.metrics.extentAfter < 300 && data.hasMore) {
                        ref.read(purchasePagesProvider(_query).notifier).loadMore();
                      }
                      return false;
                    },
                    child: ListView.builder(
                      itemCount: data.items.length + (data.hasMore ? 1 : 0),
                      itemBuilder: (ctx, i) {
                        if (i >= data.items.length) {
                          return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()));
                        }
                        final o = data.items[i];
                        final date = isPurchaseConfirmed(o.state) ? (o.datePlanned ?? o.confirmedAt) : o.orderDate;
                        return ListTile(
                          title: Text(o.name),
                          subtitle: Text([o.vendorName, if (date != null) _dateFmt.format(date), if (o.receiptLabel.isNotEmpty && isPurchaseConfirmed(o.state)) o.receiptLabel].join(' · ')),
                          trailing: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Text('${money(o.amountTotal)} ${o.currency}', style: TextStyle(fontWeight: FontWeight.w600)),
                              Text(o.isLate() ? 'Late' : o.stateLabel,
                                  style: TextStyle(fontSize: 11, color: o.isLate() ? Theme.of(context).colorScheme.error : purchaseStateColor(o.state))),
                            ],
                          ),
                          onTap: () => _open(o.id),
                        );
                      },
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// "Requests (3)": the tab label with its count once the list has loaded.
String _chipLabel(String kind, String label, PurchasePage? counts) {
  if (counts == null) return label;
  final n = switch (kind) {
    'rfqs' => counts.rfqs,
    'to_approve' => counts.toApprove,
    'orders' => counts.orders,
    'to_receive' => counts.toReceive,
    _ => null,
  };
  return n == null ? label : '$label ($n)';
}

class PurchaseOrderDetailScreen extends ConsumerStatefulWidget {
  final String id;
  const PurchaseOrderDetailScreen({super.key, required this.id});

  @override
  ConsumerState<PurchaseOrderDetailScreen> createState() => _PurchaseOrderDetailScreenState();
}

class _PurchaseOrderDetailScreenState extends ConsumerState<PurchaseOrderDetailScreen> {
  bool _busy = false;

  Future<void> _act(String action) async {
    String? reason;
    if (action == 'cancel') {
      final ctrl = TextEditingController();
      final ok = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Cancel this order?'),
          content: TextField(controller: ctrl, maxLength: 500, decoration: const InputDecoration(labelText: 'Reason (optional)')),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep it')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Cancel the order')),
          ],
        ),
      );
      // Not disposed here: the dialog's text field may still be closing.
      reason = ctrl.text;
      if (ok != true || !mounted) return;
    }
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    try {
      final d = await ref.read(purchasingRepositoryProvider).act(widget.id, action, reason: reason);
      messenger.showSnackBar(SnackBar(content: Text(switch (action) {
        'confirm' || 'request_approval' => d.row.state == 'to_approve' ? '${d.row.name} waits for approval' : '${d.row.name} is now a purchase order',
        'approve' => '${d.row.name} approved',
        'send' => 'Marked as sent',
        'cancel' => 'Cancelled',
        'draft' => 'Back to request',
        'lock' => 'Locked',
        'unlock' => 'Unlocked',
        _ => 'Done',
      })));
      ref.invalidate(purchaseDetailProvider(widget.id));
      ref.invalidate(purchaseReceiptsProvider(widget.id));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e'), backgroundColor: errorColor));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<({String id, String name})?> _pickVendor() async {
    final v = await showModalBottomSheet<({String id, String name, String? vatNumber})>(
      context: context,
      isScrollControlled: true,
      builder: (_) => FractionallySizedBox(
        heightFactor: 0.85,
        child: _SearchPicker(
          hint: 'Another vendor: name, code or phone',
          empty: 'No vendor found. Mark a contact as a vendor to buy from them.',
          search: (q) => ref.read(purchasingRepositoryProvider).searchVendors(q),
          title: (v) => v.name,
          subtitle: (v) => v.vatNumber == null ? 'Not VAT-registered' : 'VAT ${v.vatNumber}',
        ),
      ),
    );
    return v == null ? null : (id: v.id, name: v.name);
  }

  Future<void> _print() async {
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    try {
      final data = await ref.read(purchasingRepositoryProvider).printData(widget.id);
      final bytes = await buildPurchaseOrderPdfBytes(data);
      await Printing.layoutPdf(onLayout: (_) async => bytes, name: '${data.order.row.name}.pdf');
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e'), backgroundColor: errorColor));
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final detail = ref.watch(purchaseDetailProvider(widget.id));
    return Scaffold(
      appBar: AppBar(
        title: Text(detail.asData?.value.row.name ?? 'Purchase order'),
        actions: [IconButton(tooltip: 'Print or share as PDF', icon: const Icon(Icons.print_outlined), onPressed: detail.hasValue ? _print : null)],
      ),
      body: detail.when(
        loading: () => Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('$e', style: TextStyle(color: Theme.of(context).colorScheme.error))),
        data: (d) {
          final o = d.row;
          final taxes = purchaseTaxTotals(d.lines);
          final showReceipts = isPurchaseConfirmed(o.state) && auth.isModuleSubscribed('inventory') && auth.hasPermission('view_transfers');
          return RefreshIndicator(
            onRefresh: () async {
              ref.invalidate(purchaseDetailProvider(widget.id));
              ref.invalidate(purchaseReceiptsProvider(widget.id));
            },
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(child: Text(o.vendorName, style: Theme.of(context).textTheme.titleMedium)),
                        Chip(label: Text(o.stateLabel), backgroundColor: purchaseStateColor(o.state).withValues(alpha: 0.15)),
                      ]),
                      if (d.vendorTin != null) Text('TIN ${d.vendorTin}${d.vendorVatNumber != null ? ' · VAT ${d.vendorVatNumber}' : ' · not VAT-registered'}'),
                      if (o.vendorReference != null) Text('Vendor ref. ${o.vendorReference}'),
                      if (o.datePlanned != null) Text('Expected ${_dateFmt.format(o.datePlanned!)}${o.isLate() ? ' (late)' : ''}'),
                      if (d.warehouseName != null) Text('Deliver to ${d.warehouseName}'),
                      if (o.buyerName != null) Text('Buyer ${o.buyerName}'),
                      if (o.origin != null) Text('Source ${o.origin}'),
                      if (isPurchaseConfirmed(o.state) && o.receiptLabel.isNotEmpty) Text(o.receiptLabel, style: TextStyle(fontWeight: FontWeight.w600)),
                      if (o.state == 'cancel' && d.cancelReason != null) Text('Cancelled: ${d.cancelReason}', style: TextStyle(color: Theme.of(context).colorScheme.error)),
                    ]),
                  ),
                ),
                if (d.needsApproval && isRfq(o.state))
                  Card(
                    color: Colors.amber.shade50,
                    child: const Padding(
                      padding: EdgeInsets.all(12),
                      child: Text('This amount is at or above the approval limit: a manager approves it before it becomes an order.'),
                    ),
                  ),
                if (d.actions.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    for (final a in d.actions)
                      a == 'cancel' || a == 'draft' || a == 'lock' || a == 'unlock' || a == 'send'
                          ? OutlinedButton(onPressed: _busy ? null : () => _act(a), child: Text(purchaseActionLabels[a] ?? a))
                          : FilledButton(onPressed: _busy ? null : () => _act(a), child: Text(purchaseActionLabels[a] ?? a)),
                  ]),
                ],
                SizedBox(height: 16),
                Text('Lines', style: Theme.of(context).textTheme.titleMedium),
                for (final l in d.lines)
                  if (!l.isProduct)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      child: Text(l.name, style: TextStyle(fontWeight: l.displayType == 'section' ? FontWeight.bold : FontWeight.normal, fontStyle: l.displayType == 'note' ? FontStyle.italic : FontStyle.normal)),
                    )
                  else
                    ListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text(l.productName ?? l.name),
                      subtitle: Text([
                        '${l.quantity == l.quantity.roundToDouble() ? l.quantity.toStringAsFixed(0) : l.quantity} × ${money(l.unitPrice)}',
                        if (l.discountPercent > 0) '−${l.discountPercent}%',
                        purchaseTaxLabels[l.taxCode] ?? (l.taxCode ?? ''),
                        if (isPurchaseConfirmed(o.state) && !l.isService) l.receivedText,
                      ].where((s) => s.isNotEmpty).join(' · ')),
                      trailing: Text(money(l.preTaxValue)),
                    ),
                const Divider(),
                _TotalRow('Untaxed amount', money(o.amountUntaxed)),
                for (final t in taxes) _TotalRow(purchaseTaxLabels[t.code] ?? t.code, money(t.amount)),
                _TotalRow('Total', '${money(o.amountTotal)} ${o.currency}', bold: true),
                PurchaseAlternativesSection(
                  orderId: widget.id,
                  state: o.state,
                  vendorId: o.vendorId,
                  pickVendor: _pickVendor,
                  onChanged: () => ref.invalidate(purchaseDetailProvider(widget.id)),
                ),
                if (isPurchaseConfirmed(o.state)) PurchaseBillsSection(orderId: widget.id),
                if (showReceipts) ...[
                  SizedBox(height: 16),
                  Text('Receipts', style: Theme.of(context).textTheme.titleMedium),
                  ref.watch(purchaseReceiptsProvider(widget.id)).when(
                        loading: () => LinearProgressIndicator(),
                        error: (e, _) => Text('$e', style: TextStyle(color: Theme.of(context).colorScheme.error)),
                        data: (rs) => rs.isEmpty
                            ? const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Text('No receipt yet.'))
                            : Column(children: [
                                for (final r in rs)
                                  ListTile(
                                    dense: true,
                                    contentPadding: EdgeInsets.zero,
                                    leading: const Icon(Icons.inventory_2_outlined),
                                    title: Text(r.name),
                                    subtitle: r.isBackorder ? const Text('Backorder') : null,
                                    trailing: Text(r.state),
                                  ),
                              ]),
                      ),
                ],
                if (d.notes != null) ...[
                  SizedBox(height: 12),
                  Text('Notes', style: Theme.of(context).textTheme.titleSmall),
                  Text(d.notes!),
                ],
              ],
            ),
          );
        },
      ),
    );
  }
}

class _TotalRow extends StatelessWidget {
  final String label;
  final String value;
  final bool bold;
  const _TotalRow(this.label, this.value, {this.bold = false});

  @override
  Widget build(BuildContext context) {
    final style = TextStyle(fontWeight: bold ? FontWeight.bold : FontWeight.normal, fontSize: bold ? 16 : 14);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(children: [Expanded(child: Text(label, style: style)), Text(value, style: style)]),
    );
  }
}

/// A new request for quotation: the vendor, then the products and quantities. The server prices
/// each line from the vendor price list (else the product's cost) and sets the tax and dates.
class NewPurchaseRequestScreen extends ConsumerStatefulWidget {
  const NewPurchaseRequestScreen({super.key});

  @override
  ConsumerState<NewPurchaseRequestScreen> createState() => _NewPurchaseRequestScreenState();
}

class _NewPurchaseRequestScreenState extends ConsumerState<NewPurchaseRequestScreen> {
  ({String id, String name, String? vatNumber})? _vendor;
  final List<DraftPurchaseLine> _lines = [];
  final _reference = TextEditingController();
  bool _saving = false;

  @override
  void dispose() {
    _reference.dispose();
    super.dispose();
  }

  Future<void> _pickVendor() async {
    final v = await showModalBottomSheet<({String id, String name, String? vatNumber})>(
      context: context,
      isScrollControlled: true,
      builder: (_) => FractionallySizedBox(
        heightFactor: 0.85,
        child: _SearchPicker(
          hint: 'Vendor name, code or phone',
          empty: 'No vendor found. Mark a contact as a vendor to buy from them.',
          search: (q) => ref.read(purchasingRepositoryProvider).searchVendors(q),
          title: (v) => v.name,
          subtitle: (v) => v.vatNumber == null ? 'Not VAT-registered' : 'VAT ${v.vatNumber}',
        ),
      ),
    );
    if (v != null && mounted) setState(() => _vendor = v);
  }

  Future<void> _addProduct() async {
    final p = await showModalBottomSheet<({String id, String name, String? sku})>(
      context: context,
      isScrollControlled: true,
      builder: (_) => FractionallySizedBox(
        heightFactor: 0.85,
        child: _SearchPicker(
          hint: 'Product name, SKU or barcode',
          empty: 'No product found',
          search: (q) => ref.read(purchasingRepositoryProvider).searchProducts(q),
          title: (p) => p.name,
          subtitle: (p) => p.sku ?? '',
        ),
      ),
    );
    if (p == null || !mounted) return;
    setState(() {
      final i = _lines.indexWhere((l) => l.productId == p.id);
      if (i >= 0) {
        _lines[i] = _lines[i].copyWith(quantity: _lines[i].quantity + 1);
      } else {
        _lines.add(DraftPurchaseLine(productId: p.id, productName: p.name));
      }
    });
  }

  Future<void> _save() async {
    if (_vendor == null || _lines.isEmpty) return;
    setState(() => _saving = true);
    try {
      final o = await ref.read(purchasingRepositoryProvider).create(vendorId: _vendor!.id, lines: _lines, vendorReference: _reference.text);
      if (mounted) Navigator.of(context).pop(o.row.id);
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e'), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('New request for quotation'),
        actions: [TextButton(onPressed: _saving || _vendor == null || _lines.isEmpty ? null : _save, child: const Text('Save'))],
      ),
      body: ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Card(
            child: ListTile(
              leading: const Icon(Icons.storefront_outlined),
              title: Text(_vendor?.name ?? 'Choose the vendor'),
              subtitle: _vendor == null ? null : Text(_vendor!.vatNumber == null ? 'Turnover tax' : 'VAT 15%'),
              trailing: const Icon(Icons.chevron_right),
              onTap: _pickVendor,
            ),
          ),
          TextField(controller: _reference, maxLength: 100, decoration: const InputDecoration(labelText: 'Vendor reference (their quotation number)')),
          for (final (i, l) in _lines.indexed)
            Card(
              child: ListTile(
                title: Text(l.productName),
                subtitle: const Text('Price from the vendor price list'),
                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                  IconButton(
                    tooltip: 'One less',
                    icon: const Icon(Icons.remove_circle_outline),
                    onPressed: () => setState(() {
                      if (l.quantity <= 1) {
                        _lines.removeAt(i);
                      } else {
                        _lines[i] = l.copyWith(quantity: l.quantity - 1);
                      }
                    }),
                  ),
                  Text(l.quantity == l.quantity.roundToDouble() ? l.quantity.toStringAsFixed(0) : l.quantity.toString()),
                  IconButton(
                    tooltip: 'One more',
                    icon: const Icon(Icons.add_circle_outline),
                    onPressed: () => setState(() => _lines[i] = l.copyWith(quantity: l.quantity + 1)),
                  ),
                ]),
              ),
            ),
          OutlinedButton.icon(onPressed: _addProduct, icon: const Icon(Icons.add), label: const Text('Add a product')),
          if (_saving) const Padding(padding: EdgeInsets.only(top: 12), child: LinearProgressIndicator()),
        ],
      ),
    );
  }
}

class _SearchPicker<T> extends StatefulWidget {
  final String hint;
  final String empty;
  final Future<List<T>> Function(String q) search;
  final String Function(T) title;
  final String Function(T) subtitle;
  const _SearchPicker({required this.hint, required this.empty, required this.search, required this.title, required this.subtitle});

  @override
  State<_SearchPicker<T>> createState() => _SearchPickerState<T>();
}

class _SearchPickerState<T> extends State<_SearchPicker<T>> {
  Timer? _debounce;
  late Future<List<T>> _results = widget.search('');

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
        child: TextField(
          autofocus: true,
          decoration: InputDecoration(prefixIcon: const Icon(Icons.search), hintText: widget.hint, border: const OutlineInputBorder(), isDense: true),
          onChanged: (text) {
            _debounce?.cancel();
            _debounce = Timer(const Duration(milliseconds: 300), () {
              if (mounted) setState(() => _results = widget.search(text));
            });
          },
        ),
      ),
      Expanded(
        child: FutureBuilder<List<T>>(
          future: _results,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return Center(child: CircularProgressIndicator());
            if (snap.hasError) return Center(child: Text('${snap.error}', style: TextStyle(color: Theme.of(context).colorScheme.error)));
            final items = snap.data ?? const [];
            if (items.isEmpty) return Center(child: Padding(padding: const EdgeInsets.all(16), child: Text(widget.empty, textAlign: TextAlign.center)));
            return ListView.builder(
              itemCount: items.length,
              itemBuilder: (context, i) {
                final it = items[i];
                final sub = widget.subtitle(it);
                return ListTile(title: Text(widget.title(it)), subtitle: sub.isEmpty ? null : Text(sub), onTap: () => Navigator.pop(context, it));
              },
            );
          },
        ),
      ),
    ]);
  }
}
