import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/forecast_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/inventory_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/widgets/sales_line_stock_sheet.dart';

void main() {
  testWidgets('SalesLineStockButton opens bottom sheet with per-warehouse forecast, shortage warning and Forecast link', (tester) async {
    const sample = ProductForecast(
      productId: 'p1',
      productName: 'Teff 50kg',
      onHand: 5,
      forecast: 5,
      warehouses: [
        ForecastWarehouse(id: 'wh1', name: 'Main WH', onHand: 5, forecast: 5),
      ],
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          productForecastProvider((productId: 'p1', warehouseId: null)).overrideWith((_) async => sample),
        ],
        child: const MaterialApp(
          home: Scaffold(
            body: Center(
              child: SalesLineStockButton(
                productId: 'p1',
                productName: 'Teff 50kg',
                quantity: 8,
                warehouseId: 'wh1',
              ),
            ),
          ),
        ),
      ),
    );

    final btn = find.byTooltip('Check stock');
    expect(btn, findsOneWidget);
    await tester.tap(btn);
    await tester.pumpAndSettle();

    expect(find.text('Teff 50kg'), findsOneWidget);
    expect(find.text('Main WH'), findsOneWidget);
    expect(find.text('On hand 5 · Forecast 5'), findsOneWidget);
    expect(find.text('Only 5 available, 3 short'), findsWidgets);
    expect(find.text('Forecast'), findsOneWidget);
  });
}
