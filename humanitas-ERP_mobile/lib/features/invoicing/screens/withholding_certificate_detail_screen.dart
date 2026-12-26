import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../../core/printing/print_format.dart' show money;
import '../../../core/providers/auth_provider.dart';
import '../models/withholding_cert_models.dart';
import '../providers/withholding_certs_providers.dart';

final _day = DateFormat.yMMMd();

Color _eimsColor(BuildContext context, String status) => switch (status) {
      'registered' => AppColors.success,
      'ready' => Theme.of(context).colorScheme.primary,
      'pending' || 'queued' => AppColors.warning,
      'refused' || 'failed' => Theme.of(context).colorScheme.error,
      _ => Theme.of(context).colorScheme.onSurfaceVariant,
    };

IconData _eimsIcon(String status) => switch (status) {
      'registered' => Icons.verified_outlined,
      'ready' => Icons.schedule_send_outlined,
      'pending' || 'queued' => Icons.schedule,
      'refused' || 'failed' => Icons.error_outline,
      _ => Icons.receipt_long_outlined,
    };

/// Withholding certificate detail screen.
/// Shows all fields in cards, MoR registration section with RRN/QR, error banner, and action buttons.
class WithholdingCertificateDetailScreen extends ConsumerStatefulWidget {
  final String id;
  const WithholdingCertificateDetailScreen({super.key, required this.id});

  @override
  ConsumerState<WithholdingCertificateDetailScreen> createState() => _WithholdingCertificateDetailScreenState();
}

class _WithholdingCertificateDetailScreenState extends ConsumerState<WithholdingCertificateDetailScreen> {
  bool _busy = false;

