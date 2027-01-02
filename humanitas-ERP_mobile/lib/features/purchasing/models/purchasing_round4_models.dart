/// Purchase agreements, vendor scorecards, purchasing reports, and enhanced purchase returns (round 4).
library;

double _d(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
int _i(dynamic v) => v == null ? 0 : (v is num ? v.toInt() : int.tryParse(v.toString()) ?? 0);
String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();
DateTime? _date(dynamic v) => v == null ? null : DateTime.tryParse(v.toString())?.toLocal();

// ── Agreement labels ─────────────────────────────────────────

const agreementTypeLabels = <String, String>{
  'blanket': 'Blanket Order',
  'tender': 'Call for Tender',
};

const agreementStateLabels = <String, String>{
  'draft': 'Draft',
  'confirmed': 'Confirmed',
  'closed': 'Closed',
  'cancel': 'Cancelled',
};

// ── Purchase return labels (round 4 workflow) ────────────────

const purchaseReturnStateLabels = <String, String>{
  'draft': 'Draft',
  'approved': 'Approved',
  'received': 'Sent to vendor',
  'inspected': 'Checked by vendor',
  'done': 'Done',
  'cancel': 'Cancelled',
};

// ── Purchase agreement models ────────────────────────────────

class PurchaseAgreementRow {
  final String id;
  final String? name;
  final String agreementType;
  final String state;
  final String? vendorId;
  final String? vendorName;
  final String? buyerName;
  final DateTime? startDate;
  final DateTime? endDate;
  final double amountLimit;
  final double amountOrdered;
  final String currency;
  final int lineCount;
  final DateTime? createdAt;

  const PurchaseAgreementRow({
    required this.id,
    this.name,
    this.agreementType = 'blanket',
    this.state = 'draft',
    this.vendorId,
    this.vendorName,
    this.buyerName,
    this.startDate,
    this.endDate,
    this.amountLimit = 0,
    this.amountOrdered = 0,
    this.currency = 'ETB',
    this.lineCount = 0,
    this.createdAt,
  });

  factory PurchaseAgreementRow.fromJson(Map<String, dynamic> j) => PurchaseAgreementRow(
        id: j['id'].toString(),
        name: _s(j['name']),
        agreementType: j['agreement_type']?.toString() ?? 'blanket',
        state: j['state']?.toString() ?? 'draft',
        vendorId: _s(j['vendor_id']),
        vendorName: _s(j['vendor_name']),
        buyerName: _s(j['buyer_name']),
        startDate: _date(j['start_date']),
        endDate: _date(j['end_date']),
        amountLimit: _d(j['amount_limit']),
        amountOrdered: _d(j['amount_ordered']),
        currency: j['currency']?.toString() ?? 'ETB',
        lineCount: _i(j['line_count']),
        createdAt: _date(j['created_at']),
      );

  String get stateLabel => agreementStateLabels[state] ?? state;
  String get typeLabel => agreementTypeLabels[agreementType] ?? agreementType;
}

class AgreementLine {
  final String id;
  final String? productId;
  final String? productName;
  final String? sku;
  final String? name;
  final double quantity;
  final double orderedQty;
  final double unitPrice;
  final String? uomName;
  final String? taxCode;

  const AgreementLine({
    required this.id,
    this.productId,
    this.productName,
    this.sku,
    this.name,
    this.quantity = 0,
    this.orderedQty = 0,
    this.unitPrice = 0,
    this.uomName,
    this.taxCode,
  });

  factory AgreementLine.fromJson(Map<String, dynamic> j) => AgreementLine(
        id: j['id'].toString(),
        productId: _s(j['product_id']),
        productName: _s(j['product_name']),
        sku: _s(j['sku']),
        name: _s(j['name']),
        quantity: _d(j['quantity']),
        orderedQty: _d(j['ordered_qty']),
        unitPrice: _d(j['unit_price']),
        uomName: _s(j['uom_name']),
        taxCode: _s(j['tax_code']),
      );
}

class PurchaseAgreementDetail extends PurchaseAgreementRow {
  final String? notes;
  final String? terms;
  final String? cancelReason;
  final List<String> actions;
  final List<AgreementLine> lines;
  final String? companyId;
  final String? branchId;

  const PurchaseAgreementDetail({
    required super.id,
    super.name,
    super.agreementType,
    super.state,
    super.vendorId,
    super.vendorName,
    super.buyerName,
    super.startDate,
    super.endDate,
    super.amountLimit,
    super.amountOrdered,
    super.currency,
    super.lineCount,
    super.createdAt,
    this.notes,
    this.terms,
    this.cancelReason,
    this.actions = const [],
    this.lines = const [],
    this.companyId,
    this.branchId,
  });

  factory PurchaseAgreementDetail.fromJson(Map<String, dynamic> j) {
    final row = PurchaseAgreementRow.fromJson(j);
    return PurchaseAgreementDetail(
      id: row.id,
      name: row.name,
      agreementType: row.agreementType,
      state: row.state,
      vendorId: row.vendorId,
      vendorName: row.vendorName,
      buyerName: row.buyerName,
      startDate: row.startDate,
      endDate: row.endDate,
      amountLimit: row.amountLimit,
      amountOrdered: row.amountOrdered,
      currency: row.currency,
      lineCount: row.lineCount,
      createdAt: row.createdAt,
      notes: _s(j['notes']),
      terms: _s(j['terms']),
      cancelReason: _s(j['cancel_reason']),
      actions: ((j['actions'] as List?) ?? const []).map((e) => e.toString()).toList(),
      lines: ((j['lines'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(AgreementLine.fromJson).toList(),
      companyId: _s(j['company_id']),
      branchId: _s(j['branch_id']),
    );
  }
}

class PurchaseAgreementPage {
  final List<PurchaseAgreementRow> data;
  final int total;
  final int page;
  final int limit;

  const PurchaseAgreementPage({this.data = const [], this.total = 0, this.page = 1, this.limit = 40});

  factory PurchaseAgreementPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return PurchaseAgreementPage(
      data: ((j['data'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(PurchaseAgreementRow.fromJson).toList(),
      total: _i(meta['total']),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      limit: _i(meta['limit']) == 0 ? 40 : _i(meta['limit']),
    );
  }

  bool get hasMore => data.length < total;
  PurchaseAgreementPage append(PurchaseAgreementPage next) =>
      PurchaseAgreementPage(data: [...data, ...next.data], total: next.total, page: next.page, limit: next.limit);
}

// ── Vendor directory / scorecard models ──────────────────────

class VendorDirectoryRow {
  final String id;
  final String? vendorName;
  final String? tin;
  final int totalOrders;
  final int totalReturns;
  final double overallScore;
  final DateTime? lastOrderDate;

  const VendorDirectoryRow({
    required this.id,
    this.vendorName,
    this.tin,
    this.totalOrders = 0,
    this.totalReturns = 0,
    this.overallScore = 0,
    this.lastOrderDate,
  });

  factory VendorDirectoryRow.fromJson(Map<String, dynamic> j) => VendorDirectoryRow(
        id: j['id'].toString(),
        vendorName: _s(j['vendor_name'] ?? j['name']),
        tin: _s(j['tin']),
        totalOrders: _i(j['total_orders'] ?? j['order_count']),
        totalReturns: _i(j['total_returns'] ?? j['return_count']),
        overallScore: _d(j['overall_score']),
        lastOrderDate: _date(j['last_order_date']),
      );
}

class VendorDirectoryPage {
  final List<VendorDirectoryRow> data;
  final int total;
  final int page;
  final int limit;

  const VendorDirectoryPage({this.data = const [], this.total = 0, this.page = 1, this.limit = 40});

  factory VendorDirectoryPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return VendorDirectoryPage(
      data: ((j['data'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(VendorDirectoryRow.fromJson).toList(),
      total: _i(meta['total']),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      limit: _i(meta['limit']) == 0 ? 40 : _i(meta['limit']),
    );
  }

  bool get hasMore => data.length < total;
  VendorDirectoryPage append(VendorDirectoryPage next) =>
      VendorDirectoryPage(data: [...data, ...next.data], total: next.total, page: next.page, limit: next.limit);
}

class VendorScorecardDetail extends VendorDirectoryRow {
  final double onTimeScore;
  final double priceScore;
  final double qualityScore;
  final double responsivenessScore;
  final List<Map<String, dynamic>> orderHistory;
  final List<Map<String, dynamic>> returnHistory;
  final String? companyId;
  final String? branchId;

  const VendorScorecardDetail({
    required super.id,
    super.vendorName,
    super.tin,
    super.totalOrders,
    super.totalReturns,
    super.overallScore,
    super.lastOrderDate,
    this.onTimeScore = 0,
    this.priceScore = 0,
    this.qualityScore = 0,
    this.responsivenessScore = 0,
    this.orderHistory = const [],
    this.returnHistory = const [],
    this.companyId,
    this.branchId,
  });

  factory VendorScorecardDetail.fromJson(Map<String, dynamic> j) {
    final row = VendorDirectoryRow.fromJson(j);
    return VendorScorecardDetail(
      id: row.id,
      vendorName: row.vendorName,
      tin: row.tin,
      totalOrders: row.totalOrders,
      totalReturns: row.totalReturns,
      overallScore: row.overallScore,
      lastOrderDate: row.lastOrderDate,
      onTimeScore: _d(j['on_time_score']),
      priceScore: _d(j['price_score']),
      qualityScore: _d(j['quality_score']),
      responsivenessScore: _d(j['responsiveness_score']),
      orderHistory: ((j['order_history'] as List?) ?? const []).whereType<Map<String, dynamic>>().toList(),
      returnHistory: ((j['return_history'] as List?) ?? const []).whereType<Map<String, dynamic>>().toList(),
      companyId: _s(j['company_id']),
      branchId: _s(j['branch_id']),
    );
  }
}

// ── Purchase return models (round 4 workflow) ────────────────

class PurchaseReturnReason {
  final String id;
  final String name;
  final String? description;
  final bool requiresInspection;
  final bool isActive;

  const PurchaseReturnReason({
    required this.id,
    required this.name,
    this.description,
    this.requiresInspection = false,
    this.isActive = true,
  });

  factory PurchaseReturnReason.fromJson(Map<String, dynamic> j) => PurchaseReturnReason(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        description: _s(j['description']),
        requiresInspection: j['requires_inspection'] == true,
        isActive: j['is_active'] != false,
      );
}

class PurchaseReturnRowV2 {
  final String id;
  final String? name;
  final String state;
  final String? vendorId;
  final String? vendorName;
  final String? orderId;
  final String? orderName;
  final String? reasonId;
  final String? reasonName;
  final String? reasonNotes;
  final int lineCount;
  final double amountTotal;
  final String? creditNoteId;
  final String? creditNoteName;
  final DateTime? createdAt;

  const PurchaseReturnRowV2({
    required this.id,
    this.name,
    this.state = 'draft',
    this.vendorId,
    this.vendorName,
    this.orderId,
    this.orderName,
    this.reasonId,
    this.reasonName,
    this.reasonNotes,
    this.lineCount = 0,
    this.amountTotal = 0,
    this.creditNoteId,
    this.creditNoteName,
    this.createdAt,
  });

  factory PurchaseReturnRowV2.fromJson(Map<String, dynamic> j) => PurchaseReturnRowV2(
        id: j['id'].toString(),
        name: _s(j['name']),
        state: j['state']?.toString() ?? 'draft',
        vendorId: _s(j['vendor_id']),
        vendorName: _s(j['vendor_name']),
        orderId: _s(j['order_id']),
        orderName: _s(j['order_name']),
        reasonId: _s(j['reason_id']),
        reasonName: _s(j['reason_name']),
        reasonNotes: _s(j['reason_notes']),
        lineCount: _i(j['line_count']),
        amountTotal: _d(j['amount_total']),
        creditNoteId: _s(j['credit_note_id']),
        creditNoteName: _s(j['credit_note_name']),
        createdAt: _date(j['created_at']),
      );

  String get stateLabel => purchaseReturnStateLabels[state] ?? state;
}

class PurchaseReturnLine {
  final String id;
  final String? productId;
  final String? productName;
  final String? sku;
  final String? name;
  final double quantity;
  final double unitPrice;
  final String? uomName;
  final String? taxCode;
  final double receivedQty;
  final double restockQty;
  final double scrapQty;

  const PurchaseReturnLine({
    required this.id,
    this.productId,
    this.productName,
    this.sku,
    this.name,
    this.quantity = 0,
    this.unitPrice = 0,
    this.uomName,
    this.taxCode,
    this.receivedQty = 0,
    this.restockQty = 0,
    this.scrapQty = 0,
  });

  factory PurchaseReturnLine.fromJson(Map<String, dynamic> j) => PurchaseReturnLine(
        id: j['id'].toString(),
        productId: _s(j['product_id']),
        productName: _s(j['product_name']),
        sku: _s(j['sku']),
        name: _s(j['name']),
        quantity: _d(j['quantity']),
        unitPrice: _d(j['unit_price']),
        uomName: _s(j['uom_name']),
        taxCode: _s(j['tax_code']),
        receivedQty: _d(j['received_qty']),
        restockQty: _d(j['restock_qty']),
        scrapQty: _d(j['scrap_qty']),
      );
}

class PurchaseReturnDetailV2 extends PurchaseReturnRowV2 {
  final String? inspectionNotes;
  final List<String> actions;
  final List<PurchaseReturnLine> lines;
  final String? companyId;
  final String? branchId;

  const PurchaseReturnDetailV2({
    required super.id,
    super.name,
    super.state,
    super.vendorId,
    super.vendorName,
    super.orderId,
    super.orderName,
    super.reasonId,
    super.reasonName,
    super.reasonNotes,
    super.lineCount,
    super.amountTotal,
    super.creditNoteId,
    super.creditNoteName,
    super.createdAt,
    this.inspectionNotes,
    this.actions = const [],
    this.lines = const [],
    this.companyId,
    this.branchId,
  });

  factory PurchaseReturnDetailV2.fromJson(Map<String, dynamic> j) {
    final row = PurchaseReturnRowV2.fromJson(j);
    return PurchaseReturnDetailV2(
      id: row.id,
      name: row.name,
      state: row.state,
      vendorId: row.vendorId,
      vendorName: row.vendorName,
      orderId: row.orderId,
      orderName: row.orderName,
      reasonId: row.reasonId,
      reasonName: row.reasonName,
      reasonNotes: row.reasonNotes,
      lineCount: row.lineCount,
      amountTotal: row.amountTotal,
      creditNoteId: row.creditNoteId,
      creditNoteName: row.creditNoteName,
      createdAt: row.createdAt,
      inspectionNotes: _s(j['inspection_notes']),
      actions: ((j['actions'] as List?) ?? const []).map((e) => e.toString()).toList(),
      lines: ((j['lines'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(PurchaseReturnLine.fromJson).toList(),
      companyId: _s(j['company_id']),
      branchId: _s(j['branch_id']),
    );
  }
}

class PurchaseReturnPageV2 {
  final List<PurchaseReturnRowV2> data;
  final int total;
  final int page;
  final int limit;

  const PurchaseReturnPageV2({this.data = const [], this.total = 0, this.page = 1, this.limit = 40});

  factory PurchaseReturnPageV2.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return PurchaseReturnPageV2(
      data: ((j['data'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(PurchaseReturnRowV2.fromJson).toList(),
      total: _i(meta['total']),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      limit: _i(meta['limit']) == 0 ? 40 : _i(meta['limit']),
    );
  }

  bool get hasMore => data.length < total;
  PurchaseReturnPageV2 append(PurchaseReturnPageV2 next) =>
      PurchaseReturnPageV2(data: [...data, ...next.data], total: next.total, page: next.page, limit: next.limit);
}

// ── Purchasing reports dashboard ─────────────────────────────

class PurchaseReportDashboard {
  final Map<String, dynamic> orders;
  final Map<String, dynamic> requisitions;
  final Map<String, dynamic> agreements;
  final Map<String, dynamic> returns;
  final List<Map<String, dynamic>> topVendors;
  final List<Map<String, dynamic>> topProducts;
  final List<Map<String, dynamic>> monthlySpend;

  const PurchaseReportDashboard({
    this.orders = const {},
    this.requisitions = const {},
    this.agreements = const {},
    this.returns = const {},
    this.topVendors = const [],
    this.topProducts = const [],
    this.monthlySpend = const [],
  });

  factory PurchaseReportDashboard.fromJson(Map<String, dynamic> j) => PurchaseReportDashboard(
        orders: (j['orders'] as Map<String, dynamic>?) ?? const {},
        requisitions: (j['requisitions'] as Map<String, dynamic>?) ?? const {},
        agreements: (j['agreements'] as Map<String, dynamic>?) ?? const {},
        returns: (j['returns'] as Map<String, dynamic>?) ?? const {},
        topVendors: ((j['top_vendors'] as List?) ?? const []).whereType<Map<String, dynamic>>().toList(),
        topProducts: ((j['top_products'] as List?) ?? const []).whereType<Map<String, dynamic>>().toList(),
        monthlySpend: ((j['monthly_spend'] as List?) ?? const []).whereType<Map<String, dynamic>>().toList(),
      );
}
