import 'dart:typed_data';

import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../../../core/printing/print_format.dart';
import '../../../core/utils/ethiopian_date.dart';
import '../models/operation_models.dart';

enum TransferPrintDoc { delivery, picking, packing }

/// Bilingual document title and optional state banner (`CANCELLED` or `DRAFT`).
({String amharic, String english, String label, String? banner}) transferPdfTitle(
  TransferPrintDoc doc,
  String state,
) {
  final (am, en) = switch (doc) {
    TransferPrintDoc.delivery => ('የዕቃ ማስረከቢያ', 'Delivery Slip'),
    TransferPrintDoc.picking => ('የዕቃ ማውጫ ዝርዝር', 'Picking List'),
    TransferPrintDoc.packing => ('የማሸጊያ ዝርዝር', 'Packing Slip'),
  };
  final banner = state == 'cancelled' ? 'CANCELLED' : state == 'draft' ? 'DRAFT' : null;
  return (amharic: am, english: en, label: '$am / $en', banner: banner);
}

/// The backorder notice prints only when a backorder transfer was really created. Short lines alone
/// say nothing: before Mark done every line is short, and "No backorder" sends nothing more.
bool transferHasBackorder(TransferPrintData data) => data.hasBackorder;

List<OperationLine> sortMovesByLocation(List<OperationLine> moves) {
  final copy = [...moves];
  copy.sort((a, b) {
    final loc = (a.fromCode ?? '').compareTo(b.fromCode ?? '');
    if (loc != 0) return loc;
    final prod = a.productName.compareTo(b.productName);
    if (prod != 0) return prod;
    return (a.sku ?? '').compareTo(b.sku ?? '');
  });
  return copy;
}

List<({String key, String name, double? weight, List<OperationLine> moves})> groupMovesByPackage(
  List<OperationLine> moves,
) {
  final map = <String, ({String key, String name, double? weight, List<OperationLine> moves})>{};
  for (final m in moves) {
    final id = m.resultPackageId ?? m.packageId;
    final name = m.resultPackageName ?? m.packageName;
    if (id == null && name == null) continue;
    final key = id ?? name!;
    final weight = (m.resultPackageId != null || m.resultPackageName != null)
        ? m.resultPackageWeight
        : m.packageWeight;
    final existing = map[key];
    if (existing != null) {
      existing.moves.add(m);
    } else {
      map[key] = (key: key, name: name ?? key, weight: weight, moves: [m]);
    }
  }
  return map.values.toList();
}

List<TransferPrintDoc> transferPrintOptions(OperationDetail detail) {
  final hasPackages = detail.lines.any(
    (l) => l.packageId != null || l.resultPackageId != null || l.packageName != null || l.resultPackageName != null,
  );
  return [
    if (detail.transferType == 'delivery' || detail.transferType == 'return_out') TransferPrintDoc.delivery,
    TransferPrintDoc.picking,
    if (hasPackages) TransferPrintDoc.packing,
  ];
}

String _bothDates(DateTime? dt) {
  if (dt == null) return 'N/A';
  return '${formatGregorianDate(dt)} / ${ethiopianNumeric(dt)} ዓ/ም';
}

Future<({pw.Font regular, pw.Font bold})> _loadFonts(pw.Font? regular, pw.Font? bold) async {
  if (regular != null && bold != null) return (regular: regular, bold: bold);
  final regData = await rootBundle.load('assets/fonts/NotoSansEthiopic-Regular.ttf');
  final boldData = await rootBundle.load('assets/fonts/NotoSansEthiopic-Bold.ttf');
  return (regular: regular ?? pw.Font.ttf(regData), bold: bold ?? pw.Font.ttf(boldData));
}

