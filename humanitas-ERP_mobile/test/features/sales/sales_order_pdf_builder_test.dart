import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:pdf/widgets.dart' as pw;

import 'package:humanitas_erp_mobile/features/invoicing/models/invoicing_models.dart';
import 'package:humanitas_erp_mobile/features/invoicing/providers/invoicing_providers.dart';
import 'package:humanitas_erp_mobile/features/sales/models/sales_models.dart';
import 'package:humanitas_erp_mobile/features/sales/providers/sales_providers.dart';
import 'package:humanitas_erp_mobile/features/sales/screens/sales_orders_screen.dart';
import 'package:humanitas_erp_mobile/features/sales/services/sales_order_pdf_builder.dart';

void main() {
  group('salesOrderPdfTitle', () {
    test('returns bilingual title for quotation, order and cancelled states', () {
      final draft = salesOrderPdfTitle('draft');
      expect(draft.amharic, 'ዋጋ ማቅረቢያ');
      expect(draft.english, 'Quotation');
      expect(draft.cancelled, isFalse);

      expect(salesOrderPdfTitle('sent').english, 'Quotation');

      final sale = salesOrderPdfTitle('sale');
      expect(sale.amharic, 'የሽያጭ ትዕዛዝ');
      expect(sale.english, 'Sales Order');
      expect(sale.cancelled, isFalse);

      expect(salesOrderPdfTitle('done').english, 'Sales Order');

      final cancelledQuote = salesOrderPdfTitle('cancel', everConfirmed: false);
      expect(cancelledQuote.english, 'Quotation');
      expect(cancelledQuote.cancelled, isTrue);

      final cancelledOrder = salesOrderPdfTitle('cancel', everConfirmed: true);
      expect(cancelledOrder.english, 'Sales Order');
      expect(cancelledOrder.cancelled, isTrue);
    });
  });

  group('salesOrderTaxTotalsByCode', () {
    test('groups product line taxes by code and ignores section/note lines', () {
      final totals = salesOrderTaxTotalsByCode([
        const SalesOrderLine(displayType: 'section', name: 'Section', taxCode: 'VAT15', taxAmount: 99),
        const SalesOrderLine(productName: 'A', name: 'A', quantity: 1, taxCode: 'VAT15', taxAmount: 15),
        const SalesOrderLine(productName: 'B', name: 'B', quantity: 1, taxCode: 'TOT2', taxAmount: 4.5),
        const SalesOrderLine(productName: 'C', name: 'C', quantity: 1, taxCode: 'VAT15', taxAmount: 30),
        const SalesOrderLine(displayType: 'note', name: 'Note'),
      ]);
      expect(totals.length, 2);
      expect(totals[0].code, 'VAT15');
      expect(totals[0].amount, 45);
      expect(totals[1].code, 'TOT2');
      expect(totals[1].amount, 4.5);
    });
  });

  group('buildSalesOrderPdfBytes', () {
    test('builds non-empty A4 PDF bytes', () async {
      final data = SalesOrderPrintData(
        order: SalesOrderDetail(
          row: SalesOrderRow(
            id: 'o1',
            name: 'S00001',
            state: 'draft',
            customerName: 'Abebe Trading PLC',
            orderDate: DateTime(2026, 12, 6),
            validityDate: DateTime(2027, 1, 5),
            salespersonName: 'Sara',
            amountTotal: 115,
          ),
          customerTin: '0012345678',
          transactionType: 'B2B',
          untaxed: 100,
          tax: 15,
          paymentTermsDays: 30,
          lines: const [
            SalesOrderLine(displayType: 'section', name: 'Goods'),
            SalesOrderLine(
              productName: 'Teff',
              name: 'Teff 50kg',
              quantity: 2,
              unitPrice: 50,
              taxCode: 'VAT15',
              taxAmount: 15,
              preTaxValue: 100,
              uomName: 'kg',
            ),
          ],
        ),
        seller: const InvoiceSeller(legalName: 'Seller PLC', tin: '0099887766', city: 'Addis Ababa'),
      );

      final bytes = await buildSalesOrderPdfBytes(
        data,
        regularFont: pw.Font.helvetica(),
        boldFont: pw.Font.helveticaBold(),
        printedAt: DateTime(2026, 12, 6, 10, 30),
      );
      expect(bytes, isNotEmpty);
      expect(String.fromCharCodes(bytes.take(4)), '%PDF');
    });
  });

  group('SalesOrderDetailScreen print action', () {
    testWidgets('shows Print / Share PDF IconButton with tooltip when order is loaded', (tester) async {
      final detail = SalesOrderDetail(
        row: SalesOrderRow(
          id: 'o1',
          name: 'S00001',
          state: 'draft',
          customerName: 'Abebe Trading PLC',
          amountTotal: 115,
        ),
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            salesOrderDetailProvider('o1').overrideWith((_) async => detail),
            salesOrderInvoicesProvider('o1').overrideWith((_) async => const SalesOrderInvoices()),
          ],
          child: const MaterialApp(home: SalesOrderDetailScreen(id: 'o1')),
        ),
      );
      await tester.pumpAndSettle();

      final buttonFinder = find.widgetWithIcon(IconButton, Icons.print_outlined);
      expect(buttonFinder, findsOneWidget);
      final iconButton = tester.widget<IconButton>(buttonFinder);
      expect(iconButton.tooltip, 'Print / Share PDF');
    });
  });
}
