import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/printing/print_format.dart' show money;
import '../../../core/providers/auth_provider.dart';
import '../models/withholding_cert_models.dart';
import '../providers/withholding_certs_providers.dart';
import 'withholding_certificate_detail_screen.dart';

/// New withholding certificate from the supplier's invoice IRN: MoR gives the invoice (seller,
/// lines, amounts), and the withholding receipt is registered with MoR against it.
class NewWithholdingCertificateScreen extends ConsumerStatefulWidget {
  const NewWithholdingCertificateScreen({super.key});

  @override
  ConsumerState<NewWithholdingCertificateScreen> createState() => _NewWithholdingCertificateScreenState();
}

class _NewWithholdingCertificateScreenState extends ConsumerState<NewWithholdingCertificateScreen> {
  final _irn = TextEditingController();
  final _rate = TextEditingController();
  final _base = TextEditingController();
  IrnLookup? _found;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _irn.dispose();
    _rate.dispose();
    _base.dispose();
    super.dispose();
  }

  double get _rateValue => double.tryParse(_rate.text.trim()) ?? 0;
  double get _baseValue => double.tryParse(_base.text.trim()) ?? 0;
  double get _amount => (_baseValue * _rateValue).roundToDouble() / 100;

  Future<void> _lookup() async {
    final irn = _irn.text.trim();
    if (irn.isEmpty) return;
    setState(() {
      _busy = true;
      _error = null;
      _found = null;
    });
    try {
      final r = await ref.read(withholdingCertsRepositoryProvider).lookup(irn);
      if (!mounted) return;
      setState(() {
        _found = r;
        _rate.text = r.withholdRate.toString();
        _base.text = r.preTaxAmount.toStringAsFixed(2);
      });
    } catch (e) {
      if (mounted) setState(() => _error = '$e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _create({required bool send}) async {
    final f = _found;
    if (f == null || f.existingId != null) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    final repo = ref.read(withholdingCertsRepositoryProvider);
    try {
      final created = await repo.create(
        vendorBillId: f.billId,
        invoiceIrn: _irn.text.trim(),
        withholdType: f.withholdType,
        withholdRate: _rateValue,
        preTaxAmount: _baseValue,
        withholdingAmount: _amount,
      );
      var done = 'Created ${created.row.certificateNumber ?? ''}';
      if (send) {
        try {
          await repo.confirm(created.row.id);
          final res = await repo.send(created.row.id);
          done = res['rrn'] != null ? 'Registered with MoR' : '${res['message'] ?? 'Queued for MoR'}';
        } catch (e) {
          done = 'Created, but not sent: $e';
        }
      }
      messenger.showSnackBar(SnackBar(content: Text(done)));
      await navigator.pushReplacement(
        MaterialPageRoute(builder: (_) => WithholdingCertificateDetailScreen(id: created.row.id)),
      );
    } catch (e) {
      if (mounted) setState(() => _error = '$e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final f = _found;
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: const Text('New withholding certificate')),
      // A plain scroll view: every part is built (the form is short).
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            "Enter the IRN on the supplier's invoice. MoR gives the seller, the invoice and its amounts.",
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 12),
          TextField(
            key: const Key('wh-irn'),
            controller: _irn,
            enabled: !_busy,
            style: const TextStyle(fontFamily: 'monospace', fontSize: 12),
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp('[A-Za-z0-9]'))],
            textInputAction: TextInputAction.search,
            onSubmitted: (_) => _lookup(),
            onChanged: (_) => setState(() => _found = null),
            decoration: InputDecoration(
              labelText: "Seller's invoice IRN",
              suffixIcon: IconButton(
                tooltip: 'Paste',
                icon: const Icon(Icons.content_paste),
                onPressed: () async {
                  final data = await Clipboard.getData(Clipboard.kTextPlain);
                  final text = data?.text?.trim() ?? '';
                  if (text.isNotEmpty) setState(() => _irn.text = text);
                },
              ),
            ),
          ),
          const SizedBox(height: 8),
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(minimumSize: const Size(0, 44)),
            onPressed: _busy || _irn.text.trim().isEmpty ? null : _lookup,
            icon: _busy && f == null
                ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.search),
            label: const Text('Get from MoR'),
          ),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, style: TextStyle(color: scheme.error)),
          ],
          if (f != null) ...[
            const SizedBox(height: 16),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Row(children: [
                      Icon(Icons.verified_outlined, size: 18, color: AppColors.success),
                      SizedBox(width: 6),
                      Text('Registered at MoR'),
                    ]),
                    const SizedBox(height: 8),
                    _kv('Seller', f.invoice.sellerName ?? '—'),
                    _kv('Seller TIN', f.invoice.sellerTin ?? '—'),
                    _kv('Invoice', '${f.invoice.documentType ?? ''} ${f.invoice.documentNumber ?? ''}'.trim()),
                    _kv('Pre-tax', '${money(f.invoice.preTax)} ${f.invoice.currency}'),
                    _kv('VAT', money(f.invoice.tax)),
                    _kv('Total', '${money(f.invoice.total)} ${f.invoice.currency}'),
                    for (final l in f.invoice.lines.take(6))
                      Text('${l.quantity} × ${l.description ?? '—'}  ${money(l.total)}', style: Theme.of(context).textTheme.bodySmall),
                    const SizedBox(height: 6),
                    Text(
                      f.billName != null ? 'Bill: ${f.billName}' : 'No posted bill matches; the certificate is kept without one.',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                ),
              ),
            ),
            if (f.existingId != null) ...[
              const SizedBox(height: 8),
              Text('Already withheld: ${f.existingNumber ?? ''}', style: const TextStyle(color: AppColors.warning)),
              TextButton(
                onPressed: () => Navigator.of(context).pushReplacement(
                  MaterialPageRoute(builder: (_) => WithholdingCertificateDetailScreen(id: f.existingId!)),
                ),
                child: const Text('Open it'),
              ),
            ] else ...[
              const SizedBox(height: 12),
              Text(withholdTypeLabels[f.withholdType] ?? f.withholdType, style: Theme.of(context).textTheme.titleSmall),
              const SizedBox(height: 8),
              Row(children: [
                Expanded(
                  child: TextField(
                    key: const Key('wh-rate'),
                    controller: _rate,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(labelText: 'Rate %'),
                    onChanged: (_) => setState(() {}),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    key: const Key('wh-base'),
                    controller: _base,
                    keyboardType: const TextInputType.numberWithOptions(decimal: true),
                    decoration: const InputDecoration(labelText: 'Pre-tax amount'),
                    onChanged: (_) => setState(() {}),
                  ),
                ),
              ]),
              const SizedBox(height: 8),
              _kv('Withholding amount', money(_amount)),
              const SizedBox(height: 16),
              if (auth.hasPermission('send_withholding_certificates'))
                FilledButton.icon(
                  onPressed: _busy ? null : () => _create(send: true),
                  icon: const Icon(Icons.send),
                  label: const Text('Create and send to MoR'),
                ),
              const SizedBox(height: 8),
              OutlinedButton(
                onPressed: _busy ? null : () => _create(send: false),
                child: const Text('Create draft'),
              ),
            ],
          ],
        ],
        ),
      ),
    );
  }

  Widget _kv(String k, String v) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(
          children: [
            Expanded(child: Text(k, style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))),
            Flexible(child: Text(v, textAlign: TextAlign.right)),
          ],
        ),
      );
}
