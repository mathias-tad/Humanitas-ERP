import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/report_models.dart';

void main() {
  test('reads the valuation with its groups and the layer check', () {
    final r = ValuationReport.fromJson({
      'at': '2026-11-29',
      'as_of_today': true,
      'totals': {'products': 2, 'quantity': '30', 'value': '487.5'},
      'data': [
        {'key': 'p1', 'label': 'Milk', 'quantity': 10, 'value': 250, 'share': 51.3},
        {'key': 'p2', 'label': 'Bread', 'quantity': '20'},
      ],
      'mismatches': [
        {'product_id': 'p2', 'product_name': 'Bread', 'on_hand': 5, 'layer_qty': 3},
      ],
    });
    expect(r.value, 487.5);
    expect(r.groups.first.label, 'Milk');
    expect(r.groups.last.value, isNull);
    expect(r.groups.last.quantity, 20);
    expect(r.mismatches, 1);
  });

  test('without valuation rights the money is absent, not zero', () {
    final r = ValuationReport.fromJson({'totals': {'products': 1, 'quantity': 3}});
    expect(r.value, isNull);
    expect(r.asOfToday, isTrue);
  });

  test('aging shares and the old buckets', () {
    final r = AgingReport.fromJson({
      'buckets': [
        {'key': 'd30', 'label': '0–30 days', 'quantity': 30},
        {'key': 'older', 'label': 'Over 180 days', 'quantity': 10},
      ],
      'data': [
        {'product_name': 'Milk', 'warehouse_name': 'Main', 'quantity': 40, 'average_age_days': 20, 'oldest_days': 200},
      ],
    });
    expect(r.share(r.buckets.first), 0.75);
    expect(r.buckets.last.old, isTrue);
    expect(r.buckets.first.old, isFalse);
    expect(r.lines.single.averageAgeDays, 20);
  });

  test('slow movers, expiring lots and the variance audit', () {
    final slow = SlowMoversReport.fromJson({
      'window_days': 60,
      'summary': [
        {'status': 'dead', 'products': 2, 'value': 400},
        {'status': 'slow', 'products': 1},
      ],
      'data': [
        {'product_name': 'Jam', 'quantity': 40, 'out_qty': 0, 'status': 'dead'},
        {'product_name': 'Rice', 'quantity': 500, 'out_qty': 90, 'last_out': '2026-11-20', 'days_of_cover': 333, 'status': 'slow'},
      ],
    });
    expect(slow.counts['dead'], 2);
    expect(slow.values['slow'], isNull);
    expect(slow.lines.first.details, 'Never went out');
    expect(slow.lines.last.details, 'Last out 2026-11-20 · 333 days of cover');
    expect(slow.lines.first.statusLabel, 'Dead stock');

    final exp = ExpiringReport.fromJson({
      'within': 14,
      'summary': [
        {'status': 'expired', 'lots': 1},
      ],
      'data': [
        {'lot_name': 'A1', 'product_name': 'Milk', 'expiry_date': '2026-11-27', 'days_left': -2, 'status': 'expired', 'quantity': 5},
        {'lot_name': 'A2', 'product_name': 'Milk', 'expiry_date': '2026-11-30', 'days_left': 1, 'status': 'week', 'quantity': 8},
        {'lot_name': 'A3', 'product_name': 'Milk', 'expiry_date': '2026-11-29', 'days_left': 0, 'status': 'week', 'quantity': 8},
      ],
    });
    expect(exp.counts['expired'], 1);
    expect(exp.lots.map((l) => l.when).toList(), ['Expired 2 days ago', 'Expires in 1 day', 'Expires today']);

    final v = VarianceReport.fromJson({
      'totals': {'counts': 2, 'lines': 4, 'accuracy': 25, 'gain_value': 5, 'loss_value': 15},
      'counts': [
        {'name': 'CNT/1', 'lines': 2, 'with_variance': 1, 'accuracy': 50},
      ],
      'products': [
        {'product_name': 'Milk', 'repeat': true},
        {'product_name': 'Bread', 'repeat': false},
      ],
      'counters': [
        {'name': 'Abebe', 'lines': 2, 'off': 2, 'accuracy': 0},
      ],
    });
    expect(v.accuracy, 25);
    expect(v.lost, 15);
    expect(v.repeatProducts, 1);
    expect(v.stocktakes.single.off, 1);
    expect(v.counters.single.name, 'Abebe');
    expect(percentText(92.5), '92.5%');
    expect(percentText(null), '—');
    expect(qtyText(12), '12');
  });
}
