import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/manufacturing_order.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

/// Manufacturing order detail: header, action buttons, tabs for components,
/// produced, and work orders (AGENTS.md rules 3, 28).
class ManufacturingOrderDetailScreen extends ConsumerStatefulWidget {
  final String orderId;

  const ManufacturingOrderDetailScreen({super.key, required this.orderId});

  @override
  ConsumerState<ManufacturingOrderDetailScreen> createState() =>
      _ManufacturingOrderDetailScreenState();
}

class _ManufacturingOrderDetailScreenState
    extends ConsumerState<ManufacturingOrderDetailScreen> {
  bool _busy = false;

  Future<void> _doAction(
    Future<ManufacturingOrder> Function() action,
    String successMsg,
  ) async {
    setState(() => _busy = true);
    try {
      await action();
      ref.invalidate(moDetailProvider(widget.orderId));
      if (!mounted) return;
      showMfgSnack(context, successMsg);
    } on ManufacturingApiException catch (e) {
      if (!mounted) return;
      showMfgSnack(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _produce(ManufacturingOrder mo) async {
    final qtyCtrl = TextEditingController(text: _qty(mo.remainingQty));
    final result = await showDialog<double>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Record Production'),
        content: TextField(
          controller: qtyCtrl,
          keyboardType:
              const TextInputType.numberWithOptions(decimal: true),
          decoration: const InputDecoration(
            labelText: 'Quantity produced',
            border: OutlineInputBorder(),
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () {
              final q = double.tryParse(qtyCtrl.text.replaceAll(',', '.'));
              Navigator.of(ctx).pop(q);
            },
            child: const Text('Record'),
          ),
        ],
      ),
    );
    qtyCtrl.dispose();
    if (result == null || result <= 0) return;
    await _doAction(
      () => ref
          .read(manufacturingRepositoryProvider)
          .produceOrder(widget.orderId, quantity: result),
      'Production recorded',
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final orderAsync = ref.watch(moDetailProvider(widget.orderId));

    return Scaffold(
      appBar: AppBar(
        title: Text(orderAsync.asData?.value.reference ?? 'Manufacturing Order'),
      ),
      body: orderAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ManufacturingErrorView(
          error: e,
          onRetry: () => ref.invalidate(moDetailProvider(widget.orderId)),
        ),
        data: (mo) => _OrderContent(
          mo: mo,
          auth: auth,
          busy: _busy,
          onConfirm: () => _doAction(
            () => ref.read(manufacturingRepositoryProvider).confirmOrder(mo.id),
            'Order confirmed',
          ),
          onStart: () => _doAction(
            () => ref.read(manufacturingRepositoryProvider).startOrder(mo.id),
            'Production started',
          ),
          onProduce: () => _produce(mo),
          onDone: () => _doAction(
            () => ref.read(manufacturingRepositoryProvider).markDone(mo.id),
            'Order completed',
          ),
          onCancel: () => _doAction(
            () => ref.read(manufacturingRepositoryProvider).cancelOrder(mo.id),
            'Order cancelled',
          ),
        ),
      ),
    );
  }
}

class _OrderContent extends StatelessWidget {
  final ManufacturingOrder mo;
  final dynamic auth;
  final bool busy;
  final VoidCallback onConfirm;
  final VoidCallback onStart;
  final VoidCallback onProduce;
  final VoidCallback onDone;
  final VoidCallback onCancel;

  const _OrderContent({
    required this.mo,
    required this.auth,
    required this.busy,
    required this.onConfirm,
    required this.onStart,
    required this.onProduce,
    required this.onDone,
    required this.onCancel,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    bool can(String p) => auth.hasPermission(p) as bool;
    final canConfirm = mo.state == 'draft' && can('confirm_manufacturing_orders');
    final canStart = mo.state == 'confirmed' && can('start_manufacturing_orders');
    final canProduce = (mo.state == 'confirmed' || mo.state == 'progress') && can('produce_manufacturing_orders');
    // Done needs the full quantity produced (the server refuses less: no backorders yet).
    final canDone = canProduce && mo.quantity > 0 && mo.producedQty >= mo.quantity;
    // Once something is produced the order can only be finished, not cancelled.
    final canCancel = mo.state != 'done' && mo.state != 'cancelled' && mo.producedQty == 0 &&
        can('cancel_manufacturing_orders');
    final hasActions = canConfirm || canStart || canProduce || canDone || canCancel;
    final dateFmt = DateFormat('d MMM y, HH:mm');

    return DefaultTabController(
      length: 3,
      child: Column(
        children: [
          // ── Header ──────────────────────────────────────────────
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        mo.reference,
                        style: Theme.of(context)
                            .textTheme
                            .titleLarge
                            ?.copyWith(fontWeight: FontWeight.w700),
                      ),
                    ),
                    MoStateBadge(state: mo.state),
                  ],
                ),
                const SizedBox(height: 8),
                _DetailRow('Product', mo.productName),
                if (mo.bomReference != null)
                  _DetailRow('BoM', mo.bomReference!),
                _DetailRow(
                  'Quantity',
                  '${_qty(mo.producedQty)} / ${_qty(mo.quantity)} ${mo.unitLabel ?? ''}',
                ),
                _DetailRow('Priority', mo.priorityLabel),
                _DetailRow('Components from', mo.locationSrcName ?? 'Default'),
                _DetailRow('Finished products to', mo.locationDestName ?? 'Default'),
                if (mo.scheduledStart != null)
                  _DetailRow('Scheduled', _tryFmt(dateFmt, mo.scheduledStart)),
                if (mo.scheduledEnd != null)
                  _DetailRow('Deadline', _tryFmt(dateFmt, mo.scheduledEnd)),
                if (mo.actualStart != null)
                  _DetailRow('Started', _tryFmt(dateFmt, mo.actualStart)),
                if (mo.actualEnd != null)
                  _DetailRow('Finished', _tryFmt(dateFmt, mo.actualEnd)),
                if (mo.origin != null && mo.origin!.isNotEmpty)
                  _DetailRow('Source', mo.origin!),
                if (mo.notes != null && mo.notes!.isNotEmpty)
                  _DetailRow('Notes', mo.notes!),
                if (mo.exciseAmount != null && mo.exciseAmount! > 0)
                  _DetailRow(
                    'Excise Tax',
                    NumberFormat.currency(symbol: 'ETB ', decimalDigits: 2)
                        .format(mo.exciseAmount),
                  ),

                // ── Progress bar ──────────────────────────────────
                if (mo.progress > 0 && mo.state != 'done') ...[
                  const SizedBox(height: 10),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: LinearProgressIndicator(
                      value: mo.progress,
                      minHeight: 6,
                      backgroundColor: cs.outlineVariant.withValues(alpha: 0.3),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    '${(mo.progress * 100).toStringAsFixed(0)}% complete',
                    style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant),
                  ),
                ],

                // ── Action buttons ────────────────────────────────
                if (hasActions) ...[
                  const SizedBox(height: 14),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      if (canConfirm)
                        FilledButton.icon(
                          onPressed: busy ? null : onConfirm,
                          icon: const Icon(Icons.check),
                          label: const Text('Confirm'),
                        ),
                      if (canStart)
                        FilledButton.icon(
                          onPressed: busy ? null : onStart,
                          icon: const Icon(Icons.play_arrow),
                          label: const Text('Start'),
                        ),
                      if (canProduce)
                        FilledButton.icon(
                          onPressed: busy ? null : onProduce,
                          icon: const Icon(Icons.add_box_outlined),
                          label: const Text('Produce'),
                        ),
                      if (canDone)
                        OutlinedButton.icon(
                          onPressed: busy ? null : onDone,
                          icon: const Icon(Icons.done_all),
                          label: const Text('Mark Done'),
                        ),
                      if (canCancel)
                        OutlinedButton.icon(
                          onPressed: busy ? null : onCancel,
                          icon: Icon(Icons.cancel_outlined, color: cs.error),
                          label: Text('Cancel',
                              style: TextStyle(color: cs.error)),
                        ),
                    ],
                  ),
                ],
              ],
            ),
          ),

          // ── Tabs ────────────────────────────────────────────────
          const TabBar(
            tabs: [
              Tab(text: 'Components'),
              Tab(text: 'Produced'),
              Tab(text: 'Work Orders'),
            ],
          ),
          Expanded(
            child: TabBarView(
              children: [
                _ComponentsTab(lines: mo.consumeLines),
                _ProducedTab(lines: mo.produceLines),
                _WorkOrdersTab(moId: mo.id, count: mo.workOrderCount),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _DetailRow extends StatelessWidget {
  final String label;
  final String value;

  const _DetailRow(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 110,
            child: Text(label,
                style: TextStyle(
                    color: Theme.of(context).colorScheme.onSurfaceVariant)),
          ),
          Expanded(
              child:
                  Text(value, style: const TextStyle(fontWeight: FontWeight.w500))),
        ],
      ),
    );
  }
}

