import 'dart:typed_data';

import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../../../core/utils/amount_in_words.dart';
import '../../../core/utils/ethiopian_date.dart';
import '../../invoicing/models/invoicing_models.dart';
import '../../invoicing/services/invoicing_pdf_builder.dart'
    show formatGregorianDate, formatPrintedAt, naOrValue;
import '../models/sales_models.dart';

/// Bilingual document title by order state (`draft`/`sent` = Quotation, `sale`/`done` = Sales Order).
({String amharic, String english, String label, bool cancelled}) salesOrderPdfTitle(
  String state, {
  bool everConfirmed = false,
}) {
  final isOrder = state == 'sale' || state == 'done' || (state == 'cancel' && everConfirmed);
  final amharic = isOrder ? 'የሽያጭ ትዕዛዝ' : 'ዋጋ ማቅረቢያ';
  final english = isOrder ? 'Sales Order' : 'Quotation';
  return (amharic: amharic, english: english, label: '$amharic / $english', cancelled: state == 'cancel');
}

/// Group non-section/non-note line tax amounts by tax code in appearance order.
List<({String code, double amount})> salesOrderTaxTotalsByCode(List<SalesOrderLine> lines) {
  final map = <String, double>{};
  for (final l in lines) {
    if (!l.isProduct) continue;
    final code = (l.taxCode ?? '').trim();
    if (code.isEmpty) continue;
    final prev = map[code] ?? 0;
    map[code] = ((prev + l.taxAmount) * 100).roundToDouble() / 100;
  }
  return map.entries.map((e) => (code: e.key, amount: e.value)).toList();
}

String _bothDates(DateTime? dt) {
  if (dt == null) return 'N/A';
  return '${formatGregorianDate(dt)} / ${ethiopianNumeric(dt)} ዓ/ም';
}

Future<({pw.Font regular, pw.Font bold})> _loadFonts(pw.Font? regular, pw.Font? bold) async {
  if (regular != null && bold != null) {
    return (regular: regular, bold: bold);
  }
  final regData = await rootBundle.load('assets/fonts/NotoSansEthiopic-Regular.ttf');
  final boldData = await rootBundle.load('assets/fonts/NotoSansEthiopic-Bold.ttf');
  return (
    regular: regular ?? pw.Font.ttf(regData),
    bold: bold ?? pw.Font.ttf(boldData),
  );
}

String _toAmountCurrency(String currency) {
  switch (currency.trim().toUpperCase()) {
    case 'USD':
      return 'USD';
    case 'EUR':
      return 'EUR';
    default:
      return 'ETB';
  }
}

