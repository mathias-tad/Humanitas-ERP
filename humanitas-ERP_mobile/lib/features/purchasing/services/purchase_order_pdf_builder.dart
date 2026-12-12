import 'dart:typed_data';

import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../../../core/printing/print_format.dart';
import '../../../core/utils/ethiopian_date.dart';
import '../models/purchase_models.dart';

String _bothDates(DateTime? dt) {
  if (dt == null) return 'N/A';
  return '${formatGregorianDate(dt)} / ${ethiopianNumeric(dt)} ዓ/ም';
}

/// The header rows of the printed request / order (number, dates, vendor reference, buyer).
List<List<String>> purchasePdfHeaderRows(PurchasePrintData data, DateTime now) {
  final o = data.order.row;
  return [
    ['ሰነድ ቁጥር / Number', o.name],
    ['ቀን / Date', _bothDates(o.orderDate ?? now)],
    if (data.isOrder && o.confirmedAt != null) ['የተረጋገጠበት ቀን / Confirmed', _bothDates(o.confirmedAt)],
    if (o.datePlanned != null) ['የሚደርስበት ቀን / Expected', _bothDates(o.datePlanned)],
    if ((o.vendorReference ?? '').isNotEmpty) ['የአቅራቢ ማጣቀሻ / Vendor Ref.', o.vendorReference!],
    ['ገዢ / Buyer', naOrValue(o.buyerName)],
  ];
}

Future<({pw.Font regular, pw.Font bold})> _loadFonts(pw.Font? regular, pw.Font? bold) async {
  if (regular != null && bold != null) return (regular: regular, bold: bold);
  final regData = await rootBundle.load('assets/fonts/NotoSansEthiopic-Regular.ttf');
  final boldData = await rootBundle.load('assets/fonts/NotoSansEthiopic-Bold.ttf');
  return (regular: regular ?? pw.Font.ttf(regData), bold: bold ?? pw.Font.ttf(boldData));
}

