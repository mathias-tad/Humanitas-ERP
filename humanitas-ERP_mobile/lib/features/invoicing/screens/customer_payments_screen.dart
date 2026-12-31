import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:printing/printing.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/invoicing_models.dart';
import '../providers/invoicing_providers.dart';
import '../services/invoicing_pdf_builder.dart';
import '../widgets/print_paper_picker.dart';
import 'invoices_screen.dart' show InvoiceDetailScreen;

const _modeLabels = <String, String>{
  'CASH': 'Cash', 'CHEQUE': 'Cheque', 'CPO': 'CPO', 'Local Bank Transfer': 'Bank transfer', 'Telebirr': 'Telebirr',
  'M-Pesa': 'M-Pesa', 'Store Credit': 'Store credit', 'SWIFT': 'SWIFT', 'Wire Transfer': 'Wire transfer',
  'Letter of Credit': 'Letter of credit', 'Card': 'Card',
};

/// Customer payments (/invoicing/payments): every receipt with its invoice and customer, what was
/// received, search, and per receipt open the invoice, print, send to MoR and cancel.
class CustomerPaymentsScreen extends ConsumerStatefulWidget {
  const CustomerPaymentsScreen({super.key});

  @override
  ConsumerState<CustomerPaymentsScreen> createState() => _CustomerPaymentsScreenState();
}

