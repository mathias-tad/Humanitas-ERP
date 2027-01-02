import 'dart:typed_data';

import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';

import '../../../core/printing/print_format.dart';
import '../../invoicing/models/invoicing_models.dart' show maxQrText, morQrImageBytes;
import '../models/pos_models.dart';

/// Data needed to render a POS receipt as a PDF.
class PosReceiptData {
  final String companyName;
  final String? companyTin;
  final String? companyAddress;
  final PosOrder order;
  final double change;
  final String paperSize;
  /// A reprint of a receipt already printed once: marked as a copy.
  final bool copy;
  const PosReceiptData({
    required this.companyName,
    this.companyTin,
    this.companyAddress,
    required this.order,
    this.change = 0,
    this.paperSize = '80mm',
    this.copy = false,
  });
}

/// Build a thermal-receipt-sized PDF for sharing from the mobile app.
Future<Uint8List> buildPosReceiptPdfBytes(PosReceiptData data) async {
  final o = data.order;
  final width = data.paperSize == '58mm' ? 58.0 * PdfPageFormat.mm : 80.0 * PdfPageFormat.mm;
  final format = PdfPageFormat(width, double.infinity, marginAll: 4 * PdfPageFormat.mm);

  final pdf = pw.Document();

  final bold = pw.TextStyle(fontWeight: pw.FontWeight.bold, fontSize: 10);
  final normal = const pw.TextStyle(fontSize: 9);
  final small = const pw.TextStyle(fontSize: 8);

  final total = double.tryParse(o.amountTotal) ?? 0;
  final tax = double.tryParse(o.amountTax) ?? 0;
  final untaxed = double.tryParse(o.amountUntaxed) ?? 0;
  final qrImage = morQrImageBytes(o.qrCode);
  final qrText = qrImage == null && o.qrCode != null && o.qrCode!.isNotEmpty && o.qrCode!.length <= maxQrText ? o.qrCode : null;
  pdf.addPage(
    pw.Page(
      pageFormat: format,
      build: (ctx) => pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.center,
        children: [
          pw.Text(data.companyName, style: bold.copyWith(fontSize: 12)),
          if (data.companyTin != null) pw.Text('TIN: ${data.companyTin}', style: small),
          if (data.companyAddress != null) pw.Text(data.companyAddress!, style: small),
          pw.Divider(thickness: 0.5),
          if (data.copy) pw.Text('*** COPY ***', style: bold),
          pw.Row(mainAxisAlignment: pw.MainAxisAlignment.spaceBetween, children: [
            pw.Text(o.name, style: bold),
            pw.Text(o.orderTypeLabel, style: small),
          ]),
          pw.Text(o.dateOrder.length >= 16 ? o.dateOrder.substring(0, 16).replaceAll('T', ' ') : o.dateOrder, style: small),
          if (o.customerName != null) pw.Text('Customer: ${o.customerName}', style: small),
          pw.Divider(thickness: 0.5),
          // Lines
          ...o.lines.map((l) => pw.Row(
                mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                children: [
                  pw.Expanded(
                    child: pw.Text(
                      '${l.productName}  ${l.quantity} × ${money(double.tryParse(l.unitPrice) ?? 0)}',
                      style: normal,
                    ),
                  ),
                  pw.Text(money(double.tryParse(l.lineTotal) ?? 0), style: normal),
                ],
              )),
          pw.Divider(thickness: 0.5),
          _receiptRow('Subtotal', money(untaxed), normal),
          _receiptRow('Tax', money(tax), normal),
          _receiptRow('Total', money(total), bold),
          pw.Divider(thickness: 0.5),
          // Payments
          ...o.payments.where((p) => !p.isChange).map((p) => _receiptRow(
                p.paymentMethodName,
                money(double.tryParse(p.amount) ?? 0),
                normal,
              )),
          if (data.change > 0) _receiptRow('Change', money(data.change), bold),
          pw.SizedBox(height: 8),
          // MoR registration: IRN and MoR's QR, printed as MoR returned them.
          if (o.hasIrn) ...[
            pw.Divider(thickness: 0.5),
            pw.Text('IRN: ${o.irn}', style: small, textAlign: pw.TextAlign.center),
            if (qrImage != null)
              pw.Image(pw.MemoryImage(qrImage), width: 88, height: 88)
            else if (qrText != null)
              pw.BarcodeWidget(barcode: pw.Barcode.qrCode(), data: qrText, width: 88, height: 88),
          ],
          pw.SizedBox(height: 4),
          pw.Text('Thank you!', style: bold),
        ],
      ),
    ),
  );

  return pdf.save();
}

pw.Widget _receiptRow(String label, String value, pw.TextStyle style) {
  return pw.Padding(
    padding: const pw.EdgeInsets.symmetric(vertical: 1),
    child: pw.Row(
      mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
      children: [pw.Text(label, style: style), pw.Text(value, style: style)],
    ),
  );
}

/// Share or print the receipt using the `printing` package.
Future<void> shareReceiptPdf(PosReceiptData data) async {
  final bytes = await buildPosReceiptPdfBytes(data);
  await Printing.sharePdf(bytes: bytes, filename: '${data.order.name}.pdf');
}
