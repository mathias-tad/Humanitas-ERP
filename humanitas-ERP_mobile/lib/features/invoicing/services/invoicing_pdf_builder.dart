import 'dart:typed_data';

import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../../../core/utils/amount_in_words.dart';
import '../../../core/utils/ethiopian_date.dart';
import '../../sales/models/sales_models.dart' show money;
import '../models/invoicing_models.dart';

/// Pure helpers (tested directly in test/features/invoicing/)

String naOrValue(String? value) => (value == null || value.trim().isEmpty) ? 'N/A' : value.trim();

bool showBuyerTinRows(String? transactionType) {
  final t = (transactionType ?? 'B2C').toUpperCase().trim();
  return t != 'B2C' && t != 'G2C' && t != 'G2G';
}

({String amharic, String english}) invoicePdfTitle(InvoiceDetail inv) {
  if (inv.row.documentType.toUpperCase() == 'CRE') {
    return (amharic: 'የዱቤ ማስታወሻ', english: 'Credit Note');
  }
  if ((inv.paymentTerm ?? '').toUpperCase() == 'CREDIT') {
    return (amharic: '', english: 'Credit Sales Invoice');
  }
  return (
    amharic: 'የእጅ በእጅ ሽያጭ ደረሰኝ / ተ.እ.ታ / ኤክሳይዝ ታክስ',
    english: 'Cash sales invoice / VAT / Excise Tax',
  );
}

List<({String label, String value, bool bold})> buildInvoiceTotalsRows(InvoiceDetail inv) {
  final productLines = inv.lines.where((l) => l.isProduct).toList();
  final totalLines = inv.amountTotalLines > 0
      ? inv.amountTotalLines
      : productLines.fold<double>(0, (s, l) => s + l.quantity * l.unitPrice);
  final totalExcise = inv.amountExcise > 0
      ? inv.amountExcise
      : productLines.fold<double>(0, (s, l) => s + l.exciseAmount);
  final totalDiscount = inv.amountDiscount > 0
      ? inv.amountDiscount
      : productLines.fold<double>(0, (s, l) => s + l.discountAmount);

  double taxableTotal = 0;
  double nonVatTotal = 0;
  for (final l in productLines) {
    final code = (l.taxCode ?? 'VAT15').toUpperCase();
    final preTax = l.quantity * l.unitPrice - l.discountAmount + l.exciseAmount;
    if (code == 'VAT15') {
      taxableTotal += preTax;
    } else if (code == 'VAT0' || code == 'VATEX') {
      nonVatTotal += preTax;
    }
  }
  if (productLines.isEmpty) {
    taxableTotal = inv.row.amountUntaxed;
  }

  return [
    (label: 'ጠቅላላ የደረሰኝ መጠን ETB / Total Amount', value: money(totalLines), bold: true),
    (label: 'ኤክሳይስ / EXT', value: money(totalExcise), bold: false),
    (label: 'የቅናሽ መጠን / Discount Amount', value: money(totalDiscount), bold: false),
    (label: 'ተ.እ.ታክስ የሚከፈልበት ድምር / Taxable Total', value: money(taxableTotal), bold: false),
    (label: 'ተ.እ.ታ / VAT 15%', value: money(inv.row.amountTax), bold: false),
    (label: 'ተ.እ.ታ /VAT 0, VAT EX/ የማይከፈልበት ድምር', value: money(nonVatTotal), bold: false),
    (label: 'ጠቅላላ የተያዘ መጠን / Total Withheld Amount 3%', value: money(inv.amountIncomeWithholding), bold: false),
    (label: 'ጠቅላላ የተያዘ መጠንተ.እ / Total VAT Withheld Amount', value: money(inv.amountVatWithheld), bold: false),
    (label: 'ግብር ጨምሮ ጠቅላላ ድምር / Total Price including Tax', value: money(inv.row.amountTotal), bold: true),
  ];
}