/// Build an A4 PDF for Delivery Slip, Picking List, or Packing Slip (one page per package).
Future<Uint8List> buildTransferPdfBytes(
  TransferPrintData data, {
  required TransferPrintDoc doc,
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
  final pdf = pw.Document(theme: theme);
  final now = printedAt ?? DateTime.now();

  if (doc == TransferPrintDoc.packing) {
    final groups = groupMovesByPackage(data.detail.lines);
    if (groups.isEmpty) {
      pdf.addPage(
        pw.MultiPage(
          pageFormat: PdfPageFormat.a4,
          margin: const pw.EdgeInsets.all(24),
          build: (_) => [
            _headerBlock(data, TransferPrintDoc.packing, now, [
              ['ሰነድ ቁጥር / Transfer No', data.detail.name],
            ]),
            pw.SizedBox(height: 16),
            pw.Center(child: pw.Text('No packages are assigned to this transfer.')),
            _footerBlock(now),
          ],
        ),
      );
    } else {
      for (var i = 0; i < groups.length; i++) {
        final pkg = groups[i];
        pdf.addPage(
          pw.MultiPage(
            pageFormat: PdfPageFormat.a4,
            margin: const pw.EdgeInsets.all(24),
            build: (_) => [
              _headerBlock(
                data,
                TransferPrintDoc.packing,
                now,
                [
                  ['ጥቅል / Package', pkg.name],
                  ['ሰነድ ቁጥር / Transfer No', data.detail.name],
                  ['ቀን / Scheduled', _bothDates(data.scheduledDate ?? now)],
                  if (pkg.weight != null) ['ክብደት / Max Weight', '${pkg.weight} kg'],
                  ['ገጽ / Page', '${i + 1} / ${groups.length}'],
                ],
                subtitle: 'Package ${pkg.name}${pkg.weight != null ? ' · Max weight: ${pkg.weight} kg' : ''}',
              ),
              pw.SizedBox(height: 8),
              _partiesRow(data),
              pw.SizedBox(height: 10),
              _packingTable(pkg.moves, data.detail.state),
              if (i == groups.length - 1) _totalsBlock(data),
              _footerBlock(now),
            ],
          ),
        );
      }
    }
    return pdf.save();
  }

  if (doc == TransferPrintDoc.picking) {
    final sorted = sortMovesByLocation(data.pickingMoves);
    pdf.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        margin: const pw.EdgeInsets.all(24),
        build: (_) => [
          _headerBlock(data, TransferPrintDoc.picking, now, [
            ['ሰነድ ቁጥር / Transfer No', data.detail.name],
            ['አይነት / Operation', typeLabels[data.detail.transferType] ?? data.detail.transferType],
            ['ቀን / Scheduled', _bothDates(data.scheduledDate ?? now)],
            ['ኃላፊ / Responsible', naOrValue(data.responsibleName)],
            ['መነሻ መጋዘን / Source WH', naOrValue(data.fromWarehouseName)],
            ['መድረሻ መጋዘን / Dest WH', naOrValue(data.toWarehouseName)],
          ]),
          pw.SizedBox(height: 10),
          _pickingTable(sorted, data),
          _totalsBlock(data),
          pw.SizedBox(height: 24),
          _signaturesRow(const ['Picked by', 'Checked by']),
          _footerBlock(now),
        ],
      ),
    );
    return pdf.save();
  }

  // Delivery Slip
  final backorder = transferHasBackorder(data);
  pdf.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4,
      margin: const pw.EdgeInsets.all(24),
      build: (_) => [
        _headerBlock(data, TransferPrintDoc.delivery, now, [
          ['ሰነድ ቁጥር / Transfer No', data.detail.name],
          ['ምንጭ ሰነድ / Source Doc', naOrValue(data.origin)],
          ['የታቀደበት ቀን / Scheduled', _bothDates(data.scheduledDate ?? now)],
          if (data.doneDate != null) ['የተጠናቀቀበት ቀን / Date Done', _bothDates(data.doneDate)],
          ['መጋዘን / Warehouse', naOrValue(data.fromWarehouseName)],
        ]),
        pw.SizedBox(height: 8),
        _partiesRow(data),
        pw.SizedBox(height: 10),
        _deliveryTable(data.detail.lines, data.detail.state),
        _totalsBlock(data),
        if (backorder) ...[
          pw.SizedBox(height: 8),
          pw.Container(
            width: double.infinity,
            padding: const pw.EdgeInsets.all(6),
            decoration: pw.BoxDecoration(
              color: PdfColors.amber50,
              border: pw.Border.all(color: PdfColors.amber600),
            ),
            child: pw.Text(
              'Backorder notice: Remaining quantities will be delivered later.',
              style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold),
            ),
          ),
        ],
        if ((data.notes ?? '').isNotEmpty) ...[
          pw.SizedBox(height: 6),
          pw.Container(
            width: double.infinity,
            padding: const pw.EdgeInsets.all(6),
            decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey400)),
            child: pw.Text('Notes: ${data.notes}', style: const pw.TextStyle(fontSize: 8.5)),
          ),
        ],
        pw.SizedBox(height: 24),
        _signaturesRow(const ['Delivered by', 'Received by (Name, Signature, Date)']),
        _footerBlock(now),
      ],
    ),
  );
  return pdf.save();
}

