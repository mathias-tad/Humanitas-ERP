import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../../sales/models/sales_models.dart' show money;
import '../models/invoicing_models.dart';
import '../providers/invoicing_providers.dart';

/// Invoices (Home -> Quick Actions -> Invoices): to-pay, drafts, all, receivable/overdue summary,
/// detail view with posting, e-invoice IRN status, payments, and credit notes.
class InvoicesScreen extends ConsumerStatefulWidget {
  const InvoicesScreen({super.key});

  @override
  ConsumerState<InvoicesScreen> createState() => _InvoicesScreenState();
}

class _InvoicesScreenState extends ConsumerState<InvoicesScreen> {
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

  ({String filter, String state, String search}) get _query => switch (_tab) {
        'to_pay' => (filter: 'to_pay', state: '', search: _term),
        'draft' => (filter: '', state: 'draft', search: _term),
        _ => (filter: '', state: '', search: _term),
      };

  Future<void> _open(String id) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => InvoiceDetailScreen(id: id)));
    if (!mounted) return;
    ref.invalidate(invoicePagesProvider);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('invoicing') || !auth.hasPermission('view_invoices')) {
      return Scaffold(appBar: AppBar(title: const Text('Invoices')), body: const Center(child: Text('Access denied')));
    }
    final pages = ref.watch(invoicePagesProvider(_query));
    final counts = pages.asData?.value.counts;

    return Scaffold(
      appBar: AppBar(title: const Text('Invoices')),
      body: Column(
        children: [
          if (counts != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: Row(
                children: [
                  _SummaryCard(label: 'Receivable', value: '${money(counts.receivable)} ETB'),
                  const SizedBox(width: 8),
                  _SummaryCard(
                    label: 'Overdue',
                    value: '${money(counts.overdueAmount)} ETB',
                    color: counts.overdueAmount > 0 ? AppColors.error : null,
                  ),
                ],
              ),
            ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'to_pay', label: Text('To pay')),
                ButtonSegment(value: 'draft', label: Text('Drafts')),
                ButtonSegment(value: 'all', label: Text('All')),
              ],
              selected: {_tab},
              onSelectionChanged: (s) => setState(() => _tab = s.first),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 4),
            child: TextField(
              controller: _search,
              textInputAction: TextInputAction.search,
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Number, customer or origin',
                isDense: true,
                border: OutlineInputBorder(),
              ),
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
              onRefresh: () => ref.read(invoicePagesProvider(_query).notifier).refresh(),
              child: pages.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(children: [
                  ProductsErrorView(error: e, onRetry: () => ref.invalidate(invoicePagesProvider(_query))),
                ]),
                data: (page) => page.items.isEmpty
                    ? ListView(children: [
                        Padding(
                          padding: const EdgeInsets.all(32),
                          child: Center(
                            child: Text(
                              switch (_tab) {
                                'to_pay' => 'No unpaid invoices.',
                                'draft' => 'No draft invoices.',
                                _ => 'No invoices yet.',
                              },
                              style: const TextStyle(color: AppColors.textSecondaryLight),
                            ),
                          ),
                        ),
                      ])
                    : ListView.separated(
                        padding: const EdgeInsets.only(bottom: 32),
                        itemCount: page.items.length + (page.hasMore ? 1 : 0),
                        separatorBuilder: (_, _) => const Divider(height: 1),
                        itemBuilder: (_, i) {
                          if (i == page.items.length) {
                            WidgetsBinding.instance.addPostFrameCallback((_) {
                              if (mounted) ref.read(invoicePagesProvider(_query).notifier).loadMore();
                            });
                            return Padding(
                              padding: const EdgeInsets.all(12),
                              child: Center(
                                child: Text(
                                  'Showing ${page.items.length} of ${page.total}',
                                  style: const TextStyle(color: AppColors.textSecondaryLight),
                                ),
                              ),
                            );
                          }
                          final inv = page.items[i];
                          return ListTile(
                            title: Row(
                              children: [
                                Flexible(
                                  child: Text(
                                    inv.displayName,
                                    style: const TextStyle(fontWeight: FontWeight.w600),
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ),
                                if (inv.hasIrn) ...[
                                  const SizedBox(width: 6),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: AppColors.success.withValues(alpha: 0.12),
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                    child: const Text(
                                      'E-Invoice',
                                      style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: AppColors.success),
                                    ),
                                  ),
                                ],
                              ],
                            ),
                            subtitle: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(inv.subtitle),
                                if (inv.isOverdue)
                                  Text(
                                    '${inv.daysOverdue}d overdue',
                                    style: const TextStyle(color: AppColors.error, fontSize: 12, fontWeight: FontWeight.w600),
                                  ),
                              ],
                            ),
                            trailing: _InvoiceTrailing(inv: inv),
                            onTap: () => _open(inv.id),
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

class _SummaryCard extends StatelessWidget {
  final String label;
  final String value;
  final Color? color;

  const _SummaryCard({required this.label, required this.value, this.color});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: const TextStyle(fontSize: 12, color: AppColors.textSecondaryLight)),
              const SizedBox(height: 2),
              Text(value, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: color)),
            ],
          ),
        ),
      ),
    );
  }
}

