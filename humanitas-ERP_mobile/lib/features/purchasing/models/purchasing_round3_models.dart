/// Landed costs, purchase requisitions and purchase returns (featureslist §3).
library;

double _d(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();
DateTime? _date(dynamic v) => v == null ? null : DateTime.tryParse(v.toString())?.toLocal();

// ── Landed cost state and allocation method labels ─────────────

const landedCostStateLabels = <String, String>{
  'draft': 'Draft',
  'posted': 'Posted',
  'cancelled': 'Cancelled',
};

const allocationMethodLabels = <String, String>{
  'by_value': 'By value',
  'by_quantity': 'By quantity',
  'equal': 'Equal',
  'by_weight': 'By weight',
  'by_volume': 'By volume',
};

// ── Requisition labels ─────────────────────────────────────────

const requisitionStateLabels = <String, String>{
  'draft': 'Draft',
  'to_approve': 'To Approve',
  'approved': 'Approved',
  'rejected': 'Rejected',
  'done': 'Done',
  'cancelled': 'Cancelled',
};

const priorityLabels = <String, String>{
  'low': 'Low',
  'normal': 'Normal',
  'urgent': 'Urgent',
};

// ── Landed cost models ─────────────────────────────────────────

class LandedCostRow {
  final String id;
  final String? name;
  final String state;
  final DateTime? date;
  final String? allocationMethod;
  final double amountTotal;
  final DateTime? createdAt;

  const LandedCostRow({
    required this.id,
    this.name,
    this.state = 'draft',
    this.date,
    this.allocationMethod,
    this.amountTotal = 0,
    this.createdAt,
  });

  factory LandedCostRow.fromJson(Map<String, dynamic> j) => LandedCostRow(
        id: j['id'].toString(),
        name: _s(j['name']),
        state: j['state']?.toString() ?? 'draft',
        date: _date(j['date']),
        allocationMethod: _s(j['allocation_method']),
        amountTotal: _d(j['amount_total']),
        createdAt: _date(j['created_at']),
      );

  String get stateLabel => landedCostStateLabels[state] ?? state;
  String get methodLabel => allocationMethodLabels[allocationMethod ?? ''] ?? allocationMethod ?? '';
}

class LandedCostLine {
  final String id;
  final String? name;
  final String? costType;
  final double amount;

  const LandedCostLine({required this.id, this.name, this.costType, this.amount = 0});

  factory LandedCostLine.fromJson(Map<String, dynamic> j) => LandedCostLine(
        id: j['id'].toString(),
        name: _s(j['name']),
        costType: _s(j['cost_type']),
        amount: _d(j['amount']),
      );
}

class LandedCostReceipt {
  final String id;
  final String? transferId;
  final String? transferName;
  final String? transferState;

  const LandedCostReceipt({required this.id, this.transferId, this.transferName, this.transferState});

  factory LandedCostReceipt.fromJson(Map<String, dynamic> j) => LandedCostReceipt(
        id: j['id'].toString(),
        transferId: _s(j['transfer_id']),
        transferName: _s(j['transfer_name']),
        transferState: _s(j['transfer_state']),
      );
}

class LandedCostAdjustment {
  final String id;
  final String? moveId;
  final String? productId;
  final String? productName;
  final double originalValue;
  final double additionalCost;
  final double newCost;

  const LandedCostAdjustment({
    required this.id,
    this.moveId,
    this.productId,
    this.productName,
    this.originalValue = 0,
    this.additionalCost = 0,
    this.newCost = 0,
  });

  factory LandedCostAdjustment.fromJson(Map<String, dynamic> j) => LandedCostAdjustment(
        id: j['id'].toString(),
        moveId: _s(j['move_id']),
        productId: _s(j['product_id']),
        productName: _s(j['product_name']),
        originalValue: _d(j['original_value']),
        additionalCost: _d(j['additional_cost']),
        newCost: _d(j['new_cost']),
      );
}

class LandedCostDetail extends LandedCostRow {
  final String? notes;
  final List<LandedCostLine> lines;
  final List<LandedCostReceipt> receipts;
  final List<LandedCostAdjustment> adjustments;

  const LandedCostDetail({
    required super.id,
    super.name,
    super.state,
    super.date,
    super.allocationMethod,
    super.amountTotal,
    super.createdAt,
    this.notes,
    this.lines = const [],
    this.receipts = const [],
    this.adjustments = const [],
  });

  factory LandedCostDetail.fromJson(Map<String, dynamic> j) {
    final row = LandedCostRow.fromJson(j);
    return LandedCostDetail(
      id: row.id,
      name: row.name,
      state: row.state,
      date: row.date,
      allocationMethod: row.allocationMethod,
      amountTotal: row.amountTotal,
      createdAt: row.createdAt,
      notes: _s(j['notes']),
      lines: ((j['lines'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(LandedCostLine.fromJson).toList(),
      receipts: ((j['receipts'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(LandedCostReceipt.fromJson).toList(),
      adjustments: ((j['adjustments'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(LandedCostAdjustment.fromJson).toList(),
    );
  }
}

class LandedCostPage {
  final List<LandedCostRow> data;
  final int total;
  final int page;
  final int limit;

  const LandedCostPage({this.data = const [], this.total = 0, this.page = 1, this.limit = 40});

  factory LandedCostPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    int n(dynamic v) => v is num ? v.toInt() : int.tryParse(v?.toString() ?? '') ?? 0;
    return LandedCostPage(
      data: ((j['data'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(LandedCostRow.fromJson).toList(),
      total: n(meta['total']),
      page: n(meta['page']) == 0 ? 1 : n(meta['page']),
      limit: n(meta['limit']) == 0 ? 40 : n(meta['limit']),
    );
  }

  bool get hasMore => data.length < total;
  LandedCostPage append(LandedCostPage next) =>
      LandedCostPage(data: [...data, ...next.data], total: next.total, page: next.page, limit: next.limit);
}

// ── Requisition models ─────────────────────────────────────────

class RequisitionRow {
  final String id;
  final String? name;
  final String state;
  final String? stateLabel;
  final String? requesterName;
  final String? department;
  final String? priority;
  final DateTime? requiredDate;
  final double amountEstimated;
  final String currency;

  const RequisitionRow({
    required this.id,
    this.name,
    this.state = 'draft',
    this.stateLabel,
    this.requesterName,
    this.department,
    this.priority,
    this.requiredDate,
    this.amountEstimated = 0,
    this.currency = 'ETB',
  });

  factory RequisitionRow.fromJson(Map<String, dynamic> j) => RequisitionRow(
        id: j['id'].toString(),
        name: _s(j['name']),
        state: j['state']?.toString() ?? 'draft',
        stateLabel: _s(j['state_label']),
        requesterName: _s(j['requester_name']),
        department: _s(j['department']),
        priority: _s(j['priority']),
        requiredDate: _date(j['required_date']),
        amountEstimated: _d(j['amount_estimated']),
        currency: j['currency']?.toString() ?? 'ETB',
      );

  String get displayState => stateLabel ?? requisitionStateLabels[state] ?? state;
  String get priorityLabel => priorityLabels[priority ?? ''] ?? priority ?? 'Normal';
}

class RequisitionLine {
  final String? id;
  final String? productId;
  final String? productName;
  final String? name;
  final double quantity;
  final String? uomName;
  final double estimatedPrice;

  const RequisitionLine({
    this.id,
    this.productId,
    this.productName,
    this.name,
    this.quantity = 0,
    this.uomName,
    this.estimatedPrice = 0,
  });

  factory RequisitionLine.fromJson(Map<String, dynamic> j) => RequisitionLine(
        id: _s(j['id']),
        productId: _s(j['product_id']),
        productName: _s(j['product_name']),
        name: _s(j['name']),
        quantity: _d(j['quantity']),
        uomName: _s(j['uom_name']),
        estimatedPrice: _d(j['estimated_price']),
      );
}

class RequisitionDetail extends RequisitionRow {
  final String? notes;
  final List<RequisitionLine> lines;
  final String? approverName;
  final DateTime? approvedAt;
  final String? rejectionReason;

  const RequisitionDetail({
    required super.id,
    super.name,
    super.state,
    super.stateLabel,
    super.requesterName,
    super.department,
    super.priority,
    super.requiredDate,
    super.amountEstimated,
    super.currency,
    this.notes,
    this.lines = const [],
    this.approverName,
    this.approvedAt,
    this.rejectionReason,
  });

  factory RequisitionDetail.fromJson(Map<String, dynamic> j) {
    final row = RequisitionRow.fromJson(j);
    return RequisitionDetail(
      id: row.id,
      name: row.name,
      state: row.state,
      stateLabel: row.stateLabel,
      requesterName: row.requesterName,
      department: row.department,
      priority: row.priority,
      requiredDate: row.requiredDate,
      amountEstimated: row.amountEstimated,
      currency: row.currency,
      notes: _s(j['notes']),
      lines: ((j['lines'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(RequisitionLine.fromJson).toList(),
      approverName: _s(j['approver_name']),
      approvedAt: _date(j['approved_at']),
      rejectionReason: _s(j['rejection_reason']),
    );
  }
}

class RequisitionPage {
  final List<RequisitionRow> data;
  final int total;
  final int page;
  final int limit;

  const RequisitionPage({this.data = const [], this.total = 0, this.page = 1, this.limit = 40});

  factory RequisitionPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    int n(dynamic v) => v is num ? v.toInt() : int.tryParse(v?.toString() ?? '') ?? 0;
    return RequisitionPage(
      data: ((j['data'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(RequisitionRow.fromJson).toList(),
      total: n(meta['total']),
      page: n(meta['page']) == 0 ? 1 : n(meta['page']),
      limit: n(meta['limit']) == 0 ? 40 : n(meta['limit']),
    );
  }

  bool get hasMore => data.length < total;
  RequisitionPage append(RequisitionPage next) =>
      RequisitionPage(data: [...data, ...next.data], total: next.total, page: next.page, limit: next.limit);
}

// ── Purchase return (reuses inventory transfer models) ─────────

class PurchaseReturnRow {
  final String id;
  final String name;
  final String state;
  final String? origin;
  final String? partnerName;
  final String? scheduledDate;
  final String? warehouseName;
  final int moveCount;

  const PurchaseReturnRow({
    required this.id,
    required this.name,
    this.state = 'draft',
    this.origin,
    this.partnerName,
    this.scheduledDate,
    this.warehouseName,
    this.moveCount = 0,
  });

  factory PurchaseReturnRow.fromJson(Map<String, dynamic> j) => PurchaseReturnRow(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        state: j['state']?.toString() ?? 'draft',
        origin: _s(j['origin']),
        partnerName: _s(j['partner_name']),
        scheduledDate: _s(j['scheduled_date'])?.substring(0, 10),
        warehouseName: _s(j['warehouse_name']),
        moveCount: (j['move_count'] is num ? (j['move_count'] as num).toInt() : int.tryParse(j['move_count']?.toString() ?? '') ?? 0),
      );

  String get stateLabel => const {
        'draft': 'Draft',
        'waiting': 'Waiting',
        'confirmed': 'Confirmed',
        'assigned': 'Ready',
        'done': 'Done',
        'cancel': 'Cancelled',
      }[state] ??
      state;
}

class PurchaseReturnPage {
  final List<PurchaseReturnRow> data;
  final int total;
  final int page;
  final int limit;

  const PurchaseReturnPage({this.data = const [], this.total = 0, this.page = 1, this.limit = 40});

  factory PurchaseReturnPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    int n(dynamic v) => v is num ? v.toInt() : int.tryParse(v?.toString() ?? '') ?? 0;
    return PurchaseReturnPage(
      data: ((j['data'] as List?) ?? const []).whereType<Map<String, dynamic>>().map(PurchaseReturnRow.fromJson).toList(),
      total: n(meta['total']),
      page: n(meta['page']) == 0 ? 1 : n(meta['page']),
      limit: n(meta['limit']) == 0 ? 40 : n(meta['limit']),
    );
  }

  bool get hasMore => data.length < total;
  PurchaseReturnPage append(PurchaseReturnPage next) =>
      PurchaseReturnPage(data: [...data, ...next.data], total: next.total, page: next.page, limit: next.limit);
}
