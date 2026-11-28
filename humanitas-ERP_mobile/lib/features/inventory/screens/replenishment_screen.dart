import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/replenishment_models.dart';
import '../providers/replenishment_providers.dart';

/// Replenishment (Home -> Quick Actions -> Reorder): what needs ordering in each warehouse, with the
/// quantity, forecast and days of cover; Order makes the draft receipt or internal transfer.
class ReplenishmentScreen extends ConsumerStatefulWidget {
  const ReplenishmentScreen({super.key});

  @override
  ConsumerState<ReplenishmentScreen> createState() => _ReplenishmentScreenState();
}

class _ReplenishmentScreenState extends ConsumerState<ReplenishmentScreen> {
  String _filter = 'to_order';
  bool _busy = false;

  static const _tabs = <String, String>{'to_order': 'To order', 'all': 'All rules', 'snoozed': 'Snoozed'};

  void _refresh() => ref.invalidate(replenishmentProvider);

  Future<void> _run(Future<String> Function() action) async {
    setState(() => _busy = true);
    try {
      final message = await action();
      if (!mounted) return;
      _refresh();
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _order(ReorderRule r) async {
    final quantity = await showDialog<double>(context: context, builder: (_) => _QuantityDialog(rule: r));
    if (quantity == null || !mounted) return;
    final repo = ref.read(replenishmentRepositoryProvider);
    await _run(() async => (await repo.order(r.id, quantity: quantity == r.qtyToOrder ? null : quantity)).message);
  }

  Future<void> _orderAll() async {
    final repo = ref.read(replenishmentRepositoryProvider);
    await _run(() async => (await repo.orderAll()).message);
  }

  Future<void> _snooze(ReorderRule r) async {
    final period = await showModalBottomSheet<String>(
      context: context,
      builder: (_) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (r.isSnoozed)
            ListTile(leading: const Icon(Icons.notifications_active_outlined), title: const Text('End snooze'), onTap: () => Navigator.of(context).pop('none'))
          else ...[
            ListTile(leading: const Icon(Icons.snooze), title: const Text('Snooze 1 day'), onTap: () => Navigator.of(context).pop('day')),
            ListTile(leading: const Icon(Icons.snooze), title: const Text('Snooze 1 week'), onTap: () => Navigator.of(context).pop('week')),
            ListTile(leading: const Icon(Icons.snooze), title: const Text('Snooze 1 month'), onTap: () => Navigator.of(context).pop('month')),
          ],
        ]),
      ),
    );
    if (period == null || !mounted) return;
    final repo = ref.read(replenishmentRepositoryProvider);
    await _run(() async {
      await repo.snooze(r.id, period);
      return period == 'none' ? 'Snooze ended' : 'Snoozed for a $period';
    });
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_reorder_rules')) {
      return Scaffold(appBar: AppBar(title: const Text('Reorder')), body: const Center(child: Text('Access denied')));
    }
    final canOrder = auth.hasPermission('order_replenishment');
    final canEdit = auth.hasPermission('edit_reorder_rules');
    final page = ref.watch(replenishmentProvider(_filter));
    final counts = page.asData?.value.counts ?? const <String, int>{};
    return Scaffold(
      appBar: AppBar(
        title: const Text('Reorder'),
        actions: [
          if (canOrder && _filter == 'to_order' && (counts['to_order'] ?? 0) > 0)
            TextButton(onPressed: _busy ? null : _orderAll, child: const Text('Order all')),
        ],
      ),
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(8, 8, 8, 4),
            child: Row(children: [
              for (final t in _tabs.entries)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ChoiceChip(
                    label: Text((counts[t.key == 'all' ? 'all_rules' : t.key] ?? 0) > 0 ? '${t.value} ${counts[t.key == 'all' ? 'all_rules' : t.key]}' : t.value),
                    selected: _filter == t.key,
                    onSelected: (_) => setState(() => _filter = t.key),
                  ),
                ),
            ]),
          ),
          if (_busy) const LinearProgressIndicator(minHeight: 2),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async => _refresh(),
              child: page.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(children: [ProductsErrorView(error: e, onRetry: _refresh)]),
                data: (p) {
                  if (p.rules.isEmpty) {
                    return ListView(children: [
                      const SizedBox(height: 80),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 32),
                        child: Text(
                          _filter == 'to_order'
                              ? 'Nothing needs ordering: every product is at or above its minimum.'
                              : 'No reordering rules here. Rules are added on the web (Inventory -> Replenishment).',
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ]);
                  }
                  return ListView.separated(
                    padding: const EdgeInsets.only(bottom: 32),
                    itemCount: p.rules.length,
                    separatorBuilder: (_, _) => const Divider(height: 1),
                    itemBuilder: (context, i) {
                      final r = p.rules[i];
                      return ListTile(
                        title: Text(r.productName),
                        subtitle: Text([
                          [r.warehouseName ?? '', r.routeLabel].where((s) => s.isNotEmpty).join(' · '),
                          '${r.ruleLabel} · ${r.triggerMode == 'auto' ? 'automatic' : 'manual'}',
                          r.figures,
                          if (r.isSnoozed) 'Snoozed until ${r.snoozedUntil ?? ''}',
                        ].join('\n')),
                        isThreeLine: true,
                        trailing: r.needsOrder && canOrder
                            ? FilledButton(onPressed: _busy ? null : () => _order(r), child: Text('Order ${qtyText(r.qtyToOrder)}'))
                            : Text(r.needsOrder ? qtyText(r.qtyToOrder) : '—', style: const TextStyle(color: AppColors.textSecondaryLight)),
                        onLongPress: canEdit && !_busy ? () => _snooze(r) : null,
                      );
                    },
                  );
                },
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _QuantityDialog extends StatefulWidget {
  final ReorderRule rule;

  const _QuantityDialog({required this.rule});

  @override
  State<_QuantityDialog> createState() => _QuantityDialogState();
}

class _QuantityDialogState extends State<_QuantityDialog> {
  late final TextEditingController _qty = TextEditingController(text: qtyText(widget.rule.qtyToOrder));

  @override
  void dispose() {
    _qty.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final value = double.tryParse(_qty.text.replaceAll(',', '.'));
    final r = widget.rule;
    return AlertDialog(
      title: Text('Order ${r.productName}'),
      content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('${r.routeLabel}${r.arrivalDate == null ? '' : ' · arrives ${r.arrivalDate}'}'),
        const SizedBox(height: 12),
        TextField(
          controller: _qty,
          autofocus: true,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]'))],
          onChanged: (_) => setState(() {}),
          decoration: const InputDecoration(labelText: 'Quantity'),
        ),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Back')),
        FilledButton(onPressed: value == null || value <= 0 ? null : () => Navigator.of(context).pop(value), child: const Text('Order')),
      ],
    );
  }
}
