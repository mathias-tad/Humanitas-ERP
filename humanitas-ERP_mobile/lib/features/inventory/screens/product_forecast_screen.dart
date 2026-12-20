import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/forecast_models.dart';
import '../models/stock_models.dart' show qtyText;
import '../providers/inventory_providers.dart';

/// Product forecast view (featureslist §2; Odoo Product -> Forecasted report):
/// on hand, incoming, outgoing, forecast KPIs, warehouse picker, runs-out date, and timeline.
class ProductForecastScreen extends ConsumerStatefulWidget {
  final String productId;
  final String? productName;

  const ProductForecastScreen({super.key, required this.productId, this.productName});

  @override
  ConsumerState<ProductForecastScreen> createState() => _ProductForecastScreenState();
}

class _ProductForecastScreenState extends ConsumerState<ProductForecastScreen> {
  String? _warehouseId;

  /// Every warehouse, kept from the unfiltered load so the picker still lists them all once one is chosen.
  List<ForecastWarehouse>? _allWarehouses;

  @override
  Widget build(BuildContext context) {
    final arg = (productId: widget.productId, warehouseId: _warehouseId);
    final forecastQ = ref.watch(productForecastProvider(arg));

    return Scaffold(
      appBar: AppBar(
        title: Text(forecastQ.asData?.value.productName ?? widget.productName ?? 'Product forecast'),
      ),
      body: forecastQ.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(productForecastProvider(arg))),
        data: (f) {
          if (_warehouseId == null) _allWarehouses = f.warehouses;
          final warehouses = _allWarehouses ?? f.warehouses;
          return RefreshIndicator(
          onRefresh: () async => ref.invalidate(productForecastProvider(arg)),
          child: ListView(
            padding: const EdgeInsets.all(12),
            children: [
              if (warehouses.isNotEmpty) ...[
                DropdownButtonFormField<String?>(
                  initialValue: _warehouseId,
                  decoration: const InputDecoration(labelText: 'Warehouse', border: OutlineInputBorder(), isDense: true),
                  items: [
                    const DropdownMenuItem<String?>(value: null, child: Text('All warehouses')),
                    for (final w in warehouses) DropdownMenuItem<String?>(value: w.id, child: Text(w.name)),
                  ],
                  onChanged: (v) => setState(() => _warehouseId = v),
                ),
                const SizedBox(height: 12),
              ],
              _KpiGrid(forecast: f),
              SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  Chip(label: Text('Reserved: ${qtyText(f.reserved)}')),
                  if (f.minQty != null && f.maxQty != null)
                    Chip(label: Text('Rule: min ${qtyText(f.minQty!)} / max ${qtyText(f.maxQty!)}')),
                  if (f.runsOutOn != null)
                    Chip(
                      avatar: Icon(Icons.warning_amber_rounded, color: Theme.of(context).colorScheme.error, size: 18),
                      label: Text('Runs out on ${f.runsOutOn}', style: TextStyle(color: Theme.of(context).colorScheme.error, fontWeight: FontWeight.w600)),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              const Text('Timeline', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
              const SizedBox(height: 6),
              if (f.timeline.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 24),
                  child: Center(child: Text('No open incoming or outgoing moves for this product.')),
                )
              else
                for (final e in f.timeline)
                  Card(
                    child: ListTile(
                      title: Text(e.documentName, style: TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text([e.date, e.transferType, ?e.partnerName, ?e.warehouseName].where((s) => s.isNotEmpty).join(' · ')),
                      trailing: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(
                            '${e.quantity > 0 ? '+' : ''}${qtyText(e.quantity)}',
                            style: TextStyle(
                              fontWeight: FontWeight.w600,
                              color: e.quantity < 0 ? Theme.of(context).colorScheme.error : Colors.green.shade700,
                            ),
                          ),
                          Text(
                            'Bal: ${qtyText(e.balance)}',
                            style: TextStyle(
                              fontSize: 12,
                              color: e.balance < 0 ? Theme.of(context).colorScheme.error : Theme.of(context).colorScheme.onSurfaceVariant,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
            ],
          ),
        );
        },
      ),
    );
  }
}

class _KpiGrid extends StatelessWidget {
  final ProductForecast forecast;
  const _KpiGrid({required this.forecast});

  @override
  Widget build(BuildContext context) {
    final items = [
      ('On hand', forecast.onHand, false),
      ('Incoming', forecast.incoming, false),
      ('Outgoing', forecast.outgoing, false),
      ('Forecast', forecast.forecast, forecast.forecast < 0),
    ];
    return GridView.count(
      crossAxisCount: 2,
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      mainAxisSpacing: 8,
      crossAxisSpacing: 8,
      childAspectRatio: 2.3,
      children: [
        for (final (label, val, neg) in items)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(label, style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                  SizedBox(height: 2),
                  Text(
                    qtyText(val),
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: neg ? Theme.of(context).colorScheme.error : null),
                  ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}
