/// Customer invoices, credit notes, and payments (/invoicing/invoices).
library;

import 'dart:convert';
import 'dart:typed_data';

import '../../../core/printing/print_seller.dart';
import '../../../core/printing/print_format.dart' show money;

export '../../../core/printing/print_seller.dart';

double _d(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
int _i(dynamic v) => v == null ? 0 : (v is num ? v.toInt() : int.tryParse(v.toString()) ?? 0);
String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();

final _base64 = RegExp(r'^[A-Za-z0-9+/=\s]+$');
final _imageDataUrl = RegExp(r'^data:image/(png|jpeg);base64,');

/// MoR's `signedQR` is the QR already drawn, as a base64 PNG ("iVBORw0KGgo…"). Its bytes, or null
/// when the value is not such an image. Encoding that image into a new QR code fails (too long).
Uint8List? morQrImageBytes(String? value) {
  if (value == null) return null;
  var t = value.trim();
  final url = _imageDataUrl.firstMatch(t);
  if (url != null) {
    t = t.substring(url.end);
  } else if (!(t.startsWith('iVBORw0KGgo') || t.startsWith('/9j/'))) {
    return null;
  }
  if (t.isEmpty || !_base64.hasMatch(t)) return null;
  try {
    return base64Decode(t.replaceAll(RegExp(r'\s+'), ''));
  } on FormatException {
    return null;
  }
}

/// Longest text drawn as a QR code; anything longer falls back to the IRN.
const int maxQrText = 1000;

const invoiceStateLabels = {
  'draft': 'Draft',
  'posted': 'Posted',
  'cancel': 'Cancelled',
};

const invoicePaymentStateLabels = {
  'not_paid': 'Not paid',
  'partial': 'Partially paid',
  'paid': 'Paid',
  'reversed': 'Reversed',
};

const documentTypeLabels = {
  'INV': 'Invoice',
  'CRE': 'Credit note',
  'DEB': 'Debit note',
};

const morPaymentModes = <String>[
  'CASH',
  'CHEQUE',
  'CPO',
  'Local Bank Transfer',
  'Telebirr',
  'M-Pesa',
  'SWIFT',
  'Wire Transfer',
  'Letter of Credit',
  'Card',
];

class InvoiceRow {
  final String id;
  final String? name;
  final String documentType;
  final String state;
  final String paymentState;
  final String customerName;
  final DateTime? invoiceDate;
  final DateTime? dueDate;
  final String? origin;
  final String currency;
  final double exchangeRate;
  final double amountUntaxed;
  final double amountTax;
  final double amountTotal;
  final double amountResidual;
  final String? eimsStatus;
  final String? irn;
  final int daysOverdue;

  const InvoiceRow({
    required this.id,
    this.name,
    this.documentType = 'INV',
    this.state = 'draft',
    this.paymentState = 'not_paid',
    this.customerName = '',
    this.invoiceDate,
    this.dueDate,
    this.origin,
    this.currency = 'ETB',
    this.exchangeRate = 1,
    this.amountUntaxed = 0,
    this.amountTax = 0,
    this.amountTotal = 0,
    this.amountResidual = 0,
    this.eimsStatus,
    this.irn,
    this.daysOverdue = 0,
  });

  factory InvoiceRow.fromJson(Map<String, dynamic> j) => InvoiceRow(
        id: j['id'].toString(),
        name: _s(j['name']),
        documentType: j['document_type']?.toString() ?? 'INV',
        state: j['state']?.toString() ?? 'draft',
        paymentState: j['payment_state']?.toString() ?? 'not_paid',
        customerName: j['customer_name']?.toString() ?? '',
        invoiceDate: DateTime.tryParse(j['invoice_date']?.toString() ?? ''),
        dueDate: DateTime.tryParse(j['due_date']?.toString() ?? ''),
        origin: _s(j['origin']),
        currency: (j['currency']?.toString().trim().isNotEmpty ?? false) ? j['currency'].toString().trim() : 'ETB',
        exchangeRate: j['exchange_rate'] != null ? _d(j['exchange_rate']) : 1,
        amountUntaxed: _d(j['amount_untaxed']),
        amountTax: _d(j['amount_tax']),
        amountTotal: _d(j['amount_total']),
        amountResidual: _d(j['amount_residual']),
        eimsStatus: _s(j['eims_status']),
        irn: _s(j['irn']),
        daysOverdue: _i(j['days_overdue']),
      );

  String get displayName => name ?? 'Draft';
  String get stateLabel => invoiceStateLabels[state] ?? state;
  String get paymentStateLabel => invoicePaymentStateLabels[paymentState] ?? paymentState;
  String get documentLabel => documentTypeLabels[documentType] ?? documentType;
  bool get hasIrn => irn != null && irn!.isNotEmpty;
  bool get isOverdue => state == 'posted' && paymentState != 'paid' && daysOverdue > 0;
  String get subtitle => '$customerName · ${money(amountTotal)} $currency';
}

class InvoiceCounts {
  final int drafts;
  final int toPay;
  final int overdue;
  final double receivable;
  final double overdueAmount;
  /// Posted but not sent to MoR, or refused (only with the E-invoicing module).
  final int waitingMor;

  const InvoiceCounts({
    this.drafts = 0,
    this.toPay = 0,
    this.overdue = 0,
    this.receivable = 0,
    this.overdueAmount = 0,
    this.waitingMor = 0,
  });

  factory InvoiceCounts.fromJson(Map<String, dynamic> j) => InvoiceCounts(
        drafts: _i(j['drafts']),
        toPay: _i(j['to_pay']),
        overdue: _i(j['overdue']),
        receivable: _d(j['receivable']),
        overdueAmount: _d(j['overdue_amount']),
        waitingMor: _i(j['waiting_mor']),
      );
}

/// The server's answer to bulk sending: in posting order, stopping at the first MoR refuses.
class BulkSendResult {
  final int sentCount;
  final int total;
  final String? stoppedAt;
  final String? stoppedMessage;

  const BulkSendResult({this.sentCount = 0, this.total = 0, this.stoppedAt, this.stoppedMessage});

  factory BulkSendResult.fromJson(Map<String, dynamic> j) {
    final s = j['stopped_at'] is Map<String, dynamic> ? j['stopped_at'] as Map<String, dynamic> : null;
    return BulkSendResult(
      sentCount: _i(j['sent_count']),
      total: _i(j['total']),
      stoppedAt: s == null ? null : s['name']?.toString(),
      stoppedMessage: s == null ? null : [s['message'], if (s['code'] != null) '(${s['code']})'].join(' '),
    );
  }

  String get text => stoppedAt == null
      ? 'Sent $sentCount of $total to MoR'
      : 'Sent $sentCount of $total to MoR; stopped at $stoppedAt: $stoppedMessage';
}

class InvoicePage {
  final List<InvoiceRow> items;
  final int page;
  final int limit;
  final int total;
  final InvoiceCounts counts;

  const InvoicePage({
    this.items = const [],
    this.page = 1,
    this.limit = 40,
    this.total = 0,
    this.counts = const InvoiceCounts(),
  });

  factory InvoicePage.fromJson(Map<String, dynamic> j) {
    final meta = j['meta'] is Map<String, dynamic> ? j['meta'] as Map<String, dynamic> : const <String, dynamic>{};
    final countsJson = j['counts'] is Map<String, dynamic> ? j['counts'] as Map<String, dynamic> : const <String, dynamic>{};
    return InvoicePage(
      items: j['data'] is List ? (j['data'] as List).whereType<Map<String, dynamic>>().map(InvoiceRow.fromJson).toList() : const [],
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      limit: _i(meta['limit']) == 0 ? 40 : _i(meta['limit']),
      total: _i(meta['total']),
      counts: InvoiceCounts.fromJson(countsJson),
    );
  }

  bool get hasMore => items.length < total;

  InvoicePage append(InvoicePage next) => InvoicePage(
        items: [...items, ...next.items],
        page: next.page,
        limit: next.limit,
        total: next.total,
        counts: next.counts,
      );
}

class InvoiceLine {
  final String? id;
  final String? displayType;
  final String? productId;
  /// The line's value before VAT (after its discount).
  final double preTaxValue;
  /// A discount typed as a fixed amount (null when typed as a percent).
  final double? discountFixed;
  final String productName;
  final String name;
  final double quantity;
  final double unitPrice;
  final double discountPercent;
  final String? taxCode;
  final double taxAmount;
  final double total;
  final String? uomName;
  final String? unitCode;
  final String? natureOfSupply;
  final double exciseAmount;
  final double discountAmount;
  final double lineTotal;

  const InvoiceLine({
    this.id,
    this.displayType,
    this.productId,
    this.preTaxValue = 0,
    this.discountFixed,
    this.productName = '',
    this.name = '',
    this.quantity = 0,
    this.unitPrice = 0,
    this.discountPercent = 0,
    this.taxCode,
    this.taxAmount = 0,
    this.total = 0,
    this.uomName,
    this.unitCode,
    this.natureOfSupply,
    this.exciseAmount = 0,
    this.discountAmount = 0,
    double? lineTotal,
  }) : lineTotal = lineTotal ?? total;

  factory InvoiceLine.fromJson(Map<String, dynamic> j) {
    final totalVal = _d(j['total']);
    final lineTotalVal = j['line_total'] != null ? _d(j['line_total']) : totalVal;
    return InvoiceLine(
      id: _s(j['id']),
      displayType: _s(j['display_type']),
      productId: _s(j['product_id']),
      preTaxValue: _d(j['pre_tax_value']),
      discountFixed: j['discount_fixed'] == null ? null : _d(j['discount_fixed']),
      productName: j['product_name']?.toString() ?? '',
      name: j['name']?.toString() ?? '',
      quantity: _d(j['quantity']),
      unitPrice: _d(j['unit_price']),
      discountPercent: _d(j['discount_percent']),
      taxCode: _s(j['tax_code']),
      taxAmount: _d(j['tax_amount']),
      total: totalVal,
      uomName: _s(j['uom_name']),
      unitCode: _s(j['unit_code']),
      natureOfSupply: _s(j['nature_of_supply']),
      exciseAmount: _d(j['excise_amount']),
      discountAmount: _d(j['discount_amount']),
      lineTotal: lineTotalVal,
    );
  }

  bool get isProduct => displayType == null;

  String get detail {
    String q(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toString();
    final qtyPart = uomName != null ? '${q(quantity)} $uomName' : q(quantity);
    return [
      '$qtyPart x ${money(unitPrice)}',
      if (discountPercent > 0) '-${q(discountPercent)}%',
      ?taxCode,
    ].join(' · ');
  }
}

class InvoicePayment {
  final String id;
  final String name;
  final String state;
  final DateTime? paymentDate;
  final double amount;
  final String paymentMode;
  final String? transactionNumber;
  final double previouslyPaid;
  final double remainingAmount;
  final String? coverage;
  final String? rrn;
  final String? eimsStatus;
  final String? eimsErrorMessage;
  final double? paymentExchangeRate;

  const InvoicePayment({
    required this.id,
    this.name = '',
    this.state = '',
    this.paymentDate,
    this.amount = 0,
    this.paymentMode = 'CASH',
    this.transactionNumber,
    this.previouslyPaid = 0,
    this.remainingAmount = 0,
    this.coverage,
    this.rrn,
    this.eimsStatus,
    this.eimsErrorMessage,
    this.paymentExchangeRate,
  });

  factory InvoicePayment.fromJson(Map<String, dynamic> j) => InvoicePayment(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        state: j['state']?.toString() ?? '',
        paymentDate: DateTime.tryParse(j['payment_date']?.toString() ?? ''),
        amount: _d(j['amount']),
        paymentMode: j['payment_mode']?.toString() ?? 'CASH',
        transactionNumber: _s(j['transaction_number']),
        previouslyPaid: _d(j['previously_paid']),
        remainingAmount: _d(j['remaining_amount']),
        coverage: _s(j['coverage']),
        rrn: _s(j['rrn']),
        eimsStatus: _s(j['eims_status']),
        eimsErrorMessage: _s(j['eims_error_message']),
        paymentExchangeRate: j['payment_exchange_rate'] != null ? _d(j['payment_exchange_rate']) : null,
      );

  bool get canSendEinvoice =>
      state == 'posted' &&
      paymentMode != 'Store Credit' &&
      (eimsStatus == 'ready' || eimsStatus == 'refused' || eimsStatus == 'failed');
}

class InvoiceCreditNote {
  final String id;
  final String? name;
  final String state;
  final double amountTotal;
  final String? reason;
  /// CRE (credit note) or DEB (debit note): both are listed on their invoice.
  final String documentType;

  const InvoiceCreditNote({
    required this.id,
    this.name,
    this.state = 'draft',
    this.amountTotal = 0,
    this.reason,
    this.documentType = 'CRE',
  });

  factory InvoiceCreditNote.fromJson(Map<String, dynamic> j) => InvoiceCreditNote(
        id: j['id'].toString(),
        name: _s(j['name']),
        state: j['state']?.toString() ?? 'draft',
        amountTotal: _d(j['amount_total']),
        reason: _s(j['reason']),
        documentType: j['document_type']?.toString() ?? 'CRE',
      );

  bool get isDebit => documentType == 'DEB';
  String get displayName => name ?? (isDebit ? 'Draft debit note' : 'Draft credit note');
}

class InvoiceDetail {
  final InvoiceRow row;
  final String stateLabel;
  final String documentLabel;
  final String paymentStateLabel;
  final String? paymentTerm;
  final String? paymentMode;
  final String? transactionType;
  /// The customer contact (a draft takes its details again when posted).
  final String? customerId;
  final int daysOverdue;
  /// The early-payment discount offered today (pay the rest by [earlyDiscountUntil]).
  final double earlyDiscountAmount;
  final double earlyDiscountPercent;
  final String? earlyDiscountUntil;
  final List<InvoiceLine> lines;
  final List<InvoicePayment> payments;
  final List<InvoiceCreditNote> creditNotes;
  final double amountTotalLines;
  final double amountExcise;
  final double amountDiscount;
  final double amountVatWithheld;
  final double amountIncomeWithholding;
  final double amountDue;
  final double amountPaid;
  final String? irn;
  final String? eimsStatus;
  final String? eimsSignedQr;
  /// E-invoicing is on for this company now (the module, switched on, onboarding locked).
  final bool einvoicingActive;
  final String? eimsErrorMessage;
  final int? invoiceCounter;
  final DateTime? postedAt;
  final String? customerTin;
  final String? customerSubTin;
  final String? customerVatNumber;
  final String? customerVatRegisteredOn;
  final String? customerCity;
  final String? customerZone;
  final String? customerSubcity;
  final String? customerWereda;
  final String? customerKebele;
  final String? customerHouseNumber;
  final String? customerPhone;
  final String? customerEmail;

  const InvoiceDetail({
    required this.row,
    this.stateLabel = 'Draft',
    this.documentLabel = 'Invoice',
    this.paymentStateLabel = 'Not paid',
    this.paymentTerm,
    this.paymentMode,
    this.transactionType,
    this.customerId,
    this.daysOverdue = 0,
    this.earlyDiscountAmount = 0,
    this.earlyDiscountPercent = 0,
    this.earlyDiscountUntil,
    this.lines = const [],
    this.payments = const [],
    this.creditNotes = const [],
    this.amountTotalLines = 0,
    this.amountExcise = 0,
    this.amountDiscount = 0,
    this.amountVatWithheld = 0,
    this.amountIncomeWithholding = 0,
    this.amountDue = 0,
    this.amountPaid = 0,
    this.irn,
    this.eimsStatus,
    this.eimsSignedQr,
    this.einvoicingActive = false,
    this.eimsErrorMessage,
    this.invoiceCounter,
    this.postedAt,
    this.customerTin,
    this.customerSubTin,
    this.customerVatNumber,
    this.customerVatRegisteredOn,
    this.customerCity,
    this.customerZone,
    this.customerSubcity,
    this.customerWereda,
    this.customerKebele,
    this.customerHouseNumber,
    this.customerPhone,
    this.customerEmail,
  });

  factory InvoiceDetail.fromJson(Map<String, dynamic> j) {
    final row = InvoiceRow.fromJson(j);
    return InvoiceDetail(
      row: row,
      stateLabel: _s(j['state_label']) ?? row.stateLabel,
      documentLabel: _s(j['document_label']) ?? row.documentLabel,
      paymentStateLabel: _s(j['payment_state_label']) ?? row.paymentStateLabel,
      paymentTerm: _s(j['payment_term']),
      paymentMode: _s(j['payment_mode']),
      transactionType: _s(j['transaction_type']),
      customerId: _s(j['customer_id']),
      daysOverdue: _i(j['days_overdue']),
      earlyDiscountAmount: j['early_discount'] is Map ? _d((j['early_discount'] as Map)['amount']) : 0,
      earlyDiscountPercent: j['early_discount'] is Map ? _d((j['early_discount'] as Map)['percent']) : 0,
      earlyDiscountUntil: j['early_discount'] is Map ? (j['early_discount'] as Map)['until']?.toString() : null,
      lines: j['lines'] is List ? (j['lines'] as List).whereType<Map<String, dynamic>>().map(InvoiceLine.fromJson).toList() : const [],
      payments: j['payments'] is List ? (j['payments'] as List).whereType<Map<String, dynamic>>().map(InvoicePayment.fromJson).toList() : const [],
      creditNotes: j['credit_notes'] is List ? (j['credit_notes'] as List).whereType<Map<String, dynamic>>().map(InvoiceCreditNote.fromJson).toList() : const [],
      amountTotalLines: _d(j['amount_total_lines']),
      amountExcise: _d(j['amount_excise']),
      amountDiscount: _d(j['amount_discount']),
      amountVatWithheld: _d(j['amount_vat_withheld']),
      amountIncomeWithholding: _d(j['amount_income_withholding']),
      amountDue: j['amount_due'] != null ? _d(j['amount_due']) : row.amountResidual,
      amountPaid: _d(j['amount_paid']),
      irn: _s(j['irn']) ?? row.irn,
      eimsStatus: _s(j['eims_status']) ?? row.eimsStatus,
      eimsSignedQr: _s(j['eims_signed_qr']),
      einvoicingActive: j['einvoicing_active'] == true,
      eimsErrorMessage: _s(j['eims_error_message']),
      invoiceCounter: j['invoice_counter'] != null ? _i(j['invoice_counter']) : null,
      postedAt: DateTime.tryParse(j['posted_at']?.toString() ?? ''),
      customerTin: _s(j['customer_tin']),
      customerSubTin: _s(j['customer_sub_tin']),
      customerVatNumber: _s(j['customer_vat_number']),
      customerVatRegisteredOn: _s(j['customer_vat_registered_on']),
      customerCity: _s(j['customer_city']),
      customerZone: _s(j['customer_zone']),
      customerSubcity: _s(j['customer_subcity']),
      customerWereda: _s(j['customer_wereda']),
      customerKebele: _s(j['customer_kebele']),
      customerHouseNumber: _s(j['customer_house_number']),
      customerPhone: _s(j['customer_phone']),
      customerEmail: _s(j['customer_email']),
    );
  }

  bool get canPost => row.state == 'draft';
  bool get canRegisterPayment => row.state == 'posted' && row.amountResidual > 0;
  bool get hasIrn => irn != null && irn!.isNotEmpty;
  /// MoR's QR image (when MoR sent one), shown as it is.
  Uint8List? get morQrImage => morQrImageBytes(eimsSignedQr);

  /// Text for a QR code when there is no MoR image: MoR's value if it is short text, else the IRN.
  String? get qrContent {
    final s = eimsSignedQr;
    if (s != null && s.isNotEmpty && morQrImageBytes(s) == null && s.length <= maxQrText) return s;
    return hasIrn ? irn : null;
  }
  bool get canRetryEinvoice => eimsStatus == 'failed' || eimsStatus == 'queued';
  /// Ready or refused; or posted before e-invoicing was switched on, once it is on.
  bool get canSendEinvoice =>
      row.state == 'posted' &&
      (eimsStatus == 'ready' || eimsStatus == 'refused' || (eimsStatus == 'not_required' && einvoicingActive && !hasIrn));
}

/// The seller block on printed documents now lives in the shared platform (core/printing), so
/// every module prints it without importing Invoicing (AGENTS.md rule 30).
typedef InvoiceSeller = PrintSeller;

class InvoicePrintData {
  final InvoiceDetail invoice;
  final InvoiceSeller seller;
  final String? paymentInstructions;

  const InvoicePrintData({
    required this.invoice,
    this.seller = const InvoiceSeller(),
    this.paymentInstructions,
  });

  factory InvoicePrintData.fromJson(Map<String, dynamic> j) {
    final invJson = j['invoice'] is Map<String, dynamic> ? j['invoice'] as Map<String, dynamic> : j;
    final sellerJson = j['seller'] is Map<String, dynamic> ? j['seller'] as Map<String, dynamic> : const <String, dynamic>{};
    final settingsJson = j['settings'] is Map<String, dynamic> ? j['settings'] as Map<String, dynamic> : const <String, dynamic>{};
    return InvoicePrintData(
      invoice: InvoiceDetail.fromJson(invJson),
      seller: InvoiceSeller.fromJson(sellerJson),
      paymentInstructions: _s(settingsJson['payment_instructions']),
    );
  }
}

class PaymentPrintData {
  final InvoicePayment payment;
  final InvoiceDetail invoice;
  final InvoiceSeller seller;

  const PaymentPrintData({
    required this.payment,
    required this.invoice,
    this.seller = const InvoiceSeller(),
  });

  factory PaymentPrintData.fromJson(Map<String, dynamic> j) => PaymentPrintData(
        payment: InvoicePayment.fromJson(
          j['payment'] is Map<String, dynamic> ? j['payment'] as Map<String, dynamic> : const <String, dynamic>{},
        ),
        invoice: InvoiceDetail.fromJson(
          j['invoice'] is Map<String, dynamic> ? j['invoice'] as Map<String, dynamic> : const <String, dynamic>{},
        ),
        seller: InvoiceSeller.fromJson(
          j['seller'] is Map<String, dynamic> ? j['seller'] as Map<String, dynamic> : const <String, dynamic>{},
        ),
      );
}

class SalesOrderInvoiceRef {
  final String id;
  final String? name;
  final String documentType;
  final String state;
  final String paymentState;
  final double amountTotal;
  final double amountResidual;

  const SalesOrderInvoiceRef({
    required this.id,
    this.name,
    this.documentType = 'INV',
    this.state = 'draft',
    this.paymentState = 'not_paid',
    this.amountTotal = 0,
    this.amountResidual = 0,
  });

  factory SalesOrderInvoiceRef.fromJson(Map<String, dynamic> j) => SalesOrderInvoiceRef(
        id: j['id'].toString(),
        name: _s(j['name']),
        documentType: j['document_type']?.toString() ?? 'INV',
        state: j['state']?.toString() ?? 'draft',
        paymentState: j['payment_state']?.toString() ?? 'not_paid',
        amountTotal: _d(j['amount_total']),
        amountResidual: _d(j['amount_residual']),
      );

  String get displayName => name ?? 'Draft';
  String get stateLabel => invoiceStateLabels[state] ?? state;
  String get paymentStateLabel => invoicePaymentStateLabels[paymentState] ?? paymentState;
}

class SalesOrderInvoiceLine {
  final String lineId;
  final String name;
  final double quantity;
  final double qtyDelivered;
  final double qtyInvoiced;
  final double toInvoice;

  const SalesOrderInvoiceLine({
    required this.lineId,
    this.name = '',
    this.quantity = 0,
    this.qtyDelivered = 0,
    this.qtyInvoiced = 0,
    this.toInvoice = 0,
  });

  factory SalesOrderInvoiceLine.fromJson(Map<String, dynamic> j) => SalesOrderInvoiceLine(
        lineId: j['line_id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        quantity: _d(j['quantity']),
        qtyDelivered: _d(j['qty_delivered']),
        qtyInvoiced: _d(j['qty_invoiced']),
        toInvoice: _d(j['to_invoice']),
      );
}

class SalesOrderInvoices {
  final String invoiceStatus;
  final String invoiceStatusLabel;
  final double amountInvoiced;
  final double amountPaid;
  final double amountDue;
  final List<SalesOrderInvoiceRef> invoices;
  final List<SalesOrderInvoiceLine> lines;

  const SalesOrderInvoices({
    this.invoiceStatus = 'no',
    this.invoiceStatusLabel = 'Nothing to invoice',
    this.amountInvoiced = 0,
    this.amountPaid = 0,
    this.amountDue = 0,
    this.invoices = const [],
    this.lines = const [],
  });

  factory SalesOrderInvoices.fromJson(Map<String, dynamic> j) => SalesOrderInvoices(
        invoiceStatus: j['invoice_status']?.toString() ?? 'no',
        invoiceStatusLabel: j['invoice_status_label']?.toString() ?? '',
        amountInvoiced: _d(j['amount_invoiced']),
        amountPaid: _d(j['amount_paid']),
        amountDue: _d(j['amount_due']),
        invoices: j['invoices'] is List
            ? (j['invoices'] as List).whereType<Map<String, dynamic>>().map(SalesOrderInvoiceRef.fromJson).toList()
            : const [],
        lines: j['lines'] is List
            ? (j['lines'] as List).whereType<Map<String, dynamic>>().map(SalesOrderInvoiceLine.fromJson).toList()
            : const [],
      );
}

/// The seven MoR transaction types, with what each means.
const transactionTypes = <String, String>{
  'B2C': 'B2C · to a person or walk-in customer',
  'B2B': 'B2B · to a business (TIN)',
  'B2G': 'B2G · to a government body',
  'G2C': 'G2C · government to a person',
  'G2B': 'G2B · government to a business',
  'G2G': 'G2G · government to government',
  'EXP': 'EXP · export (zero-rated)',
};

/// What each transaction type needs from the buyer (mirrors BUYER_REQUIREMENTS in invoicing.rules.ts and
/// hooks/useInvoicing.ts): shown under the customer on a quotation or invoice and filled in there.
const buyerRequirements = <String, List<String>>{
  'B2C': [], 'G2C': [], 'G2G': [],
  'B2B': ['tin', 'region', 'city'], 'B2G': ['tin', 'region', 'city'], 'G2B': ['tin', 'region', 'city'],
  'EXP': ['tin', 'city'],
};
const buyerFieldLabels = <String, String>{'tin': '10-digit TIN', 'region': 'region', 'city': 'city'};

/// A MoR code (GET /products/eims-codes?list=region).
class MorCode {
  final String code;
  final String name;
  const MorCode(this.code, this.name);
  factory MorCode.fromJson(Map<String, dynamic> j) => MorCode(j['code']?.toString() ?? '', j['name']?.toString() ?? '');
}

/// MoR's code for a region typed as a name or a code ("Addis Ababa" or "13"), else null.
String? morRegionCode(String? region, List<MorCode> codes) {
  final t = (region ?? '').trim().toLowerCase();
  if (t.isEmpty) return null;
  for (final c in codes) {
    if (c.code.toLowerCase() == t || c.name.toLowerCase() == t) return c.code;
  }
  return null;
}

/// The buyer fields a customer still lacks for [transactionType]. A region MoR does not know counts as
/// missing; with no code list loaded any region is accepted (the server checks again).
List<String> buyerMissing(String transactionType, {String? tin, String? region, String? city, List<MorCode> regions = const []}) {
  final need = buyerRequirements[transactionType] ?? const <String>[];
  return need.where((f) {
    switch (f) {
      case 'tin':
        return !RegExp(r'^\d{10}$').hasMatch((tin ?? '').replaceAll(RegExp(r'[\s-]'), ''));
      case 'region':
        return regions.isNotEmpty ? morRegionCode(region, regions) == null : (region ?? '').trim().isEmpty;
      default:
        return (city ?? '').trim().isEmpty;
    }
  }).toList();
}

/// "B2B needs the customer's 10-digit TIN, region and city."
String buyerNeedsText(String transactionType, List<String> missing) {
  final list = missing.map((f) => buyerFieldLabels[f] ?? f).toList();
  final words = list.length <= 1 ? (list.isEmpty ? '' : list.first) : '${list.sublist(0, list.length - 1).join(', ')} and ${list.last}';
  return "$transactionType needs the customer's $words.";
}

/// A customer payment (receipt) in the Customer Payments list (/invoicing/payments).
class CustomerPayment {
  final String id;
  final String name;
  final String state;
  final String paymentDate;
  final double amount;
  final String currency;
  final String paymentMode;
  final String? transactionNumber;
  final String? chequeNumber;
  final String? bankName;
  final String? memo;
  final String coverage;
  final String eimsStatus;
  final String? rrn;
  final String? eimsErrorMessage;
  final String? cancelReason;
  final String invoiceId;
  final String? invoiceName;
  final String customerName;
  final String? invoiceIrn;

  const CustomerPayment({
    required this.id,
    required this.name,
    this.state = 'posted',
    this.paymentDate = '',
    this.amount = 0,
    this.currency = 'ETB',
    this.paymentMode = 'CASH',
    this.transactionNumber,
    this.chequeNumber,
    this.bankName,
    this.memo,
    this.coverage = 'PARTIAL',
    this.eimsStatus = 'not_required',
    this.rrn,
    this.eimsErrorMessage,
    this.cancelReason,
    this.invoiceId = '',
    this.invoiceName,
    this.customerName = '',
    this.invoiceIrn,
  });

  factory CustomerPayment.fromJson(Map<String, dynamic> j) => CustomerPayment(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        state: j['state']?.toString() ?? 'posted',
        paymentDate: (j['payment_date']?.toString() ?? '').length >= 10 ? j['payment_date'].toString().substring(0, 10) : (j['payment_date']?.toString() ?? ''),
        amount: _d(j['amount']),
        currency: j['currency']?.toString() ?? 'ETB',
        paymentMode: j['payment_mode']?.toString() ?? 'CASH',
        transactionNumber: _s(j['transaction_number']),
        chequeNumber: _s(j['cheque_number']),
        bankName: _s(j['bank_name']),
        memo: _s(j['memo']),
        coverage: j['coverage']?.toString() ?? 'PARTIAL',
        eimsStatus: j['eims_status']?.toString() ?? 'not_required',
        rrn: _s(j['rrn']),
        eimsErrorMessage: _s(j['eims_error_message']),
        cancelReason: _s(j['cancel_reason']),
        invoiceId: j['invoice_id']?.toString() ?? '',
        invoiceName: _s(j['invoice_name']),
        customerName: j['customer_name']?.toString() ?? '',
        invoiceIrn: _s(j['invoice_irn']),
      );

  bool get isCancelled => state == 'cancelled';

  /// Transaction or cheque number and bank, as one line.
  String get reference => [transactionNumber, if (chequeNumber != null) 'Cheque $chequeNumber', bankName].whereType<String>().join(' · ');

  /// It can go to MoR: posted, its invoice has an IRN, not store credit (never sent), and not sent yet.
  bool get sendable =>
      state == 'posted' && invoiceIrn != null && paymentMode != 'Store Credit' && const ['ready', 'refused', 'failed'].contains(eimsStatus);

  /// Cancelled here only while MoR has no receipt for it.
  bool get cancellable => state == 'posted' && rrn == null;
}

class CustomerPaymentPage {
  final List<CustomerPayment> items;
  final int page;
  final int total;
  final double received;
  final int posted;
  final int cancelled;
  final int morNotSent;
  final double receivedThisMonth;
  final bool einvoicingSubscribed;

  const CustomerPaymentPage({
    this.items = const [],
    this.page = 1,
    this.total = 0,
    this.received = 0,
    this.posted = 0,
    this.cancelled = 0,
    this.morNotSent = 0,
    this.receivedThisMonth = 0,
    this.einvoicingSubscribed = false,
  });

  factory CustomerPaymentPage.fromJson(Map<String, dynamic> j) {
    final meta = j['meta'] is Map<String, dynamic> ? j['meta'] as Map<String, dynamic> : const <String, dynamic>{};
    final c = j['counts'] is Map<String, dynamic> ? j['counts'] as Map<String, dynamic> : const <String, dynamic>{};
    return CustomerPaymentPage(
      items: j['data'] is List ? (j['data'] as List).whereType<Map<String, dynamic>>().map(CustomerPayment.fromJson).toList() : const [],
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      total: _i(meta['total']),
      received: _d(j['received']),
      posted: _i(c['posted']),
      cancelled: _i(c['cancelled']),
      morNotSent: _i(c['mor_not_sent']),
      receivedThisMonth: _d(c['received_this_month']),
      einvoicingSubscribed: j['einvoicing_subscribed'] == true,
    );
  }

  bool get hasMore => items.length < total;

  CustomerPaymentPage append(CustomerPaymentPage next) => CustomerPaymentPage(
        items: [...items, ...next.items],
        page: next.page,
        total: next.total,
        received: received,
        posted: posted,
        cancelled: cancelled,
        morNotSent: morNotSent,
        receivedThisMonth: receivedThisMonth,
        einvoicingSubscribed: einvoicingSubscribed,
      );
}


// ── Credit and debit notes ───────────────────────────────────────────────────────────

/// What to credit on one line: units, or an amount before VAT.
class CreditLineRequest {
  final String lineId;
  final double? quantity;
  final double? amount;
  const CreditLineRequest.units(this.lineId, double this.quantity) : amount = null;
  const CreditLineRequest.amount(this.lineId, double this.amount) : quantity = null;

  Map<String, dynamic> toJson() => {
        'line_id': lineId,
        'quantity': ?quantity,
        'amount': ?amount,
      };
}

double _r2(double v) => (v * 100).roundToDouble() / 100;

/// An amount before VAT with the line's VAT rate added (the rate is the line's tax / its value).
double creditAmountWithVat(InvoiceLine line, double amount) {
  final rate = line.preTaxValue > 0 ? line.taxAmount / line.preTaxValue : 0;
  return _r2(amount * (1 + rate));
}

/// Credit by new price: (invoice price − new price) × quantity, less the line's discount; null when
/// the new price is not below the invoice price.
double? newPriceCredit(InvoiceLine line, double newPrice) {
  if (!newPrice.isFinite || newPrice < 0 || newPrice >= line.unitPrice || line.quantity <= 0) return null;
  final off = 1 - line.discountPercent / 100;
  return _r2((line.unitPrice - newPrice) * line.quantity * off);
}

/// One amount (before VAT) spread over lines in proportion to their value, in cents; the last line
/// takes the rounding so the parts add up exactly.
Map<String, double> spreadAmount(List<({String id, double value})> lines, double total) {
  final out = <String, double>{};
  final cents = (total * 100).round();
  final used = lines.where((l) => l.value > 0).toList();
  final sum = used.fold<double>(0, (s, l) => s + l.value);
  if (cents <= 0 || sum <= 0) return out;
  var given = 0;
  for (var i = 0; i < used.length; i++) {
    final part = i == used.length - 1 ? cents - given : (cents * used[i].value / sum).round();
    given += part;
    out[used[i].id] = part / 100;
  }
  return out;
}

/// The lines of a draft as the API takes them when saving (removed lines are left out).
List<Map<String, dynamic>> draftLinesPayload(List<({InvoiceLine line, double quantity, double price, bool keep})> rows) => [
      for (final r in rows)
        if (r.keep && r.line.displayType == null && r.line.productId != null && r.quantity > 0)
          {
            'id': ?r.line.id,
            'product_id': r.line.productId,
            if (r.line.name.isNotEmpty) 'name': r.line.name,
            'quantity': r.quantity,
            'unit_price': r.price,
            if ((r.line.discountFixed ?? 0) > 0) 'discount_amount': r.line.discountFixed else 'discount_percent': r.line.discountPercent,
          }
        else if (r.keep && r.line.displayType != null && r.line.name.isNotEmpty)
          {'id': ?r.line.id, 'display_type': r.line.displayType, 'name': r.line.name},
    ];


/// What MoR holds for a document's IRN (/v1/verify), compared with ours.
class MorVerifyResult {
  final bool registered;
  final String message;
  final String? documentType;
  final String? documentNumber;
  final String? documentDate;
  final double? total;
  final double? tax;
  final List<({String field, String ours, String mor})> differences;

  const MorVerifyResult({
    required this.registered,
    this.message = '',
    this.documentType,
    this.documentNumber,
    this.documentDate,
    this.total,
    this.tax,
    this.differences = const [],
  });

  factory MorVerifyResult.fromJson(Map<String, dynamic> j) => MorVerifyResult(
        registered: j['registered'] == true,
        message: j['message']?.toString() ?? '',
        documentType: _s(j['document_type']),
        documentNumber: _s(j['document_number']),
        documentDate: _s(j['document_date']),
        total: j['total'] == null ? null : _d(j['total']),
        tax: j['tax'] == null ? null : _d(j['tax']),
        differences: [
          for (final d in (j['differences'] is List ? j['differences'] as List : const []).whereType<Map<String, dynamic>>())
            (field: d['field']?.toString() ?? '', ours: d['ours']?.toString() ?? '', mor: d['mor']?.toString() ?? ''),
        ],
      );

  bool get matches => registered && differences.isEmpty;
}