/// A4 Request for Quotation / Purchase Order in Amharic and English (featureslist §41): our company,
/// the vendor, the lines with VAT or turnover tax, totals per tax, payment terms, terms and signatures.
Future<Uint8List> buildPurchaseOrderPdfBytes(PurchasePrintData data, {pw.Font? regularFont, pw.Font? boldFont, DateTime? printedAt}) async {
  final fonts = await _loadFonts(regularFont, boldFont);
  final theme = pw.ThemeData.withFont(base: pw.Font.helvetica(), bold: pw.Font.helveticaBold(), fontFallback: [fonts.regular, fonts.bold]);
  final pdf = pw.Document(theme: theme);
  final now = printedAt ?? DateTime.now();
  final d = data.order;
  final o = d.row;
  final buyer = data.buyer;
  final taxes = purchaseTaxTotals(d.lines);
  var index = 0;

  pdf.addPage(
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
              child: pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
                pw.Text(buyer.legalName.isNotEmpty ? buyer.legalName : naOrValue(buyer.tradeName), style: pw.TextStyle(fontSize: 15, fontWeight: pw.FontWeight.bold)),
                if ((buyer.subcity ?? buyer.city ?? '').isNotEmpty)
                  pw.Text(buyer.subcity ?? buyer.city ?? '', style: const pw.TextStyle(fontSize: 9, color: PdfColors.grey700)),
              ]),
            ),
            pw.Container(
              decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey600)),
              child: pw.Table(
                border: const pw.TableBorder(horizontalInside: pw.BorderSide(color: PdfColors.grey400, width: 0.5)),
                children: [
                  for (final r in purchasePdfHeaderRows(data, now))
                    pw.TableRow(children: [
                      pw.Padding(padding: const pw.EdgeInsets.symmetric(horizontal: 5, vertical: 2.5), child: pw.Text(r[0], style: const pw.TextStyle(fontSize: 7.5, color: PdfColors.grey700))),
                      pw.Padding(
                        padding: const pw.EdgeInsets.symmetric(horizontal: 5, vertical: 2.5),
                        child: pw.Text(r[1], style: pw.TextStyle(fontSize: 8, fontWeight: pw.FontWeight.bold), textAlign: pw.TextAlign.right),
                      ),
                    ]),
                ],
              ),
            ),
          ],
        ),
        pw.SizedBox(height: 8),
        pw.Container(
          width: double.infinity,
          padding: const pw.EdgeInsets.symmetric(vertical: 6),
          decoration: const pw.BoxDecoration(border: pw.Border(top: pw.BorderSide(color: PdfColors.grey400), bottom: pw.BorderSide(color: PdfColors.grey400))),
          child: pw.Column(children: [
            pw.Text(data.titleAmharic, style: pw.TextStyle(fontSize: 10.5, fontWeight: pw.FontWeight.bold)),
            pw.Text(data.titleEnglish, style: pw.TextStyle(fontSize: 10.5, fontWeight: pw.FontWeight.bold)),
            if (o.state == 'cancel')
              pw.Text((d.cancelReason ?? '').isNotEmpty ? 'CANCELLED — ${d.cancelReason}' : 'CANCELLED',
                  style: pw.TextStyle(fontSize: 10, fontWeight: pw.FontWeight.bold, color: PdfColors.red700)),
          ]),
        ),
        pw.Container(height: 2, color: PdfColor.fromHex('#C9A227')),
        pw.SizedBox(height: 8),
        pw.Row(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
          pw.Expanded(
            child: _party('ከ / From: ${naOrValue(buyer.legalName)}', [
              'TIN: ${naOrValue(buyer.tin)} · VAT: ${naOrValue(buyer.vatNumber)}',
              'City: ${naOrValue(buyer.city)} · Phone: ${naOrValue(buyer.phone)}',
            ]),
          ),
          pw.SizedBox(width: 8),
          pw.Expanded(
            child: _party('ለ / To: ${naOrValue(o.vendorName)}', [
              'TIN: ${naOrValue(d.vendorTin)} · VAT: ${naOrValue(d.vendorVatNumber)}',
              'City: ${naOrValue(data.vendorCity)} · Sub city: ${naOrValue(data.vendorSubcity)}',
              'Phone: ${naOrValue(d.vendorPhone)} · Email: ${naOrValue(d.vendorEmail)}',
            ]),
          ),
        ]),
        pw.SizedBox(height: 10),
        pw.Table(
          border: pw.TableBorder.all(color: PdfColors.grey400, width: 0.5),
          columnWidths: const {0: pw.FixedColumnWidth(18), 2: pw.FlexColumnWidth(2)},
          children: [
            pw.TableRow(decoration: const pw.BoxDecoration(color: PdfColors.grey200), children: [
              _hdr('#'), _hdr('ምርት / Product'), _hdr('መግለጫ / Description'), _hdr('የሚደርስበት / Expected'), _hdr('ብዛት / Qty'),
              _hdr('የአንዱ ዋጋ / Unit Price'), _hdr('ቅናሽ / Disc.'), _hdr('ታክስ / Tax'), _hdr('ንዑስ ድምር / Subtotal'),
            ]),
            for (final l in d.lines)
              if (!l.isProduct)
                pw.TableRow(children: [
                  pw.SizedBox(),
                  _cell(l.name, bold: l.displayType == 'section'),
                  for (var i = 0; i < 7; i++) pw.SizedBox(),
                ])
              else
                pw.TableRow(children: [
                  _cell('${++index}'),
                  _cell('${l.productName ?? l.name}${l.vendorProductCode != null ? ' [${l.vendorProductCode}]' : ''}'),
                  _cell(l.name),
                  _cell(l.datePlanned == null ? '' : formatGregorianDate(l.datePlanned)),
                  _cell('${l.quantity.toStringAsFixed(2)} ${l.uomName ?? ''}'.trim(), align: pw.TextAlign.right),
                  _cell(money(l.unitPrice), align: pw.TextAlign.right),
                  _cell('${l.discountPercent.toStringAsFixed(2)}%', align: pw.TextAlign.right),
                  _cell(purchaseTaxLabels[l.taxCode] ?? (l.taxCode ?? ''), align: pw.TextAlign.right),
                  _cell(money(l.preTaxValue), align: pw.TextAlign.right),
                ]),
          ],
        ),
        pw.SizedBox(height: 6),
        pw.Align(
          alignment: pw.Alignment.centerRight,
          child: pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.end, children: [
            _total('ያለ ታክስ ድምር / Untaxed Amount (${o.currency})', money(o.amountUntaxed)),
            for (final t in taxes) _total('ታክስ / Tax (${purchaseTaxLabels[t.code] ?? t.code})', money(t.amount)),
            _total('ጠቅላላ ድምር / Total (${o.currency})', money(o.amountTotal), bold: true),
          ]),
        ),
        pw.SizedBox(height: 6),
        pw.Row(children: [
          pw.Expanded(child: _party('የክፍያ ውል / Payment Terms', [d.paymentTermsDays > 0 ? '${d.paymentTermsDays} days' : 'Immediate'])),
          pw.SizedBox(width: 8),
          pw.Expanded(child: _party('የሚረከበው መጋዘን / Deliver To', [naOrValue(d.warehouseName)])),
        ]),
        if ((d.terms ?? '').isNotEmpty) ...[
          pw.SizedBox(height: 6),
          _party('ውሎች / Terms & Conditions', [d.terms!]),
        ],
        pw.SizedBox(height: 24),
        pw.Row(children: [
          for (final label in const ['Prepared by', 'Approved by', 'Vendor'])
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
        ]),
        pw.Padding(
          padding: const pw.EdgeInsets.only(top: 16),
          child: pw.Row(mainAxisAlignment: pw.MainAxisAlignment.spaceBetween, children: [
            pw.Text(data.isOrder ? 'Purchase order. This is not a tax invoice.' : 'Request for quotation: please send your best price and delivery date.',
                style: const pw.TextStyle(fontSize: 8, color: PdfColors.grey700)),
            pw.Text('Printed: ${formatPrintedAt(now)}', style: const pw.TextStyle(fontSize: 8, color: PdfColors.grey700)),
          ]),
        ),
      ],
    ),
  );
  return pdf.save();
}

