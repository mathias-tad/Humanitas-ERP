import 'dart:async';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/printing/print_format.dart' show money;
import '../../../core/providers/auth_provider.dart';
import '../models/vendor_bill_models.dart';
import '../providers/vendor_bills_providers.dart';

final _day = DateFormat.yMMMd();

Color billPaymentColor(BuildContext context, String paymentState, int overdue) {
  if (paymentState == 'paid') return AppColors.success;
  if (overdue > 0) return Theme.of(context).colorScheme.error;
  return paymentState == 'partial' ? AppColors.warning : Theme.of(context).colorScheme.onSurfaceVariant;
}

/// Vendor bills (Home -> Vendor Bills): to pay, overdue, drafts and all, with what is owed.
class VendorBillsScreen extends ConsumerStatefulWidget {
  const VendorBillsScreen({super.key});

  @override
  ConsumerState<VendorBillsScreen> createState() => _VendorBillsScreenState();
}

class _VendorBillsScreenState extends ConsumerState<VendorBillsScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _term = '';
  String _tab = 'to_pay';

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  Future<void> _open(String id) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => VendorBillDetailScreen(id: id)));
    if (mounted) ref.invalidate(vendorBillPagesProvider);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('invoicing') || !auth.hasPermission('view_vendor_bills')) {
      return Scaffold(appBar: AppBar(title: const Text('Vendor bills')), body: const Center(child: Text('Access denied')));
    }
    final pages = ref.watch(vendorBillPagesProvider((tab: _tab, search: _term)));
    final counts = pages.asData?.value.counts ?? const <String, dynamic>{};
    return Scaffold(
      appBar: AppBar(title: const Text('Vendor bills')),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: TextField(
            controller: _search,
            decoration: const InputDecoration(hintText: 'Number, vendor, bill reference or source', prefixIcon: Icon(Icons.search), isDense: true),
            onChanged: (t) {
              _debounce?.cancel();
              _debounce = Timer(const Duration(milliseconds: 300), () {
                if (mounted) setState(() => _term = t.trim());
              });
            },
          ),
        ),
        if (counts.isNotEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Row(children: [
              Expanded(child: Text('Payable ${money(counts['payable'])}', style: TextStyle(fontWeight: FontWeight.w600))),
              Text('Overdue ${money(counts['overdue_amount'])}', style: TextStyle(color: (num.tryParse('${counts['overdue_amount']}') ?? 0) > 0 ? Theme.of(context).colorScheme.error : null)),
            ]),
          ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            for (final t in const [('to_pay', 'To pay'), ('overdue', 'Overdue'), ('drafts', 'Drafts'), ('all', 'All')])
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: ChoiceChip(label: Text(t.$2), selected: _tab == t.$1, onSelected: (_) => setState(() => _tab = t.$1)),
              ),
          ]),
        ),
        Expanded(
          child: pages.when(
            loading: () => Center(child: CircularProgressIndicator()),
            error: (e, _) => Center(child: Text('$e', style: TextStyle(color: Theme.of(context).colorScheme.error))),
            data: (p) => p.rows.isEmpty
                ? const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('No bills here.', textAlign: TextAlign.center)))
                : RefreshIndicator(
                    onRefresh: () async => ref.invalidate(vendorBillPagesProvider),
                    child: ListView.separated(
                      itemCount: p.rows.length,
                      separatorBuilder: (_, _) => const Divider(height: 1),
                      itemBuilder: (context, i) {
                        final b = p.rows[i];
                        return ListTile(
                          title: Text('${b.title} · ${b.vendorName}', maxLines: 1, overflow: TextOverflow.ellipsis),
                          subtitle: Text([
                            if (b.vendorReference != null) 'Ref. ${b.vendorReference}',
                            if (b.dueDate != null) 'Due ${_day.format(b.dueDate!)}',
                            if (b.daysOverdue > 0) '${b.daysOverdue} days overdue',
                            if (b.matchState == 'exception') 'differences accepted',
                          ].join(' · ')),
                          trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                            Text(money(b.state == 'posted' ? b.amountResidual : b.amountTotal), style: TextStyle(fontWeight: FontWeight.w600)),
                            Text(b.state == 'posted' ? (billPaymentLabels[b.paymentState] ?? b.paymentState) : (billStateLabels[b.state] ?? b.state),
                                style: TextStyle(fontSize: 12, color: b.state == 'posted' ? billPaymentColor(context, b.paymentState, b.daysOverdue) : Theme.of(context).colorScheme.onSurfaceVariant)),
                          ]),
                          onTap: () => _open(b.id),
                        );
                      },
                    ),
                  ),
          ),
        ),
      ]),
    );
  }
}

