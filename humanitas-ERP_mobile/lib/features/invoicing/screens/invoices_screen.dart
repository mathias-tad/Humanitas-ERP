import 'dart:async';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:printing/printing.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../../core/providers/auth_provider.dart';
import '../../contacts/providers/contacts_providers.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/invoicing_models.dart';
import '../providers/invoicing_providers.dart';
import '../services/invoicing_pdf_builder.dart';
import '../widgets/print_paper_picker.dart';
import '../widgets/customer_requirements_card.dart';
import '../widgets/einvoicing_certificate_banner.dart';
import '../widgets/send_to_customer_sheet.dart';
import 'credit_debit_note_screens.dart';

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
  bool _sending = false;

  Future<void> _sendAllToMor() async {
    setState(() => _sending = true);
    try {
      final r = await ref.read(invoicingRepositoryProvider).sendWaitingToMor();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(r.text),
        backgroundColor: r.stoppedAt == null ? null : Theme.of(context).colorScheme.error,
      ));
      ref.invalidate(invoicePagesProvider);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  ({String filter, String state, String search, String paymentState, String documentType}) get _query => switch (_tab) {
        'to_pay' => (filter: 'to_pay', state: '', search: _term, paymentState: '', documentType: ''),
        'draft' => (filter: '', state: 'draft', search: _term, paymentState: '', documentType: ''),
        // Fully paid invoices; their payments are on Customer Payments.
        'paid' => (filter: '', state: 'posted', search: _term, paymentState: 'paid', documentType: 'INV'),
        _ => (filter: '', state: '', search: _term, paymentState: '', documentType: ''),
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
          if (auth.isModuleSubscribed('einvoicing') && auth.hasPermission('view_einvoicing')) const EinvoicingCertificateBanner(),
          if (counts != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: Row(
                children: [
                  _SummaryCard(label: 'Receivable', value: '${money(counts.receivable)} ETB'),
                  SizedBox(width: 8),
                  _SummaryCard(
                    label: 'Overdue',
                    value: '${money(counts.overdueAmount)} ETB',
                    color: counts.overdueAmount > 0 ? Theme.of(context).colorScheme.error : null,
                  ),
                ],
              ),
            ),
          if (counts != null && counts.waitingMor > 0 && auth.isModuleSubscribed('einvoicing') && auth.hasPermission('send_einvoices'))
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
              child: Card(
                child: ListTile(
                  leading: const Icon(Icons.outbox_outlined),
                  title: Text('${counts.waitingMor} posted but not sent to MoR'),
                  trailing: FilledButton(
                    key: const Key('invoices-send-all-mor'),
                    onPressed: _sending ? null : _sendAllToMor,
                    child: _sending ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Send all'),
                  ),
                ),
              ),
            ),
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'to_pay', label: Text('To pay')),
                ButtonSegment(value: 'draft', label: Text('Drafts')),
                ButtonSegment(value: 'paid', label: Text('Paid')),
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
                              style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
                            ),
                          ),
                        ),
                      ])
                    : ListView.separated(
                        padding: const EdgeInsets.only(bottom: 32),
                        itemCount: page.items.length + (page.hasMore ? 1 : 0),
                        separatorBuilder: (_, _) => Divider(height: 1),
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
                                  style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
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
                                      color: Colors.green.withValues(alpha: 0.12),
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                    child: const Text(
                                      'E-Invoice',
                                      style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: AppColors.success),
                                    ),
                                  ),
                                ] else if (inv.eimsStatus == 'ready') ...[
                                  SizedBox(width: 6),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.12),
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                    child: Text(
                                      'Waiting MoR',
                                      style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: Theme.of(context).colorScheme.primary),
                                    ),
                                  ),
                                ] else if (inv.eimsStatus == 'refused' || inv.eimsStatus == 'failed') ...[
                                  SizedBox(width: 6),
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                    decoration: BoxDecoration(
                                      color: Theme.of(context).colorScheme.error.withValues(alpha: 0.12),
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                    child: Text(
                                      'MoR refused',
                                      style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: Theme.of(context).colorScheme.error),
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
                                    style: TextStyle(color: Theme.of(context).colorScheme.error, fontSize: 12, fontWeight: FontWeight.w600),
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
              Text(label, style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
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
          : (inv.isOverdue ? Theme.of(context).colorScheme.error : Theme.of(context).colorScheme.primary),
      'cancel' => Theme.of(context).colorScheme.error,
      _ => Theme.of(context).colorScheme.onSurfaceVariant,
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
            style: TextStyle(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant),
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

  /// Opens a document made from this one (a draft credit or debit note) and refreshes this one after.
  Future<void> _openNote(InvoiceDetail note, String message) async {
    ref.invalidate(invoiceDetailProvider(widget.id));
    ref.invalidate(invoicePagesProvider);
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => InvoiceDetailScreen(id: note.row.id)));
    if (mounted) ref.invalidate(invoiceDetailProvider(widget.id));
  }

  Future<void> _creditNote(InvoiceDetail d) async {
    final note = await Navigator.of(context).push<InvoiceDetail>(MaterialPageRoute(builder: (_) => CreditNoteScreen(invoice: d)));
    if (note == null || !mounted) return;
    await _openNote(note, 'Draft credit note created: check it and post it');
  }

  Future<void> _debitNote(InvoiceDetail d) async {
    final choice = await showDialog<({String reason, bool copyLines})>(context: context, builder: (_) => DebitNoteDialog(invoice: d));
    if (choice == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final note = await ref.read(invoicingRepositoryProvider).debitNote(d.row.id, reason: choice.reason, copyLines: choice.copyLines);
      if (!mounted) return;
      setState(() => _busy = false);
      await _openNote(note, 'Draft debit note created: type the extra on each line, remove the rest, then post it');
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _editLines(InvoiceDetail d) async {
    final saved = await Navigator.of(context).push<InvoiceDetail>(MaterialPageRoute(builder: (_) => DraftLinesScreen(invoice: d)));
    if (saved == null || !mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Lines saved')));
    ref.invalidate(invoiceDetailProvider(widget.id));
  }

  Future<void> _verifyAtMor() async {
    setState(() => _busy = true);
    try {
      final r = await ref.read(invoicingRepositoryProvider).verifyAtMor(widget.id);
      if (!mounted) return;
      final cs = Theme.of(context).colorScheme;
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('What MoR holds'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  !r.registered ? 'MoR answered: ${r.message}' : (r.matches ? 'Registered with MoR and matching this document' : 'Registered, but MoR differs from this document'),
                  style: TextStyle(fontWeight: FontWeight.w600, color: r.matches ? AppColors.success : cs.error),
                ),
                if (r.registered) ...[
                  const SizedBox(height: 8),
                  if (r.documentNumber != null) Text('Document: ${r.documentType ?? ''} ${r.documentNumber}'),
                  if (r.documentDate != null) Text('Date at MoR: ${r.documentDate}'),
                  if (r.total != null) Text('Total: ${money(r.total!)}'),
                  if (r.tax != null) Text('VAT: ${money(r.tax!)}'),
                  for (final d in r.differences)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Text('${d.field}: here ${d.ours}, at MoR ${d.mor}', style: TextStyle(color: cs.error)),
                    ),
                ],
              ],
            ),
          ),
          actions: [TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close'))],
        ),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _post() async {
    setState(() => _busy = true);
    try {
      await ref.read(invoicingRepositoryProvider).postInvoice(widget.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Invoice posted')));
      ref.invalidate(invoiceDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _retryEinvoice() async {
    setState(() => _busy = true);
    try {
      await ref.read(invoicingRepositoryProvider).retryEinvoice(widget.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('E-invoice retry submitted')));
      ref.invalidate(invoiceDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sendEinvoice() async {
    setState(() => _busy = true);
    try {
      final res = await ref.read(invoicingRepositoryProvider).sendEinvoice(widget.id);
      if (!mounted) return;
      final msg = res.eimsStatus == 'registered'
          ? 'Registered with MoR'
          : (res.eimsStatus == 'refused' || res.eimsStatus == 'failed')
              ? (res.eimsErrorMessage ?? 'MoR refused the document')
              : 'Submitted to MoR';
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(msg),
        backgroundColor: (res.eimsStatus == 'refused' || res.eimsStatus == 'failed') ? Theme.of(context).colorScheme.error : null,
      ));
      ref.invalidate(invoiceDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sendPaymentEinvoice(String paymentId) async {
    setState(() => _busy = true);
    try {
      await ref.read(invoicingRepositoryProvider).sendPaymentEinvoice(paymentId);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Receipt sent to MoR')));
      ref.invalidate(invoiceDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _printInvoice() async {
    final paper = await pickPrintPaper(context);
    if (paper == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final printData = await ref.read(invoicingRepositoryProvider).getPrintData(widget.id);
      final bytes = paper == PrintPaper.a4 ? await buildInvoicePdfBytes(printData) : await buildInvoiceThermalPdfBytes(printData, paper: paper);
      if (!mounted) return;
      await Printing.layoutPdf(onLayout: (_) async => bytes, name: '${printData.invoice.row.displayName}.pdf');
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _printReceipt(String paymentId) async {
    final paper = await pickPrintPaper(context);
    if (paper == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final printData = await ref.read(invoicingRepositoryProvider).getPaymentPrintData(paymentId);
      final bytes = paper == PrintPaper.a4 ? await buildReceiptPdfBytes(printData) : await buildReceiptThermalPdfBytes(printData, paper: paper);
      if (!mounted) return;
      await Printing.layoutPdf(onLayout: (_) async => bytes, name: '${printData.payment.name}.pdf');
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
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
    var takeDiscount = false;
    final canDiscount = d.earlyDiscountAmount > 0;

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
                if (canDiscount) ...[
                  const SizedBox(height: 6),
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    value: takeDiscount,
                    title: Text('Early-payment discount ${d.earlyDiscountAmount.toStringAsFixed(2)} (${d.earlyDiscountPercent}%)'),
                    subtitle: Text('When the rest is paid by ${d.earlyDiscountUntil ?? ''}; booked as cash discount granted'),
                    onChanged: (v) => setModalState(() {
                      takeDiscount = v == true;
                      amountCtrl.text = (d.row.amountResidual - (takeDiscount ? d.earlyDiscountAmount : 0)).toStringAsFixed(2);
                    }),
                  ),
                ],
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
        SnackBar(content: Text('Enter a positive payment amount'), backgroundColor: Theme.of(context).colorScheme.error),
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
            discountAmount: takeDiscount ? d.earlyDiscountAmount : null,
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Payment registered')));
      ref.invalidate(invoiceDetailProvider(widget.id));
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
    final detail = ref.watch(invoiceDetailProvider(widget.id));

    return Scaffold(
      appBar: AppBar(
        title: Text(detail.asData?.value.row.displayName ?? 'Invoice'),
        actions: [
          if (detail.asData?.value != null)
            IconButton(
              tooltip: 'Print / Share PDF',
              icon: const Icon(Icons.print_outlined),
              onPressed: _busy ? null : _printInvoice,
            ),
          if (detail.asData?.value != null && detail.asData!.value.row.state != 'draft' && ref.watch(authProvider).hasPermission('send_invoices_to_customers'))
            IconButton(
              key: const Key('invoice-send-to-customer'),
              tooltip: 'Send to customer',
              icon: const Icon(Icons.share_outlined),
              onPressed: () => SendToCustomerSheet.open(context, kind: 'invoice', id: widget.id,
                  label: '${detail.asData!.value.documentLabel.toLowerCase()} ${detail.asData!.value.row.displayName}'),
            ),
        ],
      ),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(invoiceDetailProvider(widget.id))),
        data: (d) {
          final canPost = d.canPost && auth.hasAnyPermission(const ['post_invoices', 'edit_invoices']);
          final canPay = d.canRegisterPayment && auth.hasAnyPermission(const ['register_invoice_payments', 'register_payments', 'create_payments', 'edit_invoices']);
          // Credit and debit notes correct a posted invoice (same permission on the web).
          final canNote = d.row.state == 'posted' && d.row.documentType == 'INV' && auth.hasPermission('create_credit_notes');
          final canEditLines = d.row.state == 'draft' && auth.hasPermission('edit_invoices');
          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(invoiceDetailProvider(widget.id)),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(12, 12, 12, 32),
              children: [
                Text(d.row.customerName, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                Text(
                  [d.documentLabel, d.stateLabel, d.paymentStateLabel, ?d.paymentTerm, ?d.row.origin].join(' · '),
                  style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
                ),
                if (d.daysOverdue > 0 && d.row.state == 'posted' && d.row.paymentState != 'paid')
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: Text(
                      '${d.daysOverdue} days overdue',
                      style: TextStyle(color: Theme.of(context).colorScheme.error, fontWeight: FontWeight.w600),
                    ),
                  ),
                // A draft shows what its sales type still needs from the customer, to fill in before posting.
                if (d.row.state == 'draft' && d.customerId != null && d.transactionType != null && auth.hasPermission('view_contacts'))
                  _DraftCustomerCheck(customerId: d.customerId!, transactionType: d.transactionType!),
                if ((d.eimsStatus != null && d.eimsStatus != 'not_required') || d.hasIrn || d.eimsErrorMessage != null)
                  _EinvoiceCard(
                    detail: d,
                    canSend: auth.hasPermission('send_einvoices'),
                    canRetry: auth.hasPermission('retry_einvoices'),
                    busy: _busy,
                    onSend: _sendEinvoice,
                    onRetry: _retryEinvoice,
                    onVerify: d.hasIrn && auth.hasPermission('verify_einvoices') ? _verifyAtMor : null,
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
                                ? TextStyle(fontWeight: FontWeight.w700)
                                : TextStyle(fontStyle: FontStyle.italic, color: Theme.of(context).colorScheme.onSurfaceVariant),
                          ),
                        ),
                Divider(),
                _Total('Untaxed', money(d.row.amountUntaxed)),
                _Total('Taxes', money(d.row.amountTax)),
                _Total('Total', '${money(d.row.amountTotal)} ${d.row.currency}', strong: true),
                if (d.row.currency != 'ETB' && d.row.exchangeRate > 0)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(
                      '1 ${d.row.currency} = ${d.row.exchangeRate.toStringAsFixed(d.row.exchangeRate == d.row.exchangeRate.roundToDouble() ? 2 : 6)} ETB · ETB ${money(d.row.amountTotal * d.row.exchangeRate)}',
                      style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                    ),
                  ),
                if (d.amountVatWithheld > 0) _Total('B2G VAT withheld', '-${money(d.amountVatWithheld)}'),
                if (d.amountIncomeWithholding > 0)
                  Text(
                    '3% income withholding: ${money(d.amountIncomeWithholding)} (display only)',
                    style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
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
                        subtitle: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text([
                              if (p.paymentDate != null) p.paymentDate!.toIso8601String().split('T').first,
                              if (p.rrn != null) 'RRN ${p.rrn}',
                              if (p.eimsStatus == 'ready') 'Waiting for MoR',
                              if (p.eimsStatus == 'refused' || p.eimsStatus == 'failed')
                                'MoR refused${p.eimsErrorMessage != null ? ': ${p.eimsErrorMessage}' : ''}',
                            ].join(' · ')),
                            if (d.row.currency != 'ETB' && p.paymentExchangeRate != null && p.state != 'cancelled') ...[
                              Builder(builder: (_) {
                                final diff = (p.paymentExchangeRate! - d.row.exchangeRate) * p.amount;
                                final etb = money(p.paymentExchangeRate! * p.amount);
                                final parts = <String>['Rate ${p.paymentExchangeRate!.toStringAsFixed(2)} ETB/${d.row.currency} · ETB $etb'];
                                if (diff.abs() >= 0.01) parts.add('FX ${diff > 0 ? 'gain' : 'loss'} ETB ${money(diff.abs())}');
                                return Text(parts.join(' · '), style: TextStyle(fontSize: 11, color: diff > 0.01 ? Colors.green : diff < -0.01 ? Theme.of(context).colorScheme.error : Theme.of(context).colorScheme.onSurfaceVariant));
                              }),
                            ],
                          ],
                        ),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(money(p.amount), style: const TextStyle(fontWeight: FontWeight.w600)),
                            if (p.state == 'posted' && auth.hasPermission('send_invoices_to_customers'))
                              IconButton(
                                tooltip: 'Send receipt to the customer',
                                icon: const Icon(Icons.share_outlined),
                                onPressed: () => SendToCustomerSheet.open(context, kind: 'payment', id: p.id, label: 'receipt ${p.name}'),
                              ),
                            if (p.canSendEinvoice && d.hasIrn && auth.hasPermission('send_einvoices'))
                              IconButton(
                                tooltip: 'Send receipt to MoR',
                                icon: const Icon(Icons.send_outlined),
                                onPressed: _busy ? null : () => _sendPaymentEinvoice(p.id),
                              ),
                            IconButton(
                              tooltip: 'Print receipt',
                              icon: const Icon(Icons.print_outlined),
                              onPressed: _busy ? null : () => _printReceipt(p.id),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
                if (d.creditNotes.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  Text(
                    d.creditNotes.any((n) => n.isDebit)
                        ? (d.creditNotes.any((n) => !n.isDebit) ? 'Credit and debit notes' : 'Debit notes')
                        : 'Credit notes',
                    style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                  ),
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
                    if (canEditLines)
                      OutlinedButton.icon(
                        key: const Key('invoice-edit-lines'),
                        onPressed: _busy ? null : () => _editLines(d),
                        icon: const Icon(Icons.edit_note),
                        label: const Text('Edit lines'),
                      ),
                    if (canNote)
                      OutlinedButton.icon(
                        key: const Key('invoice-credit-note'),
                        onPressed: _busy ? null : () => _creditNote(d),
                        icon: const Icon(Icons.assignment_return_outlined),
                        label: const Text('Credit note'),
                      ),
                    if (canNote)
                      OutlinedButton.icon(
                        key: const Key('invoice-debit-note'),
                        onPressed: _busy ? null : () => _debitNote(d),
                        icon: const Icon(Icons.post_add),
                        label: const Text('Debit note'),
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

class _EinvoiceCard extends StatelessWidget {
  final InvoiceDetail detail;
  final bool canSend;
  final bool canRetry;
  final bool busy;
  final VoidCallback onSend;
  final VoidCallback onRetry;
  /// Ask MoR what it holds for the IRN (null hides the button).
  final VoidCallback? onVerify;

  const _EinvoiceCard({
    required this.detail,
    required this.canSend,
    required this.canRetry,
    required this.busy,
    required this.onSend,
    required this.onRetry,
    this.onVerify,
  });

  @override
  Widget build(BuildContext context) {
    final (statusLabel, color, icon) = switch (detail.eimsStatus) {
      'registered' => ('Registered with MoR', AppColors.success, Icons.verified_outlined),
      'ready' => ('Waiting for MoR', Theme.of(context).colorScheme.primary, Icons.schedule_send_outlined),
      'queued' => ('In WORM queue (MoR did not answer)', AppColors.warning, Icons.schedule),
      'pending' => ('Sending to MoR', AppColors.warning, Icons.schedule),
      'refused' || 'failed' => ('MoR refused', Theme.of(context).colorScheme.error, Icons.error_outline),
      'cancelled' => ('Cancelled at MoR', Theme.of(context).colorScheme.error, Icons.cancel_outlined),
      _ => (detail.hasIrn ? 'Registered with MoR' : 'E-Invoice', Theme.of(context).colorScheme.primary, Icons.receipt_long_outlined),
    };

    return Card(
      margin: const EdgeInsets.only(top: 8),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(icon, color: color, size: 20),
                const SizedBox(width: 8),
                Text(statusLabel, style: TextStyle(color: color, fontWeight: FontWeight.w700)),
              ],
            ),
            if (detail.hasIrn) ...[
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: SelectableText(
                      detail.irn!,
                      style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Copy IRN',
                    icon: const Icon(Icons.copy, size: 18),
                    onPressed: () {
                      Clipboard.setData(ClipboardData(text: detail.irn!));
                      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('IRN copied')));
                    },
                  ),
                ],
              ),
              if (onVerify != null)
                Align(
                  alignment: Alignment.centerLeft,
                  child: OutlinedButton.icon(
                    key: const Key('einvoice-verify'),
                    onPressed: busy ? null : onVerify,
                    icon: const Icon(Icons.fact_check_outlined, size: 18),
                    label: const Text('Verify with MoR'),
                  ),
                ),
            ],
            if (detail.morQrImage != null) ...[
              const SizedBox(height: 8),
              // MoR's own QR image (signedQR), shown as MoR drew it.
              Center(
                child: Image.memory(
                  detail.morQrImage!,
                  width: 120,
                  height: 120,
                  filterQuality: FilterQuality.none,
                  semanticLabel: 'MoR QR code',
                  errorBuilder: (_, __, ___) => detail.qrContent == null
                      ? const SizedBox.shrink()
                      : QrImageView(data: detail.qrContent!, version: QrVersions.auto, size: 120, backgroundColor: Colors.white),
                ),
              ),
            ] else if (detail.qrContent != null) ...[
              const SizedBox(height: 8),
              Center(
                child: QrImageView(
                  data: detail.qrContent!,
                  version: QrVersions.auto,
                  size: 120,
                  backgroundColor: Colors.white,
                ),
              ),
            ],
            if (detail.eimsErrorMessage != null) ...[
              SizedBox(height: 8),
              // A queued document waits for MoR (amber); a refused one shows MoR's code and detail (red).
              Text(detail.eimsErrorMessage!,
                  style: TextStyle(color: detail.eimsStatus == 'queued' ? AppColors.warning : Theme.of(context).colorScheme.error, fontSize: 13)),
            ],
            if (detail.canSendEinvoice && canSend) ...[
              const SizedBox(height: 8),
              FilledButton.icon(
                onPressed: busy ? null : onSend,
                icon: const Icon(Icons.send_outlined),
                label: const Text('Send to MoR'),
              ),
            ],
            if (detail.canRetryEinvoice && canRetry) ...[
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: busy ? null : onRetry,
                icon: const Icon(Icons.refresh),
                label: const Text('Retry'),
              ),
            ],
          ],
        ),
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

/// Under a draft invoice: the customer's missing TIN, region or city for its sales type, filled in here.
class _DraftCustomerCheck extends ConsumerWidget {
  final String customerId;
  final String transactionType;

  const _DraftCustomerCheck({required this.customerId, required this.transactionType});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = ref.watch(contactDetailProvider(customerId)).asData?.value;
    if (c == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: CustomerRequirementsCard(
        customer: c,
        transactionType: transactionType,
        onUpdated: (_) => ref.invalidate(contactDetailProvider(customerId)),
      ),
    );
  }
}
