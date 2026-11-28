import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/overview_models.dart';

void main() {
  test('reads the overview with its totals', () {
    final o = InventoryOverview.fromJson({
      'operations': [
        {'transfer_type': 'receipt', 'to_process': 4, 'late': 1, 'waiting': 0, 'done_today': 3},
        {'transfer_type': 'delivery', 'to_process': 2, 'late': 0, 'waiting': 2, 'done_today': 0},
      ],
      'stock': {'products': 12, 'quantity': 300, 'value': '4500.5'},
      'lots': {'expired': 1, 'expiring': 3, 'quarantined': 1, 'recalled': 1},
      'reorder': {'below_min': 5},
      'stocktakes': {'counting': 1, 'review': 2},
      'scrap': {'count': 4},
      'alerts': true,
    });
    expect(o.totalToProcess, 6);
    expect(o.totalLate, 1);
    expect(o.stockValue, 4500.5);
    expect(o.onHold, 2);
    expect(o.scrapValue, isNull);
    expect(o.operations.first.label, 'Receipts');
    expect(o.operations.first.details, '1 late · 3 done today');
    expect(o.operations.last.details, '2 waiting');
  });

  test('an empty answer is an empty overview', () {
    final o = InventoryOverview.fromJson(const {});
    expect(o.operations, isEmpty);
    expect(o.products, 0);
    expect(o.alerts, isTrue);
  });
}
