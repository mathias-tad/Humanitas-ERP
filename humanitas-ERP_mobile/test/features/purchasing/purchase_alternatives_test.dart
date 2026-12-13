import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/purchasing/models/purchase_alternatives.dart';

void main() {
  test('reads a comparison and notes the cheapest and incomplete offers', () {
    final c = PurchaseComparison.fromJson({
      'orders': [
        {'orderId': 'a', 'name': 'P1', 'vendorName': 'Abay', 'state': 'sent', 'currency': 'ETB', 'amountUntaxed': 91000, 'amountTotal': 104650, 'productsOffered': 2, 'complete': true},
        {'orderId': 'b', 'name': 'P2', 'vendorName': 'Tana', 'state': 'draft', 'currency': 'ETB', 'amountUntaxed': '80000', 'amountTotal': 92000, 'datePlanned': '2026-12-18', 'productsOffered': 1, 'complete': false},
      ],
      'rows': [
        {'key': 'p:cement', 'name': 'Cement', 'cells': {'a': {'quantity': 100, 'netUnitPrice': 850, 'subtotal': 85000, 'best': false}, 'b': {'quantity': 100, 'netUnitPrice': 800, 'subtotal': 80000, 'best': true}}},
        {'key': 'p:rebar', 'name': 'Rebar', 'cells': {'a': {'quantity': 50, 'netUnitPrice': 120, 'subtotal': 6000}, 'b': null}},
      ],
      'cheapestOrderId': 'a',
      'earliestOrderId': 'b',
    });
    expect(c.offers.length, 2);
    expect(c.offers[1].amountUntaxed, 80000);
    expect(c.rows.first.cells['b']!.best, isTrue);
    expect(c.rows[1].cells['b'], isNull);
    expect(c.noteFor('a'), 'Cheapest');
    expect(c.noteFor('b'), '1 of 2 products · Earliest');
    expect(isOpenRequest('to_approve'), isTrue);
    expect(isOpenRequest('purchase'), isFalse);
  });

  test('reads an alternative', () {
    final a = PurchaseAlternative.fromJson({'id': 'x', 'name': 'P3', 'vendor_id': 'v', 'vendor_name': 'Lalibela', 'state': 'draft', 'state_label': 'Request for quotation', 'amount_untaxed': '10.5', 'amount_total': 12, 'currency': 'ETB'});
    expect(a.amountUntaxed, 10.5);
    expect(a.vendorName, 'Lalibela');
  });
}