/// Build the A4 quotation / sales order PDF in the MoR visual style without IRN or QR.
Future<Uint8List> buildSalesOrderPdfBytes(
  SalesOrderPrintData data, {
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

  final o = data.order;
  final seller = data.seller;
  final doc = pw.Document(theme: theme);
  final title = salesOrderPdfTitle(o.row.state, everConfirmed: o.everConfirmed);
  final isOrder = o.row.state == 'sale' || o.row.state == 'done' || (o.row.state == 'cancel' && o.everConfirmed);
  final orderDate = o.row.orderDate ?? printedAt ?? DateTime.now();
  final txType = o.transactionType.toUpperCase();
  final taxBreakdown = salesOrderTaxTotalsByCode(o.lines);
  final words = amountInWords(o.row.amountTotal < 0 ? 0 : o.row.amountTotal, _toAmountCurrency(o.row.currency), 'en');
  final now = printedAt ?? DateTime.now();

  doc.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4,
      margin: const pw.EdgeInsets.all(24),
      build: (_) => [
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
                  if ((seller.subcity ?? seller.city ?? '').isNotEmpty)
                    pw.Text(
                      seller.subcity ?? seller.city ?? '',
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
                  _hdrRow('ሰነድ ቁጥር / Order No', o.row.name),
                  _hdrRow('ቀን / Order Date', _bothDates(orderDate)),
                  if (!isOrder && o.row.validityDate != null)
                    _hdrRow('የሚያበቃበት ቀን / Expiration', _bothDates(o.row.validityDate)),
                  if (isOrder && o.confirmedAt != null)
                    _hdrRow('የተረጋገጠበት ቀን / Confirmed', _bothDates(o.confirmedAt)),
                  if ((o.customerReference ?? '').isNotEmpty)
                    _hdrRow('ማጣቀሻ / Customer Ref.', o.customerReference!),
                  _hdrRow('ሻጭ / Salesperson', naOrValue(o.row.salespersonName)),
                ],
              ),
            ),
          ],
        ),
        pw.SizedBox(height: 8),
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
              pw.Text(title.amharic, style: pw.TextStyle(fontSize: 10.5, fontWeight: pw.FontWeight.bold)),
              pw.Text(title.english, style: pw.TextStyle(fontSize: 10.5, fontWeight: pw.FontWeight.bold)),
              if (title.cancelled)
                pw.Padding(
                  padding: const pw.EdgeInsets.only(top: 2),
                  child: pw.Text(
                    o.cancelReason != null ? 'CANCELLED — ${o.cancelReason}' : 'CANCELLED',
                    style: pw.TextStyle(fontSize: 10, fontWeight: pw.FontWeight.bold, color: PdfColors.red700),
                  ),
                ),
              pw.SizedBox(height: 3),
              pw.Text(
                'የሽያጭ አይነት / Sales Type: $txType',
                style: pw.TextStyle(fontSize: 9, fontWeight: pw.FontWeight.bold),
              ),
            ],
          ),
        ),
        pw.Container(height: 2, color: PdfColor.fromHex('#C9A227')),
        pw.SizedBox(height: 8),
        pw.Row(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          children: [
            pw.Expanded(child: _sellerCard(seller)),
            pw.SizedBox(width: 8),
            pw.Expanded(child: _buyerCard(o)),
          ],
        ),
        pw.SizedBox(height: 10),
        _linesTable(o.lines),
        pw.SizedBox(height: 8),
        pw.Align(
          alignment: pw.Alignment.centerRight,
          child: pw.Container(
            width: 240,
            child: pw.Column(
              children: [
                _totalRow('ያለ ታክስ ድምር (${o.row.currency}) / Untaxed', money(o.untaxed)),
                if (taxBreakdown.isNotEmpty)
                  for (final t in taxBreakdown) _totalRow('ታክስ / Tax (${t.code})', money(t.amount))
                else
                  _totalRow('ታክስ / Taxes', money(o.tax)),
                pw.Divider(color: PdfColors.grey600, height: 6),
                _totalRow('ጠቅላላ ድምር (${o.row.currency}) / Total', money(o.row.amountTotal), bold: true),
              ],
            ),
          ),
        ),
        pw.SizedBox(height: 8),
        pw.Container(
          width: double.infinity,
          padding: const pw.EdgeInsets.all(6),
          decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey400)),
          child: pw.Column(
            children: [
              pw.Text('ጠቅላላ መጠን በፊደል / Total (in words)', style: const pw.TextStyle(fontSize: 8, color: PdfColors.grey700)),
              pw.SizedBox(height: 2),
              pw.Text(words, style: pw.TextStyle(fontSize: 9.5, fontWeight: pw.FontWeight.bold), textAlign: pw.TextAlign.center),
            ],
          ),
        ),
        if (!isOrder && o.options.isNotEmpty) ...[
          pw.SizedBox(height: 8),
          pw.Text('አማራጭ ምርቶች / Optional products (not in the total)', style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
          pw.SizedBox(height: 2),
          _optionsTable(o.options),
        ],
        pw.SizedBox(height: 6),
        pw.Row(
          children: [
            pw.Expanded(
              child: _infoBox(
                'የክፍያ ውል / Payment Terms',
                o.paymentTermsDays > 0 ? '${o.paymentTermsDays} days' : 'Immediate',
              ),
            ),
            pw.SizedBox(width: 8),
            pw.Expanded(
              child: _infoBox(
                'የማቅረቢያ ቀን / Delivery Date',
                _bothDates(o.commitmentDate),
              ),
            ),
          ],
        ),
        if ((o.notes ?? '').isNotEmpty || (o.terms ?? '').isNotEmpty) ...[
          pw.SizedBox(height: 6),
          pw.Container(
            width: double.infinity,
            padding: const pw.EdgeInsets.all(6),
            decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey400)),
            child: pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                if ((o.notes ?? '').isNotEmpty)
                  pw.Text('Notes: ${o.notes}', style: const pw.TextStyle(fontSize: 8.5)),
                if ((o.terms ?? '').isNotEmpty)
                  pw.Text('Terms & Conditions: ${o.terms}', style: const pw.TextStyle(fontSize: 8.5)),
              ],
            ),
          ),
        ],
        pw.SizedBox(height: 24),
        pw.Row(
          children: [
            for (final label in const ['Prepared by', 'Approved by', 'Customer'])
              pw.Expanded(
                child: pw.Padding(
                  padding: const pw.EdgeInsets.symmetric(horizontal: 6),
                  child: pw.Container(
                    padding: const pw.EdgeInsets.only(top: 4),
                    decoration: const pw.BoxDecoration(border: pw.Border(top: pw.BorderSide(color: PdfColors.grey600))),
                    child: pw.Text(label, textAlign: pw.TextAlign.center, style: const pw.TextStyle(fontSize: 8.5)),
                  ),
                ),
              ),
          ],
        ),
        pw.SizedBox(height: 16),
        pw.Container(
          padding: const pw.EdgeInsets.only(top: 4),
          decoration: const pw.BoxDecoration(border: pw.Border(top: pw.BorderSide(color: PdfColors.grey300))),
          child: pw.Row(
            mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
            children: [
              pw.Text('This is not a tax invoice.', style: const pw.TextStyle(fontSize: 8, color: PdfColors.grey700)),
              pw.Text('Printed: ${formatPrintedAt(now)}', style: const pw.TextStyle(fontSize: 8, color: PdfColors.grey700)),
            ],
          ),
        ),
      ],
    ),
  );

  return doc.save();
}