class _CustomerPaymentsScreenState extends ConsumerState<CustomerPaymentsScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _term = '';
  String _tab = 'posted';
  bool _busy = false;

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  ({String tab, String search}) get _query => (tab: _tab, search: _term);

  void _refresh() => ref.invalidate(customerPaymentPagesProvider);

  void _snack(String text, {bool error = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(
      content: Text(text),
      backgroundColor: error ? Theme.of(context).colorScheme.error : null,
    ));
  }

  Future<void> _run(Future<void> Function() action, String done) async {
    setState(() => _busy = true);
    try {
      await action();
      _snack(done);
      _refresh();
    } catch (e) {
      _snack(e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openInvoice(CustomerPayment p) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => InvoiceDetailScreen(id: p.invoiceId)));
    if (mounted) _refresh();
  }

  Future<void> _print(CustomerPayment p) async {
    final paper = await pickPrintPaper(context);
    if (paper == null || !mounted) return;
    setState(() => _busy = true);
    try {
      final data = await ref.read(invoicingRepositoryProvider).getPaymentPrintData(p.id);
      final bytes = paper == PrintPaper.a4 ? await buildReceiptPdfBytes(data) : await buildReceiptThermalPdfBytes(data, paper: paper);
      if (!mounted) return;
      await Printing.layoutPdf(onLayout: (_) async => bytes, name: '${p.name}.pdf');
    } catch (e) {
      _snack(e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _cancel(CustomerPayment p) async {
    // The dialog owns its text box, so it lives until the dialog has finished closing.
    final reason = await showDialog<String>(context: context, builder: (_) => _CancelPaymentDialog(payment: p));
    if (reason == null) return;
    await _run(
      () => ref.read(invoicingRepositoryProvider).cancelPayment(p.id, reason: reason.isEmpty ? null : reason),
      'Payment cancelled',
    );
  }

  Future<void> _actions(CustomerPayment p, {required bool canSend, required bool canCancel}) async {
    final choice = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(leading: const Icon(Icons.receipt_long_outlined), title: Text('Open ${p.invoiceName ?? 'the invoice'}'), onTap: () => Navigator.pop(ctx, 'open')),
            ListTile(leading: const Icon(Icons.print_outlined), title: const Text('Print the receipt'), onTap: () => Navigator.pop(ctx, 'print')),
            if (canSend && p.sendable)
              ListTile(leading: const Icon(Icons.send_outlined), title: const Text('Send the receipt to MoR'), onTap: () => Navigator.pop(ctx, 'send')),
            if (canCancel && p.cancellable)
              ListTile(
                leading: Icon(Icons.block, color: Theme.of(ctx).colorScheme.error),
                title: Text('Cancel the payment', style: TextStyle(color: Theme.of(ctx).colorScheme.error)),
                onTap: () => Navigator.pop(ctx, 'cancel'),
              ),
          ],
        ),
      ),
    );
    switch (choice) {
      case 'open':
        await _openInvoice(p);
      case 'print':
        await _print(p);
      case 'send':
        await _run(() => ref.read(invoicingRepositoryProvider).sendPaymentEinvoice(p.id), 'Receipt ${p.name} sent to MoR');
      case 'cancel':
        await _cancel(p);
    }
  }

  String _morText(CustomerPayment p) => switch (p.eimsStatus) {
        'registered' => 'Registered with MoR',
        'ready' => 'Waiting for MoR',
        'pending' => 'Sending to MoR',
        'queued' => 'In WORM queue',
        'refused' || 'failed' => 'MoR refused',
        _ => '',
      };

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('invoicing') || !auth.hasPermission('view_invoices')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Customer Payments')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final cs = Theme.of(context).colorScheme;
    final pages = ref.watch(customerPaymentPagesProvider(_query));
    final first = pages.asData?.value;
    final morOn = first?.einvoicingSubscribed ?? false;
    final canSend = morOn && auth.hasPermission('send_einvoices');
    final canCancel = auth.hasPermission('cancel_invoice_payments');

    return Scaffold(
      appBar: AppBar(
        title: const Text('Customer Payments'),
        bottom: _busy ? const PreferredSize(preferredSize: Size.fromHeight(2), child: LinearProgressIndicator(minHeight: 2)) : null,
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: TextField(
              controller: _search,
              onChanged: (v) {
                _debounce?.cancel();
                _debounce = Timer(const Duration(milliseconds: 280), () {
                  if (mounted) setState(() => _term = v.trim());
                });
              },
              decoration: InputDecoration(
                hintText: 'Number, invoice, customer, transaction or RRN',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _term.isNotEmpty
                    ? IconButton(
                        tooltip: 'Clear search',
                        onPressed: () {
                          _search.clear();
                          setState(() => _term = '');
                        },
                        icon: const Icon(Icons.clear_rounded),
                      )
                    : null,
                isDense: true,
              ),
            ),
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Row(
              children: [
                for (final item in [
                  (key: 'posted', label: 'Received${first != null ? ' (${first.posted})' : ''}'),
                  if (morOn) (key: 'mor', label: 'Not sent to MoR${first != null && first.morNotSent > 0 ? ' (${first.morNotSent})' : ''}'),
                  (key: 'cancelled', label: 'Cancelled${first != null ? ' (${first.cancelled})' : ''}'),
                ])
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: FilterChip(
                      selected: _tab == item.key,
                      label: Text(item.label),
                      onSelected: (_) => setState(() => _tab = item.key),
                    ),
                  ),
              ],
            ),
          ),
          if (first != null && _tab != 'cancelled')
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 4),
              child: Row(
                children: [
                  Expanded(child: Text('Received: ${first.received.toStringAsFixed(2)} ETB', style: const TextStyle(fontWeight: FontWeight.w700))),
                  Text('This month ${first.receivedThisMonth.toStringAsFixed(2)}', style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant)),
                ],
              ),
            ),
          Expanded(
            child: pages.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ProductsErrorView(
                error: e,
                onRetry: () => ref.read(customerPaymentPagesProvider(_query).notifier).refresh(),
              ),
              data: (page) {
                if (page.items.isEmpty) {
                  return RefreshIndicator(
                    onRefresh: () => ref.read(customerPaymentPagesProvider(_query).notifier).refresh(),
                    child: ListView(
                      children: [
                        SizedBox(height: MediaQuery.of(context).size.height * 0.22),
                        Center(
                          child: Column(
                            children: [
                              Icon(Icons.payments_outlined, size: 48, color: cs.onSurfaceVariant),
                              const SizedBox(height: 12),
                              Text(
                                _term.isNotEmpty ? 'Nothing matches this search' : _tab == 'mor' ? 'Every receipt that needs MoR has been sent' : 'No payments here yet',
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  );
                }
                return RefreshIndicator(
                  onRefresh: () => ref.read(customerPaymentPagesProvider(_query).notifier).refresh(),
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                    itemCount: page.items.length + (page.hasMore ? 1 : 0),
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (context, index) {
                      if (index >= page.items.length) {
                        ref.read(customerPaymentPagesProvider(_query).notifier).loadMore();
                        return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()));
                      }
                      final p = page.items[index];
                      final mor = morOn ? _morText(p) : '';
                      final morColor = p.eimsStatus == 'registered'
                          ? AppColors.success
                          : (p.eimsStatus == 'refused' || p.eimsStatus == 'failed')
                              ? cs.error
                              : cs.onSurfaceVariant;
                      final details = [
                        p.paymentDate,
                        _modeLabels[p.paymentMode] ?? p.paymentMode,
                        if (p.reference.isNotEmpty) p.reference,
                      ].join(' · ');
                      return Card(
                        child: ListTile(
                          onTap: _busy ? null : () => _actions(p, canSend: canSend, canCancel: canCancel),
                          title: Text(
                            p.name,
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              decoration: p.isCancelled ? TextDecoration.lineThrough : null,
                              color: p.isCancelled ? cs.onSurfaceVariant : null,
                            ),
                          ),
                          subtitle: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('${p.customerName} · ${p.invoiceName ?? ''}', maxLines: 1, overflow: TextOverflow.ellipsis),
                              Text(details, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12)),
                              if (p.isCancelled && p.cancelReason != null)
                                Text('Cancelled: ${p.cancelReason}', style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant)),
                              if (!p.isCancelled && p.eimsErrorMessage != null)
                                Text(p.eimsErrorMessage!, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: cs.error)),
                            ],
                          ),
                          isThreeLine: true,
                          trailing: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Text('${p.amount.toStringAsFixed(2)} ${p.currency}', style: const TextStyle(fontWeight: FontWeight.w700)),
                              const SizedBox(height: 2),
                              Text(
                                p.isCancelled ? 'CANCELLED' : (mor.isNotEmpty ? mor : (p.coverage == 'FULL' ? 'Paid in full' : 'Partial')),
                                style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: p.isCancelled ? cs.onSurfaceVariant : morColor),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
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

/// Asks for the reason; returns it (empty for none) or null when kept.
class _CancelPaymentDialog extends StatefulWidget {
  final CustomerPayment payment;
  const _CancelPaymentDialog({required this.payment});

  @override
  State<_CancelPaymentDialog> createState() => _CancelPaymentDialogState();
}

class _CancelPaymentDialogState extends State<_CancelPaymentDialog> {
  final _reason = TextEditingController();

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.payment;
    return AlertDialog(
      title: Text('Cancel payment ${p.name}?'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('${p.amount.toStringAsFixed(2)} goes back on what ${p.customerName} owes on ${p.invoiceName ?? 'the invoice'}. '
                'The payment stays in the list as cancelled.'),
            const SizedBox(height: 12),
            TextField(controller: _reason, maxLength: 500, decoration: const InputDecoration(labelText: 'Reason', hintText: 'Bounced cheque')),
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Keep it')),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: Theme.of(context).colorScheme.error),
          onPressed: () => Navigator.pop(context, _reason.text.trim()),
          child: const Text('Cancel the payment'),
        ),
      ],
    );
  }
}
