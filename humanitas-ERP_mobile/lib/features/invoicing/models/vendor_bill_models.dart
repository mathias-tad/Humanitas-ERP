/// Vendor bills (/invoicing/bills, featureslist §3 and §5) and an order's bills (Purchasing <-> Invoicing bridge).
library;

double _n(Object? v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;
DateTime? _d(Object? v) => v == null ? null : DateTime.tryParse(v.toString());
String? _s(Object? v) => v == null || v.toString().isEmpty ? null : v.toString();

const billStateLabels = <String, String>{'draft': 'Draft', 'posted': 'Posted', 'cancel': 'Cancelled'};
const billPaymentLabels = <String, String>{'not_paid': 'Not paid', 'partial': 'Partially paid', 'paid': 'Paid'};
const billTaxLabels = <String, String>{'VAT15': 'VAT 15%', 'VAT0': 'VAT 0%', 'VATEX': 'VAT exempt', 'TOT2': 'Turnover tax 2%', 'TOT10': 'Turnover tax 10%'};
const billPaymentModes = <String>['Local Bank Transfer', 'CASH', 'CHEQUE', 'CPO', 'Telebirr', 'M-Pesa', 'SWIFT', 'Wire Transfer', 'Letter of Credit'];

class BillRow {
  final String id;
  final String? name;
  final String state;
  final String paymentState;
  final String vendorName;
  final String? vendorReference;
  final DateTime? billDate;
  final DateTime? dueDate;
  final String? origin;
  final String? sourceModel;
  final String currency;
  final double exchangeRate;
  final double amountTotal;
  final double amountResidual;
  final String matchState;
  final int daysOverdue;

  const BillRow({
    required this.id,
    this.name,
    required this.state,
    required this.paymentState,
    required this.vendorName,
    this.vendorReference,
    this.billDate,
    this.dueDate,
    this.origin,
    this.sourceModel,
    this.currency = 'ETB',
    this.exchangeRate = 1,
    this.amountTotal = 0,
    this.amountResidual = 0,
    this.matchState = 'no_order',
    this.daysOverdue = 0,
  });

  String get title => name ?? 'Draft bill';

  factory BillRow.fromJson(Map<String, dynamic> j) => BillRow(
        id: j['id'].toString(),
        name: _s(j['name']),
        state: j['state']?.toString() ?? 'draft',
        paymentState: j['payment_state']?.toString() ?? 'not_paid',
        vendorName: j['vendor_name']?.toString() ?? '',
        vendorReference: _s(j['vendor_reference']),
        billDate: _d(j['bill_date']),
        dueDate: _d(j['due_date']),
        origin: _s(j['origin']),
        sourceModel: _s(j['source_model']),
        currency: j['currency']?.toString() ?? 'ETB',
        exchangeRate: j['exchange_rate'] != null ? _n(j['exchange_rate']) : 1,
        amountTotal: _n(j['amount_total']),
        amountResidual: _n(j['amount_residual']),
        matchState: j['match_state']?.toString() ?? 'no_order',
        daysOverdue: _n(j['days_overdue']).toInt(),
      );
}

class BillPage {
  final List<BillRow> rows;
  final int page;
  final int total;
  final Map<String, dynamic> counts;
  const BillPage({required this.rows, required this.page, required this.total, this.counts = const {}});

  bool get hasMore => rows.length < total;

  factory BillPage.fromJson(Map<String, dynamic> j) {
    final meta = j['meta'] is Map ? Map<String, dynamic>.from(j['meta'] as Map) : const <String, dynamic>{};
    return BillPage(
      rows: (j['data'] as List? ?? const []).whereType<Map<String, dynamic>>().map(BillRow.fromJson).toList(),
      page: _n(meta['page']).toInt(),
      total: _n(meta['total']).toInt(),
      counts: j['counts'] is Map ? Map<String, dynamic>.from(j['counts'] as Map) : const {},
    );
  }

  BillPage append(BillPage next) => BillPage(rows: [...rows, ...next.rows], page: next.page, total: next.total, counts: counts);
}

class BillLine {
  final String? displayType;
  final String name;
  final String? productName;
  final double quantity;
  final double unitPrice;
  final double discountPercent;
  final String? taxCode;
  final double preTaxValue;
  final bool fromOrder;
  const BillLine({this.displayType, required this.name, this.productName, this.quantity = 0, this.unitPrice = 0, this.discountPercent = 0, this.taxCode, this.preTaxValue = 0, this.fromOrder = false});

  factory BillLine.fromJson(Map<String, dynamic> j) => BillLine(
        displayType: _s(j['display_type']),
        name: j['name']?.toString() ?? '',
        productName: _s(j['product_name']),
        quantity: _n(j['quantity']),
        unitPrice: _n(j['unit_price']),
        discountPercent: _n(j['discount_percent']),
        taxCode: _s(j['tax_code']),
        preTaxValue: _n(j['pre_tax_value']),
        fromOrder: _s(j['source_line_id']) != null,
      );
}

class BillPayment {
  final String id;
  final String name;
  final String state;
  final DateTime? paymentDate;
  final double amount;
  final String paymentMode;
  final String? reference;
  const BillPayment({required this.id, required this.name, required this.state, this.paymentDate, required this.amount, required this.paymentMode, this.reference});

  factory BillPayment.fromJson(Map<String, dynamic> j) => BillPayment(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        state: j['state']?.toString() ?? 'posted',
        paymentDate: _d(j['payment_date']),
        amount: _n(j['amount']),
        paymentMode: j['payment_mode']?.toString() ?? '',
        reference: _s(j['reference']),
      );
}

class WithholdingRate {
  final String id;
  final String code;
  final String name;
  final double rate;
  const WithholdingRate({required this.id, required this.code, required this.name, required this.rate});

  factory WithholdingRate.fromJson(Map<String, dynamic> j) => WithholdingRate(
        id: j['id'].toString(),
        code: j['code']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        rate: _n(j['rate']),
      );
}

class BillDetail {
  final BillRow row;
  final String? vendorTin;
  final String? vendorVatNumber;
  final double amountUntaxed;
  final double amountTax;
  final double amountWithholding;
  final double amountDue;
  final double amountPaid;
  final String? matchNote;
  final String? cancelReason;
  final String? withholdingRateId;
  final WithholdingRate? withholdingRate;
  final List<BillLine> lines;
  final List<BillPayment> payments;
  const BillDetail({
    required this.row,
    this.vendorTin,
    this.vendorVatNumber,
    this.amountUntaxed = 0,
    this.amountTax = 0,
    this.amountWithholding = 0,
    this.amountDue = 0,
    this.amountPaid = 0,
    this.matchNote,
    this.cancelReason,
    this.withholdingRateId,
    this.withholdingRate,
    this.lines = const [],
    this.payments = const [],
  });

  factory BillDetail.fromJson(Map<String, dynamic> j) => BillDetail(
        row: BillRow.fromJson(j),
        vendorTin: _s(j['vendor_tin']),
        vendorVatNumber: _s(j['vendor_vat_number']),
        amountUntaxed: _n(j['amount_untaxed']),
        amountTax: _n(j['amount_tax']),
        amountWithholding: _n(j['amount_withholding']),
        amountDue: _n(j['amount_due']),
        amountPaid: _n(j['amount_paid']),
        matchNote: _s(j['match_note']),
        cancelReason: _s(j['cancel_reason']),
        withholdingRateId: _s(j['withholding_rate_id']),
        withholdingRate: j['withholding_rate'] is Map<String, dynamic> ? WithholdingRate.fromJson(j['withholding_rate'] as Map<String, dynamic>) : null,
        lines: (j['lines'] as List? ?? const []).whereType<Map<String, dynamic>>().map(BillLine.fromJson).toList(),
        payments: (j['payments'] as List? ?? const []).whereType<Map<String, dynamic>>().map(BillPayment.fromJson).toList(),
      );

  /// The buttons this bill offers for its state and the person's permissions (as on the web).
  List<String> actions(bool Function(String) can) {
    final s = row.state;
    return [
      if (s == 'draft' && can('post_vendor_bills')) 'post',
      if (s == 'posted' && row.paymentState != 'paid' && can('register_bill_payments')) 'pay',
      if (s == 'posted' && amountPaid == 0 && can('reset_vendor_bills')) 'draft',
      if (s != 'cancel' && amountPaid == 0 && can('cancel_vendor_bills')) 'cancel',
      if (s == 'cancel' && can('edit_vendor_bills')) 'set-draft',
    ];
  }
}

/// An order's bills (Purchasing <-> Invoicing bridge).
class OrderBills {
  final String billingStatus;
  final String billingLabel;
  final double amountBilled;
  final double amountToPay;
  final bool hasDraft;
  final List<BillRow> bills;
  const OrderBills({required this.billingStatus, required this.billingLabel, this.amountBilled = 0, this.amountToPay = 0, this.hasDraft = false, this.bills = const []});

  bool get canCreate => billingStatus == 'to_bill' && !hasDraft;

  factory OrderBills.fromJson(Map<String, dynamic> j) => OrderBills(
        billingStatus: j['billing_status']?.toString() ?? 'nothing',
        billingLabel: j['billing_label']?.toString() ?? '',
        amountBilled: _n(j['amount_billed']),
        amountToPay: _n(j['amount_to_pay']),
        hasDraft: j['has_draft'] == true,
        bills: (j['bills'] as List? ?? const []).whereType<Map<String, dynamic>>().map(BillRow.fromJson).toList(),
      );
}
