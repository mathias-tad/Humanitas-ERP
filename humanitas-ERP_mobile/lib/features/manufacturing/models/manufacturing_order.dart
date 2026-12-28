double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
int _int(dynamic v) => v == null ? 0 : (v is int ? v : int.tryParse(v.toString()) ?? 0);
String _str(dynamic v) => v?.toString() ?? '';
String? _strN(dynamic v) => v?.toString();

/// Material consumed in a manufacturing order.
class ConsumeLine {
  final String id;
  final String productId;
  final String productName;
  final String? sku;
  final double plannedQty;
  final double consumedQty;
  final String? unitLabel;
  final String? lotId;
  final String? lotName;

  const ConsumeLine({
    required this.id,
    required this.productId,
    required this.productName,
    this.sku,
    required this.plannedQty,
    this.consumedQty = 0,
    this.unitLabel,
    this.lotId,
    this.lotName,
  });

  factory ConsumeLine.fromJson(Map<String, dynamic> j) => ConsumeLine(
        id: _str(j['id']),
        productId: _str(j['product_id']),
        productName: _str(j['product_name']),
        sku: _strN(j['sku']),
        plannedQty: _num(j['planned_qty']),
        consumedQty: _num(j['consumed_qty']),
        unitLabel: _strN(j['unit_label']),
        lotId: _strN(j['lot_id']),
        lotName: _strN(j['lot_name']),
      );
}

/// Finished goods produced from a manufacturing order.
class ProduceLine {
  final String id;
  final String productId;
  final String productName;
  final double plannedQty;
  final double producedQty;
  final String? unitLabel;
  final String? lotId;
  final String? lotName;

  const ProduceLine({
    required this.id,
    required this.productId,
    required this.productName,
    required this.plannedQty,
    this.producedQty = 0,
    this.unitLabel,
    this.lotId,
    this.lotName,
  });

  factory ProduceLine.fromJson(Map<String, dynamic> j) => ProduceLine(
        id: _str(j['id']),
        productId: _str(j['product_id']),
        productName: _str(j['product_name']),
        plannedQty: _num(j['planned_qty']),
        producedQty: _num(j['produced_qty']),
        unitLabel: _strN(j['unit_label']),
        lotId: _strN(j['lot_id']),
        lotName: _strN(j['lot_name']),
      );
}

/// MO lifecycle states.
const moStates = <String, String>{
  'draft': 'Draft',
  'confirmed': 'Confirmed',
  'planned': 'Planned',
  'in_progress': 'In Progress',
  'to_close': 'To Close',
  'done': 'Done',
  'cancelled': 'Cancelled',
};

class ManufacturingOrder {
  final String id;
  final String reference;
  final String productId;
  final String productName;
  final String? bomId;
  final String? bomReference;
  final double quantity;
  final double producedQty;
  final String? unitLabel;
  final String state;
  final int priority;
  final String? scheduledStart;
  final String? scheduledEnd;
  final String? actualStart;
  final String? actualEnd;
  final String? assignedTo;
  final String? assignedToName;
  final String? companyId;
  final String? branchId;
  final String? notes;
  final List<ConsumeLine> consumeLines;
  final List<ProduceLine> produceLines;
  final int workOrderCount;
  final String? createdAt;

  const ManufacturingOrder({
    required this.id,
    required this.reference,
    required this.productId,
    required this.productName,
    this.bomId,
    this.bomReference,
    this.quantity = 1,
    this.producedQty = 0,
    this.unitLabel,
    this.state = 'draft',
    this.priority = 0,
    this.scheduledStart,
    this.scheduledEnd,
    this.actualStart,
    this.actualEnd,
    this.assignedTo,
    this.assignedToName,
    this.companyId,
    this.branchId,
    this.notes,
    this.consumeLines = const [],
    this.produceLines = const [],
    this.workOrderCount = 0,
    this.createdAt,
  });

  String get stateLabel => moStates[state] ?? state;
  double get progress => quantity > 0 ? (producedQty / quantity).clamp(0, 1) : 0;

  factory ManufacturingOrder.fromJson(Map<String, dynamic> j) => ManufacturingOrder(
        id: _str(j['id']),
        reference: _str(j['reference']),
        productId: _str(j['product_id']),
        productName: _str(j['product_name']),
        bomId: _strN(j['bom_id']),
        bomReference: _strN(j['bom_reference']),
        quantity: _num(j['quantity']),
        producedQty: _num(j['produced_qty']),
        unitLabel: _strN(j['unit_label']),
        state: _str(j['state']).isEmpty ? 'draft' : _str(j['state']),
        priority: _int(j['priority']),
        scheduledStart: _strN(j['scheduled_start']),
        scheduledEnd: _strN(j['scheduled_end']),
        actualStart: _strN(j['actual_start']),
        actualEnd: _strN(j['actual_end']),
        assignedTo: _strN(j['assigned_to']),
        assignedToName: _strN(j['assigned_to_name']),
        companyId: _strN(j['company_id']),
        branchId: _strN(j['branch_id']),
        notes: _strN(j['notes']),
        consumeLines: (j['consume_lines'] as List? ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(ConsumeLine.fromJson)
            .toList(),
        produceLines: (j['produce_lines'] as List? ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(ProduceLine.fromJson)
            .toList(),
        workOrderCount: _int(j['work_order_count']),
        createdAt: _strN(j['created_at']),
      );

  Map<String, dynamic> toJson() => {
        'product_id': productId,
        if (bomId != null) 'bom_id': bomId,
        'quantity': quantity,
        'priority': priority,
        if (scheduledStart != null) 'scheduled_start': scheduledStart,
        if (scheduledEnd != null) 'scheduled_end': scheduledEnd,
        if (notes != null) 'notes': notes,
      };
}

class ManufacturingOrderPage {
  final List<ManufacturingOrder> items;
  final int total;
  final int page;

  const ManufacturingOrderPage(this.items, this.total, this.page);

  bool get hasMore => items.isNotEmpty && page * 40 < total;

  factory ManufacturingOrderPage.fromJson(Map<String, dynamic> j) {
    final data = (j['data'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(ManufacturingOrder.fromJson)
        .toList();
    final meta = j['meta'] is Map ? j['meta'] as Map : const {};
    return ManufacturingOrderPage(
      data,
      int.tryParse('${meta['total'] ?? data.length}') ?? data.length,
      int.tryParse('${meta['page'] ?? 1}') ?? 1,
    );
  }
}
