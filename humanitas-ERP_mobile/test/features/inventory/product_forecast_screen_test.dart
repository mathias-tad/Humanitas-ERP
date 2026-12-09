import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/forecast_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/inventory_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/product_forecast_screen.dart';

void main() {
  test('ProductForecast.fromJson parses KPIs, warehouses and timeline', () {
    final f = ProductForecast.fromJson({
      'product': {'id': 'p1', 'name': 'Teff 50kg', 'sku': 'TF50'},
      'on_hand': 10,
      'reserved': 12,
      'incoming': 20,
      'outgoing': 12,
      'forecast': 18,
      'min_qty': 5,
      'max_qty': 50,
      'runs_out_on': '2026-12-10',
      'warehouses': [
        {'warehouse_id': 'wh1', 'warehouse_name': 'Main WH', 'on_hand': 10, 'forecast': 18},
      ],
      'timeline': [
        {
          'id': 'm1',
          'transfer_id': 'tf1',
          'date': '2026-12-10',
          'document_name': 'WH/OUT/001',
          'transfer_type': 'delivery',
          'partner_name': 'Abebe',
          'quantity': -12,
          'balance': -2,
          'warehouse_name': 'Main WH',
        },
      ],
    });
    expect(f.productName, 'Teff 50kg');
    expect(f.forecast, 18);
    expect(f.runsOutOn, '2026-12-10');
    expect(f.warehouses.single.name, 'Main WH');
    expect(f.timeline.single.balance, -2);
  });

  testWidgets('ProductForecastScreen renders KPIs, runs-out warning, warehouse picker and timeline', (tester) async {
    const sample = ProductForecast(
      productId: 'p1',
      productName: 'Teff 50kg',
      onHand: 10,
      reserved: 12,
      incoming: 20,
      outgoing: 12,
      forecast: 18,
      minQty: 5,
      maxQty: 50,
      runsOutOn: '2026-12-10',
      warehouses: [ForecastWarehouse(id: 'wh1', name: 'Main WH', onHand: 10, forecast: 18)],
      timeline: [
        ForecastTimelineEntry(
          id: 'm1',
          transferId: 'tf1',
          date: '2026-12-10',
          documentName: 'WH/OUT/001',
          transferType: 'delivery',
          partnerName: 'Abebe',
          quantity: -12,
          balance: -2,
          warehouseName: 'Main WH',
        ),
      ],
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          productForecastProvider((productId: 'p1', warehouseId: null)).overrideWith((_) async => sample),
        ],
        child: const MaterialApp(home: ProductForecastScreen(productId: 'p1', productName: 'Teff 50kg')),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Teff 50kg'), findsOneWidget);
    expect(find.text('On hand'), findsOneWidget);
    expect(find.text('Forecast'), findsOneWidget);
    expect(find.text('Runs out on 2026-12-10'), findsOneWidget);
    expect(find.text('All warehouses'), findsOneWidget);
    await tester.drag(find.byType(ListView), const Offset(0, -300));
    await tester.pumpAndSettle();
    expect(find.text('WH/OUT/001'), findsOneWidget);
  });
}
