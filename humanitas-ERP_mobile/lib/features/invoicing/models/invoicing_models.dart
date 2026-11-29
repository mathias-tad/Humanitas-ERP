/// Customer invoices, credit notes, and payments (/invoicing/invoices).
library;

import '../../sales/models/sales_models.dart' show money;

double _d(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
int _i(dynamic v) => v == null ? 0 : (v is num ? v.toInt() : int.tryParse(v.toString()) ?? 0);
String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();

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
};

const morPaymentModes = <String>[
  'CASH',
  'CHEQUE',
  'CPO',
  'Local Bank Transfer',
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

  const InvoiceCounts({
    this.drafts = 0,
    this.toPay = 0,
    this.overdue = 0,
    this.receivable = 0,
    this.overdueAmount = 0,
  });

  factory InvoiceCounts.fromJson(Map<String, dynamic> j) => InvoiceCounts(
        drafts: _i(j['drafts']),
        toPay: _i(j['to_pay']),
        overdue: _i(j['overdue']),
        receivable: _d(j['receivable']),
        overdueAmount: _d(j['overdue_amount']),
      );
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
  final String productName;
  final String name;
  final double quantity;
  final double unitPrice;
  final double discountPercent;
  final String? taxCode;
  final double taxAmount;
  final double total;
  final String? uomName;

  const InvoiceLine({
    this.id,
    this.displayType,
    this.productName = '',
    this.name = '',
    this.quantity = 0,
    this.unitPrice = 0,
    this.discountPercent = 0,
    this.taxCode,
    this.taxAmount = 0,
    this.total = 0,
    this.uomName,
  });

  factory InvoiceLine.fromJson(Map<String, dynamic> j) => InvoiceLine(
        id: _s(j['id']),
        displayType: _s(j['display_type']),
        productName: j['product_name']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        quantity: _d(j['quantity']),
        unitPrice: _d(j['unit_price']),
        discountPercent: _d(j['discount_percent']),
        taxCode: _s(j['tax_code']),
        taxAmount: _d(j['tax_amount']),
        total: _d(j['total']),
        uomName: _s(j['uom_name']),
      );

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
  final double remainingAmount;
  final String? coverage;
  final String? rrn;

  const InvoicePayment({
    required this.id,
    this.name = '',
    this.state = '',
    this.paymentDate,
    this.amount = 0,
    this.paymentMode = 'CASH',
    this.transactionNumber,
    this.remainingAmount = 0,
    this.coverage,
    this.rrn,
  });

  factory InvoicePayment.fromJson(Map<String, dynamic> j) => InvoicePayment(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        state: j['state']?.toString() ?? '',
        paymentDate: DateTime.tryParse(j['payment_date']?.toString() ?? ''),
        amount: _d(j['amount']),
        paymentMode: j['payment_mode']?.toString() ?? 'CASH',
        transactionNumber: _s(j['transaction_number']),
        remainingAmount: _d(j['remaining_amount']),
        coverage: _s(j['coverage']),
        rrn: _s(j['rrn']),
      );
}

class InvoiceCreditNote {
  final String id;
  final String? name;
  final String state;
  final double amountTotal;
  final String? reason;

  const InvoiceCreditNote({
    required this.id,
    this.name,
    this.state = 'draft',
    this.amountTotal = 0,
    this.reason,
  });

  factory InvoiceCreditNote.fromJson(Map<String, dynamic> j) => InvoiceCreditNote(
        id: j['id'].toString(),
        name: _s(j['name']),
        state: j['state']?.toString() ?? 'draft',
        amountTotal: _d(j['amount_total']),
        reason: _s(j['reason']),
      );

  String get displayName => name ?? 'Draft credit note';
}

class InvoiceDetail {
  final InvoiceRow row;
  final String stateLabel;
  final String documentLabel;
  final String paymentStateLabel;
  final String? paymentTerm;
  final int daysOverdue;
  final List<InvoiceLine> lines;
  final List<InvoicePayment> payments;
  final List<InvoiceCreditNote> creditNotes;
  final double amountVatWithheld;
  final double amountIncomeWithholding;
  final double amountDue;
  final double amountPaid;
  final String? irn;
  final String? eimsStatus;
  final String? eimsErrorMessage;

  const InvoiceDetail({
    required this.row,
    this.stateLabel = 'Draft',
    this.documentLabel = 'Invoice',
    this.paymentStateLabel = 'Not paid',
    this.paymentTerm,
    this.daysOverdue = 0,
    this.lines = const [],
    this.payments = const [],
    this.creditNotes = const [],
    this.amountVatWithheld = 0,
    this.amountIncomeWithholding = 0,
    this.amountDue = 0,
    this.amountPaid = 0,
    this.irn,
    this.eimsStatus,
    this.eimsErrorMessage,
  });

  factory InvoiceDetail.fromJson(Map<String, dynamic> j) {
    final row = InvoiceRow.fromJson(j);
    return InvoiceDetail(
      row: row,
      stateLabel: _s(j['state_label']) ?? row.stateLabel,
      documentLabel: _s(j['document_label']) ?? row.documentLabel,
      paymentStateLabel: _s(j['payment_state_label']) ?? row.paymentStateLabel,
      paymentTerm: _s(j['payment_term']),
      daysOverdue: _i(j['days_overdue']),
      lines: j['lines'] is List ? (j['lines'] as List).whereType<Map<String, dynamic>>().map(InvoiceLine.fromJson).toList() : const [],
      payments: j['payments'] is List ? (j['payments'] as List).whereType<Map<String, dynamic>>().map(InvoicePayment.fromJson).toList() : const [],
      creditNotes: j['credit_notes'] is List ? (j['credit_notes'] as List).whereType<Map<String, dynamic>>().map(InvoiceCreditNote.fromJson).toList() : const [],
      amountVatWithheld: _d(j['amount_vat_withheld']),
      amountIncomeWithholding: _d(j['amount_income_withholding']),
      amountDue: j['amount_due'] != null ? _d(j['amount_due']) : row.amountResidual,
      amountPaid: _d(j['amount_paid']),
      irn: _s(j['irn']) ?? row.irn,
      eimsStatus: _s(j['eims_status']) ?? row.eimsStatus,
      eimsErrorMessage: _s(j['eims_error_message']),
    );
  }

  bool get canPost => row.state == 'draft';
  bool get canRegisterPayment => row.state == 'posted' && row.amountResidual > 0;
  bool get hasIrn => irn != null && irn!.isNotEmpty;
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