pw.Widget _headerBlock(
  TransferPrintData data,
  TransferPrintDoc doc,
  DateTime now,
  List<List<String>> rows, {
  String? subtitle,
}) {
  final title = transferPdfTitle(doc, data.detail.state);
  final opType = typeLabels[data.detail.transferType] ?? data.detail.transferType;
  return pw.Column(
    children: [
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
                  data.seller.legalName.isNotEmpty ? data.seller.legalName : naOrValue(data.seller.tradeName),
                  style: pw.TextStyle(fontSize: 15, fontWeight: pw.FontWeight.bold),
                ),
                if ((data.seller.subcity ?? data.seller.city ?? '').isNotEmpty)
                  pw.Text(
                    data.seller.subcity ?? data.seller.city ?? '',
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
                for (final r in rows)
                  pw.TableRow(
                    children: [
                      pw.Padding(
                        padding: const pw.EdgeInsets.symmetric(horizontal: 5, vertical: 2.5),
                        child: pw.Text(r[0], style: const pw.TextStyle(fontSize: 7.5, color: PdfColors.grey700)),
                      ),
                      pw.Padding(
                        padding: const pw.EdgeInsets.symmetric(horizontal: 5, vertical: 2.5),
                        child: pw.Text(r[1], style: pw.TextStyle(fontSize: 8, fontWeight: pw.FontWeight.bold), textAlign: pw.TextAlign.right),
                      ),
                    ],
                  ),
              ],
            ),
          ),
          pw.SizedBox(width: 6),
          pw.Container(
            padding: const pw.EdgeInsets.all(2),
            decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey400)),
            child: pw.BarcodeWidget(
              barcode: pw.Barcode.qrCode(),
              data: data.effectiveQrCode,
              width: 50,
              height: 50,
            ),
          ),
        ],
      ),
      pw.SizedBox(height: 8),
      pw.Container(
        width: double.infinity,
        padding: const pw.EdgeInsets.symmetric(vertical: 6),
        decoration: const pw.BoxDecoration(
          border: pw.Border(top: pw.BorderSide(color: PdfColors.grey400), bottom: pw.BorderSide(color: PdfColors.grey400)),
        ),
        child: pw.Column(
          children: [
            pw.Text(title.amharic, style: pw.TextStyle(fontSize: 10.5, fontWeight: pw.FontWeight.bold)),
            pw.Text(title.english, style: pw.TextStyle(fontSize: 10.5, fontWeight: pw.FontWeight.bold)),
            if (subtitle != null) pw.Text(subtitle, style: const pw.TextStyle(fontSize: 8.5, color: PdfColors.grey700)),
            if (title.banner != null)
              pw.Text(
                title.banner == 'CANCELLED' && (data.reason ?? '').isNotEmpty ? 'CANCELLED — ${data.reason}' : title.banner!,
                style: pw.TextStyle(
                  fontSize: 10,
                  fontWeight: pw.FontWeight.bold,
                  color: title.banner == 'CANCELLED' ? PdfColors.red700 : PdfColors.amber800,
                ),
              ),
            pw.SizedBox(height: 3),
            pw.Text('Operation Type: $opType', style: pw.TextStyle(fontSize: 9, fontWeight: pw.FontWeight.bold)),
          ],
        ),
      ),
      pw.Container(height: 2, color: PdfColor.fromHex('#C9A227')),
    ],
  );
}

pw.Widget _partiesRow(TransferPrintData data) {
  final s = data.seller;
  final p = data.partner;
  final pName = p?.legalName ?? p?.name ?? data.partnerName ?? 'N/A';
  return pw.Row(
    crossAxisAlignment: pw.CrossAxisAlignment.start,
    children: [
      pw.Expanded(
        child: pw.Container(
          padding: const pw.EdgeInsets.all(6),
          decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey400)),
          child: pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Text('ከ / From: ${naOrValue(s.legalName)}', style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
              pw.Text('TIN: ${naOrValue(s.tin)} · VAT: ${naOrValue(s.vatNumber)}', style: const pw.TextStyle(fontSize: 8)),
              pw.Text('City: ${naOrValue(s.city)} · Phone: ${naOrValue(s.phone)}', style: const pw.TextStyle(fontSize: 8)),
            ],
          ),
        ),
      ),
      pw.SizedBox(width: 8),
      pw.Expanded(
        child: pw.Container(
          padding: const pw.EdgeInsets.all(6),
          decoration: pw.BoxDecoration(border: pw.Border.all(color: PdfColors.grey400)),
          child: pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Text('ለ / To: $pName', style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
              pw.Text('TIN: ${naOrValue(p?.tin)} · VAT: ${naOrValue(p?.vatNumber)}', style: const pw.TextStyle(fontSize: 8)),
              pw.Text('City: ${naOrValue(p?.city)} · Phone: ${naOrValue(p?.phone)}', style: const pw.TextStyle(fontSize: 8)),
            ],
          ),
        ),
      ),
    ],
  );
}

