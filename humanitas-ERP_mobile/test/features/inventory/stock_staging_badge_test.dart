import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/stock_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/inventory_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/repositories/inventory_repository.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/stock_screen.dart';

class _FakeInventoryRepository implements InventoryRepository {
  @override
  Future<StockPage> stock({String? search, String? productId, int page = 1}) async {
    return const StockPage(
      [
        StockLine(
          id: 's1',
          productId: 'p1',
          productName: 'Damaged Teff',
          locationId: 'loc-stg',
          locationCode: 'WH/QUARANTINE',
          warehouseName: 'Main',
          quantity: 3,
          free: 3,
          isStaging: true,
        ),
        StockLine(
          id: 's2',
          productId: 'p2',
          productName: 'Clean Teff',
          locationId: 'loc-st',
          locationCode: 'WH/Stock',
          warehouseName: 'Main',
          quantity: 10,
          free: 10,
          isStaging: false,
        ),
      ],
      2,
      1,
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  test('StockLine.fromJson parses is_staging', () {
    final staged = StockLine.fromJson({
      'id': '1',
      'product_id': 'p1',
      'product_name': 'Teff',
      'location_id': 'l1',
      'location_code': 'WH/QUARANTINE',
      'quantity': 4,
      'free_quantity': 4,
      'is_staging': true,
    });
    expect(staged.isStaging, isTrue);

    final normal = StockLine.fromJson({
      'id': '2',
      'product_id': 'p1',
      'product_name': 'Teff',
      'location_id': 'l2',
      'location_code': 'WH/Stock',
      'quantity': 5,
      'free_quantity': 5,
    });
    expect(normal.isStaging, isFalse);
  });

  testWidgets('StockScreen shows Staging badge on staging stock lines', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          inventoryRepositoryProvider.overrideWithValue(_FakeInventoryRepository()),
        ],
        child: const MaterialApp(home: StockScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Damaged Teff'), findsOneWidget);
    expect(find.text('Clean Teff'), findsOneWidget);
    expect(find.text('Staging'), findsOneWidget);
  });
}