String receiptPaymentDescription(InvoicePayment payment) {
  final coverage = (payment.coverage ?? (payment.remainingAmount > 0 ? 'PARTIAL' : 'FULL')).toUpperCase();
  final mode = payment.paymentMode.isEmpty ? 'CASH' : payment.paymentMode.toUpperCase();
  return '$coverage PAYMENT - $mode';
}

String formatGregorianDate(DateTime? dt) {
  if (dt == null) return 'N/A';
  final d = dt.day.toString().padLeft(2, '0');
  final m = dt.month.toString().padLeft(2, '0');
  return '$d-$m-${dt.year} G.C';
}

String formatTimeHms(DateTime? dt) {
  if (dt == null) return 'N/A';
  final h = dt.hour.toString().padLeft(2, '0');
  final m = dt.minute.toString().padLeft(2, '0');
  final s = dt.second.toString().padLeft(2, '0');
  return '$h:$m:$s';
}

String formatPrintedAt(DateTime dt) {
  final d = dt.day.toString().padLeft(2, '0');
  final mo = dt.month.toString().padLeft(2, '0');
  final h = dt.hour.toString().padLeft(2, '0');
  final mi = dt.minute.toString().padLeft(2, '0');
  return '$d-$mo-${dt.year} $h:$mi';
}

Future<({pw.Font regular, pw.Font bold})> _loadFonts(pw.Font? regularFont, pw.Font? boldFont) async {
  if (regularFont != null && boldFont != null) {
    return (regular: regularFont, bold: boldFont);
  }
  final regData = await rootBundle.load('assets/fonts/NotoSansEthiopic-Regular.ttf');
  final boldData = await rootBundle.load('assets/fonts/NotoSansEthiopic-Bold.ttf');
  return (
    regular: regularFont ?? pw.Font.ttf(regData),
    bold: boldFont ?? pw.Font.ttf(boldData),
  );
}

String _toAmountCurrency(String code) {
  switch (code.toUpperCase()) {
    case 'USD':
      return 'USD';
    case 'EUR':
      return 'EUR';
    default:
      return 'ETB';
  }
}