// ── Components tab ───────────────────────────────────────────────

class _ComponentsTab extends StatelessWidget {
  final List<ConsumeLine> lines;

  const _ComponentsTab({required this.lines});

  @override
  Widget build(BuildContext context) {
    if (lines.isEmpty) {
      return const Center(child: Text('No components'));
    }
    return ListView.separated(
      padding: const EdgeInsets.all(12),
      itemCount: lines.length,
      separatorBuilder: (_, _) => const Divider(height: 1),
      itemBuilder: (_, i) {
        final l = lines[i];
        return ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(l.productName),
          subtitle: Text([
            if (l.sku != null) l.sku!,
            if (l.lotName != null) 'Lot: ${l.lotName}',
          ].join(' · ')),
          trailing: Text(
            '${_qty(l.consumedQty)} / ${_qty(l.plannedQty)} ${l.unitLabel ?? ''}',
            style: TextStyle(
              fontWeight: FontWeight.w600,
              color: l.consumedQty >= l.plannedQty
                  ? Colors.green
                  : Theme.of(context).colorScheme.onSurface,
            ),
          ),
        );
      },
    );
  }
}

// ── Produced tab ─────────────────────────────────────────────────

class _ProducedTab extends StatelessWidget {
  final List<ProduceLine> lines;

  const _ProducedTab({required this.lines});

