/// Requests for quotation and purchase orders (/purchasing/orders, featureslist §3).
library;

import '../../../core/printing/print_seller.dart';

double _d(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();
DateTime? _date(dynamic v) => v == null ? null : DateTime.tryParse(v.toString())?.toLocal();
double _r2(double v) => ((v + (v >= 0 ? 1e-9 : -1e-9)) * 100).roundToDouble() / 100;

const purchaseStateLabels = {
  'draft': 'Request for quotation',
  'sent': 'Request sent',
  'to_approve': 'To approve',
  'purchase': 'Purchase order',
  'done': 'Locked',
  'cancel': 'Cancelled',
};

const receiptStatusLabels = {
  'none': '',
  'nothing': 'Nothing received',
  'partial': 'Partly received',
  'full': 'Fully received',
};

/// What the vendor charges on top of the price (the same table as the server).
const purchaseTaxRates = {'VAT15': 15.0, 'VAT0': 0.0, 'VATEX': 0.0, 'TOT2': 2.0, 'TOT10': 10.0};
const purchaseTaxLabels = {'VAT15': 'VAT 15%', 'VAT0': 'VAT 0%', 'VATEX': 'VAT exempt', 'TOT2': 'TOT 2%', 'TOT10': 'TOT 10%'};

const purchaseActionLabels = {
  'send': 'Mark as sent',
  'confirm': 'Confirm order',
  'request_approval': 'Request approval',
  'approve': 'Approve',
  'lock': 'Lock',
  'unlock': 'Unlock',
  'draft': 'Set to request',
  'cancel': 'Cancel',
};

bool isRfq(String state) => state == 'draft' || state == 'sent';
bool isPurchaseConfirmed(String state) => state == 'purchase' || state == 'done';

/// A line's value before tax, its tax and its total (the server's rule).
({double preTax, double tax, double total}) purchaseLineAmounts(double quantity, double unitPrice, double discountPercent, String? taxCode) {
  final preTax = _r2(quantity * unitPrice * (1 - discountPercent / 100));
  final tax = _r2(preTax * (purchaseTaxRates[taxCode ?? 'VATEX'] ?? 0) / 100);
  return (preTax: preTax, tax: tax, total: _r2(preTax + tax));
}

/// Tax per code in the order the lines show them.
List<({String code, double amount})> purchaseTaxTotals(List<PurchaseLine> lines) {
  final map = <String, double>{};
  for (final l in lines) {
    if (!l.isProduct || (l.taxCode ?? '').isEmpty) continue;
    map[l.taxCode!] = _r2((map[l.taxCode!] ?? 0) + l.taxAmount);
  }
  return [for (final e in map.entries) (code: e.key, amount: e.value)];
}

class PurchaseRow {
  final String id;
  final String name;
  final String state;
  final String vendorId;
  final String vendorName;
  final String? vendorReference;
  final DateTime? orderDate;
  final DateTime? datePlanned;
  final DateTime? confirmedAt;
  final String? buyerName;
  final String currency;
  final double amountUntaxed;
  final double amountTax;
  final double amountTotal;
  final String? origin;
  final String receiptStatus;

  const PurchaseRow({
    required this.id,
    required this.name,
    required this.state,
    this.vendorId = '',
    this.vendorName = '',
    this.vendorReference,
    this.orderDate,
    this.datePlanned,
    this.confirmedAt,
    this.buyerName,
    this.currency = 'ETB',
    this.amountUntaxed = 0,
    this.amountTax = 0,
    this.amountTotal = 0,
    this.origin,
    this.receiptStatus = 'none',
  });

  factory PurchaseRow.fromJson(Map<String, dynamic> j) => PurchaseRow(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        state: j['state']?.toString() ?? 'draft',
        vendorId: j['vendor_id']?.toString() ?? '',
        vendorName: j['vendor_name']?.toString() ?? '',
        vendorReference: _s(j['vendor_reference']),
        orderDate: _date(j['order_date']),
        datePlanned: _date(j['date_planned']),
        confirmedAt: _date(j['confirmed_at']),
        buyerName: _s(j['buyer_name']),
        currency: j['currency']?.toString() ?? 'ETB',
        amountUntaxed: _d(j['amount_untaxed']),
        amountTax: _d(j['amount_tax']),
        amountTotal: _d(j['amount_total']),
        origin: _s(j['origin']),
        receiptStatus: j['receipt_status']?.toString() ?? 'none',
      );

  String get stateLabel => purchaseStateLabels[state] ?? state;
  String get receiptLabel => receiptStatusLabels[receiptStatus] ?? '';

  /// Confirmed, expected before today and not fully received.
  bool isLate([DateTime? now]) {
    final today = _day(now ?? DateTime.now());
    return isPurchaseConfirmed(state) && datePlanned != null && receiptStatus != 'full' && _day(datePlanned!).isBefore(today);
  }
}

DateTime _day(DateTime d) => DateTime(d.year, d.month, d.day);

class PurchasePage {
  final List<PurchaseRow> items;
  final int page;
  final int total;
  final int rfqs;
  final int toApprove;
  final int orders;
  final int toReceive;

  const PurchasePage({this.items = const [], this.page = 1, this.total = 0, this.rfqs = 0, this.toApprove = 0, this.orders = 0, this.toReceive = 0});

  factory PurchasePage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    final counts = (j['counts'] as Map?) ?? const {};
    int n(dynamic v) => v is num ? v.toInt() : int.tryParse(v?.toString() ?? '') ?? 0;
    return PurchasePage(
      items: ((j['data'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(PurchaseRow.fromJson).toList(),
      page: n(meta['page']) == 0 ? 1 : n(meta['page']),
      total: n(meta['total']),
      rfqs: n(counts['rfqs']),
      toApprove: n(counts['to_approve']),
      orders: n(counts['orders']),
      toReceive: n(counts['to_receive']),
    );
  }

  bool get hasMore => items.length < total;
  PurchasePage append(PurchasePage next) => PurchasePage(
      items: [...items, ...next.items], page: next.page, total: next.total, rfqs: rfqs, toApprove: toApprove, orders: orders, toReceive: toReceive);
}

class PurchaseLine {
  final String? id;
  final String? displayType;
  final String? productId;
  final String? productName;
  final String? productType;
  final String name;
  final String? vendorProductCode;
  final double quantity;
  final double unitPrice;
  final String priceSource;
  final double discountPercent;
  final String? taxCode;
  final double preTaxValue;
  final double taxAmount;
  final double total;
  final DateTime? datePlanned;
  final double qtyReceived;
  final String? uomName;

  const PurchaseLine({
    this.id,
    this.displayType,
    this.productId,
    this.productName,
    this.productType,
    this.name = '',
    this.vendorProductCode,
    this.quantity = 0,
    this.unitPrice = 0,
    this.priceSource = 'cost',
    this.discountPercent = 0,
    this.taxCode,
    this.preTaxValue = 0,
    this.taxAmount = 0,
    this.total = 0,
    this.datePlanned,
    this.qtyReceived = 0,
    this.uomName,
  });

  factory PurchaseLine.fromJson(Map<String, dynamic> j) => PurchaseLine(
        id: _s(j['id']),
        displayType: _s(j['display_type']),
        productId: _s(j['product_id']),
        productName: _s(j['product_name']),
        productType: _s(j['product_type']),
        name: j['name']?.toString() ?? '',
        vendorProductCode: _s(j['vendor_product_code']),
        quantity: _d(j['quantity']),
        unitPrice: _d(j['unit_price']),
        priceSource: j['price_source']?.toString() ?? 'cost',
        discountPercent: _d(j['discount_percent']),
        taxCode: _s(j['tax_code']),
        preTaxValue: _d(j['pre_tax_value']),
        taxAmount: _d(j['tax_amount']),
        total: _d(j['total']),
        datePlanned: _date(j['date_planned']),
        qtyReceived: _d(j['qty_received']),
        uomName: _s(j['uom_name']),
      );

  bool get isProduct => displayType == null;
  bool get isService => productType == 'service';
  String get receivedText {
    String f(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toString();
    return qtyReceived >= quantity ? '${f(quantity)} received' : '${f(qtyReceived)} of ${f(quantity)} received';
  }
}

class PurchaseDetail {
  final PurchaseRow row;
  final String? vendorTin;
  final String? vendorVatNumber;
  final String? vendorPhone;
  final String? vendorEmail;
  final String? warehouseName;
  final int paymentTermsDays;
  final String? notes;
  final String? terms;
  final String? cancelReason;
  final bool needsApproval;
  final List<String> actions;
  final List<PurchaseLine> lines;

  const PurchaseDetail({
    required this.row,
    this.vendorTin,
    this.vendorVatNumber,
    this.vendorPhone,
    this.vendorEmail,
    this.warehouseName,
    this.paymentTermsDays = 0,
    this.notes,
    this.terms,
    this.cancelReason,
    this.needsApproval = false,
    this.actions = const [],
    this.lines = const [],
  });

  factory PurchaseDetail.fromJson(Map<String, dynamic> j) => PurchaseDetail(
        row: PurchaseRow.fromJson(j),
        vendorTin: _s(j['vendor_tin']),
        vendorVatNumber: _s(j['vendor_vat_number']),
        vendorPhone: _s(j['vendor_phone']),
        vendorEmail: _s(j['vendor_email']),
        warehouseName: _s(j['warehouse_name']),
        paymentTermsDays: (j['payment_terms_days'] as num?)?.toInt() ?? 0,
        notes: _s(j['notes']),
        terms: _s(j['terms']),
        cancelReason: _s(j['cancel_reason']),
        needsApproval: j['needs_approval'] == true,
        actions: ((j['actions'] as List?) ?? const []).map((e) => e.toString()).toList(),
        lines: ((j['lines'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(PurchaseLine.fromJson).toList(),
      );
}

class PurchasePrintData {
  final PurchaseDetail order;
  final PrintSeller buyer;
  final String titleAmharic;
  final String titleEnglish;
  final String? vendorCity;
  final String? vendorSubcity;
  final String? vendorWoreda;

  const PurchasePrintData({
    required this.order,
    required this.buyer,
    this.titleAmharic = 'የዋጋ መጠየቂያ',
    this.titleEnglish = 'Request for Quotation',
    this.vendorCity,
    this.vendorSubcity,
    this.vendorWoreda,
  });

  factory PurchasePrintData.fromJson(Map<String, dynamic> j) {
    final t = (j['document_title'] as Map?) ?? const {};
    final a = (j['vendor_address'] as Map?) ?? const {};
    return PurchasePrintData(
      order: PurchaseDetail.fromJson(j),
      buyer: PrintSeller.fromJson((j['buyer'] as Map?)?.cast<String, dynamic>() ?? const {}),
      titleAmharic: t['am']?.toString() ?? 'የዋጋ መጠየቂያ',
      titleEnglish: t['en']?.toString() ?? 'Request for Quotation',
      vendorCity: _s(a['city']) ?? _s(j['vendor_city']),
      vendorSubcity: _s(a['subcity']) ?? _s(a['zone']),
      vendorWoreda: _s(a['woreda']),
    );
  }

  bool get isOrder => titleEnglish == 'Purchase Order';
}

/// A product line on a new request: the server prices it from the vendor price list.
class DraftPurchaseLine {
  final String productId;
  final String productName;
  final double quantity;
  const DraftPurchaseLine({required this.productId, required this.productName, this.quantity = 1});
  DraftPurchaseLine copyWith({double? quantity}) => DraftPurchaseLine(productId: productId, productName: productName, quantity: quantity ?? this.quantity);
  Map<String, dynamic> toJson() => {'product_id': productId, 'quantity': quantity};
}

class OrderReceipt {
  final String id;
  final String name;
  final String state;
  final bool isBackorder;
  const OrderReceipt({required this.id, required this.name, required this.state, this.isBackorder = false});
  factory OrderReceipt.fromJson(Map<String, dynamic> j) =>
      OrderReceipt(id: j['id'].toString(), name: j['name']?.toString() ?? '', state: j['state']?.toString() ?? '', isBackorder: j['is_backorder'] == true);
}
