import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/sales/models/subscription_models.dart';

void main() {
  group('SubscriptionRow', () {
    test('fromJson parses all fields', () {
      final row = SubscriptionRow.fromJson({
        'id': '00000000-0000-0000-0000-000000000001',
        'name': 'SUB/2026/00001',
        'state': 'active',
        'customer_name': 'Acme Corp',
        'recurrence_unit': 'month',
        'recurrence_every': 1,
        'start_date': '2026-01-01',
        'end_date': '2027-01-01',
        'next_invoice_date': '2026-02-01',
        'mrr': 1500.50,
        'currency': 'ETB',
      });

      expect(row.name, 'SUB/2026/00001');
      expect(row.state, 'active');
      expect(row.customerName, 'Acme Corp');
      expect(row.mrr, 1500.50);
      expect(row.stateLabel, 'Active');
      expect(row.recurrenceLabel, 'Monthly');
      expect(row.startDate, DateTime(2026, 1, 1));
    });

    test('defaults for missing fields', () {
      final row = SubscriptionRow.fromJson({'id': 'x', 'state': 'draft', 'customer_name': ''});
      expect(row.mrr, 0);
      expect(row.currency, 'ETB');
      expect(row.startDate, isNull);
    });
  });

  group('SubscriptionDetail', () {
    test('fromJson parses lines and invoices', () {
      final d = SubscriptionDetail.fromJson({
        'id': 'sub1',
        'state': 'active',
        'customer_name': 'Test',
        'billing_mode': 'arrears',
        'auto_renew': false,
        'lines': [
          {'name': 'Widget', 'quantity': 10, 'unit_price': 50, 'discount_percent': 5, 'tax_code': 'VAT15'},
        ],
        'invoices': [
          {'id': 'inv1', 'invoice_name': 'INV/2026/0001', 'invoice_amount': 475, 'is_prorated': true},
        ],
      });
      expect(d.billingMode, 'arrears');
      expect(d.autoRenew, false);
      expect(d.lines, hasLength(1));
      expect(d.lines[0].detail, contains('-5%'));
      expect(d.invoices, hasLength(1));
      expect(d.invoices[0].isProrated, true);
    });

    test('actions respects permission checks', () {
      final d = SubscriptionDetail.fromJson({'id': 'sub1', 'state': 'active', 'customer_name': 'X'});
      final none = d.actions((_) => false);
      expect(none, isEmpty);

      final all = d.actions((_) => true);
      expect(all, containsAll(['invoice', 'pause', 'close']));
    });

    test('draft only allows activate', () {
      final d = SubscriptionDetail.fromJson({'id': 'sub1', 'state': 'draft', 'customer_name': 'X'});
      final all = d.actions((_) => true);
      expect(all, ['activate']);
    });
  });

  group('SubscriptionPage', () {
    test('fromJson and append', () {
      final p1 = SubscriptionPage.fromJson({
        'data': [
          {'id': '1', 'state': 'active', 'customer_name': 'A'},
          {'id': '2', 'state': 'draft', 'customer_name': 'B'},
        ],
        'meta': {'page': 1, 'total': 5},
      });
      expect(p1.items, hasLength(2));
      expect(p1.hasMore, true);

      final p2 = SubscriptionPage.fromJson({
        'data': [
          {'id': '3', 'state': 'closed', 'customer_name': 'C'},
        ],
        'meta': {'page': 2, 'total': 5},
      });
      final combined = p1.append(p2);
      expect(combined.items, hasLength(3));
      expect(combined.page, 2);
    });
  });

  group('SubscriptionPlan', () {
    test('fromJson', () {
      final p = SubscriptionPlan.fromJson({
        'id': 'plan1',
        'name': 'Monthly Pro',
        'recurrence_unit': 'month',
        'billing_mode': 'advance',
        'auto_renew': true,
        'renewal_days': 30,
      });
      expect(p.name, 'Monthly Pro');
      expect(p.recurrenceLabel, 'Monthly');
      expect(p.autoRenew, true);
    });
  });

  group('MrrSummary', () {
    test('fromJson', () {
      final s = MrrSummary.fromJson({
        'totals': {'total_mrr': 10000, 'total_arr': 120000, 'active_count': 15, 'to_renew_count': 3, 'paused_count': 1},
        'months': [
          {'month': '2026-01', 'new_mrr': 2000, 'expansion_mrr': 500, 'contraction_mrr': 100, 'churn_mrr': 300, 'net_mrr': 2100},
        ],
      });
      expect(s.totalMrr, 10000);
      expect(s.totalArr, 120000);
      expect(s.months, hasLength(1));
      expect(s.months[0].newMrr, 2000);
    });
  });
}