pw.TableRow _hdrRow(String label, String value) => pw.TableRow(
      children: [
        pw.Padding(
          padding: const pw.EdgeInsets.symmetric(horizontal: 5, vertical: 2.5),
          child: pw.Text(label, style: const pw.TextStyle(fontSize: 7.5, color: PdfColors.grey700)),
        ),
        pw.Padding(
          padding: const pw.EdgeInsets.symmetric(horizontal: 5, vertical: 2.5),
          child: pw.Text(value, style: pw.TextStyle(fontSize: 8, fontWeight: pw.FontWeight.bold), textAlign: pw.TextAlign.right),
        ),
      ],
    );

pw.Widget _sellerCard(InvoiceSeller s) => pw.Container(
      padding: const pw.EdgeInsets.all(6),
      decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey400)),
      child: pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Text('ከ / From: ${s.legalName}', style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
          pw.SizedBox(height: 3),
          pw.Text("TIN: ${naOrValue(s.tin)} · VAT: ${naOrValue(s.vatNumber)}", style: const pw.TextStyle(fontSize: 8)),
          pw.Text(
            'Address: ${naOrValue(s.city)}, ${naOrValue(s.subcity ?? s.zone)}, Woreda ${naOrValue(s.wereda)}',
            style: const pw.TextStyle(fontSize: 8),
          ),
          pw.Text('Phone: ${naOrValue(s.phone)} · Email: ${naOrValue(s.email)}', style: const pw.TextStyle(fontSize: 8)),
        ],
      ),
    );

pw.Widget _buyerCard(SalesOrderDetail o) => pw.Container(
      padding: const pw.EdgeInsets.all(6),
      decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey400)),
      child: pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Text('ለ / To: ${o.row.customerName}', style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
          pw.SizedBox(height: 3),
          pw.Text('TIN: ${naOrValue(o.customerTin)} · VAT: ${naOrValue(o.customerVatNumber)}', style: const pw.TextStyle(fontSize: 8)),
          pw.Text(
            'Address: ${naOrValue(o.customerCity)}, ${naOrValue(o.customerSubcity ?? o.customerZone)}, Woreda ${naOrValue(o.customerWoreda)}',
            style: const pw.TextStyle(fontSize: 8),
          ),
          pw.Text('Phone: ${naOrValue(o.customerPhone)} · Email: ${naOrValue(o.customerEmail)}', style: const pw.TextStyle(fontSize: 8)),
        ],
      ),
    );

