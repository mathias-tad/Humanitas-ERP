import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/printing/print_format.dart' show money;
import '../models/invoicing_models.dart';
import '../providers/invoicing_providers.dart';

String _q(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toString();

/// The invoice is not registered with MoR yet: the note needs its IRN to be posted (MoR 7021).
class NotRegisteredWarning extends StatelessWidget {
  final InvoiceDetail invoice;
  const NotRegisteredWarning({super.key, required this.invoice});

  @override
  Widget build(BuildContext context) {
    if (!invoice.einvoicingActive || invoice.hasIrn) return const SizedBox.shrink();
    final cs = Theme.of(context).colorScheme;
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(color: cs.errorContainer, borderRadius: BorderRadius.circular(8)),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.warning_amber_rounded, size: 18, color: cs.onErrorContainer),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              '${invoice.row.displayName} is not registered with MoR yet. Send it to MoR first: the note needs its IRN to be posted.',
              style: TextStyle(color: cs.onErrorContainer, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}

enum CreditHow { all, lines, spread }

enum LineMode { units, price, amount }

/// Credit note (as on the web): everything, line by line (units, a new price or an amount), or one
/// amount spread over the lines. Creates a draft credit note to check and post; returns it.
class CreditNoteScreen extends ConsumerStatefulWidget {
  final InvoiceDetail invoice;
  const CreditNoteScreen({super.key, required this.invoice});

  @override
  ConsumerState<CreditNoteScreen> createState() => _CreditNoteScreenState();
}

class _CreditNoteScreenState extends ConsumerState<CreditNoteScreen> {
  final _reason = TextEditingController();
  final _spread = TextEditingController();
  final _values = <String, TextEditingController>{};
  final _modes = <String, LineMode>{};
  CreditHow _how = CreditHow.all;
  bool _busy = false;

  List<InvoiceLine> get _products => widget.invoice.lines.where((l) => l.isProduct && l.id != null).toList();

  @override
  void initState() {
    super.initState();
    for (final l in _products) {
      _values[l.id!] = TextEditingController(text: _q(l.quantity));
      _modes[l.id!] = LineMode.units;
    }
  }

  @override
  void dispose() {
    _reason.dispose();
    _spread.dispose();
    for (final c in _values.values) {
      c.dispose();
    }
    super.dispose();
  }

  double _num(TextEditingController c) => double.tryParse(c.text.trim().replaceAll(',', '')) ?? 0;

  /// What would be credited, before VAT, per line request.
  List<CreditLineRequest> _requested() {
    if (_how == CreditHow.spread) {
      final parts = spreadAmount([for (final l in _products) (id: l.id!, value: l.preTaxValue)], _num(_spread));
      return [for (final e in parts.entries) if (e.value > 0) CreditLineRequest.amount(e.key, e.value)];
    }
    final out = <CreditLineRequest>[];
    for (final l in _products) {
      final v = _num(_values[l.id!]!);
      switch (_modes[l.id!]!) {
        case LineMode.units:
          if (v > 0) out.add(CreditLineRequest.units(l.id!, v));
        case LineMode.amount:
          if (v > 0) out.add(CreditLineRequest.amount(l.id!, v));
        case LineMode.price:
          if (_values[l.id!]!.text.trim().isEmpty) break;
          final a = newPriceCredit(l, v);
          if (a != null && a > 0) out.add(CreditLineRequest.amount(l.id!, a));
      }
    }
    return out;
  }

  double _withVat(List<CreditLineRequest> rs) => rs.fold<double>(0, (sum, r) {
        final l = _products.firstWhere((p) => p.id == r.lineId);
        final before = r.amount ?? (l.quantity > 0 ? l.preTaxValue * (r.quantity ?? 0) / l.quantity : 0);
        return sum + creditAmountWithVat(l, before);
      });

  String? _lineProblem(InvoiceLine l) {
    final v = _num(_values[l.id!]!);
    final text = _values[l.id!]!.text.trim();
    switch (_modes[l.id!]!) {
      case LineMode.units:
        return v > l.quantity ? 'At most ${_q(l.quantity)}' : null;
      case LineMode.amount:
        return v > l.preTaxValue ? 'At most ${money(l.preTaxValue)}' : null;
      case LineMode.price:
        if (text.isEmpty) return null;
        return newPriceCredit(l, v) == null ? 'Must be below ${money(l.unitPrice)}' : null;
    }
  }

  Future<void> _submit() async {
    final reason = _reason.text.trim();
    if (reason.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Give a reason: it is printed and sent to MoR')));
      return;
    }
    final lines = _how == CreditHow.all ? null : _requested();
    if (lines != null && lines.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Enter what to credit on at least one line')));
      return;
    }
    setState(() => _busy = true);
    try {
      final note = await ref.read(invoicingRepositoryProvider).creditNote(widget.invoice.row.id, reason: reason, lines: lines);
      if (!mounted) return;
      Navigator.of(context).pop(note);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final inv = widget.invoice;
    final cs = Theme.of(context).colorScheme;
    final chosen = _how == CreditHow.all ? const <CreditLineRequest>[] : _requested();
    final problems = _how == CreditHow.lines ? [for (final l in _products) ?_lineProblem(l)] : const <String>[];
    return Scaffold(
      appBar: AppBar(title: Text('Credit note on ${inv.row.displayName}')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          NotRegisteredWarning(invoice: inv),
          TextField(
            controller: _reason,
            maxLength: 200,
            decoration: const InputDecoration(labelText: 'Reason', hintText: 'Goods returned damaged', border: OutlineInputBorder(), isDense: true),
          ),
          const SizedBox(height: 8),
          const Text('What to credit', style: TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          SegmentedButton<CreditHow>(
            segments: const [
              ButtonSegment(value: CreditHow.all, label: Text('Everything')),
              ButtonSegment(value: CreditHow.lines, label: Text('By line')),
              ButtonSegment(value: CreditHow.spread, label: Text('One amount')),
            ],
            selected: {_how},
            onSelectionChanged: (s) => setState(() => _how = s.first),
          ),
          const SizedBox(height: 12),
          if (_how == CreditHow.all)
            Text('Everything still creditable on ${inv.row.displayName}: ${money(inv.row.amountTotal)} ${inv.row.currency} at most.',
                style: TextStyle(color: cs.onSurfaceVariant)),
          if (_how == CreditHow.spread) ...[
            TextField(
              controller: _spread,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: InputDecoration(
                labelText: 'Amount to give back on the whole invoice (before VAT)',
                border: const OutlineInputBorder(),
                isDense: true,
                suffixText: inv.row.currency,
              ),
              onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 8),
            for (final r in chosen)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 2),
                child: Row(
                  children: [
                    Expanded(child: Text(_products.firstWhere((p) => p.id == r.lineId).name, overflow: TextOverflow.ellipsis)),
                    Text(money(r.amount ?? 0)),
                  ],
                ),
              ),
          ],
          if (_how == CreditHow.lines)
            for (final l in _products) _lineCard(l, cs),
          const SizedBox(height: 12),
          if (_how != CreditHow.all)
            Text('Credit note total with VAT: ${money(_withVat(chosen))} ${inv.row.currency}', style: const TextStyle(fontWeight: FontWeight.w700)),
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: _busy || problems.isNotEmpty ? null : _submit,
            icon: _busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.assignment_return_outlined),
            label: const Text('Create the draft credit note'),
          ),
          const SizedBox(height: 6),
          Text('The credit note opens as a draft: check it, then post it.', style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant)),
        ],
      ),
    );
  }

  Widget _lineCard(InvoiceLine l, ColorScheme cs) {
    final id = l.id!;
    final mode = _modes[id]!;
    final problem = _lineProblem(l);
    final v = _num(_values[id]!);
    final working = switch (mode) {
      LineMode.units => v > 0 && l.quantity > 0 ? '${_q(v)} of ${_q(l.quantity)} units = ${money(l.preTaxValue * v / l.quantity)} before VAT' : '',
      LineMode.price => _values[id]!.text.trim().isEmpty
          ? ''
          : (newPriceCredit(l, v) == null ? '' : '(${money(l.unitPrice)} − ${money(v)}) × ${_q(l.quantity)} = ${money(newPriceCredit(l, v)!)} before VAT'),
      LineMode.amount => v > 0 ? '${money(v)} before VAT, ${money(creditAmountWithVat(l, v))} with VAT' : '',
    };
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(l.name.isEmpty ? l.productName : l.name, style: const TextStyle(fontWeight: FontWeight.w600)),
            Text(l.detail, style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant)),
            const SizedBox(height: 8),
            SegmentedButton<LineMode>(
              segments: const [
                ButtonSegment(value: LineMode.units, label: Text('Units')),
                ButtonSegment(value: LineMode.price, label: Text('New price')),
                ButtonSegment(value: LineMode.amount, label: Text('Amount')),
              ],
              selected: {mode},
              onSelectionChanged: (s) => setState(() {
                _modes[id] = s.first;
                _values[id]!.text = s.first == LineMode.units ? _q(l.quantity) : '';
              }),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _values[id],
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: InputDecoration(
                labelText: switch (mode) {
                  LineMode.units => 'Units to credit (0 to skip)',
                  LineMode.price => 'The price should have been',
                  LineMode.amount => 'Total before VAT to give back',
                },
                errorText: problem,
                border: const OutlineInputBorder(),
                isDense: true,
              ),
              onChanged: (_) => setState(() {}),
            ),
            if (working.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(working, style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant))),
          ],
        ),
      ),
    );
  }
}