  @override
  Widget build(BuildContext context) {
    if (lines.isEmpty) {
      return const Center(child: Text('No produced items'));
    }
    return ListView.separated(
      padding: const EdgeInsets.all(12),
      itemCount: lines.length,
      separatorBuilder: (_, _) => const Divider(height: 1),
      itemBuilder: (_, i) {
        final l = lines[i];
        return ListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(l.productName),
          subtitle: Text([
            if (l.isByproduct) 'By-product',
            if (l.lotName != null) 'Lot: ${l.lotName}',
            if (l.createdAt != null) _tryFmt(DateFormat('d MMM y, HH:mm'), l.createdAt),
          ].join(' · ')),
          trailing: Text(
            '${_qty(l.producedQty)} ${l.unitLabel ?? ''}',
            style: const TextStyle(fontWeight: FontWeight.w600),
          ),
        );
      },
    );
  }
}

// ── Work Orders tab ──────────────────────────────────────────────

class _WorkOrdersTab extends ConsumerWidget {
  final String moId;
  final int count;

  const _WorkOrdersTab({required this.moId, required this.count});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (count == 0) {
      return const Center(child: Text('No work orders'));
    }
    final woAsync = ref.watch(workOrderListProvider(
        (search: null, state: null, moId: moId, page: 1)));
    return woAsync.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => ManufacturingErrorView(
        error: e,
        onRetry: () => ref.invalidate(workOrderListProvider(
            (search: null, state: null, moId: moId, page: 1))),
      ),
      data: (page) {
        if (page.items.isEmpty) {
          return const Center(child: Text('No work orders'));
        }
        return ListView.separated(
          padding: const EdgeInsets.all(12),
          itemCount: page.items.length,
          separatorBuilder: (_, _) => const Divider(height: 1),
          itemBuilder: (_, i) {
            final wo = page.items[i];
            return ListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(wo.name),
              subtitle: Text(wo.workCenterName),
              trailing: WoStateBadge(state: wo.state),
            );
          },
        );
      },
    );
  }
}

// ── Helpers ──────────────────────────────────────────────────────

String _qty(double v) =>
    v == v.roundToDouble()
        ? v.toStringAsFixed(0)
        : v.toStringAsFixed(2).replaceFirst(RegExp(r'0+$'), '');

String _tryFmt(DateFormat fmt, String? iso) {
  if (iso == null) return '';
  final d = DateTime.tryParse(iso);
  return d == null ? iso : fmt.format(d);
}
