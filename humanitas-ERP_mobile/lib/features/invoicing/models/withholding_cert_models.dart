/// Withholding tax certificates (/invoicing/withholding-certificates, EIMS_REFERENCE.md §3/§6).
library;

import 'dart:typed_data';

import 'invoicing_models.dart' show morQrImageBytes, maxQrText;

double _n(Object? v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;
DateTime? _d(Object? v) => v == null ? null : DateTime.tryParse(v.toString());
String? _s(Object? v) => v == null || v.toString().isEmpty ? null : v.toString();

const certStateLabels = <String, String>{
  'draft': 'Draft',
  'confirmed': 'Confirmed',
  'sent': 'Sent to MoR',
  'cancelled': 'Cancelled',
};

const certEimsLabels = <String, String>{
  'draft': 'Not sent',
  'ready': 'Ready',
  'pending': 'Sending…',
  'queued': 'Queued',
  'registered': 'Registered',
  'refused': 'Refused',
  'failed': 'Failed',
};

const withholdTypeLabels = <String, String>{
  'TWHT': '3% income withholding',
  'WTHOT': '3% income withholding',
  'WHOP2': '2% withholding',
};

class CertRow {
  final String id;
  final String? certificateNumber;
  final String? vendorBillId;
  final String? billName;
  final String? vendorName;
  final String? vendorTin;
  final String? invoiceIrn;
  final String withholdType;
  final double withholdRate;
  final double preTaxAmount;
  final double withholdingAmount;
  final String state;
  final String eimsStatus;
  final String? rrn;
  final String? qrCode;
  final DateTime? certificateDate;
  final DateTime? createdAt;

  const CertRow({
    required this.id,
    this.certificateNumber,
    this.vendorBillId,
    this.billName,
    this.vendorName,
    this.vendorTin,
    this.invoiceIrn,
    this.withholdType = 'TWHT',
    this.withholdRate = 3,
    this.preTaxAmount = 0,
    this.withholdingAmount = 0,
    this.state = 'draft',
    this.eimsStatus = 'draft',
    this.rrn,
    this.qrCode,
    this.certificateDate,
    this.createdAt,
  });

  String get title => certificateNumber ?? 'Draft certificate';

  /// MoR's QR image (its signed QR is a base64 PNG), shown as it is.
  Uint8List? get morQrImage => morQrImageBytes(qrCode);

  /// Text for a QR code when there is no MoR image: short text from MoR, else the RRN.
  String? get qrContent {
    final s = qrCode;
    if (s != null && s.isNotEmpty && morQrImageBytes(s) == null && s.length <= maxQrText) return s;
    return (rrn != null && rrn!.isNotEmpty) ? rrn : null;
  }

  factory CertRow.fromJson(Map<String, dynamic> j) => CertRow(
        id: j['id'].toString(),
        certificateNumber: _s(j['certificate_number']),
        vendorBillId: _s(j['vendor_bill_id']),
        billName: _s(j['bill_name']),
        vendorName: _s(j['vendor_name']),
        vendorTin: _s(j['vendor_tin']),
        invoiceIrn: _s(j['invoice_irn']),
        withholdType: j['withhold_type']?.toString() ?? 'TWHT',
        withholdRate: _n(j['withhold_rate']),
        preTaxAmount: _n(j['pre_tax_amount']),
        withholdingAmount: _n(j['withholding_amount']),
        state: j['state']?.toString() ?? 'draft',
        eimsStatus: j['eims_status']?.toString() ?? 'draft',
        rrn: _s(j['rrn']),
        qrCode: _s(j['qr_code']),
        certificateDate: _d(j['certificate_date']),
        createdAt: _d(j['created_at']),
      );
}

class CertPage {
  final List<CertRow> rows;
  final int page;
  final int total;
  const CertPage({required this.rows, required this.page, required this.total});

  bool get hasMore => rows.length < total;

  factory CertPage.fromJson(Map<String, dynamic> j) {
    final meta = j['meta'] is Map ? Map<String, dynamic>.from(j['meta'] as Map) : const <String, dynamic>{};
    return CertPage(
      rows: (j['data'] as List? ?? const []).whereType<Map<String, dynamic>>().map(CertRow.fromJson).toList(),
      page: _n(meta['page']).toInt(),
      total: _n(meta['total']).toInt(),
    );
  }

  CertPage append(CertPage next) => CertPage(rows: [...rows, ...next.rows], page: next.page, total: next.total);
}

class CertBillRef {
  final String id;
  final String? name;
  final String? vendorReference;
  final double amountTotal;
  final double amountWithholding;
  const CertBillRef({required this.id, this.name, this.vendorReference, this.amountTotal = 0, this.amountWithholding = 0});

  factory CertBillRef.fromJson(Map<String, dynamic> j) => CertBillRef(
        id: j['id'].toString(),
        name: _s(j['name']),
        vendorReference: _s(j['vendor_reference']),
        amountTotal: _n(j['amount_total']),
        amountWithholding: _n(j['amount_withholding']),
      );
}

class CertDetail {
  final CertRow row;
  final String? billPaymentId;
  final String? vendorVatNumber;
  final String? vendorRegion;
  final String? vendorCity;
  final int? receiptCounter;
  final String? eimsErrorCode;
  final String? eimsErrorMessage;
  final DateTime? eimsRegisteredAt;
  final String currency;
  final double exchangeRate;
  final String? reason;
  final String? manualReceiptNumber;
  final String? notes;
  final String? companyId;
  final String? branchId;
  final CertBillRef? bill;

  const CertDetail({
    required this.row,
    this.billPaymentId,
    this.vendorVatNumber,
    this.vendorRegion,
    this.vendorCity,
    this.receiptCounter,
    this.eimsErrorCode,
    this.eimsErrorMessage,
    this.eimsRegisteredAt,
    this.currency = 'ETB',
    this.exchangeRate = 1,
    this.reason,
    this.manualReceiptNumber,
    this.notes,
    this.companyId,
    this.branchId,
    this.bill,
  });

  factory CertDetail.fromJson(Map<String, dynamic> j) => CertDetail(
        row: CertRow.fromJson(j),
        billPaymentId: _s(j['bill_payment_id']),
        vendorVatNumber: _s(j['vendor_vat_number']),
        vendorRegion: _s(j['vendor_region']),
        vendorCity: _s(j['vendor_city']),
        receiptCounter: j['receipt_counter'] is num ? (j['receipt_counter'] as num).toInt() : null,
        eimsErrorCode: _s(j['eims_error_code']),
        eimsErrorMessage: _s(j['eims_error_message']),
        eimsRegisteredAt: _d(j['eims_registered_at']),
        currency: j['currency']?.toString() ?? 'ETB',
        exchangeRate: _n(j['exchange_rate']),
        reason: _s(j['reason']),
        manualReceiptNumber: _s(j['manual_receipt_number']),
        notes: _s(j['notes']),
        companyId: _s(j['company_id']),
        branchId: _s(j['branch_id']),
        bill: j['bill'] is Map ? CertBillRef.fromJson(Map<String, dynamic>.from(j['bill'] as Map)) : null,
      );

  List<String> actions(bool Function(String) can) {
    final s = row.state;
    final eims = row.eimsStatus;
    return [
      if (s == 'draft' && can('edit_withholding_certificates')) 'edit',
      if (s == 'draft' && can('confirm_withholding_certificates')) 'confirm',
      if (s == 'draft' && can('delete_withholding_certificates')) 'delete',
      if (s == 'confirmed' && row.rrn == null && can('send_withholding_certificates')) 'send',
      if (s == 'confirmed' && row.rrn == null && can('cancel_withholding_certificates')) 'cancel',
      if (s == 'sent' && row.rrn == null && ['refused', 'failed', 'queued'].contains(eims) && can('send_withholding_certificates')) 'retry',
      if (s == 'sent' && row.rrn == null && can('cancel_withholding_certificates')) 'cancel',
    ];
  }
}

/// A supplier's invoice as MoR holds it (/v1/verify), for a withholding receipt against it.
class MorVendorInvoice {
  final String? irn;
  final String? documentType;
  final String? documentNumber;
  final String? documentDate;
  final String? sellerTin;
  final String? sellerName;
  final String? buyerTin;
  final List<({String? description, double quantity, double total})> lines;
  final double total;
  final double tax;
  final double preTax;
  final String currency;

  const MorVendorInvoice({
    this.irn,
    this.documentType,
    this.documentNumber,
    this.documentDate,
    this.sellerTin,
    this.sellerName,
    this.buyerTin,
    this.lines = const [],
    this.total = 0,
    this.tax = 0,
    this.preTax = 0,
    this.currency = 'ETB',
  });

  factory MorVendorInvoice.fromJson(Map<String, dynamic> j) {
    final seller = j['seller'] is Map ? Map<String, dynamic>.from(j['seller'] as Map) : const <String, dynamic>{};
    final lines = j['lines'] is List ? j['lines'] as List : const [];
    return MorVendorInvoice(
      irn: _s(j['irn']),
      documentType: _s(j['document_type']),
      documentNumber: _s(j['document_number']),
      documentDate: _s(j['document_date']),
      sellerTin: _s(seller['tin']),
      sellerName: _s(seller['legal_name']),
      buyerTin: _s(j['buyer_tin']),
      lines: [
        for (final l in lines)
          if (l is Map) (description: _s(l['description']), quantity: _n(l['quantity']), total: _n(l['total'])),
      ],
      total: _n(j['total']),
      tax: _n(j['tax']),
      preTax: _n(j['pre_tax']),
      currency: _s(j['currency']) ?? 'ETB',
    );
  }
}

/// What MoR holds for an IRN, checked for withholding, with the matching vendor and bill and the suggestion.
class IrnLookup {
  final MorVendorInvoice invoice;
  final String? vendorName;
  final String? billId;
  final String? billName;
  final String? existingId;
  final String? existingNumber;
  final String withholdType;
  final double withholdRate;
  final double preTaxAmount;
  final double withholdingAmount;

  const IrnLookup({
    required this.invoice,
    this.vendorName,
    this.billId,
    this.billName,
    this.existingId,
    this.existingNumber,
    this.withholdType = 'TWHT',
    this.withholdRate = 3,
    this.preTaxAmount = 0,
    this.withholdingAmount = 0,
  });

  factory IrnLookup.fromJson(Map<String, dynamic> j) {
    Map<String, dynamic> m(Object? v) => v is Map ? Map<String, dynamic>.from(v) : const <String, dynamic>{};
    final vendor = m(j['vendor']);
    final bill = m(j['bill']);
    final existing = m(j['existing']);
    final sug = m(j['suggested']);
    return IrnLookup(
      invoice: MorVendorInvoice.fromJson(m(j['invoice'])),
      vendorName: _s(vendor['name']),
      billId: _s(bill['id']),
      billName: _s(bill['name']),
      existingId: _s(existing['id']),
      existingNumber: _s(existing['certificate_number']),
      withholdType: _s(sug['withhold_type']) ?? 'TWHT',
      withholdRate: _n(sug['withhold_rate']),
      preTaxAmount: _n(sug['pre_tax_amount']),
      withholdingAmount: _n(sug['withholding_amount']),
    );
  }
}
