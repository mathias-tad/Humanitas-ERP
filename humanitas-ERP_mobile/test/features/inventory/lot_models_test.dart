import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/lot_models.dart';

void main() {
  test('reads a lot with its dates and status', () {
    final l = Lot.fromJson({
      'id': 'l1', 'product_id': 'p1', 'product_name': 'Paracetamol', 'kind': 'lot', 'name': 'B-104', 'expiry_date': '2026-12-08T00:00:00.000Z',
      'alert_date': '2026-11-08', 'status': 'alert', 'days_to_expiry': 10, 'on_hand': '24.0000', 'quality_state': 'available',
    });
    expect(l.expiryDate, '2026-12-08');
    expect(l.statusLabel, 'Expiring');
    expect(l.needsAttention, isTrue);
    expect(l.isBlocked, isFalse);
    expect(l.onHandLabel, '24');
    expect(l.subtitle, 'Paracetamol · exp 2026-12-08 · in 10 days');
  });

  test('a quarantined or expired lot cannot be delivered', () {
    expect(Lot.fromJson({'id': 'a', 'name': 'A', 'status': 'quarantined'}).isBlocked, isTrue);
    expect(Lot.fromJson({'id': 'b', 'name': 'B', 'status': 'expired'}).isBlocked, isTrue);
    expect(Lot.fromJson({'id': 'c', 'name': 'C', 'kind': 'serial'}).isSerial, isTrue);
  });

  test('says when a lot expires', () {
    expect(expiryText(null), isNull);
    expect(expiryText(0), 'expires today');
    expect(expiryText(1), 'expires tomorrow');
    expect(expiryText(-1), 'expired yesterday');
    expect(expiryText(-4), 'expired 4 days ago');
  });

  test('reads a lot trace: stock, suppliers, customers and moves', () {
    final d = LotDetail.fromJson({
      'id': 'l1', 'product_id': 'p1', 'name': 'B-104', 'tracking': {'tracking': 'lot'},
      'stock': [{'location_id': 'x', 'location_code': 'WH/Stock/A1', 'warehouse_name': 'Main', 'quantity': '6', 'free_quantity': '6'}],
      'suppliers': [{'partner_name': 'Pharma PLC', 'quantity': 30, 'transfers': ['WH/IN/00004']}],
      'customers': [{'partner_name': 'Kidus Clinic', 'quantity': 24, 'transfers': ['WH/OUT/00011', 'WH/OUT/00012']}],
      'moves': [{'id': 'm1', 'done_at': '2026-11-01T09:00:00Z', 'transfer_name': 'WH/IN/00004', 'partner_name': 'Pharma PLC', 'to_location_code': 'WH/Stock/A1', 'quantity': '30'}],
    });
    expect(d.tracking, 'lot');
    expect(d.stock.single.quantityLabel, '6');
    expect(d.customers.single.transfers, hasLength(2));
    expect(d.moves.single.date, '2026-11-01');
    expect(d.moves.single.route, '— → WH/Stock/A1');
  });

  test('reads a page of lots with the filter counters', () {
    final p = LotPage.fromJson({'data': [{'id': 'l1', 'name': 'A'}], 'meta': {'total': 7}, 'counts': {'expired': 2, 'expiring': '3'}});
    expect(p.lots, hasLength(1));
    expect(p.total, 7);
    expect(p.counts['expiring'], 3);
  });
}
