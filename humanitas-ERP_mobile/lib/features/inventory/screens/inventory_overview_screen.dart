import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../providers/overview_providers.dart';
import 'consignment_screen.dart';
import 'consignment_to_bill_screen.dart';
import 'lots_screen.dart';
import 'replenishment_screen.dart';
import 'scrap_screen.dart';
import 'stock_routes_screen.dart';
import 'stocktakes_screen.dart';

/// The warehouse at a glance (Home -> Quick Actions -> Warehouse): what each operation has to
/// process and what is late, then stock, lots, reordering, stocktakes and scrap. Tap to open.
class InventoryOverviewScreen extends ConsumerWidget {
  const InventoryOverviewScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_stock')) {
      return Scaffold(appBar: AppBar(title: const Text('Warehouse')), body: const Center(child: Text('Access denied')));
    }
    final overview = ref.watch(inventoryOverviewProvider);
    void open(Widget screen) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));
    return Scaffold(
      appBar: AppBar(title: const Text('Warehouse')),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(inventoryOverviewProvider),
        child: overview.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => ListView(children: [ProductsErrorView(error: e, onRetry: () => ref.invalidate(inventoryOverviewProvider))]),
          data: (o) => ListView(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 32),
            children: [
              Text('${o.totalToProcess} to process${o.totalLate > 0 ? ' · ${o.totalLate} late' : ''}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
              SizedBox(height: 8),
              for (final op in o.operations)
                Card(
                  child: ListTile(
                    title: Text(op.label),
                    subtitle: op.details.isEmpty ? null : Text(op.details, style: TextStyle(color: op.late > 0 ? Theme.of(context).colorScheme.error : Theme.of(context).colorScheme.onSurfaceVariant)),
                    trailing: Text('${op.toProcess}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600)),
                  ),
                ),
              const SizedBox(height: 12),
              _Tile(
                icon: Icons.inventory_2_outlined,
                title: '${o.products} products in stock',
                subtitle: o.stockValue == null ? null : 'Value ${o.stockValue!.toStringAsFixed(2)}',
              ),
              if (o.alerts && auth.hasPermission('view_reorder_rules'))
                _Tile(
                  icon: Icons.autorenew,
                  title: '${o.belowMin} to order',
                  subtitle: 'Reordering rules below their minimum',
                  warn: o.belowMin > 0,
                  onTap: () => open(const ReplenishmentScreen()),
                ),
              if (o.alerts && auth.hasPermission('view_inventory_lots'))
                _Tile(
                  icon: Icons.hourglass_bottom,
                  title: '${o.expiring} expiring lots',
                  subtitle: '${o.expired} expired still in stock${o.onHold > 0 ? ' · ${o.onHold} on hold' : ''}',
                  warn: o.expired > 0,
                  onTap: () => open(const LotsScreen()),
                ),
              if (auth.hasPermission('view_stocktakes'))
                _Tile(
                  icon: Icons.fact_check_outlined,
                  title: '${o.counting + o.toApprove} stocktakes open',
                  subtitle: '${o.counting} counting · ${o.toApprove} to approve',
                  onTap: () => open(const StocktakesScreen()),
                ),
              if (auth.hasPermission('view_stock_routes'))
                _Tile(
                  icon: Icons.alt_route,
                  title: 'Stock Routes',
                  subtitle: 'Buy, MTO, dropship, consignment',
                  onTap: () => open(const StockRoutesScreen()),
                ),
              if (auth.hasPermission('view_consignment_stock'))
                _Tile(
                  icon: Icons.handshake_outlined,
                  title: 'Consignment Stock',
                  subtitle: 'Vendor-owned stock in your warehouses',
                  onTap: () => open(const ConsignmentScreen()),
                ),
              if (auth.hasPermission('view_consignment_stock'))
                _Tile(
                  icon: Icons.receipt_long_outlined,
                  title: 'Consignment — To Bill',
                  subtitle: 'Consumed vendor stock not yet billed',
                  onTap: () => open(const ConsignmentToBillScreen()),
                ),
              if (auth.hasPermission('view_scrap'))
                _Tile(
                  icon: Icons.delete_sweep_outlined,
                  title: '${o.scrapCount} scraps in 30 days',
                  subtitle: o.scrapValue == null ? null : 'Value ${o.scrapValue!.toStringAsFixed(2)}',
                  onTap: () => open(const ScrapScreen()),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Tile extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? subtitle;
  final bool warn;
  final VoidCallback? onTap;

  const _Tile({required this.icon, required this.title, this.subtitle, this.warn = false, this.onTap});

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ListTile(
        leading: Icon(icon, color: warn ? Theme.of(context).colorScheme.error : null),
        title: Text(title),
        subtitle: subtitle == null ? null : Text(subtitle!),
        trailing: onTap == null ? null : const Icon(Icons.chevron_right),
        onTap: onTap,
      ),
    );
  }
}
