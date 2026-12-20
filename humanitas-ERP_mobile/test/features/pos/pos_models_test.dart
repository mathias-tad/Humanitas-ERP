import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/pos/models/pos_models.dart';

void main() {
  group('PosConfig.fromJson', () {
    test('parses all fields including v10', () {
      final config = PosConfig.fromJson({
        'id': 'cfg1',
        'name': 'Main POS',
        'code': 'POS01',
        'branch_id': 'b1',
        'branch_name': 'Main Branch',
        'company_id': 'c1',
        'warehouse_id': 'w1',
        'warehouse_name': 'Main Warehouse',
        'is_active': true,
        'receipt_header': 'Welcome to our store',
        'receipt_footer': 'Thank you for shopping',
        'is_restaurant': false,
        'allow_discount': true,
        'max_discount_percent': '10',
        'allow_price_override': false,
        'allow_refunds': true,
        'require_customer': false,
        'iface_tax_included': true,
        'receipt_prefix': 'POS',
        'receipt_paper_size': '58mm',
        'blind_close': true,
        'payment_method_ids': ['pm1', 'pm2'],
        'payment_methods': [
          {
            'id': 'pm1',
            'name': 'Cash',
            'type': 'cash',
            'is_cash_count': true,
            'is_active': true,
            'sort_order': 1,
          }
        ],
        'current_session_id': 's1',
        'current_session_state': 'opened',
      });

      expect(config.id, 'cfg1');
      expect(config.name, 'Main POS');
      expect(config.code, 'POS01');
      expect(config.branchName, 'Main Branch');
      expect(config.isActive, true);
      expect(config.allowDiscount, true);
      expect(config.maxDiscountPercent, '10');
      expect(config.receiptPaperSize, '58mm');
      expect(config.blindClose, true);
      expect(config.paymentMethods.length, 1);
      expect(config.paymentMethods.first.name, 'Cash');
      expect(config.currentSessionId, 's1');
      expect(config.currentSessionState, 'opened');
    });

    test('handles minimal JSON with v10 defaults', () {
      final config = PosConfig.fromJson({
        'id': 'cfg2',
        'name': 'Simple POS',
      });

      expect(config.id, 'cfg2');
      expect(config.name, 'Simple POS');
      expect(config.isActive, true);
      expect(config.allowDiscount, true);
      expect(config.receiptPaperSize, '80mm');
      expect(config.blindClose, false);
      expect(config.paymentMethods, isEmpty);
    });
  });

  group('PosSession.fromJson', () {
    test('parses all fields', () {
      final session = PosSession.fromJson({
        'id': 's1',
        'config_id': 'cfg1',
        'config_name': 'Main POS',
        'user_id': 'u1',
        'user_name': 'John Doe',
        'state': 'opened',
        'opening_balance': '1000',
        'opening_notes': 'Starting balance',
        'opened_at': '2026-12-17T08:00:00Z',
        'order_count': 15,
        'total_revenue': '5000',
      });

      expect(session.id, 's1');
      expect(session.configName, 'Main POS');
      expect(session.userName, 'John Doe');
      expect(session.state, 'opened');
      expect(session.stateLabel, 'Opened');
      expect(session.openingBalance, '1000');
      expect(session.orderCount, 15);
      expect(session.totalRevenue, '5000');
    });

    test('handles closed session', () {
      final session = PosSession.fromJson({
        'id': 's2',
        'config_id': 'cfg1',
        'config_name': 'Main POS',
        'user_id': 'u1',
        'user_name': 'John Doe',
        'state': 'closed',
        'opening_balance': '1000',
        'closing_balance': '5500',
        'expected_balance': '5000',
        'difference': '500',
        'opened_at': '2026-12-17T08:00:00Z',
        'closed_at': '2026-12-17T18:00:00Z',
        'order_count': 20,
        'total_revenue': '4000',
      });

      expect(session.state, 'closed');
      expect(session.closingBalance, '5500');
      expect(session.expectedBalance, '5000');
      expect(session.difference, '500');
      expect(session.closedAt, isNotNull);
    });

    test('parses opening/closing denominations', () {
      final session = PosSession.fromJson({
        'id': 's3',
        'config_id': 'cfg1',
        'config_name': 'Main POS',
        'user_id': 'u1',
        'user_name': 'John Doe',
        'state': 'closed',
        'opening_balance': '2500',
        'closing_balance': '7500',
        'opened_at': '2026-12-19T08:00:00Z',
        'closed_at': '2026-12-19T18:00:00Z',
        'order_count': 10,
        'total_revenue': '5000',
        'opening_denominations': [
          {'label': '100 Birr', 'value': 100, 'count': 20},
          {'label': '50 Birr', 'value': 50, 'count': 10},
        ],
        'closing_denominations': [
          {'label': '100 Birr', 'value': 100, 'count': 50},
          {'label': '50 Birr', 'value': 50, 'count': 50},
        ],
      });

      expect(session.openingDenominations, isNotNull);
      expect(session.openingDenominations!.length, 2);
      expect(session.openingDenominations!.first.label, '100 Birr');
      expect(session.openingDenominations!.first.value, 100);
      expect(session.openingDenominations!.first.count, 20);
      expect(session.openingDenominations!.first.subtotal, 2000);

      expect(session.closingDenominations, isNotNull);
      expect(session.closingDenominations!.length, 2);
      expect(session.closingDenominations!.first.count, 50);
    });

    test('denomination fields null when absent', () {
      final session = PosSession.fromJson({
        'id': 's4',
        'config_id': 'cfg1',
        'config_name': 'Main POS',
        'user_id': 'u1',
        'user_name': 'John Doe',
        'state': 'opened',
        'opening_balance': '0',
        'opened_at': '2026-12-19T08:00:00Z',
        'order_count': 0,
        'total_revenue': '0',
      });

      expect(session.openingDenominations, isNull);
      expect(session.closingDenominations, isNull);
    });
  });

  group('PosOrder.fromJson', () {
    test('parses all fields', () {
      final order = PosOrder.fromJson({
        'id': 'o1',
        'name': 'POS/2026/001',
        'session_id': 's1',
        'config_id': 'cfg1',
        'config_name': 'Main POS',
        'user_id': 'u1',
        'user_name': 'John Doe',
        'customer_id': 'c1',
        'customer_name': 'Jane Smith',
        'state': 'paid',
        'order_type': 'takeaway',
        'amount_total': '100',
        'amount_tax': '15',
        'amount_untaxed': '85',
        'amount_discount': '5',
        'amount_paid': '100',
        'amount_return': '0',
        'is_refund': false,
        'date_order': '2026-12-17T10:30:00Z',
        'lines': [
          {
            'id': 'l1',
            'product_id': 'p1',
            'product_name': 'Product A',
            'sku': 'SKU001',
            'quantity': '2',
            'unit_price': '50',
            'discount_percent': '0',
            'discount_amount': '0',
            'tax_amount': '15',
            'excise_rate': '0',
            'excise_amount': '0',
            'line_total': '100',
          }
        ],
        'payments': [
          {
            'id': 'pay1',
            'payment_method_id': 'pm1',
            'payment_method_name': 'Cash',
            'amount': '100',
            'is_change': false,
          }
        ],
      });

      expect(order.id, 'o1');
      expect(order.name, 'POS/2026/001');
      expect(order.state, 'paid');
      expect(order.stateLabel, 'Paid');
      expect(order.orderType, 'takeaway');
      expect(order.orderTypeLabel, 'Takeaway');
      expect(order.customerName, 'Jane Smith');
      expect(order.amountTotal, '100');
      expect(order.lines.length, 1);
      expect(order.lines.first.productName, 'Product A');
      expect(order.payments.length, 1);
      expect(order.payments.first.paymentMethodName, 'Cash');
    });

    test('handles minimal order', () {
      final order = PosOrder.fromJson({
        'id': 'o2',
        'name': 'POS/2026/002',
        'session_id': 's1',
        'config_id': 'cfg1',
        'config_name': 'Main POS',
        'user_id': 'u1',
        'user_name': 'John Doe',
        'date_order': '2026-12-17T11:00:00Z',
      });

      expect(order.id, 'o2');
      expect(order.state, 'draft');
      expect(order.orderType, 'takeaway');
      expect(order.lines, isEmpty);
      expect(order.payments, isEmpty);
    });
  });

  group('PosCashMove.fromJson', () {
    test('parses cash in', () {
      final move = PosCashMove.fromJson({
        'id': 'm1',
        'user_id': 'u1',
        'user_name': 'John Doe',
        'type': 'in',
        'amount': '100',
        'reason': 'Float adjustment',
        'created_at': '2026-12-17T09:00:00Z',
      });

      expect(move.id, 'm1');
      expect(move.type, 'in');
      expect(move.typeLabel, 'Cash In');
      expect(move.amount, '100');
      expect(move.reason, 'Float adjustment');
    });

    test('parses cash out', () {
      final move = PosCashMove.fromJson({
        'id': 'm2',
        'user_id': 'u1',
        'user_name': 'John Doe',
        'type': 'out',
        'amount': '50',
        'reason': 'Petty cash',
        'created_at': '2026-12-17T12:00:00Z',
      });

      expect(move.type, 'out');
      expect(move.typeLabel, 'Cash Out');
      expect(move.amount, '50');
    });
  });

  group('SalesSummary.fromJson', () {
    test('parses all fields', () {
      final summary = SalesSummary.fromJson({
        'total_orders': 50,
        'total_revenue': '10000',
        'average_order_value': '200',
        'total_tax': '1500',
        'total_discount': '500',
        'total_refunds': 3,
        'refund_amount': '300',
      });

      expect(summary.totalOrders, 50);
      expect(summary.totalRevenue, '10000');
      expect(summary.averageOrderValue, '200');
      expect(summary.totalTax, '1500');
      expect(summary.totalDiscount, '500');
      expect(summary.totalRefunds, 3);
      expect(summary.refundAmount, '300');
    });

    test('handles defaults', () {
      final summary = SalesSummary.fromJson({});
      expect(summary.totalOrders, 0);
      expect(summary.totalRevenue, '0');
      expect(summary.totalRefunds, 0);
    });
  });

  group('TopProduct.fromJson', () {
    test('parses all fields', () {
      final product = TopProduct.fromJson({
        'product_id': 'p1',
        'product_name': 'Best Seller',
        'quantity_sold': '100',
        'revenue': '5000',
      });

      expect(product.productId, 'p1');
      expect(product.productName, 'Best Seller');
      expect(product.quantitySold, '100');
      expect(product.revenue, '5000');
    });
  });

  group('PosSessionPage.fromJson', () {
    test('parses paged response', () {
      final page = PosSessionPage.fromJson({
        'data': [
          {
            'id': 's1',
            'config_id': 'cfg1',
            'config_name': 'Main POS',
            'user_id': 'u1',
            'user_name': 'John Doe',
            'state': 'opened',
            'opening_balance': '1000',
            'opened_at': '2026-12-17T08:00:00Z',
            'order_count': 10,
            'total_revenue': '2000',
          }
        ],
        'meta': {
          'page': 1,
          'limit': 40,
          'total': 1,
        }
      });

      expect(page.items.length, 1);
      expect(page.page, 1);
      expect(page.total, 1);
      expect(page.hasMore, false);
      expect(page.items.first.id, 's1');
    });

    test('handles empty page', () {
      final page = PosSessionPage.fromJson({
        'data': [],
        'meta': {'page': 1, 'total': 0}
      });

      expect(page.items, isEmpty);
      expect(page.hasMore, false);
    });
  });

  group('Denomination.fromJson', () {
    test('parses all fields', () {
      final d = Denomination.fromJson({
        'id': 'd1',
        'currency_code': 'ETB',
        'label': '100 Birr',
        'value': 100.0,
        'is_coin': false,
        'sort_order': 2,
      });

      expect(d.id, 'd1');
      expect(d.currencyCode, 'ETB');
      expect(d.label, '100 Birr');
      expect(d.value, 100.0);
      expect(d.isCoin, false);
      expect(d.sortOrder, 2);
    });

    test('handles integer value', () {
      final d = Denomination.fromJson({
        'id': 'd2',
        'currency_code': 'ETB',
        'label': '50 cents',
        'value': 0.50,
        'is_coin': true,
        'sort_order': 8,
      });
      expect(d.value, 0.50);
      expect(d.isCoin, true);
    });
  });

  group('DenominationCount', () {
    test('fromJson parses correctly', () {
      final dc = DenominationCount.fromJson({
        'label': '200 Birr',
        'value': 200,
        'count': 5,
      });
      expect(dc.label, '200 Birr');
      expect(dc.value, 200);
      expect(dc.count, 5);
      expect(dc.subtotal, 1000);
    });

    test('toJson serializes correctly', () {
      final dc = DenominationCount.fromJson({
        'label': '10 Birr',
        'value': 10,
        'count': 3,
      });
      final json = dc.toJson();
      expect(json['label'], '10 Birr');
      expect(json['value'], 10);
      expect(json['count'], 3);
    });

    test('subtotal computes value * count', () {
      final dc = DenominationCount.fromJson({
        'label': '0.50 Birr',
        'value': 0.50,
        'count': 10,
      });
      expect(dc.subtotal, 5.0);
    });
  });
}
