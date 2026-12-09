import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/operation_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/transit_models.dart';

void main() {
  test('reads the in transit list, overdue shipments first', () {
    final t = TransitList.fromJson({
      'alert_days': 5,
      'data': [
        {'id': 'a', 'name': 'WH/INT/00002', 'from_warehouse_name': 'Addis', 'to_warehouse_name': 'Dire Dawa', 'days': 2, 'overdue': false, 'lines': 1, 'quantity': '4'},
        {'id': 'b', 'name': 'WH/INT/00004', 'origin': 'WH/INT/00003', 'from_warehouse_name': 'Addis', 'to_warehouse_name': 'Hawassa', 'days': 9, 'overdue': true, 'lines': 2, 'quantity': '10.5', 'stock_value': '105'},
      ],
      'stock': [
        {'product_id': 'p1', 'product_name': 'Teff', 'location_code': 'ADD/TRANSIT', 'warehouse_name': 'Addis', 'quantity': '6', 'unclaimed': '2'},
      ],
      'totals': {'shipments': 2, 'overdue': 1, 'quantity': 6, 'unclaimed': 2},
    });
    expect(t.alertDays, 5);
    expect(t.shipments.map((s) => s.name), ['WH/INT/00004', 'WH/INT/00002']);
    expect(t.shipments.first.route, 'Addis → Hawassa');
    expect(t.shipments.first.summary, '2 lines · 10.50 units · 9 days');
    expect(t.shipments.first.value, 105);
    expect(t.shipments.last.value, isNull);
    expect(t.stock.single.unclaimedText, '2');
    expect(t.overdue, 1);
    expect(t.value, isNull);
  });

  test('says how long goods have been on the road and names the transit steps', () {
    expect(daysOnTheRoad(0), 'Today');
    expect(daysOnTheRoad(1), '1 day');
    expect(daysOnTheRoad(12), '12 days');
    expect(daysOnTheRoad(null), '—');
    expect(operationLabel('dispatch', 'internal'), 'Ship to warehouse');
    expect(operationLabel('arrival', 'internal'), 'Receive from transit');
  });
}
