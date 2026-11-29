import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/operation_models.dart';

void main() {
  test('reads the operations to do with their step and counts', () {
    final p = OperationsPage.fromJson({
      'data': [
        {'id': 't1', 'name': 'WH/INT/00004', 'transfer_type': 'internal', 'state': 'ready', 'step': 'pick', 'origin': 'WH/OUT/00002',
          'partner_name': 'Abebe', 'move_count': 2, 'quantity': '7', 'late': true, 'scheduled_date': '2026-11-29T08:00:00Z'},
        {'id': 't2', 'name': 'WH/IN/00009', 'transfer_type': 'receipt', 'state': 'draft', 'move_count': 1, 'quantity': 1.5},
      ],
      'counts': {'pick': 1, 'receipt': 1},
    });
    expect(p.rows.first.label, 'Pick');
    expect(p.rows.first.summary, '2 lines · 7 units · from WH/OUT/00002 · Abebe');
    expect(p.rows.first.late, isTrue);
    expect(p.rows.first.scheduledDate, '2026-11-29');
    expect(p.rows.last.label, 'Receipt');
    expect(p.rows.last.summary, '1 line · 1.50 units');
    expect(p.counts['pick'], 1);
  });

  test('reads a transfer with its chain, waiting state and lines that need lots', () {
    final d = OperationDetail.fromJson({
      'id': 'd1', 'name': 'WH/OUT/00002', 'transfer_type': 'delivery', 'state': 'waiting', 'step': 'ship', 'previous_transfer_id': 't1',
      'moves': [
        {'id': 'm1', 'product_name': 'Milk', 'tracking': 'lot', 'from_location_code': 'WH1/OUT', 'quantity': '5'},
        {'id': 'm2', 'product_name': 'Salt', 'tracking': 'none', 'lot_name': null, 'from_location_code': 'WH1/OUT', 'quantity': 2},
      ],
      'chain': [
        {'id': 't1', 'name': 'WH/INT/00004', 'step': 'pick', 'state': 'ready'},
        {'id': 'd1', 'name': 'WH/OUT/00002', 'step': 'ship', 'state': 'waiting'},
      ],
    });
    expect(d.label, 'Ship');
    expect(d.waiting, isTrue);
    expect(d.finished, isFalse);
    expect(d.outbound, isTrue);
    expect(d.needsLots, isTrue);
    expect(d.lines.first.route, 'WH1/OUT → Outside');
    expect(d.lines.last.needsLot, isFalse);
    expect(d.chain.map((s) => s.step).toList(), ['pick', 'ship']);
  });

  test('says what Mark done did', () {
    expect(doneMessage({'planned': {'name': 'WH/INT/00004', 'step': 'pick'}}), 'Pick WH/INT/00004 created; this delivery waits for it');
    expect(doneMessage({'next': {'name': 'WH/INT/00005', 'step': 'store'}}), 'Done. Next: Store WH/INT/00005 is ready');
    expect(doneMessage({'next': null}), 'Done: the stock has moved');
    expect(operationLabel(null, 'return_in'), 'Customer return');
  });
}
