import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/stock_route_models.dart';
import '../providers/stock_route_providers.dart';

class StockRoutesScreen extends ConsumerStatefulWidget {
  const StockRoutesScreen({super.key});

  @override
  ConsumerState<StockRoutesScreen> createState() => _StockRoutesScreenState();
}

class _StockRoutesScreenState extends ConsumerState<StockRoutesScreen> {
  String? _routeType;

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_stock_routes')) {
      return Scaffold(appBar: AppBar(title: const Text('Stock Routes')), body: const Center(child: Text('Access denied')));
    }
    final page = ref.watch(stockRouteListProvider(_routeType));
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Stock Routes')),
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(8, 8, 8, 4),
            child: Row(children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: ChoiceChip(label: const Text('All'), selected: _routeType == null, onSelected: (_) => setState(() => _routeType = null)),
              ),
              for (final type in const ['buy', 'make_to_order', 'dropship', 'consignment'])
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ChoiceChip(
                    label: Text(routeTypeLabel(type)),
                    selected: _routeType == type,
                    onSelected: (_) => setState(() => _routeType = _routeType == type ? null : type),
                  ),
                ),
            ]),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async => ref.invalidate(stockRouteListProvider(_routeType)),
              child: page.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(children: [ProductsErrorView(error: e, onRetry: () => ref.invalidate(stockRouteListProvider(_routeType)))]),
                data: (p) {
                  if (p.routes.isEmpty) {
                    return ListView(children: const [
                      SizedBox(height: 80),
                      Padding(padding: EdgeInsets.symmetric(horizontal: 32), child: Text('No stock routes configured yet.', textAlign: TextAlign.center)),
                    ]);
                  }
                  return ListView.separated(
                    padding: const EdgeInsets.only(bottom: 32),
                    itemCount: p.routes.length + 1,
                    separatorBuilder: (_, _) => const Divider(height: 1),
                    itemBuilder: (context, i) {
                      if (i == 0) {
                        return ListTile(title: Text('${p.total} route${p.total == 1 ? '' : 's'}', style: theme.textTheme.labelMedium));
                      }
                      final r = p.routes[i - 1];
                      return ListTile(
                        title: Text(r.productName ?? r.productId, maxLines: 1, overflow: TextOverflow.ellipsis),
                        subtitle: Text(
                          '${routeTypeLabel(r.routeType)} · ${r.warehouseName ?? 'All warehouses'} · ${r.supplierOrSource}',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (r.leadDays != null) Text('${r.leadDays}d', style: theme.textTheme.bodySmall),
                            const SizedBox(width: 8),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: r.isActive ? theme.colorScheme.primaryContainer : theme.colorScheme.surfaceContainerHighest,
                                borderRadius: BorderRadius.circular(4),
                              ),
                              child: Text(r.isActive ? 'Active' : 'Inactive', style: theme.textTheme.labelSmall),
                            ),
                          ],
                        ),
                        onLongPress: auth.hasPermission('delete_stock_routes')
                            ? () => _confirmDelete(context, ref, r)
                            : null,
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

  Future<void> _confirmDelete(BuildContext context, WidgetRef ref, StockRoute route) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Delete stock route?'),
        content: Text('Remove the ${routeTypeLabel(route.routeType)} route for ${route.productName ?? route.productId}?'),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Keep')),
          TextButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Delete')),
        ],
      ),
    );
    if (confirmed == true && context.mounted) {
      try {
        await ref.read(stockRouteRepositoryProvider).delete(route.id);
        ref.invalidate(stockRouteListProvider(_routeType));
        if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Route deleted')));
      } catch (e) {
        if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
      }
    }
  }
}