class _InvoiceTrailing extends StatelessWidget {
  final InvoiceRow inv;

  const _InvoiceTrailing({required this.inv});

  @override
  Widget build(BuildContext context) {
    final color = switch (inv.state) {
      'posted' => inv.paymentState == 'paid'
          ? AppColors.success
          : (inv.isOverdue ? AppColors.error : AppColors.primary),
      'cancel' => AppColors.error,
      _ => AppColors.textSecondaryLight,
    };
    final statusText = inv.state == 'posted' ? inv.paymentStateLabel : inv.stateLabel;
    return Column(
      mainAxisAlignment: MainAxisAlignment.center,
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        Text(statusText, style: TextStyle(color: color, fontSize: 12, fontWeight: FontWeight.w600)),
        if (inv.state == 'posted' && inv.amountResidual > 0 && inv.amountResidual < inv.amountTotal)
          Text(
            'Due ${money(inv.amountResidual)}',
            style: const TextStyle(fontSize: 11, color: AppColors.textSecondaryLight),
          ),
      ],
    );
  }
}

/// One invoice or credit note: header, e-invoice IRN/error, lines, totals, payments, credit notes.
class InvoiceDetailScreen extends ConsumerStatefulWidget {
  final String id;
  const InvoiceDetailScreen({super.key, required this.id});

  @override
  ConsumerState<InvoiceDetailScreen> createState() => _InvoiceDetailScreenState();
}

class _InvoiceDetailScreenState extends ConsumerState<InvoiceDetailScreen> {
  bool _busy = false;

