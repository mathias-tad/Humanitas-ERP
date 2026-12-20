import 'dart:async';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:printing/printing.dart';

import '../../../core/modules/module_slots.dart';
import '../../../core/providers/auth_provider.dart';
import '../../contacts/models/contact_models.dart';
import '../../contacts/providers/contacts_providers.dart';
import '../../contacts/screens/new_customer_sheet.dart';
import '../../invoicing/models/invoicing_models.dart';
import '../../invoicing/providers/invoicing_providers.dart';
import '../../invoicing/screens/invoices_screen.dart';
import '../../invoicing/widgets/customer_requirements_card.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/sales_models.dart';
import '../providers/sales_providers.dart';
import '../services/sales_order_pdf_builder.dart';
import 'returns_screen.dart';

/// Sales (Home -> Quick Actions -> Sales): quotations and sales orders, search, open one, and
/// create a quotation at list prices. Prices and taxes are worked out by the server.
class SalesOrdersScreen extends ConsumerStatefulWidget {
  const SalesOrdersScreen({super.key});

  @override
  ConsumerState<SalesOrdersScreen> createState() => _SalesOrdersScreenState();
}

class _SalesOrdersScreenState extends ConsumerState<SalesOrdersScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _term = '';
  String _kind = 'quotations';

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  ({String kind, String search}) get _query => (kind: _kind, search: _term);

  Future<void> _open(String id) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => SalesOrderDetailScreen(id: id)));
    if (!mounted) return;
    ref.invalidate(salesOrderPagesProvider);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('sales') || !auth.hasPermission('view_sales_orders')) {
      return Scaffold(appBar: AppBar(title: const Text('Sales')), body: const Center(child: Text('Access denied')));
    }
    final pages = ref.watch(salesOrderPagesProvider(_query));
    return Scaffold(
      appBar: AppBar(title: const Text('Sales')),
      floatingActionButton: auth.hasPermission('create_sales_orders')
          ? FloatingActionButton.extended(
              tooltip: 'New quotation',
              icon: const Icon(Icons.add),
              label: const Text('New quotation'),
              onPressed: () async {
                final id = await Navigator.of(context).push<String>(MaterialPageRoute(builder: (_) => const NewQuotationScreen()));
                if (id == null || !mounted) return;
                await _open(id);
              },
            )
          : null,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'quotations', label: Text('Quotations')),
                ButtonSegment(value: 'orders', label: Text('Orders')),
              ],
              selected: {_kind},
              onSelectionChanged: (s) => setState(() => _kind = s.first),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 4),
            child: TextField(
              controller: _search,
              textInputAction: TextInputAction.search,
              decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Number, customer or reference', isDense: true, border: OutlineInputBorder()),
              onChanged: (v) {
                _debounce?.cancel();
                _debounce = Timer(const Duration(milliseconds: 300), () {
                  if (mounted) setState(() => _term = v.trim());
                });
              },
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () => ref.read(salesOrderPagesProvider(_query).notifier).refresh(),
              child: pages.when(
                loading: () => Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(children: [ProductsErrorView(error: e, onRetry: () => ref.invalidate(salesOrderPagesProvider(_query)))]),
                data: (page) => page.items.isEmpty
                    ? ListView(children: [
                        Padding(
                          padding: const EdgeInsets.all(32),
                          child: Center(
                            child: Text(_kind == 'orders' ? 'No sales orders yet.' : 'No quotations yet.',
                                style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant)),
                          ),
                        ),
                      ])
                    : ListView.separated(
                        padding: const EdgeInsets.only(bottom: 96),
                        itemCount: page.items.length + (page.hasMore ? 1 : 0),
                        separatorBuilder: (_, _) => Divider(height: 1),
                        itemBuilder: (_, i) {
                          if (i == page.items.length) {
                            // Fetch the next page once this row is on screen (never during the build).
                            WidgetsBinding.instance.addPostFrameCallback((_) {
                              if (mounted) ref.read(salesOrderPagesProvider(_query).notifier).loadMore();
                            });
                            return Padding(
                              padding: const EdgeInsets.all(12),
                              child: Center(child: Text('Showing ${page.items.length} of ${page.total}', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))),
                            );
                          }
                          final o = page.items[i];
                          return ListTile(
                            title: Text(o.name, style: const TextStyle(fontWeight: FontWeight.w600)),
                            subtitle: Text(o.subtitle),
                            trailing: _StateChip(state: o.state, delivery: o.deliveryStatus),
                            onTap: () => _open(o.id),
                          );
                        },
                      ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _StateChip extends StatelessWidget {
  final String state;
  final String? delivery;
  const _StateChip({required this.state, this.delivery});

  @override
  Widget build(BuildContext context) {
    final color = switch (state) {
      'sale' => AppColors.success,
      'cancel' => Theme.of(context).colorScheme.error,
      'sent' => Theme.of(context).colorScheme.primary,
      _ => Theme.of(context).colorScheme.onSurfaceVariant,
    };
    final showDelivery = (state == 'sale' || state == 'done') && deliveryLabels.containsKey(delivery);
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Text(orderStateLabels[state] ?? state, style: TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.w600)),
        if (showDelivery) Text(deliveryLabels[delivery]!, style: TextStyle(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
      ],
    );
  }
}

