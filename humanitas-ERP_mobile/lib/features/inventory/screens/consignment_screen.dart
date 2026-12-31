import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/stock_route_models.dart';
import '../providers/stock_route_providers.dart';

class ConsignmentScreen extends ConsumerWidget {
  const ConsignmentScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_consignment_stock')) {
      return Scaffold(appBar: AppBar(title: const Text('Consignment Stock')), body: const Center(child: Text('Access denied')));
    }
    final page = ref.watch(consignmentListProvider);
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Consignment Stock')),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(consignmentListProvider),
        child: page.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => ListView(children: [ProductsErrorView(error: e, onRetry: () => ref.invalidate(consignmentListProvider))]),
          data: (p) {
            if (p.rows.isEmpty) {
              return ListView(children: const [
                SizedBox(height: 80),
                Padding(padding: EdgeInsets.symmetric(horizontal: 32), child: Text('No consignment stock. Vendor-owned goods appear here.', textAlign: TextAlign.center)),
              ]);
            }
            return ListView.separated(
              padding: const EdgeInsets.only(bottom: 32),
              itemCount: p.rows.length + 1,
              separatorBuilder: (_, _) => const Divider(height: 1),
              itemBuilder: (context, i) {
                if (i == 0) {
                  return ListTile(title: Text('${p.total} row${p.total == 1 ? '' : 's'}', style: theme.textTheme.labelMedium));
                }
                final r = p.rows[i - 1];
                return ListTile(
                  title: Text(r.productName, maxLines: 1, overflow: TextOverflow.ellipsis),
                  subtitle: Text(
                    '${r.warehouseName} · ${r.locationName}\nOwner: ${r.ownerName ?? r.ownerId}${r.lotName != null ? ' · Lot ${r.lotName}' : ''}',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(qtyText(r.quantity), style: theme.textTheme.titleSmall?.copyWith(fontFeatures: const [FontFeature.tabularFigures()])),
                      Text(moneyText(r.unitCost), style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.outline)),
                    ],
                  ),
                  onTap: auth.hasPermission('consume_consignment_stock') && r.quantity > 0
                      ? () => _showConsumeSheet(context, ref, r)
                      : null,
                );
              },
            );
          },
        ),
      ),
    );
  }

  void _showConsumeSheet(BuildContext context, WidgetRef ref, ConsignmentRow row) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _ConsumeSheet(row: row, ref: ref),
    );
  }
}

class _ConsumeSheet extends StatefulWidget {
  final ConsignmentRow row;
  final WidgetRef ref;

  const _ConsumeSheet({required this.row, required this.ref});

  @override
  State<_ConsumeSheet> createState() => _ConsumeSheetState();
}

class _ConsumeSheetState extends State<_ConsumeSheet> {
  late final TextEditingController _qty;
  String _reason = 'used';
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _qty = TextEditingController(text: qtyText(widget.row.quantity));
  }

  @override
  void dispose() {
    _qty.dispose();
    super.dispose();
  }

  Future<void> _consume() async {
    final q = double.tryParse(_qty.text) ?? 0;
    if (q <= 0) {
      setState(() => _error = 'Enter a quantity greater than zero');
      return;
    }
    if (q > widget.row.quantity) {
      setState(() => _error = 'Only ${qtyText(widget.row.quantity)} available');
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await widget.ref.read(stockRouteRepositoryProvider).consume(
            productId: widget.row.productId,
            lotId: widget.row.lotId,
            warehouseId: widget.row.warehouseId,
            ownerId: widget.row.ownerId,
            quantity: q,
            reason: _reason,
          );
      widget.ref.invalidate(consignmentListProvider);
      if (mounted) {
        Navigator.of(context).pop();
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Consumed ${qtyText(q)} of ${widget.row.productName}')));
      }
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Consume consignment stock', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 4),
          Text('Transfer ownership from ${widget.row.ownerName ?? 'vendor'} for ${widget.row.productName}.', style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: 16),
          TextField(
            controller: _qty,
            decoration: InputDecoration(
              labelText: 'Quantity',
              helperText: 'Available: ${qtyText(widget.row.quantity)}',
            ),
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d.]'))],
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            initialValue: _reason,
            decoration: const InputDecoration(labelText: 'Reason'),
            items: const [
              DropdownMenuItem(value: 'sold', child: Text('Sold')),
              DropdownMenuItem(value: 'used', child: Text('Used in production')),
              DropdownMenuItem(value: 'manual', child: Text('Manual adjustment')),
            ],
            onChanged: (v) => setState(() => _reason = v ?? 'used'),
          ),
          if (_error != null) ...[
            const SizedBox(height: 8),
            Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error, fontSize: 12)),
          ],
          const SizedBox(height: 16),
          FilledButton(
            onPressed: _loading ? null : _consume,
            child: _loading ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Consume'),
          ),
        ],
      ),
    );
  }
}
