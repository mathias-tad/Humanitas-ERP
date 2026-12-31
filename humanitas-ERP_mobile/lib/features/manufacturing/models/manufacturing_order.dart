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
        sku: _strN(j['product_sku']),
        plannedQty: _num(j['quantity_planned']),
        consumedQty: _num(j['quantity_consumed']),
        unitLabel: _strN(j['uom_name']),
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
  final bool isByproduct;
  final String? createdAt;

  const ProduceLine({
    required this.id,
    required this.productId,
    required this.productName,
    required this.plannedQty,
    this.producedQty = 0,
    this.unitLabel,
    this.lotId,
    this.lotName,
    this.isByproduct = false,
    this.createdAt,
  });

  factory ProduceLine.fromJson(Map<String, dynamic> j) => ProduceLine(
        id: _str(j['id']),
        productId: _str(j['product_id']),
        productName: _str(j['product_name']),
        // A produce line is one recorded production: its quantity is what was produced.
        plannedQty: _num(j['quantity']),
        producedQty: _num(j['quantity']),
        unitLabel: _strN(j['uom_name']),
        lotId: _strN(j['lot_id']),
        lotName: _strN(j['lot_name']),
        isByproduct: j['is_byproduct'] == true,
        createdAt: _strN(j['created_at']),
      );
}

/// MO lifecycle states, as the server names them.
const moStates = <String, String>{
  'draft': 'Draft',
  'confirmed': 'Confirmed',
  'progress': 'In Progress',
  'done': 'Done',
  'cancelled': 'Cancelled',
};

/// MO priorities, as the server names them.
const moPriorities = <String, String>{
  'low': 'Low',
  'normal': 'Normal',
  'high': 'High',
  'urgent': 'Urgent',
};

/// Stars shown for a priority (Odoo shows a star for urgent work).
int priorityStars(String priority) => switch (priority) {
      'high' => 1,
      'urgent' => 2,
      _ => 0,
    };

class ManufacturingOrder {
  final String id;
  final String reference;
  final String productId;
  final String productName;
  final String? bomId;
  final String? bomReference;
  /// Components / finished-products locations (null: the default applies).
  final String? locationSrcId;
  final String? locationSrcName;
  final String? locationDestId;
  final String? locationDestName;
  final double quantity;
  final double producedQty;
  final String? unitLabel;
  final String state;
  /// low | normal | high | urgent
  final String priorityKey;
  final String? origin;
  final String? scheduledStart;
  final String? scheduledEnd;
  final String? actualStart;
  final String? actualEnd;
  final String? assignedTo;
  final String? assignedToName;
  final String? companyId;
  final String? branchId;
  final String? notes;
  /// Excise tax amount on the order (null when excise does not apply).
  final double? exciseAmount;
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
    this.locationSrcId,
    this.locationSrcName,
    this.locationDestId,
    this.locationDestName,
    this.quantity = 1,
    this.producedQty = 0,
    this.unitLabel,
    this.state = 'draft',
    this.priorityKey = 'normal',
    this.origin,
    this.scheduledStart,
    this.scheduledEnd,
    this.actualStart,
    this.actualEnd,
    this.assignedTo,
    this.assignedToName,
    this.companyId,
    this.branchId,
    this.notes,
    this.exciseAmount,
    this.consumeLines = const [],
    this.produceLines = const [],
    this.workOrderCount = 0,
    this.createdAt,
  });

  String get stateLabel => moStates[state] ?? state;
  int get priority => priorityStars(priorityKey);
  String get priorityLabel => moPriorities[priorityKey] ?? priorityKey;
  double get remainingQty => (quantity - producedQty) < 0 ? 0 : quantity - producedQty;
  double get progress => quantity > 0 ? (producedQty / quantity).clamp(0, 1) : 0;

  factory ManufacturingOrder.fromJson(Map<String, dynamic> j) => ManufacturingOrder(
        id: _str(j['id']),
        reference: _str(j['name']),
        productId: _str(j['product_id']),
        productName: _str(j['product_name']),
        bomId: _strN(j['bom_id']),
        bomReference: _strN(j['bom_reference']),
        locationSrcId: _strN(j['location_src_id']),
        locationSrcName: _strN(j['location_src_name']),
        locationDestId: _strN(j['location_dest_id']),
        locationDestName: _strN(j['location_dest_name']),
        quantity: _num(j['quantity']),
        producedQty: _num(j['quantity_produced']),
        unitLabel: _strN(j['uom_name']),
        state: _str(j['state']).isEmpty ? 'draft' : _str(j['state']),
        priorityKey: _str(j['priority']).isEmpty ? 'normal' : _str(j['priority']),
        origin: _strN(j['origin']),
        scheduledStart: _strN(j['date_planned']),
        scheduledEnd: _strN(j['date_deadline']),
        actualStart: _strN(j['date_start']),
        actualEnd: _strN(j['date_finished']),
        assignedTo: _strN(j['assigned_to']),
        assignedToName: _strN(j['assigned_to_name']),
        companyId: _strN(j['company_id']),
        branchId: _strN(j['branch_id']),
        notes: _strN(j['notes']),
        exciseAmount: j['excise_amount'] != null ? _num(j['excise_amount']) : null,
        consumeLines: (j['consume_lines'] as List? ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(ConsumeLine.fromJson)
            .toList(),
        produceLines: (j['produce_lines'] as List? ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(ProduceLine.fromJson)
            .toList(),
        workOrderCount: j['work_orders'] is List ? (j['work_orders'] as List).length : _int(j['work_order_count']),
        createdAt: _strN(j['created_at']),
      );

  Map<String, dynamic> toJson() => {
        'product_id': productId,
        if (bomId != null) 'bom_id': bomId,
        'quantity': quantity,
        'priority': priorityKey,
        if (origin != null) 'origin': origin,
        if (scheduledStart != null) 'date_planned': scheduledStart,
        if (scheduledEnd != null) 'date_deadline': scheduledEnd,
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