pw.Widget _party(String title, List<String> lines) => pw.Container(
      padding: const pw.EdgeInsets.all(6),
      decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey400)),
      child: pw.Column(crossAxisAlignment: pw.CrossAxisAlignment.start, children: [
        pw.Text(title, style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
        for (final l in lines) pw.Text(l, style: const pw.TextStyle(fontSize: 8)),
      ]),
    );

pw.Widget _hdr(String text) => pw.Padding(padding: const pw.EdgeInsets.all(3.5), child: pw.Text(text, style: pw.TextStyle(fontSize: 7.5, fontWeight: pw.FontWeight.bold)));

pw.Widget _cell(String text, {pw.TextAlign align = pw.TextAlign.left, bool bold = false}) => pw.Padding(
      padding: const pw.EdgeInsets.all(3.5),
      child: pw.Text(text, style: pw.TextStyle(fontSize: 7.5, fontWeight: bold ? pw.FontWeight.bold : pw.FontWeight.normal), textAlign: align),
    );

pw.Widget _total(String label, String value, {bool bold = false}) => pw.Padding(
      padding: const pw.EdgeInsets.symmetric(vertical: 1.5),
      child: pw.Row(mainAxisSize: pw.MainAxisSize.min, children: [
        pw.Text(label, style: pw.TextStyle(fontSize: 8.5, fontWeight: bold ? pw.FontWeight.bold : pw.FontWeight.normal)),
        pw.SizedBox(width: 16),
        pw.Text(value, style: pw.TextStyle(fontSize: 8.5, fontWeight: bold ? pw.FontWeight.bold : pw.FontWeight.normal)),
      ]),
    );
