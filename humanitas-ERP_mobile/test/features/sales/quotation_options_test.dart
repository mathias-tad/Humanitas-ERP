import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pdf/widgets.dart' as pw;

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/models/invoicing_models.dart';
import 'package:humanitas_erp_mobile/features/invoicing/providers/invoicing_providers.dart';
import 'package:humanitas_erp_mobile/features/sales/models/sales_models.dart';
import 'package:humanitas_erp_mobile/features/sales/providers/sales_providers.dart';
import 'package:humanitas_erp_mobile/features/sales/screens/sales_orders_screen.dart';
import 'package:humanitas_erp_mobile/features/sales/services/sales_order_pdf_builder.dart';

/// Optional products, margins and quotation templates (featureslist §4).
class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _TestAuthNotifier extends AuthNotifier {
  _TestAuthNotifier(AuthState initial) : super(_FakeAuthRepository()) {
    state = initial;
  }

  @override
  Future<void> checkAuthStatus() async {}
}

Map<String, dynamic> _quotation({bool margins = false, String state = 'draft'}) => {
      'id': 'o1', 'name': 'S00001', 'state': state, 'customer_name': 'Abebe Trading', 'amount_total': '230', 'currency': 'ETB',
      'lines': [
        {'id': 'l1', 'product_id': 'p1', 'product_name': 'Teff', 'name': 'Teff 50kg', 'quantity': '2', 'unit_price': '100', 'pre_tax_value': '200',
          if (margins) 'margin': {'cost': 120, 'margin': 80, 'margin_percent': 40}},
      ],
      'options': [
        {'id': 'op1', 'product_id': 'p2', 'product_name': 'Installation', 'name': 'Installation', 'quantity': '1', 'unit_price': '150', 'discount_percent': '10'},
      ],
      if (margins) 'margin': {'cost': 120, 'margin': 80, 'margin_percent': 40, 'lines_without_cost': 0},
    };

Widget _app(SalesOrderDetail detail, List<String> permissions) => ProviderScope(
      overrides: [
        authProvider.overrideWith((_) => _TestAuthNotifier(AuthState(
              status: AuthStatus.authenticated,
              enabledFeatures: const ['sales'],
              permissions: permissions,
            ))),
        salesOrderDetailProvider('o1').overrideWith((_) async => detail),
        salesOrderInvoicesProvider('o1').overrideWith((_) async => const SalesOrderInvoices()),
      ],
      child: const MaterialApp(home: SalesOrderDetailScreen(id: 'o1')),
    );

void main() {
  test('reads optional products, margins and templates', () {
    final d = SalesOrderDetail.fromJson(_quotation(margins: true));
    expect(d.options.single.amount, 135);
    expect(d.options.single.detail, '1 x 150.00 · -10%');
    expect(d.lines.single.marginText, 'Margin 80.00 (40.0%)');
    expect(d.margin!.percent, 40);
    final plain = SalesOrderDetail.fromJson(_quotation());
    expect(plain.margin, isNull);
    expect(plain.lines.single.marginText, isNull);
    final tpl = QuotationTemplateRow.fromJson({'id': 't1', 'name': 'Solar kit', 'products': 3, 'options': 2});
    expect(tpl.summary, '3 products · 2 optional');
    expect(QuotationTemplateRow.fromJson({'id': 't2', 'name': 'One', 'products': 1, 'options': 0}).summary, '1 product');
  });

  test('prints the optional products of a quotation', () async {
    final data = SalesOrderPrintData(
      order: SalesOrderDetail.fromJson(_quotation()),
      seller: const InvoiceSeller(legalName: 'Seller PLC', tin: '0099887766', city: 'Addis Ababa'),
    );
    final bytes = await buildSalesOrderPdfBytes(data, regularFont: pw.Font.helvetica(), boldFont: pw.Font.helveticaBold());
    expect(String.fromCharCodes(bytes.take(4)), '%PDF');
  });

  testWidgets('a quotation lists its optional products with Add to order for people who may edit it', (tester) async {
    await tester.pumpWidget(_app(SalesOrderDetail.fromJson(_quotation(margins: true)), const ['view_sales_orders', 'edit_sales_orders']));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.text('Optional products'), 200);
    expect(find.text('Optional products'), findsOneWidget);
    expect(find.text('Add to order'), findsOneWidget);
    expect(find.textContaining('Margin 80.00 (40.0%)'), findsOneWidget);
  });

  testWidgets('a confirmed order shows no Add to order', (tester) async {
    await tester.pumpWidget(_app(SalesOrderDetail.fromJson(_quotation(state: 'sale')), const ['view_sales_orders', 'edit_sales_orders']));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.text('Optional products'), 200);
    expect(find.text('Add to order'), findsNothing);
  });
}
