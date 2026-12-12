import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/purchasing/models/purchase_models.dart';

void main() {
  group('purchase models', () {
    test('reads an order with its lines, counts and actions', () {
      final d = PurchaseDetail.fromJson({
        'id': 'o1',
        'name': 'P00007',
        'state': 'to_approve',
        'vendor_id': 'v1',
        'vendor_name': 'Abebe Trading',
        'vendor_tin': '0012345678',
        'vendor_vat_number': null,
        'date_planned': '2026-12-20',
        'currency': 'ETB',
        'amount_untaxed': '1000.00',
        'amount_tax': '20.00',
        'amount_total': '1020.00',
        'receipt_status': 'none',
        'needs_approval': true,
        'payment_terms_days': 30,
        'actions': ['approve', 'cancel'],
        'lines': [
          {'id': 's', 'display_type': 'section', 'name': 'Raw material'},
          {'id': 'l1', 'display_type': null, 'product_id': 'p1', 'product_name': 'Teff', 'name': 'Teff 50 kg', 'quantity': '10', 'unit_price': '100',
            'discount_percent': '0', 'tax_code': 'TOT2', 'pre_tax_value': '1000', 'tax_amount': '20', 'total': '1020', 'qty_received': '4'},
        ],
      });
      expect(d.row.stateLabel, 'To approve');
      expect(d.needsApproval, isTrue);
      expect(d.actions, ['approve', 'cancel']);
      expect(d.lines.where((l) => l.isProduct).single.receivedText, '4 of 10 received');
      expect(purchaseTaxTotals(d.lines), [(code: 'TOT2', amount: 20.0)]);
      expect(isRfq(d.row.state), isFalse);
      expect(isPurchaseConfirmed('done'), isTrue);

      final page = PurchasePage.fromJson({
        'data': [
          {'id': 'o1', 'name': 'P00007', 'state': 'purchase'},
        ],
        'meta': {'page': 1, 'total': 3},
        'counts': {'rfqs': 2, 'to_approve': 1, 'orders': 4, 'to_receive': 3},
      });
      expect(page.hasMore, isTrue);
      expect(page.toReceive, 3);
    });

    test('figures a line the way the server does', () {
      final a = purchaseLineAmounts(3, 100, 10, 'VAT15');
      expect(a.preTax, 270);
      expect(a.tax, 40.5);
      expect(a.total, 310.5);
      expect(purchaseLineAmounts(1, 50, 0, null).tax, 0);
    });

    test('a confirmed order expected before today and not fully received is late', () {
      final row = PurchaseRow.fromJson({'id': 'o', 'name': 'P1', 'state': 'purchase', 'date_planned': '2026-12-01', 'receipt_status': 'partial'});
      expect(row.isLate(DateTime(2026, 12, 11)), isTrue);
      expect(row.isLate(DateTime(2026, 11, 30)), isFalse);
      final received = PurchaseRow.fromJson({'id': 'o', 'name': 'P1', 'state': 'purchase', 'date_planned': '2026-12-01', 'receipt_status': 'full'});
      expect(received.isLate(DateTime(2026, 12, 11)), isFalse);
    });

    test('reads the print data with our company and the document title', () {
      final p = PurchasePrintData.fromJson({
        'id': 'o1',
        'name': 'P00007',
        'state': 'purchase',
        'vendor_name': 'Abebe Trading',
        'buyer': {'legal_name': 'Zion PLC', 'tin': '0099887766'},
        'vendor_address': {'city': 'Addis Ababa', 'subcity': 'Bole'},
        'document_title': {'am': 'የግዢ ትዕዛዝ', 'en': 'Purchase Order'},
        'lines': [],
      });
      expect(p.isOrder, isTrue);
      expect(p.buyer.legalName, 'Zion PLC');
      expect(p.vendorSubcity, 'Bole');
    });
  });
}
