import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/scrap_models.dart';

void main() {
  test('reads a scrap with its reason and value', () {
    final s = ScrapEntry.fromJson({
      'id': 'm1', 'reference': 'WH/SP/00003', 'product_name': 'Milk 1L', 'lot_name': 'B-7', 'location_code': 'WH/Stock/A1',
      'warehouse_name': 'Main', 'quantity': '4', 'value': 100, 'reason': 'damaged', 'reason_label': 'Damaged', 'done_at': '2026-11-28T10:00:00Z',
      'scrapped_by': 'Hana', 'reversed': false,
    });
    expect(s.quantityLabel, '4');
    expect(s.value, 100);
    expect(s.subtitle, '2026-11-28 · Damaged\nMilk 1L · B-7\nMain · WH/Stock/A1 · Hana');
  });

  test('a scrap without money keeps its value empty', () {
    final s = ScrapEntry.fromJson({'id': 'm2', 'reference': 'R', 'product_name': 'P', 'quantity': 1, 'reason': 'lost'});
    expect(s.value, isNull);
    expect(s.reasonLabel, 'Lost / missing');
  });

  test('checks what a scrap still needs', () {
    expect(scrapInputProblem(quantity: '', available: 5, reason: 'damaged'), 'Enter how many to scrap');
    expect(scrapInputProblem(quantity: '6', available: 5, reason: 'damaged'), 'Only 5 is there');
    expect(scrapInputProblem(quantity: '2', available: 5), 'Choose why');
    expect(scrapInputProblem(quantity: '2', available: 5, reason: 'other'), 'Say why in the note');
    expect(scrapInputProblem(quantity: '2,5', available: 5, reason: 'other', note: 'Rats'), isNull);
  });

  test('reads a page with the total value', () {
    final p = ScrapPage.fromJson({'data': [{'id': 'a', 'reference': 'R'}], 'meta': {'total': 9}, 'totals': {'value': '390.5'}});
    expect(p.total, 9);
    expect(p.value, 390.5);
    expect(ScrapPage.fromJson({'data': []}).value, isNull);
  });
}