/// Build the A4 MoR compliance invoice / credit note PDF.
Future<Uint8List> buildInvoicePdfBytes(
  InvoicePrintData data, {
  pw.Font? regularFont,
  pw.Font? boldFont,
  DateTime? printedAt,
}) async {
  final fonts = await _loadFonts(regularFont, boldFont);
  final theme = pw.ThemeData.withFont(
    base: pw.Font.helvetica(),
    bold: pw.Font.helveticaBold(),
    fontFallback: [fonts.regular, fonts.bold],
  );

  final inv = data.invoice;
  final seller = data.seller;
  final doc = pw.Document(theme: theme);
  final invDate = inv.row.invoiceDate ?? inv.postedAt;
  final ethDate = invDate != null ? '${ethiopianNumeric(invDate)} ዓ/ም' : 'N/A';
  final title = invoicePdfTitle(inv);
  final txType = (inv.transactionType ?? 'B2C').toUpperCase();
  final totals = buildInvoiceTotalsRows(inv);
  final currencyCode = inv.row.currency;
  final words = amountInWords(inv.row.amountTotal, _toAmountCurrency(currencyCode), 'en');
  final now = printedAt ?? DateTime.now();
  final productLines = inv.lines.where((l) => l.isProduct).toList();

  doc.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4,
      margin: const pw.EdgeInsets.all(24),
      build: (_) => [
        // Header: Seller left + Document No / Date / Eth Date / Time box right
        pw.Row(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
          children: [
            pw.Expanded(
              flex: 6,
              child: pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(
                    seller.legalName.isNotEmpty ? seller.legalName : naOrValue(seller.tradeName),
                    style: pw.TextStyle(fontSize: 15, fontWeight: pw.FontWeight.bold),
                  ),
                  if ((seller.subcity ?? seller.zone ?? '').isNotEmpty)
                    pw.Text(
                      seller.subcity ?? seller.zone ?? '',
                      style: const pw.TextStyle(fontSize: 9, color: PdfColors.grey700),
                    ),
                ],
              ),
            ),
            pw.Container(
              decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey600)),
              child: pw.Table(
                border: const pw.TableBorder(
                  horizontalInside: pw.BorderSide(color: PdfColors.grey400, width: 0.5),
                ),
                children: [
                  _hdrRow('ደረሰኝ ቁጥር / Document No', inv.row.displayName),
                  _hdrRow('ቀን / Date', formatGregorianDate(invDate)),
                  _hdrRow('ቀን / Date (ኢት)', ethDate),
                  _hdrRow('ሰዓት / Time', formatTimeHms(inv.postedAt ?? invDate)),
                ],
              ),
            ),
          ],
        ),
        pw.SizedBox(height: 8),

        // Title Banner
        pw.Container(
          width: double.infinity,
          padding: const pw.EdgeInsets.symmetric(vertical: 6),
          decoration: const pw.BoxDecoration(
            border: pw.Border(
              top: pw.BorderSide(color: PdfColors.grey400),
              bottom: pw.BorderSide(color: PdfColors.grey400),
            ),
          ),
          child: pw.Column(
            children: [
              if (title.amharic.isNotEmpty)
                pw.Text(title.amharic, style: pw.TextStyle(fontSize: 10.5, fontWeight: pw.FontWeight.bold)),
              pw.Text(title.english, style: pw.TextStyle(fontSize: 10.5, fontWeight: pw.FontWeight.bold)),
              pw.SizedBox(height: 3),
              pw.Text(
                'የሽያጭ አይነት / Sales Receipt Type: $txType',
                style: pw.TextStyle(fontSize: 9, fontWeight: pw.FontWeight.bold),
              ),
            ],
          ),
        ),
        pw.SizedBox(height: 8),

        // IRN / System Number / Internal Ref + QR
        pw.Row(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
          children: [
            pw.Expanded(
              child: pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Row(
                    crossAxisAlignment: pw.CrossAxisAlignment.start,
                    children: [
                      pw.Text('IRN: ', style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
                      pw.Expanded(
                        child: inv.hasIrn
                            ? pw.Text(inv.irn!, style: const pw.TextStyle(fontSize: 8))
                            : pw.Text(
                                'NOT REGISTERED WITH MoR',
                                style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold, color: PdfColors.red700),
                              ),
                      ),
                    ],
                  ),
                  pw.SizedBox(height: 2),
                  pw.Text('System Number: ${naOrValue(seller.systemNumber)}', style: const pw.TextStyle(fontSize: 8.5)),
                  pw.SizedBox(height: 2),
                  pw.Text('Internal Ref.: ${inv.row.displayName}', style: const pw.TextStyle(fontSize: 8.5)),
                ],
              ),
            ),
            if (inv.qrContent != null)
              pw.BarcodeWidget(
                barcode: pw.Barcode.qrCode(),
                data: inv.qrContent!,
                width: 82,
                height: 82,
              ),
          ],
        ),
        pw.SizedBox(height: 8),

        // From / To Boxes
        pw.Row(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          children: [
            pw.Expanded(
              child: _partyBox(
                title: 'ከ From ${seller.legalName}',
                rows: [
                  ('የሻጭ የግብር ከፋይ መለያ ቁጥር / Seller\'s TIN', naOrValue(seller.tin)),
                  ('ንዑስ/ቁ / Sub-TIN', naOrValue(seller.subTin)),
                  ('የሻጭ ተ.እ.ታ ቁጥር / Seller\'s VAT Reg.No', naOrValue(seller.vatNumber)),
                  ('ለተ.እ.ታ የተመዘገበበት ቀን / Date of VAT Registration', naOrValue(seller.vatRegisteredOn)),
                  ('ከተማ / City/Town', naOrValue(seller.city)),
                  ('ዞን / ክ/ሲ / Zone/Sub city', naOrValue(_joinNonEmpty([seller.zone, seller.subcity], ' / '))),
                  ('ወረዳ / Woreda', naOrValue(seller.wereda)),
                  ('ቀበሌ / Kebele', naOrValue(seller.kebele)),
                  ('የቤ./ቁ / H/No', naOrValue(seller.houseNumber)),
                  ('ስልክ ቁጥር / Phone.No', naOrValue(seller.phone)),
                  ('ኢሜይል / Email', naOrValue(seller.email)),
                ],
              ),
            ),
            pw.SizedBox(width: 6),
            pw.Expanded(
              child: _partyBox(
                title: 'ለ To ${inv.row.customerName}',
                rows: [
                  if (showBuyerTinRows(txType)) ...[
                    ('የገዢ የግብር ከፋይ መለያ ቁጥር / Customer\'s TIN', naOrValue(inv.customerTin)),
                    ('ንዑስ/ቁ / Sub-TIN', naOrValue(inv.customerSubTin)),
                    ('የገዢ ተ.እ.ታ ቁጥር / Customer\'s VAT Reg.No', naOrValue(inv.customerVatNumber)),
                    ('ለተ.እ.ታ የተመዘገበበት ቀን / Date of VAT Registration', naOrValue(inv.customerVatRegisteredOn)),
                  ],
                  ('ከተማ / City/Town', naOrValue(inv.customerCity)),
                  ('ዞን / ክ/ሲ / Zone/Sub city', naOrValue(_joinNonEmpty([inv.customerZone, inv.customerSubcity], ' / '))),
                  ('ወረዳ / Woreda', naOrValue(inv.customerWereda)),
                  ('ቀበሌ / Kebele', naOrValue(inv.customerKebele)),
                  ('የቤ./ቁ / H/No', naOrValue(inv.customerHouseNumber)),
                  ('ስልክ ቁጥር / Phone.No', naOrValue(inv.customerPhone)),
                  ('ኢሜይል / Email', naOrValue(inv.customerEmail)),
                ],
              ),
            ),
          ],
        ),
        pw.SizedBox(height: 8),

        // 10-column Line Items Table
        pw.Table(
          border: pw.TableBorder.all(color: PdfColors.grey400, width: 0.5),
          columnWidths: const {
            0: pw.FlexColumnWidth(0.6),
            1: pw.FlexColumnWidth(2.3),
            2: pw.FlexColumnWidth(0.9),
            3: pw.FlexColumnWidth(0.8),
            4: pw.FlexColumnWidth(0.8),
            5: pw.FlexColumnWidth(1.1),
            6: pw.FlexColumnWidth(0.9),
            7: pw.FlexColumnWidth(1.0),
            8: pw.FlexColumnWidth(1.0),
            9: pw.FlexColumnWidth(1.2),
          },
          children: [
            pw.TableRow(
              decoration: const pw.BoxDecoration(color: PdfColors.grey200),
              children: [
                _th('ተ.ቁ\nNo.'),
                _th('የዕቃው/የአገልግሎቱ አይነት\nDescription'),
                _th('ምድብ\nNature'),
                _th('መለኪያ\nUOM'),
                _th('ብዛት\nQty'),
                _th('የአንዱ ዋጋ\nUnit Price'),
                _th('የታክስ ኮድ\nTax Code'),
                _th('ኤክሳይስ ታክስ\nExcise Tax'),
                _th('ቅናሽ\nDiscount'),
                _th('ጠቅላላ\nTotal'),
              ],
            ),
            for (var i = 0; i < productLines.length; i++)
              pw.TableRow(
                children: [
                  _td('${i + 1}', align: pw.TextAlign.center),
                  _td(productLines[i].productName.isNotEmpty ? productLines[i].productName : productLines[i].name),
                  _td(productLines[i].natureOfSupply ?? 'goods', align: pw.TextAlign.center),
                  _td(productLines[i].unitCode ?? productLines[i].uomName ?? 'PCS', align: pw.TextAlign.center),
                  _td(productLines[i].quantity.toStringAsFixed(2), align: pw.TextAlign.right),
                  _td(money(productLines[i].unitPrice), align: pw.TextAlign.right),
                  _td(productLines[i].taxCode ?? 'VAT15', align: pw.TextAlign.center),
                  _td(money(productLines[i].exciseAmount), align: pw.TextAlign.right),
                  _td(money(productLines[i].discountAmount), align: pw.TextAlign.right),
                  _td(money(productLines[i].lineTotal), align: pw.TextAlign.right, bold: true),
                ],
              ),
          ],
        ),
        pw.SizedBox(height: 8),

        // Totals Block
        pw.Row(
          children: [
            pw.Expanded(flex: 5, child: pw.SizedBox()),
            pw.Expanded(
              flex: 5,
              child: pw.Column(
                children: [
                  for (final row in totals)
                    pw.Container(
                      padding: const pw.EdgeInsets.symmetric(vertical: 2, horizontal: 4),
                      decoration: row.bold && row.label.contains('Total Price')
                          ? const pw.BoxDecoration(border: pw.Border(top: pw.BorderSide(color: PdfColors.black, width: 1.2)))
                          : null,
                      child: pw.Row(
                        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                        children: [
                          pw.Expanded(
                            child: pw.Text(
                              row.label,
                              style: pw.TextStyle(
                                fontSize: row.bold ? 8.5 : 8,
                                fontWeight: row.bold ? pw.FontWeight.bold : pw.FontWeight.normal,
                              ),
                            ),
                          ),
                          pw.Text(
                            row.value,
                            style: pw.TextStyle(
                              fontSize: row.bold ? 8.5 : 8,
                              fontWeight: row.bold ? pw.FontWeight.bold : pw.FontWeight.normal,
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
        pw.SizedBox(height: 8),

        // Total in words
        pw.Container(
          width: double.infinity,
          padding: const pw.EdgeInsets.all(6),
          decoration: pw.BoxDecoration(
            color: PdfColors.grey100,
            border: pw.Border.all(color: PdfColors.grey400),
          ),
          child: pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Text('ጠቅላላ መጠን በፊደል / Total (in words)', style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
              pw.SizedBox(height: 2),
              pw.Text(words, style: const pw.TextStyle(fontSize: 8.5)),
            ],
          ),
        ),
        pw.SizedBox(height: 6),

        // Payment Method & Instructions
        pw.Text('የክፍያ ዘዴ / Payment Method: ${inv.paymentMode ?? 'CASH'}', style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
        if (data.paymentInstructions != null) ...[
          pw.SizedBox(height: 3),
          pw.Text(data.paymentInstructions!, style: const pw.TextStyle(fontSize: 8, color: PdfColors.grey700)),
        ],
        pw.SizedBox(height: 12),

        // Footer
        pw.Container(
          padding: const pw.EdgeInsets.only(top: 4),
          decoration: const pw.BoxDecoration(border: pw.Border(top: pw.BorderSide(color: PdfColors.grey400))),
          child: pw.Row(
            mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
            children: [
              pw.Text('Powered by ${seller.legalName}', style: const pw.TextStyle(fontSize: 7.5, color: PdfColors.grey700)),
              pw.Text('Printed: ${formatPrintedAt(now)}', style: const pw.TextStyle(fontSize: 7.5, color: PdfColors.grey700)),
            ],
          ),
        ),
      ],
    ),
  );

  return doc.save();
}

/// Build the A4 MoR Cash Receipt Voucher (CRV) PDF for a payment.
Future<Uint8List> buildReceiptPdfBytes(
  PaymentPrintData data, {
  pw.Font? regularFont,
  pw.Font? boldFont,
  DateTime? printedAt,
}) async {
  final fonts = await _loadFonts(regularFont, boldFont);
  final theme = pw.ThemeData.withFont(
    base: pw.Font.helvetica(),
    bold: pw.Font.helveticaBold(),
    fontFallback: [fonts.regular, fonts.bold],
  );

  final p = data.payment;
  final inv = data.invoice;
  final seller = data.seller;
  final doc = pw.Document(theme: theme);
  final payDate = p.paymentDate;
  final ethDate = payDate != null ? '${ethiopianNumeric(payDate)} ዓ/ም' : 'N/A';
  final words = amountInWords(inv.row.amountTotal, _toAmountCurrency(inv.row.currency), 'en');
  final desc = receiptPaymentDescription(p);
  final now = printedAt ?? DateTime.now();

  doc.addPage(
    pw.Page(
      pageFormat: PdfPageFormat.a4,
      margin: const pw.EdgeInsets.all(24),
      build: (_) => pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Row(
            mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(seller.legalName, style: pw.TextStyle(fontSize: 15, fontWeight: pw.FontWeight.bold)),
                  pw.Text('TIN: ${naOrValue(seller.tin)}', style: const pw.TextStyle(fontSize: 8.5)),
                  pw.Text('VAT Reg.No: ${naOrValue(seller.vatNumber)}', style: const pw.TextStyle(fontSize: 8.5)),
                ],
              ),
              pw.Container(
                decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey600)),
                child: pw.Table(
                  border: const pw.TableBorder(horizontalInside: pw.BorderSide(color: PdfColors.grey400, width: 0.5)),
                  children: [
                    _hdrRow('Receipt No', p.name),
                    _hdrRow('Receipt RRN', naOrValue(p.rrn)),
                    _hdrRow('ቀን / Date', formatGregorianDate(payDate)),
                    _hdrRow('ቀን / Date (ኢት)', ethDate),
                  ],
                ),
              ),
            ],
          ),
          pw.SizedBox(height: 12),
          pw.Center(
            child: pw.Column(
              children: [
                pw.Text('የገንዘብ መቀበያ ደረሰኝ', style: pw.TextStyle(fontSize: 12, fontWeight: pw.FontWeight.bold)),
                pw.Text('Cash Receipt Voucher', style: pw.TextStyle(fontSize: 11, fontWeight: pw.FontWeight.bold)),
              ],
            ),
          ),
          // MoR's RRN only: no QR until MoR has returned one.
          if (p.rrn != null && p.rrn!.trim().isNotEmpty)
            pw.Align(
              alignment: pw.Alignment.centerRight,
              child: pw.BarcodeWidget(barcode: pw.Barcode.qrCode(), data: p.rrn!, width: 72, height: 72),
            ),
          pw.SizedBox(height: 10),
          pw.Text('Received From: ${inv.row.customerName}', style: pw.TextStyle(fontSize: 9.5, fontWeight: pw.FontWeight.bold)),
          pw.SizedBox(height: 8),
          pw.Table(
            border: pw.TableBorder.all(color: PdfColors.grey400, width: 0.5),
            children: [
              pw.TableRow(
                decoration: const pw.BoxDecoration(color: PdfColors.grey200),
                children: [
                  _th('S/N'),
                  _th('IRN'),
                  _th('Total Invoice Amount'),
                  _th('Previously Paid'),
                  _th('Remaining'),
                  _th('Collected'),
                ],
              ),
              pw.TableRow(
                children: [
                  _td('1', align: pw.TextAlign.center),
                  _td(naOrValue(inv.irn)),
                  _td(money(inv.row.amountTotal), align: pw.TextAlign.right),
                  _td(money(p.previouslyPaid), align: pw.TextAlign.right),
                  _td(money(p.remainingAmount), align: pw.TextAlign.right),
                  _td(money(p.amount), align: pw.TextAlign.right, bold: true),
                ],
              ),
            ],
          ),
          pw.SizedBox(height: 10),
          pw.Container(
            width: double.infinity,
            padding: const pw.EdgeInsets.all(6),
            decoration: pw.BoxDecoration(
              color: PdfColors.grey100,
              border: pw.Border.all(color: PdfColors.grey400),
            ),
            child: pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Text('ጠቅላላ መጠን በፊደል / Total (in words)', style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
                pw.Text(words, style: const pw.TextStyle(fontSize: 8.5)),
              ],
            ),
          ),
          pw.SizedBox(height: 8),
          pw.Text('Payment Description: $desc', style: pw.TextStyle(fontSize: 9, fontWeight: pw.FontWeight.bold)),
          if (p.transactionNumber != null)
            pw.Text('Transaction Ref: ${p.transactionNumber!}', style: const pw.TextStyle(fontSize: 8.5)),
          pw.Spacer(),
          pw.Container(
            padding: const pw.EdgeInsets.only(top: 4),
            decoration: const pw.BoxDecoration(border: pw.Border(top: pw.BorderSide(color: PdfColors.grey400))),
            child: pw.Row(
              mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
              children: [
                pw.Text('Powered by ${seller.legalName}', style: const pw.TextStyle(fontSize: 7.5, color: PdfColors.grey700)),
                pw.Text('Printed: ${formatPrintedAt(now)}', style: const pw.TextStyle(fontSize: 7.5, color: PdfColors.grey700)),
              ],
            ),
          ),
        ],
      ),
    ),
  );

  return doc.save();
}