pw.Widget _deliveryTable(List<OperationLine> lines, String state) => pw.Table(
      border: pw.TableBorder.all(color: PdfColors.grey400, width: 0.5),
      children: [
        pw.TableRow(
          decoration: const pw.BoxDecoration(color: PdfColors.grey200),
          children: [
            for (final h in const ['#', 'Code', 'Product', 'Lot / Serial', 'Ordered', 'Delivered', 'Unit'])
              _hdrCell(h),
          ],
        ),
        for (var i = 0; i < lines.length; i++)
          pw.TableRow(
            children: [
              _cell('${i + 1}'),
              _cell(naOrValue(lines[i].sku)),
              _cell(lines[i].productName),
              _cell(lines[i].lotName ?? '—'),
              _cell(lines[i].quantity.toStringAsFixed(2), align: pw.TextAlign.right),
              _cell(
                (lines[i].doneQuantity ?? (state == 'done' ? lines[i].quantity : 0)).toStringAsFixed(2),
                align: pw.TextAlign.right,
              ),
              _cell(lines[i].uomName ?? ''),
            ],
          ),
      ],
    );

pw.Widget _pickingTable(List<OperationLine> lines, TransferPrintData data) => pw.Table(
      border: pw.TableBorder.all(color: PdfColors.grey400, width: 0.5),
      children: [
        pw.TableRow(
          decoration: const pw.BoxDecoration(color: PdfColors.grey200),
          children: [
            for (final h in const ['#', 'Location', 'Code', 'Product', 'Barcode', 'Lot/Serial', 'Package', 'Qty', 'Unit', 'In packages', 'kg', 'Picked'])
              _hdrCell(h),
          ],
        ),
        for (var i = 0; i < lines.length; i++)
          pw.TableRow(
            children: [
              _cell('${i + 1}'),
              _cell(lines[i].fromCode ?? naOrValue(data.fromWarehouseName)),
              _cell(naOrValue(lines[i].sku)),
              _cell(lines[i].productName),
              _cell(lines[i].barcode ?? '—'),
              _cell(lines[i].lotName ?? '—'),
              _cell(lines[i].packageName ?? lines[i].resultPackageName ?? '—'),
              _cell(lines[i].quantity.toStringAsFixed(2), align: pw.TextAlign.right),
              _cell(lines[i].uomName ?? ''),
              _cell(lines[i].packBreakdown ?? '—'),
              _cell(_kg(lines[i].weightKg), align: pw.TextAlign.right),
              _cell('[   ]', align: pw.TextAlign.center),
            ],
          ),
      ],
    );

pw.Widget _packingTable(List<OperationLine> lines, String state) => pw.Table(
      border: pw.TableBorder.all(color: PdfColors.grey400, width: 0.5),
      children: [
        pw.TableRow(
          decoration: const pw.BoxDecoration(color: PdfColors.grey200),
          children: [
            for (final h in const ['#', 'Code', 'Product', 'Lot / Serial', 'Qty', 'Unit', 'kg']) _hdrCell(h),
          ],
        ),
        for (var i = 0; i < lines.length; i++)
          pw.TableRow(
            children: [
              _cell('${i + 1}'),
              _cell(naOrValue(lines[i].sku)),
              _cell(lines[i].productName),
              _cell(lines[i].lotName ?? '—'),
              _cell((state == 'done' ? lines[i].doneQuantity ?? lines[i].quantity : lines[i].quantity).toStringAsFixed(2), align: pw.TextAlign.right),
              _cell(lines[i].uomName ?? ''),
              _cell(_kg(lines[i].weightKg), align: pw.TextAlign.right),
            ],
          ),
      ],
    );

String _kg(double? v) => v == null ? '—' : (v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(3).replaceFirst(RegExp(r'0+$'), ''));

/// Total weight, volume and packages of the shipment, under the lines.
pw.Widget _totalsBlock(TransferPrintData data) {
  final parts = [
    if (data.weightLabel != null) 'Total weight: ${data.weightLabel}',
    if (data.totalVolumeM3 != null) 'Volume: ${_kg(data.totalVolumeM3)} m³',
    if (data.packages > 0) 'Packages: ${data.packages}',
  ];
  if (parts.isEmpty) return pw.SizedBox();
  return pw.Padding(
    padding: const pw.EdgeInsets.only(top: 6),
    child: pw.Text(parts.join('   ·   '), style: pw.TextStyle(fontSize: 8.5, fontWeight: pw.FontWeight.bold)),
  );
}

pw.Widget _hdrCell(String text) => pw.Padding(
      padding: const pw.EdgeInsets.all(3.5),
      child: pw.Text(text, style: pw.TextStyle(fontSize: 7.5, fontWeight: pw.FontWeight.bold)),
    );

pw.Widget _cell(String text, {pw.TextAlign align = pw.TextAlign.left}) => pw.Padding(
      padding: const pw.EdgeInsets.all(3.5),
      child: pw.Text(text, style: const pw.TextStyle(fontSize: 7.5), textAlign: align),
    );

pw.Widget _signaturesRow(List<String> labels) => pw.Row(
      children: [
        for (final label in labels)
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
    );

pw.Widget _footerBlock(DateTime now) => pw.Padding(
      padding: const pw.EdgeInsets.only(top: 16),
      child: pw.Container(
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
    );