pw.Widget _linesTable(List<SalesOrderLine> lines) {
  final rows = <pw.TableRow>[
    pw.TableRow(
      decoration: const pw.BoxDecoration(color: PdfColors.grey200),
      children: [
        for (final h in const ['#', 'Product', 'Description', 'Qty', 'Unit', 'Unit Price', 'Disc %', 'Taxes', 'Subtotal'])
          pw.Padding(
            padding: const pw.EdgeInsets.all(3.5),
            child: pw.Text(h, style: pw.TextStyle(fontSize: 7.5, fontWeight: pw.FontWeight.bold)),
          ),
      ],
    ),
  ];

  var idx = 0;
  for (final l in lines) {
    if (!l.isProduct) {
      final isSection = l.displayType == 'section';
      rows.add(
        pw.TableRow(
          decoration: isSection ? const pw.BoxDecoration(color: PdfColors.grey100) : null,
          children: [
            pw.Padding(
              padding: const pw.EdgeInsets.all(3.5),
              child: pw.Text(
                l.name,
                style: pw.TextStyle(
                  fontSize: 8,
                  fontWeight: isSection ? pw.FontWeight.bold : pw.FontWeight.normal,
                  fontStyle: isSection ? pw.FontStyle.normal : pw.FontStyle.italic,
                ),
              ),
            ),
            for (var i = 1; i < 9; i++) pw.SizedBox.shrink(),
          ],
        ),
      );
      continue;
    }
    idx += 1;
    final taxText = l.taxCode != null ? '${l.taxCode} (${money(l.taxAmount)})' : money(l.taxAmount);
    rows.add(
      pw.TableRow(
        children: [
          _cell('$idx'),
          _cell(l.productName.isNotEmpty ? l.productName : l.name),
          _cell(l.name),
          _cell(l.quantity.toStringAsFixed(2), align: pw.TextAlign.right),
          _cell(l.uomName ?? ''),
          _cell(money(l.unitPrice), align: pw.TextAlign.right),
          _cell('${l.discountPercent.toStringAsFixed(2)}%', align: pw.TextAlign.right),
          _cell(taxText, align: pw.TextAlign.right),
          _cell(money(l.preTaxValue), align: pw.TextAlign.right),
        ],
      ),
    );
  }

  return pw.Table(
    border: pw.TableBorder.all(color: PdfColors.grey400, width: 0.5),
    columnWidths: const {
      0: pw.FixedColumnWidth(20),
      1: pw.FlexColumnWidth(2.2),
      2: pw.FlexColumnWidth(2.5),
      3: pw.FixedColumnWidth(34),
      4: pw.FixedColumnWidth(32),
      5: pw.FixedColumnWidth(50),
      6: pw.FixedColumnWidth(38),
      7: pw.FixedColumnWidth(62),
      8: pw.FixedColumnWidth(54),
    },
    children: rows,
  );
}

/// Optional products of a quotation, printed under the total.
pw.Widget _optionsTable(List<SalesOrderOption> options) => pw.Table(
      border: pw.TableBorder.all(color: PdfColors.grey400, width: 0.5),
      columnWidths: const {
        0: pw.FlexColumnWidth(2.2),
        1: pw.FlexColumnWidth(2.5),
        2: pw.FixedColumnWidth(34),
        3: pw.FixedColumnWidth(50),
        4: pw.FixedColumnWidth(38),
        5: pw.FixedColumnWidth(54),
      },
      children: [
        pw.TableRow(
          decoration: const pw.BoxDecoration(color: PdfColors.grey200),
          children: [
            for (final h in const ['ምርት / Product', 'መግለጫ / Description', 'Qty', 'Unit Price', 'Disc. %', 'Amount']) _cell(h),
          ],
        ),
        for (final op in options)
          pw.TableRow(children: [
            _cell(op.productName.isNotEmpty ? op.productName : op.name),
            _cell(op.name),
            _cell(op.quantity.toStringAsFixed(2), align: pw.TextAlign.right),
            _cell(money(op.unitPrice), align: pw.TextAlign.right),
            _cell('${op.discountPercent.toStringAsFixed(2)}%', align: pw.TextAlign.right),
            _cell(money(op.amount), align: pw.TextAlign.right),
          ]),
      ],
    );

pw.Widget _cell(String text, {pw.TextAlign align = pw.TextAlign.left}) => pw.Padding(
      padding: const pw.EdgeInsets.all(3.5),
      child: pw.Text(text, style: const pw.TextStyle(fontSize: 7.5), textAlign: align),
    );

pw.Widget _totalRow(String label, String value, {bool bold = false}) => pw.Padding(
      padding: const pw.EdgeInsets.symmetric(vertical: 1.5),
      child: pw.Row(
        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
        children: [
          pw.Text(label, style: pw.TextStyle(fontSize: 8.5, fontWeight: bold ? pw.FontWeight.bold : pw.FontWeight.normal)),
          pw.Text(value, style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
        ],
      ),
    );

pw.Widget _infoBox(String label, String value) => pw.Container(
      padding: const pw.EdgeInsets.all(6),
      decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey400)),
      child: pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.start,
        children: [
          pw.Text(label, style: const pw.TextStyle(fontSize: 7.5, color: PdfColors.grey700)),
          pw.SizedBox(height: 2),
          pw.Text(value, style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
        ],
      ),
    );
