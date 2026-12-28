double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
int _int(dynamic v) => v == null ? 0 : (v is int ? v : int.tryParse(v.toString()) ?? 0);
String _str(dynamic v) => v?.toString() ?? '';
String? _strN(dynamic v) => v?.toString();

const woStates = <String, String>{
  'pending': 'Pending',
  'ready': 'Ready',
  'in_progress': 'In Progress',
  'done': 'Done',
  'cancelled': 'Cancelled',
};

class WorkOrder {
  final String id;
  final String name;
  final String manufacturingOrderId;
  final String? moReference;
  final String workCenterId;
  final String workCenterName;
  final String state;
  final double duration;
  final double actualDuration;
  final int sequence;
  final String? assignedTo;
  final String? assignedToName;
  final String? scheduledStart;
  final String? scheduledEnd;
  final String? actualStart;
  final String? actualEnd;
  final String? notes;
  final String? companyId;
  final String? branchId;
  final String? createdAt;

  const WorkOrder({
    required this.id,
    required this.name,
    required this.manufacturingOrderId,
    this.moReference,
    required this.workCenterId,
    required this.workCenterName,
    this.state = 'pending',
    this.duration = 0,
    this.actualDuration = 0,
    this.sequence = 0,
    this.assignedTo,
    this.assignedToName,
    this.scheduledStart,
    this.scheduledEnd,
    this.actualStart,
    this.actualEnd,
    this.notes,
    this.companyId,
    this.branchId,
    this.createdAt,
  });

  String get stateLabel => woStates[state] ?? state;

  factory WorkOrder.fromJson(Map<String, dynamic> j) => WorkOrder(
        id: _str(j['id']),
        name: _str(j['name']),
        manufacturingOrderId: _str(j['manufacturing_order_id']),
        moReference: _strN(j['mo_reference']),
        workCenterId: _str(j['work_center_id']),
        workCenterName: _str(j['work_center_name']),
        state: _str(j['state']).isEmpty ? 'pending' : _str(j['state']),
        duration: _num(j['duration']),
        actualDuration: _num(j['actual_duration']),
        sequence: _int(j['sequence']),
        assignedTo: _strN(j['assigned_to']),
        assignedToName: _strN(j['assigned_to_name']),
        scheduledStart: _strN(j['scheduled_start']),
        scheduledEnd: _strN(j['scheduled_end']),
        actualStart: _strN(j['actual_start']),
        actualEnd: _strN(j['actual_end']),
        notes: _strN(j['notes']),
        companyId: _strN(j['company_id']),
        branchId: _strN(j['branch_id']),
        createdAt: _strN(j['created_at']),
      );
}

class WorkOrderPage {
  final List<WorkOrder> items;
  final int total;
  final int page;

  const WorkOrderPage(this.items, this.total, this.page);

  bool get hasMore => items.isNotEmpty && page * 40 < total;

  factory WorkOrderPage.fromJson(Map<String, dynamic> j) {
    final data = (j['data'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(WorkOrder.fromJson)
        .toList();
    final meta = j['meta'] is Map ? j['meta'] as Map : const {};
    return WorkOrderPage(
      data,
      int.tryParse('${meta['total'] ?? data.length}') ?? data.length,
      int.tryParse('${meta['page'] ?? 1}') ?? 1,
    );
  }
}
