import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../providers/inventory_providers.dart';

/// Stock Movements history (/inventory/stock/movements) with detail bottom sheet.
class StockMovementsScreen extends ConsumerWidget {
  const StockMovementsScreen({super.key});

  void _showDetail(BuildContext context, Map<String, dynamic> move) {
    final cs = Theme.of(context).colorScheme;
    final tt = Theme.of(context).textTheme;
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                move['product_name']?.toString() ?? 'Stock Move',
                style: tt.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
              if ((move['reference']?.toString() ?? '').isNotEmpty) ...[
                const SizedBox(height: 2),
                Text(move['reference'].toString(), style: tt.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
              ],
              const SizedBox(height: 16),
              _DetailRow(label: 'Quantity', value: '${move['quantity'] ?? 0}'),
              _DetailRow(label: 'Move Type', value: '${move['move_type'] ?? '—'}'),
              _DetailRow(label: 'From', value: '${move['from_location'] ?? move['from_location_code'] ?? '—'}'),
              _DetailRow(label: 'To', value: '${move['to_location'] ?? move['to_location_code'] ?? '—'}'),
              _DetailRow(label: 'Date', value: '${move['done_at'] ?? '—'}'),
              if ((move['reason']?.toString() ?? '').isNotEmpty)
                _DetailRow(label: 'Reason', value: '${move['reason']}'),
              if ((move['notes']?.toString() ?? '').isNotEmpty)
                _DetailRow(label: 'Notes', value: '${move['notes']}'),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_stock')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Stock Movements')),
        body: const Center(child: Text('Access denied')),
      );
    }

    final cs = Theme.of(context).colorScheme;
    final async = ref.watch(stockMovementsProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Stock Movements')),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(
          error: e,
          onRetry: () => ref.invalidate(stockMovementsProvider),
        ),
        data: (rows) {
          if (rows.isEmpty) {
            return RefreshIndicator(
              onRefresh: () async => ref.invalidate(stockMovementsProvider),
              child: ListView(
                children: [
                  SizedBox(height: MediaQuery.of(context).size.height * 0.25),
                  Center(
                    child: Column(
                      children: [
                        Icon(Icons.swap_horiz_rounded, size: 48, color: cs.onSurfaceVariant),
                        const SizedBox(height: 12),
                        Text('No stock movements yet', style: Theme.of(context).textTheme.titleMedium),
                      ],
                    ),
                  ),
                ],
              ),
            );
          }

          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(stockMovementsProvider),
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
              itemCount: rows.length,
              separatorBuilder: (_, _) => const SizedBox(height: 8),
              itemBuilder: (context, index) {
                final m = rows[index];
                final product = m['product_name']?.toString() ?? 'Item';
                final refName = m['reference']?.toString() ?? '';
                final moveType = m['move_type']?.toString() ?? '';
                final qty = m['quantity'] ?? 0;
                return Card(
                  child: ListTile(
                    onTap: () => _showDetail(context, m),
                    title: Text(product, style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text(
                      [if (refName.isNotEmpty) refName, if (moveType.isNotEmpty) moveType].join(' · '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    trailing: Text(
                      '$qty',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: cs.primary,
                          ),
                    ),
                  ),
                );
              },
            ),
          );
        },
      ),
    );
  }
}

class _DetailRow extends StatelessWidget {
  final String label;
  final String value;
  const _DetailRow({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 100,
            child: Text(
              label,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                  ),
            ),
          ),
          Expanded(
            child: Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
          ),
        ],
      ),
    );
  }
}
