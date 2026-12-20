import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/modules/module_slots.dart';
import '../models/forecast_models.dart';
import '../models/stock_models.dart' show qtyText;
import '../providers/inventory_providers.dart';
import '../screens/product_forecast_screen.dart';

/// Register Inventory's extension slots at app startup (AGENTS.md rule 30).
void registerInventorySlots() {
  registerModuleSlot(
    'sales.order.line.stock',
    ModuleSlotEntry(
      id: 'inventory.salesLineStock',
      module: 'inventory',
      permission: 'view_stock',
      when: (props) => props['productId'] != null && props['productType'] != 'service',
      builder: (_, props) => SalesLineStockButton(
        productId: props['productId'].toString(),
        productName: props['productName']?.toString(),
        quantity: (props['quantity'] is num) ? (props['quantity'] as num).toDouble() : 0,
        warehouseId: props['warehouseId']?.toString(),
        counted: props['counted'] == true,
      ),
    ),
  );
}

({double available, double short})? lineStockShortage(
  double quantity,
  ProductForecast forecast, {
  String? warehouseId,
  bool counted = false,
}) {
  // counted: the order is confirmed, so its delivery is already in the forecast's outgoing.
  double available = forecast.forecast;
  if (warehouseId != null) {
    for (final w in forecast.warehouses) {
      if (w.id == warehouseId) {
        available = w.forecast;
        break;
      }
    }
  }
  if (counted) available += quantity;
  if (quantity > available) {
    final short = ((quantity - available) * 10000).roundToDouble() / 10000;
    return (available: available, short: short);
  }
  return null;
}

class SalesLineStockButton extends ConsumerStatefulWidget {
  final String productId;
  final String? productName;
  final double quantity;
  final String? warehouseId;

  /// The order is confirmed: its delivery is already in the forecast's outgoing.
  final bool counted;

  const SalesLineStockButton({
    super.key,
    required this.productId,
    this.productName,
    required this.quantity,
    this.warehouseId,
    this.counted = false,
  });

  @override
  ConsumerState<SalesLineStockButton> createState() => _SalesLineStockButtonState();
}

class _SalesLineStockButtonState extends ConsumerState<SalesLineStockButton> {
  bool _openedOnce = false;

  Future<void> _openSheet() async {
    if (!_openedOnce) setState(() => _openedOnce = true);
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _SalesLineStockSheet(
        productId: widget.productId,
        productName: widget.productName,
        quantity: widget.quantity,
        warehouseId: widget.warehouseId,
        counted: widget.counted,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final forecastQ = _openedOnce
        ? ref.watch(productForecastProvider((productId: widget.productId, warehouseId: null))).asData?.value
        : null;
    final shortage = forecastQ != null
        ? lineStockShortage(widget.quantity, forecastQ, warehouseId: widget.warehouseId, counted: widget.counted)
        : null;

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (shortage != null)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.error.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(6),
            ),
            child: Text(
              'Only ${qtyText(shortage.available)} available, ${qtyText(shortage.short)} short',
              style: TextStyle(fontSize: 10, color: Theme.of(context).colorScheme.error, fontWeight: FontWeight.w600),
            ),
          ),
        IconButton(
          icon: Icon(
            Icons.inventory_2_outlined,
            size: 20,
            color: shortage != null ? Theme.of(context).colorScheme.error : null,
          ),
          tooltip: 'Check stock',
          onPressed: _openSheet,
        ),
      ],
    );
  }
}

class _SalesLineStockSheet extends ConsumerWidget {
  final String productId;
  final String? productName;
  final double quantity;
  final String? warehouseId;
  final bool counted;

  const _SalesLineStockSheet({
    required this.productId,
    this.productName,
    required this.quantity,
    this.warehouseId,
    this.counted = false,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final forecastQ = ref.watch(productForecastProvider((productId: productId, warehouseId: null)));
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: forecastQ.when(
          loading: () => SizedBox(height: 120, child: Center(child: CircularProgressIndicator())),
          error: (e, _) => Padding(
            padding: const EdgeInsets.symmetric(vertical: 16),
            child: Text(e.toString(), style: TextStyle(color: Theme.of(context).colorScheme.error)),
          ),
          data: (f) {
            final shortage = lineStockShortage(quantity, f, warehouseId: warehouseId, counted: counted);
            return Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        f.productName.isNotEmpty ? f.productName : (productName ?? 'Stock availability'),
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                    ),
                    TextButton(
                      onPressed: () {
                        Navigator.of(context).pop();
                        Navigator.of(context).push(
                          MaterialPageRoute(
                            builder: (_) => ProductForecastScreen(productId: productId, productName: f.productName),
                          ),
                        );
                      },
                      child: const Text('Forecast'),
                    ),
                  ],
                ),
                SizedBox(height: 8),
                for (final w in f.warehouses)
                  Container(
                    margin: const EdgeInsets.only(bottom: 4),
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                    decoration: BoxDecoration(
                      color: (warehouseId != null && w.id == warehouseId)
                          ? Theme.of(context).colorScheme.primary.withValues(alpha: 0.1)
                          : null,
                      border: Border.all(color: Colors.grey.shade300),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Expanded(
                          child: Text(
                            w.name,
                            style: TextStyle(
                              fontWeight: (warehouseId != null && w.id == warehouseId) ? FontWeight.w700 : FontWeight.w500,
                            ),
                          ),
                        ),
                        Text(
                          'On hand ${qtyText(w.onHand)} · Forecast ${qtyText(w.forecast)}',
                          style: TextStyle(
                            fontSize: 13,
                            color: w.forecast < 0 ? Theme.of(context).colorScheme.error : null,
                          ),
                        ),
                      ],
                    ),
                  ),
                if (f.warehouses.isEmpty)
                  const Padding(
                    padding: EdgeInsets.symmetric(vertical: 8),
                    child: Text('No warehouses found.'),
                  ),
                if (shortage != null) ...[
                  SizedBox(height: 8),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.error.withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.warning_amber_rounded, color: Theme.of(context).colorScheme.error, size: 18),
                        SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Only ${qtyText(shortage.available)} available, ${qtyText(shortage.short)} short',
                            style: TextStyle(color: Theme.of(context).colorScheme.error, fontWeight: FontWeight.w600),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            );
          },
        ),
      ),
    );
  }
}
