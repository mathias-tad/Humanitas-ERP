import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:printing/printing.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/operation_models.dart';
import '../providers/operations_providers.dart';
import '../services/transfer_pdf_builder.dart';

/// To do (Home -> Quick Actions -> To do): the receipts, picks, packs, stores and deliveries that
/// can be done now, so a picker can work from the phone. Open one, check the lines, mark it done.
class OperationsScreen extends ConsumerStatefulWidget {
  const OperationsScreen({super.key});

  @override
  ConsumerState<OperationsScreen> createState() => _OperationsScreenState();
}

class _OperationsScreenState extends ConsumerState<OperationsScreen> {
  String _step = '';

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_transfers')) {
      return Scaffold(appBar: AppBar(title: const Text('To do')), body: const Center(child: Text('Access denied')));
    }
    final page = ref.watch(operationsProvider(_step));
    final all = ref.watch(operationsProvider('')).asData?.value.counts ?? const <String, int>{};
    return Scaffold(
      appBar: AppBar(title: const Text('To do')),
      body: Column(
        children: [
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
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(children: [ProductsErrorView(error: e, onRetry: () => ref.invalidate(operationsProvider(_step)))]),
                data: (p) => p.rows.isEmpty
                    ? ListView(children: const [
                        Padding(
                          padding: EdgeInsets.all(32),
                          child: Center(child: Text('Nothing to do right now.', style: TextStyle(color: AppColors.textSecondaryLight))),
                        ),
                      ])
                    : ListView.separated(
                        padding: const EdgeInsets.only(bottom: 32),
                        itemCount: p.rows.length,
                        separatorBuilder: (_, _) => const Divider(height: 1),
                        itemBuilder: (_, i) {
                          final o = p.rows[i];
                          return ListTile(
                            leading: Icon(_icon(o.step, o.transferType), color: o.late ? AppColors.error : AppColors.primary),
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

  Future<void> _run(Future<String> Function() action) async {
    setState(() => _busy = true);
    try {
      final message = await action();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
      ref.invalidate(operationDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error));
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
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final detail = ref.watch(operationDetailProvider(widget.id));
    final loaded = detail.asData?.value;
    return Scaffold(
      appBar: AppBar(
        title: Text(loaded?.name ?? 'Operation'),
        actions: [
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
                    subtitle: Text([l.route, if (l.lotName != null) l.lotName!, if (l.needsLot) 'needs a lot/serial'].join(' · ')),
                    trailing: Text(l.quantity == l.quantity.roundToDouble() ? l.quantity.toStringAsFixed(0) : l.quantity.toStringAsFixed(2),
                        style: const TextStyle(fontWeight: FontWeight.w600)),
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
                      : () => _run(() async => doneMessage(await ref.read(operationsRepositoryProvider).validate(d.id))),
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