/// One quotation or order: lines, totals, and Confirm / Mark as sent / Cancel.
class SalesOrderDetailScreen extends ConsumerStatefulWidget {
  final String id;
  const SalesOrderDetailScreen({super.key, required this.id});

  @override
  ConsumerState<SalesOrderDetailScreen> createState() => _SalesOrderDetailScreenState();
}

class _SalesOrderDetailScreenState extends ConsumerState<SalesOrderDetailScreen> {
  bool _busy = false;

  Future<void> _act(String action, String done, {Map<String, dynamic>? body}) async {
    setState(() => _busy = true);
    try {
      await ref.read(salesRepositoryProvider).act(widget.id, action, body: body);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(done)));
      ref.invalidate(salesOrderDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _addOption(SalesOrderOption op) async {
    setState(() => _busy = true);
    try {
      await ref.read(salesRepositoryProvider).addOption(widget.id, op.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${op.name} added to the quotation')));
      ref.invalidate(salesOrderDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _cancel() async {
    final reason = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cancel this order?'),
        content: TextField(controller: reason, decoration: const InputDecoration(labelText: 'Reason (optional)')),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Keep it')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Cancel order')),
        ],
      ),
    );
    final text = reason.text.trim();
    reason.dispose();
    if (ok != true || !mounted) return;
    await _act('cancel', 'Cancelled', body: text.isEmpty ? null : {'reason': text});
  }