  Future<void> _run(Future<void> Function() fn, String done) async {
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    try {
      await fn();
      messenger.showSnackBar(SnackBar(content: Text(done)));
      ref.invalidate(withholdingCertProvider(widget.id));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e'), backgroundColor: errorColor));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _confirm(CertDetail d) async {
    final irnCtrl = TextEditingController(text: d.row.invoiceIrn ?? '');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Confirm certificate'),
        content: TextField(
          controller: irnCtrl,
          decoration: const InputDecoration(labelText: 'Invoice IRN (optional)'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Confirm')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    final irn = irnCtrl.text.trim();
    await _run(
      () => ref.read(withholdingCertsRepositoryProvider).confirm(widget.id, invoiceIrn: irn.isEmpty ? null : irn),
      'Certificate confirmed',
    );
  }

  Future<void> _send() async {
    await _run(
      () async {
        final res = await ref.read(withholdingCertsRepositoryProvider).send(widget.id);
        final status = res['eims_status']?.toString() ?? '';
        if ((status == 'refused' || status == 'failed') && mounted) {
          final errMsg = res['eims_error_message']?.toString() ?? 'MoR refused the certificate';
          ScaffoldMessenger.of(context).showSnackBar(
            SnackBar(content: Text(errMsg), backgroundColor: Theme.of(context).colorScheme.error),
          );
        }
      },
      'Sent to MoR',
    );
  }

  Future<void> _retry() async {
    await _run(
      () async => ref.read(withholdingCertsRepositoryProvider).retry(widget.id),
      'Retry submitted',
    );
  }

  Future<void> _cancel() async {
    final reasonCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Cancel certificate?'),
        content: TextField(
          controller: reasonCtrl,
          maxLength: 500,
          decoration: const InputDecoration(labelText: 'Reason'),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep it')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Cancel certificate')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    final reason = reasonCtrl.text.trim();
    if (reason.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('A reason is required to cancel'), backgroundColor: Theme.of(context).colorScheme.error),
      );
      return;
    }
    await _run(
      () => ref.read(withholdingCertsRepositoryProvider).cancel(widget.id, reason: reason),
      'Certificate cancelled',
    );
  }

  Future<void> _delete() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete this draft certificate?'),
        content: const Text('This action cannot be undone.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text('Keep it')),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            style: FilledButton.styleFrom(backgroundColor: Theme.of(context).colorScheme.error),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    final nav = Navigator.of(context);
    try {
      await ref.read(withholdingCertsRepositoryProvider).delete(widget.id);
      messenger.showSnackBar(SnackBar(content: Text('Certificate deleted')));
      nav.pop();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e'), backgroundColor: errorColor));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final detail = ref.watch(withholdingCertProvider(widget.id));

    return Scaffold(
      appBar: AppBar(title: Text(detail.asData?.value.row.title ?? 'Withholding certificate')),
      body: detail.when(
        loading: () => Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('$e', style: TextStyle(color: Theme.of(context).colorScheme.error))),
        data: (d) {
          final c = d.row;
          final actions = d.actions(auth.hasPermission);

          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(withholdingCertProvider(widget.id)),
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                // ---- Header card ----
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                c.title,
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                            ),
                            _Badge(
                              label: certStateLabels[c.state] ?? c.state,
                              color: switch (c.state) {
                                'draft' => Theme.of(context).colorScheme.onSurfaceVariant,
                                'confirmed' => Theme.of(context).colorScheme.primary,
                                'sent' => Theme.of(context).colorScheme.secondary,
                                'cancelled' => Theme.of(context).colorScheme.error,
                                _ => Theme.of(context).colorScheme.onSurfaceVariant,
                              },
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        if (c.vendorName != null) _InfoRow('Vendor', c.vendorName!),
                        if (c.vendorTin != null) _InfoRow('Vendor TIN', c.vendorTin!),
                        if (d.vendorVatNumber != null) _InfoRow('Vendor VAT', d.vendorVatNumber!),
                        if (d.vendorRegion != null) _InfoRow('Region', d.vendorRegion!),
                        if (d.vendorCity != null) _InfoRow('City', d.vendorCity!),
                        if (c.certificateDate != null) _InfoRow('Date', _day.format(c.certificateDate!)),
                        if (c.billName != null) _InfoRow('Bill', c.billName!),
                        if (c.invoiceIrn != null) _InfoRow('Invoice IRN', c.invoiceIrn!),
                      ],
                    ),
                  ),
                ),

                // ---- Amounts card ----
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Amounts', style: Theme.of(context).textTheme.titleSmall),
                        const SizedBox(height: 8),
                        _TotalRow('Withhold type', withholdTypeLabels[c.withholdType] ?? c.withholdType),
                        _TotalRow('Withhold rate', '${c.withholdRate}%'),
                        _TotalRow('Pre-tax amount', '${money(c.preTaxAmount)} ${d.currency}'),
                        _TotalRow('Withholding amount', '${money(c.withholdingAmount)} ${d.currency}', bold: true),
                        if (d.exchangeRate != 1) _TotalRow('Exchange rate', d.exchangeRate.toStringAsFixed(4)),
                      ],
                    ),
                  ),
                ),

                // ---- MoR registration card ----
                if (c.eimsStatus != 'draft' || c.rrn != null || d.eimsErrorMessage != null)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(_eimsIcon(c.eimsStatus), color: _eimsColor(context, c.eimsStatus), size: 20),
                              const SizedBox(width: 8),
                              Text(
                                certEimsLabels[c.eimsStatus] ?? c.eimsStatus,
                                style: TextStyle(
                                  color: _eimsColor(context, c.eimsStatus),
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ],
                          ),
                          if (c.rrn != null) ...[
                            const SizedBox(height: 8),
                            Row(
                              children: [
                                Expanded(
                                  child: SelectableText(
                                    'RRN: ${c.rrn}',
                                    style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
                                  ),
                                ),
                                IconButton(
                                  tooltip: 'Copy RRN',
                                  icon: const Icon(Icons.copy, size: 18),
                                  onPressed: () {
                                    Clipboard.setData(ClipboardData(text: c.rrn!));
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      const SnackBar(content: Text('RRN copied')),
                                    );
                                  },
                                ),
                              ],
                            ),
                          ],
                          if (c.morQrImage != null) ...[
                            const SizedBox(height: 8),
                            // MoR's own QR image (signedQR), shown as MoR drew it.
                            Center(
                              child: Image.memory(
                                c.morQrImage!,
                                width: 120,
                                height: 120,
                                filterQuality: FilterQuality.none,
                                semanticLabel: 'MoR QR code',
                              ),
                            ),
                          ] else if (c.qrContent != null) ...[
                            const SizedBox(height: 8),
                            Center(
                              child: QrImageView(
                                data: c.qrContent!,
                                version: QrVersions.auto,
                                size: 120,
                                backgroundColor: Colors.white,
                              ),
                            ),
                          ],
                          if (d.receiptCounter != null) ...[
                            const SizedBox(height: 4),
                            Text('Receipt counter: ${d.receiptCounter}', style: const TextStyle(fontSize: 12)),
                          ],
                          if (d.eimsRegisteredAt != null) ...[
                            const SizedBox(height: 4),
                            Text('Registered: ${_day.format(d.eimsRegisteredAt!)}', style: const TextStyle(fontSize: 12)),
                          ],
                        ],
                      ),
                    ),
                  ),

                // ---- Error banner ----
                if (d.eimsErrorMessage != null)
                  Card(
                    color: Theme.of(context).colorScheme.error.withValues(alpha: 0.08),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Icon(Icons.error_outline, color: Theme.of(context).colorScheme.error, size: 20),
                          SizedBox(width: 8),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                if (d.eimsErrorCode != null)
                                  Text('Error ${d.eimsErrorCode}', style: TextStyle(fontWeight: FontWeight.w600, color: Theme.of(context).colorScheme.error)),
                                Text(d.eimsErrorMessage!, style: TextStyle(color: Theme.of(context).colorScheme.error, fontSize: 13)),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),

                // ---- Notes card ----
                if (d.notes != null || d.reason != null || d.manualReceiptNumber != null)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Additional info', style: Theme.of(context).textTheme.titleSmall),
                          const SizedBox(height: 8),
                          if (d.reason != null) _InfoRow('Reason', d.reason!),
                          if (d.manualReceiptNumber != null) _InfoRow('Manual receipt #', d.manualReceiptNumber!),
                          if (d.notes != null) _InfoRow('Notes', d.notes!),
                        ],
                      ),
                    ),
                  ),

                // ---- Action buttons ----
                if (actions.isNotEmpty || _busy) ...[
                  const SizedBox(height: 16),
                  if (_busy) const LinearProgressIndicator(),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      if (actions.contains('edit'))
                        OutlinedButton.icon(
                          onPressed: _busy ? null : () {/* edit navigates to form - placeholder */},
                          icon: const Icon(Icons.edit_outlined),
                          label: const Text('Edit'),
                        ),
                      if (actions.contains('confirm'))
                        FilledButton.icon(
                          onPressed: _busy ? null : () => _confirm(d),
                          icon: const Icon(Icons.check),
                          label: const Text('Confirm'),
                        ),
                      if (actions.contains('send'))
                        FilledButton.icon(
                          onPressed: _busy ? null : _send,
                          icon: const Icon(Icons.send_outlined),
                          label: const Text('Send to MoR'),
                        ),
                      if (actions.contains('retry'))
                        OutlinedButton.icon(
                          onPressed: _busy ? null : _retry,
                          icon: const Icon(Icons.refresh),
                          label: const Text('Retry'),
                        ),
                      if (actions.contains('cancel'))
                        OutlinedButton.icon(
                          onPressed: _busy ? null : _cancel,
                          icon: const Icon(Icons.cancel_outlined),
                          label: const Text('Cancel'),
                        ),
                      if (actions.contains('delete'))
                        OutlinedButton.icon(
                          onPressed: _busy ? null : _delete,
                          icon: const Icon(Icons.delete_outline),
                          label: Text('Delete'),
                          style: OutlinedButton.styleFrom(foregroundColor: Theme.of(context).colorScheme.error),
                        ),
                    ],
                  ),
                ],

                const SizedBox(height: 32),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// A key-value info row.
class _InfoRow extends StatelessWidget {
  final String label;
  final String value;
  const _InfoRow(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 110,
            child: Text(label, style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant, fontSize: 13)),
          ),
          Expanded(child: Text(value, style: const TextStyle(fontSize: 13))),
        ],
      ),
    );
  }
}

/// A totals row (label left, value right).
class _TotalRow extends StatelessWidget {
  final String label;
  final String value;
  final bool bold;
  const _TotalRow(this.label, this.value, {this.bold = false});

  @override
  Widget build(BuildContext context) {
    final style = TextStyle(fontWeight: bold ? FontWeight.bold : FontWeight.normal);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(children: [Expanded(child: Text(label, style: style)), Text(value, style: style)]),
    );
  }
}

/// A colored badge (state or EIMS status).
class _Badge extends StatelessWidget {
  final String label;
  final Color color;
  const _Badge({required this.label, required this.color});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(4),
      ),
      child: Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: color)),
    );
  }
}
