import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:printing/printing.dart';

import '../../../core/providers/auth_provider.dart';
import '../../../core/scanner/scanner_settings.dart';
import '../../products/widgets/barcode_capture_screen.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/operation_models.dart';
import '../providers/operations_providers.dart';
import 'delivery_proof_screen.dart';
import '../services/operation_scan_matcher.dart';
import '../services/transfer_pdf_builder.dart';
import '../services/transfer_scan_lookup.dart';

/// To do (Home -> Quick Actions -> To do): the receipts, picks, packs, stores and deliveries that
/// can be done now, so a picker can work from the phone. Open one, check the lines, mark it done.
class OperationsScreen extends ConsumerStatefulWidget {
  const OperationsScreen({super.key});

  @override
  ConsumerState<OperationsScreen> createState() => _OperationsScreenState();
}

class _OperationsScreenState extends ConsumerState<OperationsScreen> {
  String _step = '';
  final TextEditingController _scanCtrl = TextEditingController();
  final FocusNode _scanFocus = FocusNode();

  @override
  void dispose() {
    _scanCtrl.dispose();
    _scanFocus.dispose();
    super.dispose();
  }

  Future<void> _openByCode(String code) async {
    final opened = await openTransferFromScanCode(
      context: context,
      ref: ref,
      rawCode: code,
      buildDetail: (id) => OperationDetailScreen(id: id),
    );
    if (opened && mounted) {
      ref.invalidate(operationsProvider(_step));
      ref.invalidate(operationsProvider(''));
    }
  }