  Future<void> _createInvoice() async {
    setState(() => _busy = true);
    try {
      final inv = await ref.read(invoicingRepositoryProvider).createFromOrder(widget.id);
      if (!mounted) return;
      ref.invalidate(salesOrderInvoicesProvider(widget.id));
      ref.invalidate(salesOrderDetailProvider(widget.id));
      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => InvoiceDetailScreen(id: inv.row.id)));
      if (!mounted) return;
      ref.invalidate(salesOrderInvoicesProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _printOrder() async {
    setState(() => _busy = true);
    try {
      final printData = await ref.read(salesRepositoryProvider).getPrintData(widget.id);
      final bytes = await buildSalesOrderPdfBytes(printData);
      if (!mounted) return;
      await Printing.layoutPdf(onLayout: (_) async => bytes, name: '${printData.order.row.name}.pdf');
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final detail = ref.watch(salesOrderDetailProvider(widget.id));
    return Scaffold(
      appBar: AppBar(
        title: Text(detail.asData?.value.row.name ?? 'Order'),
        actions: [
          if (detail.hasValue)
            IconButton(
              icon: const Icon(Icons.print_outlined),
              tooltip: 'Print / Share PDF',
              onPressed: _busy ? null : _printOrder,
            ),
        ],
      ),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(salesOrderDetailProvider(widget.id))),
        data: (d) {
          final actions = d.actions(auth.hasPermission);
          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(salesOrderDetailProvider(widget.id)),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 32),
              children: [
                Text(d.row.customerName, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                Text([d.row.stateLabel, d.transactionType, ?d.priceListName, if (d.customerReference != null) 'Ref. ${d.customerReference}'].join(' · '),
                    style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant)),
                if (d.row.state == 'cancel' && d.cancelReason != null) Text('Cancelled: ${d.cancelReason}'),
                SizedBox(height: 8),
                // Progress: Quotation -> Sales order -> Picking -> Shipped -> Invoiced.
                Wrap(
                  spacing: 4,
                  runSpacing: 4,
                  children: [
                    for (final s in d.progress.steps)
                      Chip(
                        visualDensity: VisualDensity.compact,
                        label: Text(s, style: TextStyle(fontSize: 12, fontWeight: s == d.progress.current ? FontWeight.w700 : FontWeight.w400)),
                        backgroundColor: s == d.progress.current ? Theme.of(context).colorScheme.primaryContainer : null,
                        side: BorderSide(color: s == d.progress.current ? Theme.of(context).colorScheme.primary : Theme.of(context).colorScheme.outline),
                      ),
                  ],
                ),
                if (d.overdueText != null)
                  Card(
                    child: ListTile(
                      leading: Icon(Icons.warning_amber_rounded, color: d.overdue!.check == 'block' ? Theme.of(context).colorScheme.error : AppColors.warning),
                      title: const Text('Overdue invoices'),
                      subtitle: Text(d.overdueText!),
                    ),
                  ),
                if (d.row.totalsStale)
                  const Card(
                    child: ListTile(
                      leading: Icon(Icons.warning_amber_rounded, color: AppColors.warning),
                      title: Text('Totals pending'),
                      subtitle: Text('The tax calculator was not reachable. Pull down to try again.'),
                    ),
                  ),
                const SizedBox(height: 8),
                for (final l in d.lines)
                  l.isProduct
                      ? Card(
                          child: ListTile(
                            title: Text(l.productName.isEmpty ? l.name : l.productName),
                            subtitle: Text([l.detail, ?l.delivered, ?l.marginText].join('\n')),
                            trailing: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                for (final slot in moduleSlotEntries(
                                  'sales.order.line.stock',
                                  isModuleSubscribed: auth.isModuleSubscribed,
                                  hasPermission: auth.hasPermission,
                                  props: {
                                    'productId': l.productId,
                                    'productName': l.productName,
                                    'productType': l.productType,
                                    'quantity': l.quantity,
                                    'warehouseId': null,
                                    'counted': d.row.state == 'sale' || d.row.state == 'done',
                                  },
                                ))
                                  slot.builder(context, {
                                    'productId': l.productId,
                                    'productName': l.productName,
                                    'productType': l.productType,
                                    'quantity': l.quantity,
                                    'warehouseId': null,
                                    'counted': d.row.state == 'sale' || d.row.state == 'done',
                                  }),
                                Text(money(l.preTaxValue), style: const TextStyle(fontWeight: FontWeight.w600)),
                              ],
                            ),
                          ),
                        )
                      : Padding(
                          padding: const EdgeInsets.fromLTRB(4, 12, 4, 4),
                          child: Text(l.name,
                              style: l.displayType == 'section'
                                  ? TextStyle(fontWeight: FontWeight.w700)
                                  : TextStyle(fontStyle: FontStyle.italic, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                        ),
                const Divider(),
                _Total('Untaxed', money(d.untaxed)),
                _Total('Taxes', money(d.tax)),
                _Total('Total', '${money(d.row.amountTotal)} ${d.row.currency}', strong: true),
                if (d.vatWithheld > 0) _Total('VAT withheld (government buyer)', '-${money(d.vatWithheld)}'),
                if (d.margin != null)
                  _Total('Margin${d.margin!.percent == null ? '' : ' (${d.margin!.percent!.toStringAsFixed(1)}%)'}', money(d.margin!.margin)),
                if (d.options.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  const Text('Optional products', style: TextStyle(fontWeight: FontWeight.w600)),
                  Text('Offered on the quotation, outside the total until the customer takes one.',
                      style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                  for (final op in d.options)
                    Card(
                      child: ListTile(
                        title: Text(op.productName.isEmpty ? op.name : op.productName),
                        subtitle: Text('${op.detail} · ${money(op.amount)}'),
                        trailing: d.row.isQuotation && auth.hasPermission('edit_sales_orders')
                            ? TextButton(onPressed: _busy ? null : () => _addOption(op), child: const Text('Add to order'))
                            : null,
                      ),
                    ),
                ],
                if (d.incomeWithholding > 0)
                  Text('3% withholding the buyer may keep: ${money(d.incomeWithholding)} (not deducted)',
                      style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                const SizedBox(height: 16),
                if (_busy) const LinearProgressIndicator(),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    if (actions.contains('confirm'))
                      FilledButton.icon(onPressed: _busy ? null : () => _act('confirm', 'Confirmed as a sales order'), icon: const Icon(Icons.check), label: const Text('Confirm')),
                    if (actions.contains('send'))
                      OutlinedButton.icon(onPressed: _busy ? null : () => _act('send', 'Marked as sent'), icon: const Icon(Icons.send_outlined), label: const Text('Mark as sent')),
                    if (actions.contains('draft'))
                      OutlinedButton.icon(onPressed: _busy ? null : () => _act('draft', 'Back to quotation'), icon: const Icon(Icons.undo), label: const Text('Set to quotation')),
                    if (actions.contains('cancel'))
                      OutlinedButton.icon(onPressed: _busy ? null : _cancel, icon: const Icon(Icons.close), label: const Text('Cancel')),
                    if ((d.row.state == 'sale' || d.row.state == 'done') && auth.hasPermission('create_returns'))
                      OutlinedButton.icon(
                        onPressed: _busy
                            ? null
                            : () async {
                                final lines = d.lines
                                    .where((l) => l.isProduct && l.productId != null)
                                    .map((l) => {'sale_order_line_id': l.id, 'product_id': l.productId, 'quantity': l.quantity})
                                    .toList();
                                if (lines.isEmpty || (d.row.customerId ?? '').isEmpty) return;
                                setState(() => _busy = true);
                                try {
                                  final created = await ref.read(salesRepositoryProvider).createReturn(
                                        customerId: d.row.customerId!,
                                        saleOrderId: d.row.id,
                                        reason: 'damaged',
                                        lines: lines,
                                      );
                                  if (!context.mounted) return;
                                  Navigator.of(context).push(MaterialPageRoute(builder: (_) => ReturnDetailScreen(id: created.id)));
                                } catch (e) {
                                  if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
                                } finally {
                                  if (mounted) setState(() => _busy = false);
                                }
                              },
                        icon: const Icon(Icons.assignment_return_outlined),
                        label: const Text('Return'),
                      ),
                  ],
                ),
                if (d.row.isQuotation)
                  Padding(
                    padding: EdgeInsets.only(top: 12),
                    child: Text('Change lines, prices and terms in the web app (Sales -> Quotations).', style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                  ),
                if (auth.isModuleSubscribed('invoicing') && auth.hasPermission('view_invoices'))
                  _OrderInvoicesSection(
                    orderId: widget.id,
                    currency: d.row.currency,
                    canCreate: auth.hasPermission('create_invoices'),
                    busy: _busy,
                    onCreateInvoice: _createInvoice,
                    onOpenInvoice: (invoiceId) async {
                      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => InvoiceDetailScreen(id: invoiceId)));
                      if (!mounted) return;
                      ref.invalidate(salesOrderInvoicesProvider(widget.id));
                    },
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _Total extends StatelessWidget {
  final String label;
  final String value;
  final bool strong;
  const _Total(this.label, this.value, {this.strong = false});

  @override
  Widget build(BuildContext context) {
    final style = TextStyle(fontWeight: strong ? FontWeight.w700 : FontWeight.normal, fontSize: strong ? 16 : 14);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(children: [Expanded(child: Text(label, style: style)), Text(value, style: style)]),
    );
  }
}

class _OrderInvoicesSection extends ConsumerWidget {
  final String orderId;
  final String currency;
  final bool canCreate;
  final bool busy;
  final VoidCallback onCreateInvoice;
  final Future<void> Function(String invoiceId) onOpenInvoice;

  const _OrderInvoicesSection({
    required this.orderId,
    required this.currency,
    required this.canCreate,
    required this.busy,
    required this.onCreateInvoice,
    required this.onOpenInvoice,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asyncInv = ref.watch(salesOrderInvoicesProvider(orderId));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SizedBox(height: 16),
        const Divider(),
        const Text('Invoices', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
        SizedBox(height: 6),
        asyncInv.when(
          loading: () => Padding(padding: EdgeInsets.symmetric(vertical: 8), child: LinearProgressIndicator()),
          error: (e, _) => Text(e.toString(), style: TextStyle(color: Theme.of(context).colorScheme.error, fontSize: 12)),
          data: (SalesOrderInvoices s) => Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                s.invoiceStatusLabel.isEmpty ? s.invoiceStatus : s.invoiceStatusLabel,
                style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 4),
              _Total('Invoiced', '${money(s.amountInvoiced)} $currency'),
              _Total('Paid', '${money(s.amountPaid)} $currency'),
              _Total('Due', '${money(s.amountDue)} $currency'),
              for (final inv in s.invoices)
                Card(
                  child: ListTile(
                    title: Text(inv.displayName, style: const TextStyle(fontWeight: FontWeight.w600)),
                    subtitle: Text('${inv.stateLabel} · ${inv.paymentStateLabel}'),
                    trailing: Text(money(inv.amountTotal), style: const TextStyle(fontWeight: FontWeight.w600)),
                    onTap: () => onOpenInvoice(inv.id),
                  ),
                ),
              if (s.invoiceStatus == 'to_invoice' && canCreate)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: FilledButton.icon(
                    onPressed: busy ? null : onCreateInvoice,
                    icon: const Icon(Icons.receipt_long_outlined),
                    label: const Text('Create invoice'),
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

/// A new quotation on the phone: the customer and products with quantities; prices come from the price list.
class NewQuotationScreen extends ConsumerStatefulWidget {
  const NewQuotationScreen({super.key});

  @override
  ConsumerState<NewQuotationScreen> createState() => _NewQuotationScreenState();
}

class _NewQuotationScreenState extends ConsumerState<NewQuotationScreen> {
  Contact? _customer;
  String _transactionType = 'B2C';
  final List<DraftLine> _lines = [];
  final _reference = TextEditingController();
  String? _templateId;
  bool _saving = false;

  @override
  void dispose() {
    _reference.dispose();
    super.dispose();
  }

  Future<void> _pickCustomer() async {
    final c = await showModalBottomSheet<Contact>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const FractionallySizedBox(heightFactor: 0.85, child: _CustomerPicker()),
    );
    if (c != null && mounted) {
      setState(() {
        _customer = c;
        _transactionType = (c.tin ?? '').isNotEmpty ? 'B2B' : 'B2C';
      });
    }
  }

  Future<void> _addProduct() async {
    final p = await showModalBottomSheet<({String id, String name, String? sku, double price})>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const FractionallySizedBox(heightFactor: 0.85, child: _ProductPicker()),
    );
    if (p == null || !mounted) return;
    setState(() {
      final i = _lines.indexWhere((l) => l.productId == p.id);
      if (i >= 0) {
        _lines[i] = _lines[i].copyWith(quantity: _lines[i].quantity + 1);
      } else {
        _lines.add(DraftLine(productId: p.id, productName: p.name));
      }
    });
  }

  Future<void> _save() async {
    if (_customer == null || (_lines.isEmpty && _templateId == null)) return;
    setState(() => _saving = true);
    try {
      final o = await ref.read(salesRepositoryProvider).create(
          customerId: _customer!.id, lines: _lines, customerReference: _reference.text, transactionType: _transactionType, templateId: _templateId);
      if (!mounted) return;
      Navigator.of(context).pop(o.row.id);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('New quotation'),
        actions: [
          TextButton(onPressed: _saving || _customer == null || (_lines.isEmpty && _templateId == null) ? null : _save, child: const Text('Save')),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Card(
            child: ListTile(
              leading: const Icon(Icons.business_outlined),
              title: Text(_customer?.label ?? 'Choose the customer'),
              subtitle: _customer == null ? null : Text(_customer!.code),
              trailing: const Icon(Icons.chevron_right),
              onTap: _pickCustomer,
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: DropdownButtonFormField<String>(
              initialValue: _transactionType,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Sales type', border: OutlineInputBorder(), isDense: true),
              items: [for (final e in transactionTypes.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
              onChanged: (v) => setState(() => _transactionType = v ?? 'B2C'),
            ),
          ),
          // What the sales type needs from the customer, filled in without leaving the quotation.
          if (_customer != null)
            CustomerRequirementsCard(
              customer: _customer!,
              transactionType: _transactionType,
              onUpdated: (c) => setState(() => _customer = c),
            ),
          TextField(controller: _reference, maxLength: 100, decoration: const InputDecoration(labelText: 'Customer reference (their PO number)')),
          ...ref.watch(quotationTemplatesProvider).maybeWhen(
                data: (templates) => templates.isEmpty
                    ? const <Widget>[]
                    : [
                        DropdownButtonFormField<String?>(
                          initialValue: _templateId,
                          isExpanded: true,
                          decoration: const InputDecoration(labelText: 'Template', border: OutlineInputBorder(), isDense: true),
                          items: [
                            const DropdownMenuItem<String?>(value: null, child: Text('No template')),
                            for (final tpl in templates) DropdownMenuItem<String?>(value: tpl.id, child: Text('${tpl.name} (${tpl.summary})')),
                          ],
                          onChanged: (v) => setState(() => _templateId = v),
                        ),
                        if (_templateId != null)
                          Padding(
                            padding: EdgeInsets.only(top: 4),
                            child: Text('The template fills the lines and optional products; products you add here replace them.',
                                style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                          ),
                      ],
                orElse: () => const <Widget>[],
              ),
          const SizedBox(height: 8),
          for (final (i, l) in _lines.indexed)
            Card(
              child: ListTile(
                title: Text(l.productName),
                subtitle: const Text('Price from the price list'),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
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
                  ],
                ),
              ),
            ),
          OutlinedButton.icon(onPressed: _addProduct, icon: const Icon(Icons.add), label: const Text('Add a product')),
          if (_saving) const Padding(padding: EdgeInsets.only(top: 12), child: LinearProgressIndicator()),
        ],
      ),
    );
  }
}

/// Customers (Contacts with the Customer role); a contact picked here becomes a customer.
class _CustomerPicker extends ConsumerStatefulWidget {
  const _CustomerPicker();

  @override
  ConsumerState<_CustomerPicker> createState() => _CustomerPickerState();
}

class _CustomerPickerState extends ConsumerState<_CustomerPicker> {
  ContactQuery _query = const ContactQuery();
  Timer? _debounce;
  String _typed = '';

  Future<void> _create() async {
    final c = await showModalBottomSheet<Contact>(
      context: context,
      isScrollControlled: true,
      builder: (_) => FractionallySizedBox(heightFactor: 0.92, child: NewCustomerSheet(initialName: _typed.trim())),
    );
    if (c != null && mounted) Navigator.pop(context, c);
  }

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final list = ref.watch(contactPagesProvider(_query));
    final canCreate = ref.watch(authProvider).hasPermission('create_customers_while_selling');
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  autofocus: true,
                  decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Name, code, phone or email', border: OutlineInputBorder(), isDense: true),
                  onChanged: (text) {
                    _typed = text;
                    _debounce?.cancel();
                    _debounce = Timer(const Duration(milliseconds: 300), () {
                      if (mounted) setState(() => _query = _query.copyWith(q: text));
                    });
                  },
                ),
              ),
              if (canCreate) ...[
                const SizedBox(width: 8),
                FilledButton.tonalIcon(onPressed: _create, icon: const Icon(Icons.person_add_alt_1_outlined), label: const Text('Create')),
              ],
            ],
          ),
        ),
        Expanded(
          child: list.when(
            loading: () => Center(child: CircularProgressIndicator()),
            error: (e, _) => Center(child: Text(e.toString(), style: TextStyle(color: Theme.of(context).colorScheme.error))),
            data: (page) => page.items.isEmpty
                ? Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Text('No contact found'),
                        if (canCreate && _typed.trim().isNotEmpty)
                          TextButton.icon(onPressed: _create, icon: const Icon(Icons.add), label: Text('Create “${_typed.trim()}”')),
                      ],
                    ),
                  )
                : ListView.builder(
                    itemCount: page.items.length,
                    itemBuilder: (context, i) {
                      final c = page.items[i];
                      return ListTile(
                        leading: Icon(c.isCompany ? Icons.business_outlined : Icons.person_outline),
                        title: Text(c.label),
                        subtitle: Text(c.code),
                        onTap: () => Navigator.pop(context, c),
                      );
                    },
                  ),
          ),
        ),
      ],
    );
  }
}

