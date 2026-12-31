import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/stock_route_models.dart';

void main() {
  test('parses a stock route from JSON', () {
    final r = StockRoute.fromJson({
      'id': 'r1',
      'product_id': 'p1',
      'product_name': 'Widget A',
      'sku': 'WA-100',
      'warehouse_id': 'w1',
      'warehouse_name': 'Main',
      'route_type': 'dropship',
      'vendor_name': 'Acme Corp',
      'source_warehouse_id': null,
      'source_warehouse_name': null,
      'lead_days': 5,
      'notes': 'Special terms',
      'is_active': true,
    });
    expect(r.id, 'r1');
    expect(r.productName, 'Widget A');
    expect(r.routeType, 'dropship');
    expect(r.supplierOrSource, 'Acme Corp');
    expect(r.leadDays, 5);
    expect(r.isActive, true);
  });

  test('supplier returns source warehouse for make_to_order', () {
    final r = StockRoute.fromJson({
      'id': 'r2',
      'product_id': 'p2',
      'route_type': 'make_to_order',
      'source_warehouse_name': 'Factory',
    });
    expect(r.supplierOrSource, 'Factory');
  });

  test('routeTypeLabel maps all types', () {
    expect(routeTypeLabel('buy'), 'Buy');
    expect(routeTypeLabel('make_to_order'), 'Make to Order');
    expect(routeTypeLabel('dropship'), 'Dropship');
    expect(routeTypeLabel('consignment'), 'Consignment');
  });

  test('parses a stock route page', () {
    final p = StockRoutePage.fromJson({
      'data': [
        {'id': 'r1', 'product_id': 'p1', 'route_type': 'buy'},
        {'id': 'r2', 'product_id': 'p2', 'route_type': 'consignment'},
      ],
      'meta': {'total': 7},
    });
    expect(p.routes.length, 2);
    expect(p.total, 7);
  });

  test('parses a consignment row', () {
    final c = ConsignmentRow.fromJson({
      'product_id': 'p1',
      'product_name': 'Flour 25kg',
      'sku': 'FL-25',
      'lot_id': 'l1',
      'lot_name': 'LOT-001',
      'warehouse_id': 'w1',
      'warehouse_name': 'Main',
      'location_name': 'WH/Stock/A1',
      'owner_id': 'v1',
      'owner_name': 'Vendor Co',
      'quantity': 100,
      'unit_cost': 12.5,
    });
    expect(c.productName, 'Flour 25kg');
    expect(c.quantity, 100);
    expect(c.ownerName, 'Vendor Co');
    expect(c.unitCost, 12.5);
  });

  test('parses a consignment page', () {
    final p = ConsignmentPage.fromJson({
      'data': [
        {'product_id': 'p1', 'product_name': 'A', 'warehouse_id': 'w1', 'warehouse_name': 'W', 'location_name': 'L', 'owner_id': 'o1', 'quantity': 10, 'unit_cost': 5},
      ],
      'meta': {'total': 3},
    });
    expect(p.rows.length, 1);
    expect(p.total, 3);
  });

  test('qtyText and moneyText format correctly', () {
    expect(qtyText(10), '10');
    expect(qtyText(2.5), '2.5');
    expect(qtyText(3.1400), '3.14');
    expect(moneyText(12.5), '12.50');
  });
}