  Future<void> _scanTransferQr() async {
    final opened = await scanTransferQrWithCamera(
      context: context,
      ref: ref,
      buildDetail: (id) => OperationDetailScreen(id: id),
    );
    if (opened && mounted) {
      ref.invalidate(operationsProvider(_step));
      ref.invalidate(operationsProvider(''));
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_transfers')) {
      return Scaffold(appBar: AppBar(title: const Text('To do')), body: const Center(child: Text('Access denied')));
    }
    final page = ref.watch(operationsProvider(_step));
    final all = ref.watch(operationsProvider('')).asData?.value.counts ?? const <String, int>{};
    final scannerSettings = ref.watch(scannerSettingsProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('To do'),
        actions: [
          IconButton(
            tooltip: 'Scan transfer QR',
            icon: const Icon(Icons.qr_code_scanner),
            onPressed: _scanTransferQr,
          ),
        ],
      ),
      body: Column(
        children: [
          if (scannerSettings.hardwareScannerMode)
            TransferScanField(
              controller: _scanCtrl,
              focusNode: _scanFocus,
              onSubmitted: _openByCode,
            ),
          SizedBox(
            height: 48,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 8),
              children: [
                Padding(
                  padding: const EdgeInsets.all(4),
                  child: ChoiceChip(label: const Text('All'), selected: _step.isEmpty, onSelected: (_) => setState(() => _step = '')),
                ),
                for (final s in stepLabels.keys)
                  if ((all[s] ?? 0) > 0)
                    Padding(
                      padding: const EdgeInsets.all(4),
                      child: ChoiceChip(
                        label: Text('${stepLabels[s]} (${all[s]})'),
                        selected: _step == s,
                        onSelected: (_) => setState(() => _step = _step == s ? '' : s),
                      ),
                    ),
              ],
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async {
                ref.invalidate(operationsProvider(_step));
                ref.invalidate(operationsProvider(''));
              },
              child: page.when(
                loading: () => Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(children: [ProductsErrorView(error: e, onRetry: () => ref.invalidate(operationsProvider(_step)))]),
                data: (p) => p.rows.isEmpty
                    ? ListView(children: [
                        Padding(
                          padding: EdgeInsets.all(32),
                          child: Center(child: Text('Nothing to do right now.', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))),
                        ),
                      ])
                    : ListView.separated(
                        padding: const EdgeInsets.only(bottom: 32),
                        itemCount: p.rows.length,
                        separatorBuilder: (_, _) => Divider(height: 1),
                        itemBuilder: (_, i) {
                          final o = p.rows[i];
                          return ListTile(
                            leading: Icon(_icon(o.step, o.transferType), color: o.late ? Theme.of(context).colorScheme.error : Theme.of(context).colorScheme.primary),
                            title: Text('${o.label} · ${o.name}'),
                            subtitle: Text([o.summary, if (o.warehouseName != null) o.warehouseName!, if (o.late) 'late'].join(' · ')),
                            trailing: const Icon(Icons.chevron_right),
                            onTap: () async {
                              await Navigator.of(context).push(MaterialPageRoute(builder: (_) => OperationDetailScreen(id: o.id)));
                              if (!mounted) return;
                              ref.invalidate(operationsProvider(_step));
                              ref.invalidate(operationsProvider(''));
                            },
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

IconData _icon(String? step, String type) {
  switch (step ?? type) {
    case 'receive':
    case 'receipt':
    case 'return_in':
      return Icons.move_to_inbox;
    case 'quality':
      return Icons.fact_check_outlined;
    case 'store':
      return Icons.shelves;
    case 'pick':
      return Icons.shopping_basket_outlined;
    case 'pack':
      return Icons.inventory_2_outlined;
    case 'arrival':
      return Icons.move_down;
    case 'ship':
    case 'dispatch':
    case 'delivery':
    case 'return_out':
      return Icons.local_shipping_outlined;
    default:
      return Icons.swap_horiz;
  }
}

/// One operation: its place in the route, its lines, and Mark done.
class OperationDetailScreen extends ConsumerStatefulWidget {
  final String id;
  const OperationDetailScreen({super.key, required this.id});

  @override
  ConsumerState<OperationDetailScreen> createState() => _OperationDetailScreenState();
}

class _OperationDetailScreenState extends ConsumerState<OperationDetailScreen> {
  bool _busy = false;
  String? _activeLocationCode;
  final Map<String, double> _pickedByLine = {};
  final Map<String, bool> _allowOverByLine = {};
  final Map<String, String> _assignedLots = {};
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

  Future<void> _scanLoop(OperationDetail d, bool canEdit) async {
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
      await _handleScan(code, d, canEdit);
    }
  }

  Future<bool> _savePicked(String transferId, String moveId, double qty, {bool allowOver = false, String? lotName}) async {
    try {
      await ref.read(operationsRepositoryProvider).setMovePicked(transferId, moveId, qty, allowOver: allowOver, lotName: lotName);
      return true;
    } catch (e) {
      if (mounted) _snack(e.toString(), error: true);
      return false;
    }
  }

  /// Before Mark done: when something was scanned and some lines are short (or not scanned at all),
  /// ask whether to move only what was picked (the rest is left for a backorder) or everything planned.
  /// Returns false when the person cancels.
  Future<bool> _confirmPicked(OperationDetail d) async {
    if (_pickedByLine.isEmpty) return true;
    final short = d.lines.where((l) => currentPicked(l, _pickedByLine) < l.quantity).toList();
    if (short.isEmpty) return true;
    final choice = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Some lines are short'),
        content: Text([
          for (final l in short) '${l.productName}: ${_fmtQty(currentPicked(l, _pickedByLine))} / ${_fmtQty(l.quantity)}',
        ].join('\n')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Keep picking')),
          TextButton(onPressed: () => Navigator.pop(ctx, 'all'), child: const Text('Move everything planned')),
          FilledButton(onPressed: () => Navigator.pop(ctx, 'picked'), child: const Text('Move what was picked')),
        ],
      ),
    );
    if (choice == null) return false;
    for (final l in short) {
      // 'picked': unscanned lines are left out (0) and short ones move what was scanned; 'all': as planned.
      final qty = choice == 'all' ? l.quantity : currentPicked(l, _pickedByLine);
      _pickedByLine[l.id] = qty;
    }
    return true;
  }

  Future<void> _handleScan(String rawCode, OperationDetail d, bool canEdit) async {
    final res = matchOperationScan(rawCode, d.lines, _pickedByLine, activeLocationCode: _activeLocationCode);
    switch (res) {
      case ScanMatchLocation():
        setState(() => _activeLocationCode = res.locationCode);
        _snack('Scanning from ${res.locationCode}');
      case ScanMatchPackage():
        setState(() {
          for (final l in res.lines) {
            _pickedByLine[l.id] = l.quantity;
          }
        });
        if (canEdit) {
          for (final l in res.lines) {
            await _savePicked(d.id, l.id, l.quantity);
          }
        }
        if (mounted) _snack('Package ${res.packageName} picked');
      case ScanMatchLotPick():
        setState(() => _pickedByLine[res.line.id] = res.nextPicked);
        if (canEdit) await _savePicked(d.id, res.line.id, res.nextPicked);
        if (mounted) _snack('${res.line.productName} (${res.line.lotName}): ${_fmtQty(res.nextPicked)} / ${_fmtQty(res.line.quantity)}');
      case ScanMatchProductPick():
        setState(() => _pickedByLine[res.line.id] = res.nextPicked);
        if (canEdit) await _savePicked(d.id, res.line.id, res.nextPicked);
        if (mounted) _snack('${res.line.productName}: ${_fmtQty(res.nextPicked)} / ${_fmtQty(res.line.quantity)}');
      case ScanMatchAssignLot():
        // The lot is saved on the line (it must exist for the product); one unit is picked with it.
        final next = currentPicked(res.line, _pickedByLine) + 1;
        final saved = !canEdit || await _savePicked(d.id, res.line.id, next > res.line.quantity ? res.line.quantity : next, lotName: res.lotCode);
        if (!saved || !mounted) return;
        setState(() {
          _assignedLots[res.line.id] = res.lotCode;
          _pickedByLine[res.line.id] = next > res.line.quantity ? res.line.quantity : next;
        });
        _snack('Lot ${res.lotCode} set on ${res.line.productName}');
      case ScanMatchWrongLocation():
        _snack('${res.productName} is not in ${res.activeLocationCode}', error: true);
      case ScanMatchOverScan():
        final confirm = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('Over-scan warning'),
            content: Text('${res.line.productName} is already at ${_fmtQty(res.line.quantity)}. Pick ${_fmtQty(res.nextPicked)} anyway?'),
            actions: [
              TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Keep planned')),
              FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Pick anyway')),
            ],
          ),
        );
        if (confirm != true || !mounted) return;
        setState(() {
          _pickedByLine[res.line.id] = res.nextPicked;
          _allowOverByLine[res.line.id] = true;
        });
        if (canEdit) await _savePicked(d.id, res.line.id, res.nextPicked, allowOver: true);
      case ScanMatchUnknown():
        _snack('Unknown barcode: ${res.code}', error: true);
    }
  }

  Future<void> _run(Future<String> Function() action) async {
    setState(() => _busy = true);
    try {
      final message = await action();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
      ref.invalidate(operationDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _printTransfer(TransferPrintDoc doc) async {
    setState(() => _busy = true);
    try {
      final printData = await ref.read(operationsRepositoryProvider).getPrintData(widget.id);
      final bytes = await buildTransferPdfBytes(printData, doc: doc);
      if (!mounted) return;
      await Printing.layoutPdf(onLayout: (_) async => bytes, name: '${printData.detail.name}-${doc.name}.pdf');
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
    final detail = ref.watch(operationDetailProvider(widget.id));
    final loaded = detail.asData?.value;
    final scannerSettings = ref.watch(scannerSettingsProvider);
    final canEdit = auth.hasPermission('edit_transfers');
    return Scaffold(
      appBar: AppBar(
        title: Text(loaded?.name ?? 'Operation'),
        actions: [
          if (loaded != null && !loaded.finished && !loaded.waiting)
            IconButton(
              icon: const Icon(Icons.qr_code_scanner),
              tooltip: 'Scan barcode',
              onPressed: _busy ? null : () => _scanLoop(loaded, canEdit),
            ),
          if (loaded != null)
            PopupMenuButton<TransferPrintDoc>(
              icon: const Icon(Icons.print_outlined),
              tooltip: 'Print / Share PDF',
              enabled: !_busy,
              onSelected: _printTransfer,
              itemBuilder: (_) => [
                for (final doc in transferPrintOptions(loaded))
                  PopupMenuItem(
                    value: doc,
                    child: Text(switch (doc) {
                      TransferPrintDoc.delivery => 'Delivery slip',
                      TransferPrintDoc.picking => 'Picking list',
                      TransferPrintDoc.packing => 'Packing slip',
                    }),
                  ),
              ],
            ),
        ],
      ),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(operationDetailProvider(widget.id))),
        data: (d) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(operationDetailProvider(widget.id)),
          child: ListView(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 96),
            children: [
              Text('${d.label} · ${d.state.replaceAll('_', ' ')}', style: const TextStyle(fontWeight: FontWeight.w600)),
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
              if (!d.finished && !d.waiting && scannerSettings.hardwareScannerMode) ...[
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
                    _handleScan(v, d, canEdit);
                    _wedgeFocus.requestFocus();
                  },
                ),
              ],
              if (d.chain.length > 1) ...[
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final s in d.chain)
                      Chip(
                        visualDensity: VisualDensity.compact,
                        avatar: Icon(
                          s.state == 'done' ? Icons.check_circle : (s.id == d.id ? Icons.radio_button_checked : Icons.radio_button_unchecked),
                          size: 16,
                          color: s.state == 'done' ? AppColors.success : null,
                        ),
                        label: Text('${stepLabels[s.step] ?? 'Step'} · ${s.name}'),
                      ),
                  ],
                ),
              ],
              if (d.availabilityText != null)
                Card(
                  child: ListTile(
                    dense: true,
                    leading: Icon(Icons.inventory_2_outlined, color: d.availability == 'available' ? AppColors.success : AppColors.warning),
                    title: Text(d.availabilityText!),
                    trailing: d.availability != 'available' && canEdit
                        ? TextButton(
                            onPressed: _busy
                                ? null
                                : () => _run(() async {
                                      await ref.read(operationsRepositoryProvider).reserve(d.id);
                                      return 'Availability checked';
                                    }),
                            child: const Text('Check availability'),
                          )
                        : null,
                  ),
                ),
              if (d.proof != null || (d.takesProof && auth.hasPermission('validate_transfers')))
                Card(
                  child: ListTile(
                    dense: true,
                    leading: Icon(d.proof != null ? Icons.verified : Icons.draw_outlined, color: d.proof != null ? AppColors.success : null),
                    title: Text(d.proof?.summary ?? 'No proof of delivery yet'),
                    subtitle: d.proof?.capturedAt == null
                        ? const Text('At the customer: their name, signature and photos')
                        : Text('${MaterialLocalizations.of(context).formatShortDate(d.proof!.capturedAt!)} '
                            '${TimeOfDay.fromDateTime(d.proof!.capturedAt!).format(context)}'
                            '${d.proof!.capturedByName != null ? ' · by ${d.proof!.capturedByName}' : ''}'),
                    trailing: d.takesProof && auth.hasPermission('validate_transfers')
                        ? TextButton(
                            onPressed: _busy
                                ? null
                                : () async {
                                    final saved = await Navigator.of(context).push<bool>(MaterialPageRoute(
                                      builder: (_) => DeliveryProofScreen(transferId: d.id, transferName: d.name),
                                    ));
                                    if (saved == true && mounted) ref.invalidate(operationDetailProvider(widget.id));
                                  },
                            child: Text(d.proof == null ? 'Proof of delivery' : 'Take again'),
                          )
                        : null,
                  ),
                ),
              if (d.waiting)
                const Card(
                  child: ListTile(
                    leading: Icon(Icons.hourglass_top, color: AppColors.warning),
                    title: Text('Waiting for the step before'),
                    subtitle: Text('When that one is done its lines come here, lots included.'),
                  ),
                ),
              const SizedBox(height: 8),
              for (final l in d.lines)
                Card(
                  child: ListTile(
                    title: Text(l.productName),
                    subtitle: Text([
                      l.route,
                      ?(_assignedLots[l.id] ?? l.lotName),
                      if (l.needsLot && !_assignedLots.containsKey(l.id)) 'needs a lot/serial',
                    ].join(' · ')),
                    trailing: Text(
                      '${_fmtQty(currentPicked(l, _pickedByLine))} / ${_fmtQty(l.quantity)}',
                      style: TextStyle(
                        fontWeight: FontWeight.w600,
                        color: currentPicked(l, _pickedByLine) >= l.quantity ? AppColors.success : null,
                      ),
                    ),
                  ),
                ),
              if (d.lines.isEmpty) const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('No lines.'))),
            ],
          ),
        ),
      ),
      bottomNavigationBar: detail.asData?.value == null
          ? null
          : _actions(detail.asData!.value, auth.hasPermission('validate_transfers'), auth.hasPermission('edit_transfers')),
    );
  }

  Widget? _actions(OperationDetail d, bool canValidate, bool canEdit) {
    if (d.finished || d.waiting) return null;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(
          children: [
            if (canEdit && d.outbound && d.needsLots)
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _busy
                      ? null
                      : () => _run(() async {
                            await ref.read(operationsRepositoryProvider).assignLots(d.id);
                            return 'Lots picked first expiry first out';
                          }),
                  icon: const Icon(Icons.sell_outlined),
                  label: const Text('Assign lots'),
                ),
              ),
            if (canEdit && d.outbound && d.needsLots && canValidate) const SizedBox(width: 8),
            if (canValidate)
              Expanded(
                child: FilledButton.icon(
                  onPressed: _busy || d.lines.isEmpty
                      ? null
                      : () async {
                          if (!await _confirmPicked(d)) return;
                          await _run(() async {
                            final repo = ref.read(operationsRepositoryProvider);
                            for (final entry in _pickedByLine.entries) {
                              await repo.setMovePicked(
                                d.id,
                                entry.key,
                                entry.value,
                                allowOver: _allowOverByLine[entry.key] ?? false,
                              );
                            }
                            final message = doneMessage(await repo.validate(d.id));
                            _pickedByLine.clear();
                            _allowOverByLine.clear();
                            return message;
                          });
                        },
                  icon: _busy
                      ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Icon(Icons.check_circle_outline),
                  label: const Text('Mark done'),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
