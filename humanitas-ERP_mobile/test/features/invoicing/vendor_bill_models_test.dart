import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/invoicing/models/vendor_bill_models.dart';

void main() {
  group('vendor bills', () {
    test('reads a bill with its lines and payments, and offers the right buttons', () {
      final d = BillDetail.fromJson({
        'id': 'b1', 'name': 'BILL/2026/00001', 'state': 'posted', 'payment_state': 'partial', 'vendor_name': 'Abay Trading', 'vendor_reference': 'AT-1001',
        'bill_date': '2026-12-13', 'due_date': '2027-01-12', 'currency': 'ETB', 'amount_total': '114540.00', 'amount_residual': '63540', 'match_state': 'exception',
        'days_overdue': 0, 'amount_untaxed': 99600, 'amount_tax': 14940, 'amount_withholding': 1000, 'amount_due': 113540, 'amount_paid': 50000,
        'match_note': 'Cement 50kg: 110 billed, only 100 ordered',
        'lines': [
          {'name': 'Cement 50kg', 'product_name': 'Cement 50kg', 'quantity': '110', 'unit_price': '860', 'discount_percent': 0, 'tax_code': 'VAT15', 'pre_tax_value': 94600, 'source_line_id': 'ol1'},
          {'display_type': 'note', 'name': 'Delivered to site'},
        ],
        'payments': [{'id': 'p1', 'name': 'BPAY/2026/00001', 'state': 'posted', 'payment_date': '2026-12-13', 'amount': '50000', 'payment_mode': 'CHEQUE', 'reference': 'CHQ-9'}],
      });
      expect(d.row.title, 'BILL/2026/00001');
      expect(d.row.amountResidual, 63540);
      expect(d.lines.first.fromOrder, isTrue);
      expect(d.lines.last.displayType, 'note');
      expect(d.payments.single.reference, 'CHQ-9');
      expect(d.actions((_) => true), ['pay']);
    });

    test('offers Post on a draft and Back to draft on a cancelled bill', () {
      final draft = BillDetail.fromJson({'id': 'b2', 'state': 'draft', 'payment_state': 'not_paid', 'vendor_name': 'Tana'});
      expect(draft.row.title, 'Draft bill');
      expect(draft.actions((_) => true), ['post', 'cancel']);
      final cancelled = BillDetail.fromJson({'id': 'b3', 'state': 'cancel', 'payment_state': 'not_paid', 'vendor_name': 'Tana'});
      expect(cancelled.actions((_) => true), ['set-draft']);
    });

    test("reads an order's bills", () {
      final o = OrderBills.fromJson({'billing_status': 'to_bill', 'billing_label': 'Waiting bills', 'amount_billed': 0, 'amount_to_pay': 0, 'has_draft': false, 'bills': []});
      expect(o.canCreate, isTrue);
      expect(OrderBills.fromJson({'billing_status': 'to_bill', 'has_draft': true}).canCreate, isFalse);
    });

    test('parses withholding_rate_id and withholding_rate on a bill', () {
      final d = BillDetail.fromJson({
        'id': 'b4',
        'state': 'posted',
        'payment_state': 'not_paid',
        'vendor_name': 'Abay',
        'amount_total': '11500',
        'amount_withholding': 345,
        'withholding_rate_id': 'wr1',
        'withholding_rate': {'id': 'wr1', 'code': 'WHT3', 'name': '3% Goods', 'rate': '3'},
      });
      expect(d.withholdingRateId, 'wr1');
      expect(d.withholdingRate, isNotNull);
      expect(d.withholdingRate!.id, 'wr1');
      expect(d.withholdingRate!.code, 'WHT3');
      expect(d.withholdingRate!.name, '3% Goods');
      expect(d.withholdingRate!.rate, 3.0);
    });

    test('bill without withholding_rate has null fields', () {
      final d = BillDetail.fromJson({
        'id': 'b5',
        'state': 'draft',
        'payment_state': 'not_paid',
        'vendor_name': 'Tana',
      });
      expect(d.withholdingRateId, isNull);
      expect(d.withholdingRate, isNull);
    });
  });

  group('WithholdingRate', () {
    test('fromJson parses all fields', () {
      final r = WithholdingRate.fromJson({
        'id': 'wr2',
        'code': 'WHT2',
        'name': '2% Services',
        'rate': '2',
      });
      expect(r.id, 'wr2');
      expect(r.code, 'WHT2');
      expect(r.name, '2% Services');
      expect(r.rate, 2.0);
    });
  });
}
