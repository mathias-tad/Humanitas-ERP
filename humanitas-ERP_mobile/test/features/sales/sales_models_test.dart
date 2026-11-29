import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/sales/models/sales_models.dart';

void main() {
  test('money has two decimals and thousands separators', () {
    expect(money(117300), '117,300.00');
    expect(money(1234.5), '1,234.50');
    expect(money(-12), '-12.00');
  });

  test('reads an order with its lines and offers the allowed actions', () {
    final d = SalesOrderDetail.fromJson({
      'id': 'o1', 'name': 'S00001', 'state': 'draft', 'customer_id': 'k1', 'customer_name': 'Abebe Trading', 'currency': 'ETB ',
      'amount_total': '345.00', 'amount_untaxed': '300', 'amount_tax': '45', 'transaction_type': 'B2B', 'totals_stale': false,
      'lines': [
        {'id': 'l1', 'product_id': 'p1', 'product_name': 'Teff', 'name': 'Teff 50kg', 'quantity': '2', 'unit_price': '100', 'discount_percent': '0',
          'tax_code': 'VAT15', 'pre_tax_value': '200', 'qty_delivered': '0', 'product_type': 'goods'},
        {'id': 'l2', 'display_type': 'section', 'name': 'Services'},
        {'id': 'l3', 'product_id': 'p2', 'product_name': 'Installation', 'name': 'Install', 'quantity': '1', 'unit_price': '100',
          'discount_percent': '10', 'tax_code': 'VAT15', 'pre_tax_value': '90', 'product_type': 'service'},
      ],
    });
    expect(d.row.subtitle, 'Abebe Trading · 345.00 ETB');
    expect(d.lines.first.detail, '2 x 100.00 · VAT15');
    expect(d.lines.first.delivered, '0 of 2 delivered');
    expect(d.lines[1].isProduct, isFalse);
    expect(d.lines[2].detail, '1 x 100.00 · -10% · VAT15');
    expect(d.lines[2].delivered, isNull);
    expect(d.actions((_) => true), ['confirm', 'send', 'cancel']);
    expect(d.actions((p) => p == 'view_sales_orders'), isEmpty);
  });

  test('pending totals and pages', () {
    final r = SalesOrderRow.fromJson({'id': 'o2', 'name': 'S00002', 'state': 'sale', 'customer_name': 'X', 'totals_stale': true});
    expect(r.subtitle, 'X · Totals pending');
    expect(r.isQuotation, isFalse);
    final page = SalesOrderPage.fromJson({'data': [{'id': 'o1', 'name': 'S1', 'state': 'draft', 'customer_name': 'A'}], 'meta': {'page': 1, 'total': 3}});
    expect(page.hasMore, isTrue);
    expect(page.append(SalesOrderPage.fromJson({'data': [{'id': 'o2'}, {'id': 'o3'}], 'meta': {'page': 2, 'total': 3}})).hasMore, isFalse);
  });

  test('draft lines send the product and the quantity only', () {
    const l = DraftLine(productId: 'p1', productName: 'Teff');
    expect(l.copyWith(quantity: 3).toJson(), {'product_id': 'p1', 'quantity': 3.0});
  });
}
