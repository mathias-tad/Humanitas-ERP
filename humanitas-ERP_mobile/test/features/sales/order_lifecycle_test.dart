import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/inventory/models/operation_models.dart';
import 'package:humanitas_erp_mobile/features/sales/models/sales_models.dart';

void main() {
  test('reads overdue invoices and says where the order is', () {
    final d = SalesOrderDetail.fromJson({
      'id': 'o1', 'name': 'S00001', 'state': 'sale', 'customer_name': 'Abebe Trading', 'delivery_status': 'partial', 'invoice_status': 'to_invoice',
      'overdue': {'count': 2, 'amount': '4000', 'days': 70, 'check': 'block'},
    });
    expect(d.overdue!.count, 2);
    expect(d.overdueText, contains('2 overdue invoices'));
    expect(d.overdueText, contains('cannot ship until they are paid'));
    expect(d.progress.steps, ['Quotation', 'Sales order', 'Picking', 'Shipped', 'Invoiced']);
    expect(d.progress.current, 'Picking');

    final services = SalesOrderDetail.fromJson({'id': 'o2', 'name': 'S00002', 'state': 'done', 'customer_name': 'X', 'delivery_status': 'none', 'invoice_status': 'invoiced'});
    expect(services.progress.steps, ['Quotation', 'Sales order', 'Invoiced']);
    expect(services.progress.current, 'Invoiced');
    expect(services.overdueText, isNull);
    expect(SalesOrderDetail.fromJson({'id': 'o3', 'name': 'S3', 'state': 'cancel', 'customer_name': 'X'}).progress.current, isNull);
  });

  test('shows how much of a delivery is reserved', () {
    final d = OperationDetail.fromJson({
      'id': 't1', 'name': 'WH/OUT/00001', 'transfer_type': 'delivery', 'state': 'ready',
      'availability': {'status': 'partial', 'reserved': 6, 'quantity': 10},
    });
    expect(d.availabilityText, 'Partly reserved · 6 / 10');
    final receipt = OperationDetail.fromJson({'id': 't2', 'name': 'WH/IN/1', 'transfer_type': 'receipt', 'state': 'ready', 'availability': {'status': 'not_applicable'}});
    expect(receipt.availabilityText, isNull);
  });
}
