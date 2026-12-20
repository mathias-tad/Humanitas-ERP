import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../../core/scanner/scanner_settings.dart';
import '../../products/widgets/barcode_capture_screen.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/batch_models.dart';
import '../providers/batch_providers.dart';
import '../services/operation_scan_matcher.dart';
import 'operations_screen.dart';

/// Batches (Home -> Quick Actions -> Batches, featureslist §2): open batches and waves; open one to
/// pick from its pick list (by location) and mark every transfer in it done at once. Batches are
/// made on the web (New batch / Make a wave).
class BatchesScreen extends ConsumerStatefulWidget {
  const BatchesScreen({super.key});

  @override
  ConsumerState<BatchesScreen> createState() => _BatchesScreenState();
}

class _BatchesScreenState extends ConsumerState<BatchesScreen> {
  String _state = 'open';

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_batch_transfers')) {
      return Scaffold(appBar: AppBar(title: const Text('Batches')), body: const Center(child: Text('Access denied')));
    }
    final list = ref.watch(batchListProvider(_state));
    return Scaffold(
      appBar: AppBar(title: const Text('Batches')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'open', label: Text('Open')),
                ButtonSegment(value: 'done', label: Text('Done')),
              ],
              selected: {_state},
              showSelectedIcon: false,
              onSelectionChanged: (s) => setState(() => _state = s.first),
            ),
          ),
          Expanded(
            child: list.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(batchListProvider(_state))),
              data: (rows) => rows.isEmpty
                  ? Center(child: Padding(padding: EdgeInsets.all(24), child: Text('No batches. Make them on the web with New batch or Make a wave.')))
                  : RefreshIndicator(
                      onRefresh: () async => ref.invalidate(batchListProvider(_state)),
                      child: ListView(
                        padding: const EdgeInsets.all(12),
                        children: [
                          for (final b in rows)
                            Card(
                              child: ListTile(
                                leading: Icon(b.kind == 'wave' ? Icons.waves : Icons.layers_outlined, color: Theme.of(context).colorScheme.primary),
                                title: Text(b.name),
                                subtitle: Text('${b.operation}\n${b.progress}${b.responsibleName != null ? ' · ${b.responsibleName}' : ''}'),
                                isThreeLine: true,
                                trailing: Chip(label: Text(b.stateLabel), visualDensity: VisualDensity.compact),
                                onTap: () async {
                                  await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => BatchDetailScreen(id: b.id)));
                                  ref.invalidate(batchListProvider(_state));
                                },
                              ),
                            ),
                        ],
                      ),
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

/// One batch: the pick list by location, its transfers, and Mark done.
class BatchDetailScreen extends ConsumerStatefulWidget {
  final String id;
  const BatchDetailScreen({super.key, required this.id});

  @override
  ConsumerState<BatchDetailScreen> createState() => _BatchDetailScreenState();
}

class _BatchDetailScreenState extends ConsumerState<BatchDetailScreen> {
  bool _busy = false;
  String? _activeLocationCode;
  final Map<int, double> _pickedByIndex = {};
  final TextEditingController _wedgeCtrl = TextEditingController();
  final FocusNode _wedgeFocus = FocusNode();

  @override
  void dispose() {
    _wedgeCtrl.dispose();
    _wedgeFocus.dispose();
    super.dispose();
  }