  Future<void> _post() async {
    setState(() => _busy = true);
    try {
      await ref.read(invoicingRepositoryProvider).postInvoice(widget.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Invoice posted')));
      ref.invalidate(invoiceDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _registerPayment(InvoiceDetail d) async {
    final amountCtrl = TextEditingController(text: d.row.amountResidual.toStringAsFixed(2));
    final txCtrl = TextEditingController();
    final chequeCtrl = TextEditingController();
    final memoCtrl = TextEditingController();
    var mode = morPaymentModes.first;

    final result = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(16, 8, 16, MediaQuery.of(ctx).viewInsets.bottom + 16),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Text('Register payment', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                const SizedBox(height: 12),
                TextField(
                  controller: amountCtrl,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: InputDecoration(
                    labelText: 'Amount (${d.row.currency})',
                    border: const OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: mode,
                  decoration: const InputDecoration(
                    labelText: 'Payment mode',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                  items: [for (final m in morPaymentModes) DropdownMenuItem(value: m, child: Text(m))],
                  onChanged: (v) {
                    if (v != null) setModalState(() => mode = v);
                  },
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: txCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Transaction number (optional)',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                if (mode == 'CHEQUE' || mode == 'CPO') ...[
                  const SizedBox(height: 10),
                  TextField(
                    controller: chequeCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Cheque / CPO number (optional)',
                      border: OutlineInputBorder(),
                      isDense: true,
                    ),
                  ),
                ],
                const SizedBox(height: 10),
                TextField(
                  controller: memoCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Memo (optional)',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 14),
                FilledButton(
                  onPressed: () => Navigator.of(ctx).pop(true),
                  child: const Text('Confirm payment'),
                ),
              ],
            ),
          ),
        ),
      ),
    );

    final amount = double.tryParse(amountCtrl.text.trim()) ?? 0;
    final tx = txCtrl.text.trim();
    final cheque = chequeCtrl.text.trim();
    final memo = memoCtrl.text.trim();
    amountCtrl.dispose();
    txCtrl.dispose();
    chequeCtrl.dispose();
    memoCtrl.dispose();

    if (result != true || !mounted) return;
    if (amount <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter a positive payment amount'), backgroundColor: AppColors.error),
      );
      return;
    }

    setState(() => _busy = true);
    try {
      await ref.read(invoicingRepositoryProvider).registerPayment(
            widget.id,
            amount: amount,
            paymentMode: mode,
            transactionNumber: tx,
            chequeNumber: cheque,
            memo: memo,
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Payment registered')));
      ref.invalidate(invoiceDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final detail = ref.watch(invoiceDetailProvider(widget.id));

    return Scaffold(
      appBar: AppBar(title: Text(detail.asData?.value.row.displayName ?? 'Invoice')),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(invoiceDetailProvider(widget.id))),
        data: (d) {
          final canPost = d.canPost && auth.hasAnyPermission(const ['post_invoices', 'edit_invoices']);
          final canPay = d.canRegisterPayment && auth.hasAnyPermission(const ['register_payments', 'create_payments', 'edit_invoices']);
          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(invoiceDetailProvider(widget.id)),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 32),
              children: [
                Text(d.row.customerName, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                Text(
                  [d.documentLabel, d.stateLabel, d.paymentStateLabel, ?d.paymentTerm, ?d.row.origin].join(' · '),
                  style: const TextStyle(color: AppColors.textSecondaryLight),
                ),
                if (d.daysOverdue > 0 && d.row.state == 'posted' && d.row.paymentState != 'paid')
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      '${d.daysOverdue} days overdue',
                      style: const TextStyle(color: AppColors.error, fontWeight: FontWeight.w600),
                    ),
                  ),
                if (d.hasIrn)
                  Card(
                    margin: const EdgeInsets.only(top: 8),
                    child: ListTile(
                      leading: const Icon(Icons.verified_outlined, color: AppColors.success),
                      title: const Text('E-Invoice IRN'),
                      subtitle: Text(d.irn!),
                    ),
                  ),
                if (d.eimsErrorMessage != null)
                  Card(
                    margin: const EdgeInsets.only(top: 8),
                    color: AppColors.error.withValues(alpha: 0.08),
                    child: ListTile(
                      leading: const Icon(Icons.error_outline, color: AppColors.error),
                      title: const Text('E-Invoice error', style: TextStyle(color: AppColors.error, fontWeight: FontWeight.w600)),
                      subtitle: Text(d.eimsErrorMessage!, style: const TextStyle(color: AppColors.error)),
                    ),
                  ),
                const SizedBox(height: 8),
                for (final l in d.lines)
                  l.isProduct
                      ? Card(
                          child: ListTile(
                            title: Text(l.productName.isEmpty ? l.name : l.productName),
                            subtitle: Text(l.detail),
                            trailing: Text(money(l.total), style: const TextStyle(fontWeight: FontWeight.w600)),
                          ),
                        )
                      : Padding(
                          padding: const EdgeInsets.fromLTRB(4, 12, 4, 4),
                          child: Text(
                            l.name,
                            style: l.displayType == 'section'
                                ? const TextStyle(fontWeight: FontWeight.w700)
                                : const TextStyle(fontStyle: FontStyle.italic, color: AppColors.textSecondaryLight),
                          ),
                        ),
                const Divider(),
                _Total('Untaxed', money(d.row.amountUntaxed)),
                _Total('Taxes', money(d.row.amountTax)),
                _Total('Total', '${money(d.row.amountTotal)} ${d.row.currency}', strong: true),
                if (d.amountVatWithheld > 0) _Total('B2G VAT withheld', '-${money(d.amountVatWithheld)}'),
                if (d.amountIncomeWithholding > 0)
                  Text(
                    '3% income withholding: ${money(d.amountIncomeWithholding)} (display only)',
                    style: const TextStyle(fontSize: 12, color: AppColors.textSecondaryLight),
                  ),
                if (d.amountPaid > 0) _Total('Paid', money(d.amountPaid)),
                _Total('Amount due', '${money(d.amountDue)} ${d.row.currency}', strong: true),
                if (d.payments.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  const Text('Payments', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 4),
                  for (final p in d.payments)
                    Card(
                      child: ListTile(
                        title: Text('${p.name} · ${p.paymentMode}'),
                        subtitle: Text([
                          if (p.paymentDate != null) p.paymentDate!.toIso8601String().split('T').first,
                          if (p.rrn != null) 'RRN ${p.rrn}',
                        ].join(' · ')),
                        trailing: Text(money(p.amount), style: const TextStyle(fontWeight: FontWeight.w600)),
                      ),
                    ),
                ],
                if (d.creditNotes.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  const Text('Credit notes', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                  const SizedBox(height: 4),
                  for (final cn in d.creditNotes)
                    Card(
                      child: ListTile(
                        title: Text(cn.displayName),
                        subtitle: Text([cn.state, ?cn.reason].join(' · ')),
                        trailing: Text(money(cn.amountTotal), style: const TextStyle(fontWeight: FontWeight.w600)),
                        onTap: () => Navigator.of(context).push(
                          MaterialPageRoute(builder: (_) => InvoiceDetailScreen(id: cn.id)),
                        ),
                      ),
                    ),
                ],
                const SizedBox(height: 16),
                if (_busy) const LinearProgressIndicator(),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    if (canPost)
                      FilledButton.icon(
                        onPressed: _busy ? null : _post,
                        icon: const Icon(Icons.check),
                        label: const Text('Post'),
                      ),
                    if (canPay)
                      FilledButton.icon(
                        onPressed: _busy ? null : () => _registerPayment(d),
                        icon: const Icon(Icons.payments_outlined),
                        label: const Text('Register payment'),
                      ),
                  ],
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
