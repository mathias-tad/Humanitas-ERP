import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/replenishment_models.dart';

void main() {
  test('reads a rule with what to order', () {
    final r = ReorderRule.fromJson({
      'id': 'r1', 'product_id': 'p1', 'product_name': 'Teff', 'warehouse_name': 'Main', 'route': 'buy', 'vendor_name': 'Abebe Farms',
      'trigger_mode': 'auto', 'min_qty': 10, 'max_qty': '50', 'on_hand': 4, 'forecast': 4, 'qty_to_order': 46, 'daily_usage': 2,
      'days_of_cover': 2, 'arrival_date': '2026-12-01', 'is_snoozed': false,
    });
    expect(r.needsOrder, isTrue);
    expect(r.routeLabel, 'Buy · Abebe Farms');
    expect(r.ruleLabel, 'min 10 · max 50');
    expect(r.figures, 'On hand 4 · forecast 4 · cover 2 days');
  });

  test('a resupply rule says where it comes from', () {
    final r = ReorderRule.fromJson({'id': 'r2', 'product_name': 'Oil', 'route': 'resupply', 'source_warehouse_name': 'Central', 'snoozed_until': '2026-12-05T00:00:00Z', 'is_snoozed': true});
    expect(r.routeLabel, 'From Central');
    expect(r.snoozedUntil, '2026-12-05');
    expect(r.needsOrder, isFalse);
  });

  test('labels cover and quantities', () {
    expect(coverText(null), '—');
    expect(coverText(0), 'runs out today');
    expect(coverText(1), '1 day');
    expect(qtyText(2.5), '2.50');
    expect(qtyText(46), '46');
  });

  test('reads a page and an order outcome', () {
    final p = RulePage.fromJson({'data': [{'id': 'r1', 'product_name': 'A'}], 'meta': {'total': 3}, 'counts': {'to_order': 2, 'all_rules': '3'}});
    expect(p.rules, hasLength(1));
    expect(p.counts['all_rules'], 3);
    final o = OrderOutcome.fromJson({'transfers': [{'id': 't1', 'name': 'WH/IN/00007'}], 'lines': 2});
    expect(o.message, 'WH/IN/00007 created');
    expect(const OrderOutcome().message, 'Nothing needed ordering');
  });
}
