import 'package:flutter_test/flutter_test.dart';
import 'package:pdf/pdf.dart';
import 'package:humanitas_erp_mobile/features/invoicing/models/invoicing_models.dart';
import 'package:humanitas_erp_mobile/features/invoicing/services/invoicing_pdf_builder.dart';

void main() {
  test('invoicePdfTitle selects cash, credit, or credit note title', () {
    final cash = InvoiceDetail(row: const InvoiceRow(id: '1', documentType: 'INV'), paymentTerm: 'IMMIDIATE');
    expect(invoicePdfTitle(cash).english, 'Cash sales invoice / VAT / Excise Tax');
    expect(invoicePdfTitle(cash).amharic, 'የእጅ በእጅ ሽያጭ ደረሰኝ / ተ.እ.ታ / ኤክሳይዝ ታክስ');

    final credit = InvoiceDetail(row: const InvoiceRow(id: '2', documentType: 'INV'), paymentTerm: 'CREDIT');
    expect(invoicePdfTitle(credit).english, 'Credit Sales Invoice');
    expect(invoicePdfTitle(credit).amharic, isEmpty);

    final cre = InvoiceDetail(row: const InvoiceRow(id: '3', documentType: 'CRE'), paymentTerm: 'CREDIT');
    expect(invoicePdfTitle(cre).english, 'Credit Note');
    expect(invoicePdfTitle(cre).amharic, 'የዱቤ ማስታወሻ');
  });

  test('naOrValue fills N/A for null or blank strings', () {
    expect(naOrValue(null), 'N/A');
    expect(naOrValue(''), 'N/A');
    expect(naOrValue('   '), 'N/A');
    expect(naOrValue(' 0012345678 '), '0012345678');
  });

  test('showBuyerTinRows hides TIN rows for B2C, G2C, G2G', () {
    expect(showBuyerTinRows('B2C'), isFalse);
    expect(showBuyerTinRows('G2C'), isFalse);
    expect(showBuyerTinRows('G2G'), isFalse);
    expect(showBuyerTinRows('B2B'), isTrue);
    expect(showBuyerTinRows('B2G'), isTrue);
    expect(showBuyerTinRows('EXP'), isTrue);
  });

  test('buildInvoiceTotalsRows computes all 9 MoR totals rows', () {
    final inv = InvoiceDetail(
      row: const InvoiceRow(
        id: '1',
        amountUntaxed: 950,
        amountTax: 142.5,
        amountTotal: 1092.5,
      ),
      amountTotalLines: 1000,
      amountExcise: 50,
      amountDiscount: 100,
      amountIncomeWithholding: 27,
      amountVatWithheld: 71.25,
      lines: const [
        InvoiceLine(
          productName: 'Coffee',
          quantity: 10,
          unitPrice: 100,
          discountAmount: 100,
          exciseAmount: 50,
          taxCode: 'VAT15',
          total: 1092.5,
        ),
      ],
    );
    final rows = buildInvoiceTotalsRows(inv);
    expect(rows, hasLength(9));
    expect(rows[0].value, '1,000.00');
    expect(rows[1].value, '50.00');
    expect(rows[2].value, '100.00');
    expect(rows[3].value, '950.00');
    expect(rows[4].value, '142.50');
    expect(rows[5].value, '0.00');
    expect(rows[6].value, '27.00');
    expect(rows[7].value, '71.25');
    expect(rows[8].value, '1,092.50');
  });

  test('receiptPaymentDescription formats coverage and mode', () {
    expect(
      receiptPaymentDescription(const InvoicePayment(id: 'p1', coverage: 'partial', paymentMode: 'cash', remainingAmount: 50)),
      'PARTIAL PAYMENT - CASH',
    );
    expect(
      receiptPaymentDescription(const InvoicePayment(id: 'p2', paymentMode: 'BANK', remainingAmount: 0)),
      'FULL PAYMENT - BANK',
    );
  });

  test('date formatters produce MoR G.C and printed strings', () {
    expect(formatGregorianDate(DateTime(2026, 11, 29)), '29-11-2026 G.C');
    expect(formatGregorianDate(null), 'N/A');
    expect(formatPrintedAt(DateTime(2026, 11, 29, 9, 5)), '29-11-2026 09:05');
  });

  test('thermal rolls are 80 or 58 mm wide, as long as the content', () {
    expect(thermalPageFormat(PrintPaper.roll80).width, closeTo(80 * PdfPageFormat.mm, 0.01));
    expect(thermalPageFormat(PrintPaper.roll58).width, closeTo(58 * PdfPageFormat.mm, 0.01));
    expect(thermalPageFormat(PrintPaper.roll80).height, double.infinity);
    expect(PrintPaper.values.map((p) => p.label), ['A4', 'Receipt 80 mm', 'Receipt 58 mm']);
  });
}