/// Sellable products by name, SKU or barcode.
class _ProductPicker extends ConsumerStatefulWidget {
  const _ProductPicker();

  @override
  ConsumerState<_ProductPicker> createState() => _ProductPickerState();
}

class _ProductPickerState extends ConsumerState<_ProductPicker> {
  Timer? _debounce;
  Future<List<({String id, String name, String? sku, double price})>>? _results;

  @override
  void initState() {
    super.initState();
    _results = ref.read(salesRepositoryProvider).searchProducts('');
  }

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          child: TextField(
            autofocus: true,
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Product name, SKU or barcode', border: OutlineInputBorder(), isDense: true),
            onChanged: (text) {
              _debounce?.cancel();
              _debounce = Timer(const Duration(milliseconds: 300), () {
                if (mounted) setState(() => _results = ref.read(salesRepositoryProvider).searchProducts(text));
              });
            },
          ),
        ),
        Expanded(
          child: FutureBuilder(
            future: _results,
            builder: (context, snap) {
              if (snap.connectionState != ConnectionState.done) return Center(child: CircularProgressIndicator());
              if (snap.hasError) return Center(child: Text(snap.error.toString(), style: TextStyle(color: Theme.of(context).colorScheme.error)));
              final items = snap.data ?? const [];
              if (items.isEmpty) return const Center(child: Text('No product found'));
              return ListView.builder(
                itemCount: items.length,
                itemBuilder: (context, i) {
                  final p = items[i];
                  return ListTile(
                    title: Text(p.name),
                    subtitle: Text([?p.sku, money(p.price)].join(' · ')),
                    onTap: () => Navigator.pop(context, p),
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }
}