String _joinNonEmpty(List<String?> parts, String sep) =>
    parts.where((p) => p != null && p.trim().isNotEmpty).map((p) => p!.trim()).join(sep);

pw.TableRow _hdrRow(String label, String value) => pw.TableRow(
      children: [
        pw.Padding(
          padding: const pw.EdgeInsets.symmetric(horizontal: 5, vertical: 2),
          child: pw.Text(label, style: const pw.TextStyle(fontSize: 8)),
        ),
        pw.Padding(
          padding: const pw.EdgeInsets.symmetric(horizontal: 5, vertical: 2),
          child: pw.Text(value, style: pw.TextStyle(fontSize: 8, fontWeight: pw.FontWeight.bold), textAlign: pw.TextAlign.right),
        ),
      ],
    );

pw.Widget _partyBox({required String title, required List<(String, String)> rows}) => pw.Container(
      padding: const pw.EdgeInsets.all(6),
      decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey500)),
      child: pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Text(title, style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
          pw.SizedBox(height: 3),
          for (final (k, v) in rows)
            pw.Padding(
              padding: const pw.EdgeInsets.symmetric(vertical: 0.8),
              child: pw.Row(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Expanded(flex: 6, child: pw.Text(k, style: const pw.TextStyle(fontSize: 7, color: PdfColors.grey700))),
                  pw.Expanded(flex: 4, child: pw.Text(v, style: const pw.TextStyle(fontSize: 7.5))),
                ],
              ),
            ),
        ],
      ),
    );

pw.Widget _th(String text) => pw.Padding(
      padding: const pw.EdgeInsets.all(3),
      child: pw.Text(text, style: pw.TextStyle(fontSize: 7.5, fontWeight: pw.FontWeight.bold), textAlign: pw.TextAlign.center),
    );

pw.Widget _td(String text, {pw.TextAlign align = pw.TextAlign.left, bool bold = false}) => pw.Padding(
      padding: const pw.EdgeInsets.all(3),
      child: pw.Text(
        text,
        style: pw.TextStyle(fontSize: 7.5, fontWeight: bold ? pw.FontWeight.bold : pw.FontWeight.normal),
        textAlign: align,
      ),
    );