/// Debit note: a reason and whether to start from the invoice's lines; returns the reason and that
/// choice, or null.
class DebitNoteDialog extends StatefulWidget {
  final InvoiceDetail invoice;
  const DebitNoteDialog({super.key, required this.invoice});

  @override
  State<DebitNoteDialog> createState() => _DebitNoteDialogState();
}

class _DebitNoteDialogState extends State<DebitNoteDialog> {
  final _reason = TextEditingController();
  bool _copy = true;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text('Debit note on ${widget.invoice.row.displayName}'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            NotRegisteredWarning(invoice: widget.invoice),
            const Text('Charges more on this invoice (a price too low, an extra charge). It is paid on its own; the invoice does not change.'),
            const SizedBox(height: 12),
            TextField(
              controller: _reason,
              maxLength: 200,
              decoration: const InputDecoration(labelText: 'Reason', hintText: 'Price agreed was higher', border: OutlineInputBorder(), isDense: true),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text("Start from the invoice's lines"),
              subtitle: const Text('Then type only the extra on each line and remove the rest'),
              value: _copy,
              onChanged: (v) => setState(() => _copy = v),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
        FilledButton(
          onPressed: () {
            final r = _reason.text.trim();
            if (r.isEmpty) return;
            Navigator.pop(context, (reason: r, copyLines: _copy));
          },
          child: const Text('Create the draft'),
        ),
      ],
    );
  }
}