/// One vendor bill: lines, totals, payments; Post (accepting differences from the purchase order),
/// Register payment, Reset to draft, Cancel; the bill reference and tax withheld of a draft.
class VendorBillDetailScreen extends ConsumerStatefulWidget {
  final String id;
  const VendorBillDetailScreen({super.key, required this.id});

  @override
  ConsumerState<VendorBillDetailScreen> createState() => _VendorBillDetailScreenState();
}

class _VendorBillDetailScreenState extends ConsumerState<VendorBillDetailScreen> {
  bool _busy = false;

  Future<void> _run(Future<void> Function() fn, String done) async {
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    try {
      await fn();
      messenger.showSnackBar(SnackBar(content: Text(done)));
      ref.invalidate(vendorBillProvider(widget.id));
    } catch (e) {
      final msg = '$e';
      if (msg.contains('differs from its purchase order') && mounted) {
        final ok = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('The bill differs from its order'),
            content: Text(msg),
            actions: [
              TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Fix the bill')),
              FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Post anyway')),
            ],
          ),
        );
        if (ok == true && mounted) {
          setState(() => _busy = false);
          return _run(() => ref.read(vendorBillsRepositoryProvider).act(widget.id, 'post', acceptDifferences: true), 'Posted with accepted differences');
        }
      } else {
        messenger.showSnackBar(SnackBar(content: Text(msg), backgroundColor: errorColor));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _editHeader(BillDetail d) async {
    final ref1 = TextEditingController(text: d.row.vendorReference ?? '');
    final wht = TextEditingController(text: d.amountWithholding == 0 ? '' : d.amountWithholding.toStringAsFixed(2));
    // 'none' = no withholding, 'manual' = set amount by hand, rate id = use that rate
    var rateChoice = d.withholdingRateId ?? (d.amountWithholding > 0 ? 'manual' : 'none');
    final rates = await ref.read(withholdingRatesProvider.future);

    if (!mounted) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: const Text('Bill details'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: ref1, maxLength: 100, decoration: const InputDecoration(labelText: "Bill reference (the vendor's invoice number)")),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              value: rates.any((r) => r.id == rateChoice) ? rateChoice : (['none', 'manual'].contains(rateChoice) ? rateChoice : 'none'),
              decoration: const InputDecoration(labelText: 'Withholding rate'),
              items: [
                const DropdownMenuItem(value: 'none', child: Text('None')),
                for (final r in rates) DropdownMenuItem(value: r.id, child: Text('${r.name} (${r.rate}%)')),
                const DropdownMenuItem(value: 'manual', child: Text('Set amount by hand')),
              ],
              onChanged: (v) => setLocal(() => rateChoice = v ?? 'none'),
            ),
            if (rateChoice == 'manual') ...[
              const SizedBox(height: 8),
              TextField(controller: wht, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Tax withheld')),
            ],
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Save')),
          ],
        ),
      ),
    );
    if (ok != true || !mounted) return;
    await _run(
      () {
        if (rateChoice == 'none') {
          return ref.read(vendorBillsRepositoryProvider).updateHeader(widget.id, vendorReference: ref1.text.trim(), clearRate: true);
        } else if (rateChoice == 'manual') {
          return ref.read(vendorBillsRepositoryProvider).updateHeader(widget.id, vendorReference: ref1.text.trim(), withholding: double.tryParse(wht.text.trim()) ?? 0);
        } else {
          return ref.read(vendorBillsRepositoryProvider).updateHeader(widget.id, vendorReference: ref1.text.trim(), withholdingRateId: rateChoice);
        }
      },
      'Saved',
    );
  }

  Future<void> _pay(BillDetail d) async {
    final amount = TextEditingController(text: d.row.amountResidual.toStringAsFixed(2));
    final reference = TextEditingController();
    var mode = billPaymentModes.first;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: Text('Pay ${d.row.title}'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: amount, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: 'Amount (${d.row.currency})')),
            DropdownButtonFormField<String>(
              initialValue: mode,
              decoration: const InputDecoration(labelText: 'Paid by'),
              items: [for (final m in billPaymentModes) DropdownMenuItem(value: m, child: Text(m == 'CASH' ? 'Cash' : m == 'CHEQUE' ? 'Cheque' : m))],
              onChanged: (v) => setLocal(() => mode = v ?? mode),
            ),
            TextField(controller: reference, decoration: const InputDecoration(labelText: 'Transfer or cheque number')),
          ]),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Register')),
          ],
        ),
      ),
    );
    if (ok != true || !mounted) return;
    final value = double.tryParse(amount.text.trim()) ?? 0;
    await _run(() async {
      final result = await ref.read(vendorBillsRepositoryProvider).registerPayment(widget.id, amount: value, mode: mode, reference: reference.text);
      if (result.warning != null && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(result.warning!), backgroundColor: Colors.orange, duration: const Duration(seconds: 5)));
      }
    }, 'Payment registered');
  }

  Future<void> _cancel() async {
    final reason = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cancel this bill?'),
        content: TextField(controller: reason, maxLength: 500, decoration: const InputDecoration(labelText: 'Reason (optional)')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep it')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Cancel the bill')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    await _run(() => ref.read(vendorBillsRepositoryProvider).act(widget.id, 'cancel', reason: reason.text), 'Cancelled');
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final detail = ref.watch(vendorBillProvider(widget.id));
    return Scaffold(
      appBar: AppBar(title: Text(detail.asData?.value.row.title ?? 'Vendor bill')),
      body: detail.when(
        loading: () => Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('$e', style: TextStyle(color: Theme.of(context).colorScheme.error))),
        data: (d) {
          final b = d.row;
          final actions = d.actions(auth.hasPermission);
          final canEdit = b.state == 'draft' && auth.hasPermission('edit_vendor_bills');
          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(vendorBillProvider(widget.id)),
            child: ListView(padding: const EdgeInsets.all(16), children: [
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Expanded(child: Text(b.vendorName, style: Theme.of(context).textTheme.titleMedium)),
                      Chip(label: Text(b.state == 'posted' ? (billPaymentLabels[b.paymentState] ?? '') : (billStateLabels[b.state] ?? b.state))),
                    ]),
                    Row(children: [
                      Expanded(child: Text(b.vendorReference == null ? 'No bill reference yet' : 'Bill reference ${b.vendorReference}',
                          style: TextStyle(color: b.vendorReference == null ? AppColors.warning : null))),
                      if (canEdit) IconButton(tooltip: 'Edit the bill reference and withholding rate', icon: const Icon(Icons.edit_outlined), onPressed: _busy ? null : () => _editHeader(d)),
                    ]),
                    if (b.billDate != null) Text('Bill date ${_day.format(b.billDate!)}'),
                    if (b.dueDate != null) Text('Due ${_day.format(b.dueDate!)}${b.daysOverdue > 0 ? ' (${b.daysOverdue} days overdue)' : ''}'),
                    if (b.origin != null) Text('From ${b.origin}'),
                    if (b.matchState == 'exception') const Text('Posted with differences from the order', style: TextStyle(color: AppColors.warning)),
                    if (d.matchNote != null) Text(d.matchNote!, style: TextStyle(fontSize: 12)),
                    if (b.state == 'cancel' && d.cancelReason != null) Text('Cancelled: ${d.cancelReason}', style: TextStyle(color: Theme.of(context).colorScheme.error)),
                  ]),
                ),
              ),
              if (actions.isNotEmpty)
                Wrap(spacing: 8, runSpacing: 8, children: [
                  if (actions.contains('post'))
                    FilledButton(onPressed: _busy ? null : () => _run(() => ref.read(vendorBillsRepositoryProvider).act(widget.id, 'post'), 'Posted'), child: const Text('Post')),
                  if (actions.contains('pay')) FilledButton(onPressed: _busy ? null : () => _pay(d), child: const Text('Register payment')),
                  if (actions.contains('draft'))
                    OutlinedButton(onPressed: _busy ? null : () => _run(() => ref.read(vendorBillsRepositoryProvider).act(widget.id, 'draft'), 'Back to draft'), child: const Text('Reset to draft')),
                  if (actions.contains('set-draft'))
                    OutlinedButton(onPressed: _busy ? null : () => _run(() => ref.read(vendorBillsRepositoryProvider).act(widget.id, 'set-draft'), 'Back to draft'), child: const Text('Back to draft')),
                  if (actions.contains('cancel')) OutlinedButton(onPressed: _busy ? null : _cancel, child: const Text('Cancel bill')),
                ]),
              SizedBox(height: 16),
              Text('Lines', style: Theme.of(context).textTheme.titleMedium),
              for (final l in d.lines)
                if (l.displayType != null)
                  Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(l.name, style: TextStyle(fontWeight: l.displayType == 'section' ? FontWeight.bold : FontWeight.normal)))
                else
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: Text(l.productName ?? l.name),
                    subtitle: Text([
                      '${l.quantity == l.quantity.roundToDouble() ? l.quantity.toStringAsFixed(0) : l.quantity} × ${money(l.unitPrice)}',
                      if (l.discountPercent > 0) '−${l.discountPercent}%',
                      billTaxLabels[l.taxCode] ?? (l.taxCode ?? ''),
                      if (l.fromOrder) 'from the order',
                    ].where((s) => s.isNotEmpty).join(' · ')),
                    trailing: Text(money(l.preTaxValue)),
                  ),
              const Divider(),
              _Total('Untaxed amount', money(d.amountUntaxed)),
              _Total('Tax', money(d.amountTax)),
              _Total('Total', '${money(b.amountTotal)} ${b.currency}', bold: true),
              if (b.currency != 'ETB' && b.exchangeRate > 0)
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Text(
                    '1 ${b.currency} = ${b.exchangeRate.toStringAsFixed(b.exchangeRate == b.exchangeRate.roundToDouble() ? 2 : 6)} ETB · ETB ${money(b.amountTotal * b.exchangeRate)}',
                    style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                  ),
                ),
              if (d.amountWithholding > 0) _Total(d.withholdingRate != null ? 'Tax withheld (${d.withholdingRate!.name})' : 'Tax withheld', '− ${money(d.amountWithholding)}'),
              _Total('To pay the vendor', money(d.amountDue)),
              if (b.state == 'posted') _Total('Still to pay', '${money(b.amountResidual)} ${b.currency}', bold: true),
              if (d.payments.isNotEmpty) ...[
                SizedBox(height: 16),
                Text('Payments', style: Theme.of(context).textTheme.titleMedium),
                for (final p in d.payments)
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: Text(p.name, style: TextStyle(decoration: p.state == 'cancel' ? TextDecoration.lineThrough : null)),
                    subtitle: Text([if (p.paymentDate != null) _day.format(p.paymentDate!), p.paymentMode, if (p.reference != null) p.reference!].join(' · ')),
                    trailing: Text(money(p.amount)),
                  ),
              ],
            ]),
          );
        },
      ),
    );
  }
}

class _Total extends StatelessWidget {
  final String label;
  final String value;
  final bool bold;
  const _Total(this.label, this.value, {this.bold = false});

  @override
  Widget build(BuildContext context) {
    final style = TextStyle(fontWeight: bold ? FontWeight.bold : FontWeight.normal);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(children: [Expanded(child: Text(label, style: style)), Text(value, style: style)]),
    );
  }
}
