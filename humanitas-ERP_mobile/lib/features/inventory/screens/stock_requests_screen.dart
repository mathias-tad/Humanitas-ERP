import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../providers/stock_request_providers.dart';

/// Stock requests (Home -> Quick Actions -> Requests, featureslist §2): warehouses asking each
/// other for stock. Open one to submit it, or to approve (as asked) or reject it. Requests are
/// written, and quantities changed at approval, on the web.
class StockRequestsScreen extends ConsumerStatefulWidget {
  const StockRequestsScreen({super.key});

  @override
  ConsumerState<StockRequestsScreen> createState() => _StockRequestsScreenState();
}

class _StockRequestsScreenState extends ConsumerState<StockRequestsScreen> {
  String _state = 'open';

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_stock_requests')) {
      return Scaffold(appBar: AppBar(title: const Text('Stock requests')), body: const Center(child: Text('Access denied')));
    }
    final list = ref.watch(stockRequestListProvider(_state));
    return Scaffold(
      appBar: AppBar(title: const Text('Stock requests')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'open', label: Text('Open')),
                ButtonSegment(value: 'approved', label: Text('Approved')),
                ButtonSegment(value: 'all', label: Text('All')),
              ],
              selected: {_state},
              showSelectedIcon: false,
              onSelectionChanged: (s) => setState(() => _state = s.first),
            ),
          ),
          Expanded(
            child: list.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(stockRequestListProvider(_state))),
              data: (rows) => rows.isEmpty
                  ? const Center(child: Text('No stock requests here.'))
                  : RefreshIndicator(
                      onRefresh: () async => ref.invalidate(stockRequestListProvider(_state)),
                      child: ListView(
                        padding: const EdgeInsets.all(12),
                        children: [
                          for (final r in rows)
                            Card(
                              child: ListTile(
                                leading: Icon(Icons.move_up_outlined, color: Theme.of(context).colorScheme.primary),
                                title: Text(r.name),
                                subtitle: Text(
                                  '${r.route}\n${r.lineCount} product${r.lineCount == 1 ? '' : 's'}'
                                  '${r.neededBy != null ? ' · by ${r.neededBy}' : ''}${r.requestedByName != null ? ' · ${r.requestedByName}' : ''}',
                                ),
                                isThreeLine: true,
                                trailing: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Text(r.stateLabel, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600)),
                                    if (r.fulfilmentLabel != null)
                                      Text(r.fulfilmentLabel!, style: const TextStyle(fontSize: 11, color: AppColors.textSecondaryLight)),
                                  ],
                                ),
                                onTap: () async {
                                  await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => StockRequestDetailScreen(id: r.id)));
                                  ref.invalidate(stockRequestListProvider(_state));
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

/// One request: its lines with what both warehouses hold, and Submit / Approve / Reject / Cancel.
class StockRequestDetailScreen extends ConsumerStatefulWidget {
  final String id;
  const StockRequestDetailScreen({super.key, required this.id});

  @override
  ConsumerState<StockRequestDetailScreen> createState() => _StockRequestDetailScreenState();
}

class _StockRequestDetailScreenState extends ConsumerState<StockRequestDetailScreen> {
  bool _busy = false;

  Future<void> _act(String action, {String? note}) async {
    setState(() => _busy = true);
    try {
      final r = await ref.read(stockRequestRepositoryProvider).act(widget.id, action, note: note);
      if (!mounted) return;
      final text = switch (action) {
        'submit' => '${r.row.name} sent for approval',
        'approve' => '${r.row.name} approved${r.transferName != null ? '; transfer ${r.transferName} created' : ''}',
        'reject' => '${r.row.name} rejected',
        _ => '${r.row.name} cancelled',
      };
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
      ref.invalidate(stockRequestDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reject() async {
    final controller = TextEditingController();
    final note = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Reject the request'),
        content: TextField(controller: controller, autofocus: true, maxLines: 3, decoration: const InputDecoration(labelText: 'Why')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, controller.text.trim()), child: const Text('Reject')),
        ],
      ),
    );
    controller.dispose();
    if (note != null && note.isNotEmpty) await _act('reject', note: note);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final detail = ref.watch(stockRequestDetailProvider(widget.id));
    final d = detail.asData?.value;
    final state = d?.row.state;
    return Scaffold(
      appBar: AppBar(title: Text(d?.row.name ?? 'Stock request')),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(stockRequestDetailProvider(widget.id))),
        data: (d) => ListView(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 96),
          children: [
            Text(d.row.route, style: const TextStyle(fontWeight: FontWeight.w600)),
            Text([d.row.stateLabel, ?d.row.fulfilmentLabel, if (d.row.neededBy != null) 'needed by ${d.row.neededBy}'].join(' · '),
                style: const TextStyle(color: AppColors.textSecondaryLight)),
            if (d.row.reason != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(d.row.reason!)),
            if (d.decisionNote != null)
              Card(child: ListTile(leading: const Icon(Icons.info_outline), title: Text(d.decisionNote!))),
            if (d.transferName != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Transfer ${d.transferName}')),
            const SizedBox(height: 12),
            for (final l in d.lines)
              Card(
                child: ListTile(
                  title: Text(l.productName),
                  subtitle: Text(
                    'Here: ${l.onHandRequesting.toStringAsFixed(0)}'
                    '${l.onHandSupplying != null ? ' · at supplier: ${l.onHandSupplying!.toStringAsFixed(0)}' : ''}'
                    '${l.notes != null ? '\n${l.notes}' : ''}',
                  ),
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(l.quantityText, style: const TextStyle(fontWeight: FontWeight.w700)),
                      if (l.approvedQuantity != null) Text('sent ${l.approvedQuantity!.toStringAsFixed(0)}', style: const TextStyle(fontSize: 11)),
                      if (l.shortAtSupplier > 0 && d.row.state == 'submitted')
                        Text('short ${l.shortAtSupplier.toStringAsFixed(0)}', style: const TextStyle(fontSize: 11, color: AppColors.error)),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
      bottomNavigationBar: d == null
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Row(children: [
                  if (state == 'draft' && auth.hasPermission('edit_stock_requests'))
                    Expanded(child: FilledButton(onPressed: _busy ? null : () => _act('submit'), child: const Text('Submit'))),
                  if (state == 'submitted' && auth.hasPermission('approve_stock_requests')) ...[
                    Expanded(child: OutlinedButton(onPressed: _busy ? null : _reject, child: const Text('Reject'))),
                    const SizedBox(width: 8),
                    Expanded(
                      child: FilledButton(
                        // Approving as asked needs the supplying warehouse; changing it or the quantities is done on the web.
                        onPressed: _busy || d.row.supplyingWarehouseId == null ? null : () => _act('approve'),
                        child: const Text('Approve'),
                      ),
                    ),
                  ],
                  if ((state == 'draft' || state == 'submitted') && auth.hasPermission('cancel_stock_requests')) ...[
                    const SizedBox(width: 8),
                    IconButton(
                      tooltip: 'Cancel request',
                      icon: const Icon(Icons.cancel_outlined, color: AppColors.error),
                      onPressed: _busy ? null : () => _act('cancel'),
                    ),
                  ],
                ]),
              ),
            ),
    );
  }
}