  void _snack(String message, {bool error = false}) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(message), backgroundColor: error ? Theme.of(context).colorScheme.error : null),
    );
  }

  String _fmtQty(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);

  Future<void> _scanLoop(List<BatchPickRow> rows) async {
    for (;;) {
      if (!mounted) return;
      final code = await Navigator.of(context).push<String>(
        MaterialPageRoute(
          builder: (_) => BarcodeCaptureScreen(
            title: _activeLocationCode == null ? 'Scan barcode' : 'Scanning from $_activeLocationCode',
          ),
        ),
      );
      if (code == null || !mounted) return;
      await _handleScan(code, rows);
    }
  }

  Future<void> _handleScan(String rawCode, List<BatchPickRow> rows) async {
    final res = matchBatchPickScan(rawCode, rows, _pickedByIndex, activeLocationCode: _activeLocationCode);
    switch (res) {
      case BatchScanLocation():
        setState(() => _activeLocationCode = res.locationCode);
        _snack('Scanning from ${res.locationCode}');
      case BatchScanPick():
        setState(() => _pickedByIndex[res.index] = res.nextPicked);
        _snack('${res.row.productName}: ${_fmtQty(res.nextPicked)} / ${res.row.quantityText}');
      case BatchScanWrongLocation():
        _snack('${res.productName} is not in ${res.activeLocationCode}', error: true);
      case BatchScanOverScan():
        final confirm = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Over-scan warning'),
            content: Text('${res.row.productName} is already at ${res.row.quantityText}. Pick ${_fmtQty(res.nextPicked)} anyway?'),
            actions: [
              TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Keep planned')),
              FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Pick anyway')),
            ],
          ),
        );
        if (confirm != true || !mounted) return;
        setState(() => _pickedByIndex[res.index] = res.nextPicked);
      case BatchScanUnknown():
        _snack('Unknown barcode: ${res.code}', error: true);
    }
  }

  Future<void> _act(String action) async {
    setState(() => _busy = true);
    try {
      final r = await ref.read(batchRepositoryProvider).act(widget.id, action);
      if (!mounted) return;
      final text = action == 'validate' ? r.message : action == 'start' ? 'Started' : 'Batch cancelled; its transfers are free again';
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(text),
        backgroundColor: r.failed.isNotEmpty ? AppColors.warning : null,
        duration: Duration(seconds: r.failed.isNotEmpty ? 8 : 3),
      ));
      ref.invalidate(batchDetailProvider(widget.id));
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
    final detail = ref.watch(batchDetailProvider(widget.id));
    final b = detail.asData?.value;
    final scannerSettings = ref.watch(scannerSettingsProvider);
    return Scaffold(
      appBar: AppBar(
        title: Text(b?.row.name ?? 'Batch'),
        actions: [
          if (b != null && b.row.isOpen && b.pickList.isNotEmpty)
            IconButton(
              icon: const Icon(Icons.qr_code_scanner),
              tooltip: 'Scan barcode',
              onPressed: _busy ? null : () => _scanLoop(b.pickList),
            ),
        ],
      ),
      body: detail.when(
        loading: () => Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(batchDetailProvider(widget.id))),
        data: (d) => ListView(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 96),
          children: [
            Text('${d.row.operation} · ${d.row.progress}', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant)),
            if (_activeLocationCode != null) ...[
              const SizedBox(height: 8),
              Align(
                alignment: Alignment.centerLeft,
                child: InputChip(
                  label: Text('Scanning from $_activeLocationCode'),
                  onDeleted: () => setState(() => _activeLocationCode = null),
                ),
              ),
            ],
            if (d.row.isOpen && d.pickList.isNotEmpty && scannerSettings.hardwareScannerMode) ...[
              const SizedBox(height: 8),
              TextField(
                controller: _wedgeCtrl,
                focusNode: _wedgeFocus,
                autofocus: true,
                decoration: const InputDecoration(
                  hintText: 'Scan barcode with hardware scanner…',
                  isDense: true,
                  border: OutlineInputBorder(),
                  prefixIcon: Icon(Icons.qr_code_scanner, size: 18),
                ),
                onSubmitted: (v) {
                  _wedgeCtrl.clear();
                  _handleScan(v, d.pickList);
                  _wedgeFocus.requestFocus();
                },
              ),
            ],
            SizedBox(height: 12),
            Text('Pick list', style: Theme.of(context).textTheme.titleSmall),
            if (d.pickList.isEmpty) const Padding(padding: EdgeInsets.symmetric(vertical: 16), child: Text('Nothing left to pick.')),
            for (var i = 0; i < d.pickList.length; i++)
              Card(
                child: ListTile(
                  leading: Text(d.pickList[i].locationCode ?? '—', style: const TextStyle(fontFamily: 'monospace', fontSize: 12)),
                  title: Text(d.pickList[i].productName),
                  subtitle: Text([?d.pickList[i].lotName, d.pickList[i].transfers.join(', ')].join(' · ')),
                  trailing: Text(
                    '${_fmtQty(_pickedByIndex[i] ?? 0)} / ${d.pickList[i].quantityText}',
                    style: TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 15,
                      color: (_pickedByIndex[i] ?? 0) >= d.pickList[i].quantity ? AppColors.success : null,
                    ),
                  ),
                ),
              ),
            SizedBox(height: 12),
            Text('Transfers', style: Theme.of(context).textTheme.titleSmall),
            for (final t in d.transfers)
              ListTile(
                dense: true,
                title: Text(t.name),
                subtitle: Text('${t.partner ?? ''}${t.partner != null ? ' · ' : ''}${t.lines} line${t.lines == 1 ? '' : 's'}'),
                trailing: Text(batchStateLabelFor(t.state)),
                onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => OperationDetailScreen(id: t.id))),
              ),
          ],
        ),
      ),
      bottomNavigationBar: b != null && b.row.isOpen
          ? SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Row(children: [
                  if (b.row.state == 'draft' && auth.hasPermission('edit_batch_transfers'))
                    Expanded(child: OutlinedButton(onPressed: _busy ? null : () => _act('start'), child: const Text('Start'))),
                  if (b.row.state == 'draft' && auth.hasPermission('edit_batch_transfers')) const SizedBox(width: 8),
                  if (auth.hasPermission('validate_batch_transfers'))
                    Expanded(child: FilledButton(onPressed: _busy ? null : () => _act('validate'), child: const Text('Mark done'))),
                ]),
              ),
            )
          : null,
    );
  }
}

/// A transfer's state in words.
String batchStateLabelFor(String state) => const {
      'draft': 'Draft',
      'waiting': 'Waiting',
      'ready': 'Ready',
      'in_progress': 'In progress',
      'done': 'Done',
      'cancelled': 'Cancelled',
    }[state] ??
    state;