/// Edits a draft's lines: quantity and price per line, or remove it (a debit note keeps only the
/// lines that charge something). Returns the saved invoice.
class DraftLinesScreen extends ConsumerStatefulWidget {
  final InvoiceDetail invoice;
  const DraftLinesScreen({super.key, required this.invoice});

  @override
  ConsumerState<DraftLinesScreen> createState() => _DraftLinesScreenState();
}

class _DraftLinesScreenState extends ConsumerState<DraftLinesScreen> {
  final _qty = <int, TextEditingController>{};
  final _price = <int, TextEditingController>{};
  final _keep = <int, bool>{};
  bool _busy = false;

  List<InvoiceLine> get _lines => widget.invoice.lines;

  @override
  void initState() {
    super.initState();
    for (var i = 0; i < _lines.length; i++) {
      _qty[i] = TextEditingController(text: _q(_lines[i].quantity));
      _price[i] = TextEditingController(text: _lines[i].unitPrice.toStringAsFixed(2));
      _keep[i] = true;
    }
  }

  @override
  void dispose() {
    for (final c in [..._qty.values, ..._price.values]) {
      c.dispose();
    }
    super.dispose();
  }

  double _n(TextEditingController c) => double.tryParse(c.text.trim().replaceAll(',', '')) ?? 0;

  bool get _isDebit => widget.invoice.row.documentType == 'DEB';

  Future<void> _save() async {
    final rows = [
      for (var i = 0; i < _lines.length; i++) (line: _lines[i], quantity: _n(_qty[i]!), price: _n(_price[i]!), keep: _keep[i]!),
    ];
    final payload = draftLinesPayload(rows);
    if (!payload.any((l) => l['product_id'] != null)) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Keep at least one product line')));
      return;
    }
    setState(() => _busy = true);
    try {
      final saved = await ref.read(invoicingRepositoryProvider).saveDraftLines(widget.invoice.row.id, payload);
      if (!mounted) return;
      Navigator.of(context).pop(saved);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: Text('Lines of ${widget.invoice.row.displayName}')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_isDebit)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text('Type only the extra on each line (for example the price difference) and remove the lines that charge nothing. MoR refuses a debit note with zero lines.',
                  style: TextStyle(color: cs.onSurfaceVariant)),
            ),
          for (var i = 0; i < _lines.length; i++)
            if (_lines[i].isProduct)
              Card(
                color: _keep[i]! ? null : cs.surfaceContainerHighest,
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              _lines[i].name.isEmpty ? _lines[i].productName : _lines[i].name,
                              style: TextStyle(fontWeight: FontWeight.w600, decoration: _keep[i]! ? null : TextDecoration.lineThrough),
                            ),
                          ),
                          IconButton(
                            tooltip: _keep[i]! ? 'Remove this line' : 'Keep this line',
                            icon: Icon(_keep[i]! ? Icons.delete_outline : Icons.undo),
                            onPressed: () => setState(() => _keep[i] = !_keep[i]!),
                          ),
                        ],
                      ),
                      if (_keep[i]!)
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: _qty[i],
                                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                decoration: const InputDecoration(labelText: 'Quantity', border: OutlineInputBorder(), isDense: true),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: TextField(
                                controller: _price[i],
                                keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                decoration: InputDecoration(labelText: 'Unit price', border: const OutlineInputBorder(), isDense: true, suffixText: widget.invoice.row.currency),
                              ),
                            ),
                          ],
                        ),
                    ],
                  ),
                ),
              ),
          const SizedBox(height: 12),
          FilledButton.icon(
            onPressed: _busy ? null : _save,
            icon: _busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.save_outlined),
            label: const Text('Save the lines'),
          ),
          const SizedBox(height: 6),
          Text('VAT and totals are worked out again when you save.', style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant)),
        ],
      ),
    );
  }
}
