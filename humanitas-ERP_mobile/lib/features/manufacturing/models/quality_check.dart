double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
String _str(dynamic v) => v?.toString() ?? '';
String? _strN(dynamic v) => v?.toString();

const qualityCheckStates = <String, String>{
  'none': 'No check',
  'pass': 'Pass',
  'fail': 'Fail',
  'warning': 'Warning',
};

const qualityCheckTypes = <String, String>{
  'pass_fail': 'Pass / Fail',
  'measure': 'Measure',
  'text': 'Text / Instructions',
  'picture': 'Take a Picture',
};

class QualityControlPoint {
  final String id;
  final String name;
  final String type;
  final String? productId;
  final String? productName;
  final String? workCenterId;
  final String? workCenterName;
  final String? instructions;
  final double? minValue;
  final double? maxValue;
  final String? companyId;
  final String? branchId;
  final bool isActive;

  const QualityControlPoint({
    required this.id,
    required this.name,
    this.type = 'pass_fail',
    this.productId,
    this.productName,
    this.workCenterId,
    this.workCenterName,
    this.instructions,
    this.minValue,
    this.maxValue,
    this.companyId,
    this.branchId,
    this.isActive = true,
  });

  String get typeLabel => qualityCheckTypes[type] ?? type;

  factory QualityControlPoint.fromJson(Map<String, dynamic> j) => QualityControlPoint(
        id: _str(j['id']),
        name: _str(j['name']),
        type: _str(j['type']).isEmpty ? 'pass_fail' : _str(j['type']),
        productId: _strN(j['product_id']),
        productName: _strN(j['product_name']),
        workCenterId: _strN(j['work_center_id']),
        workCenterName: _strN(j['work_center_name']),
        instructions: _strN(j['instructions']),
        minValue: j['min_value'] != null ? _num(j['min_value']) : null,
        maxValue: j['max_value'] != null ? _num(j['max_value']) : null,
        companyId: _strN(j['company_id']),
        branchId: _strN(j['branch_id']),
        isActive: j['is_active'] != false,
      );
}

class QualityCheck {
  final String id;
  final String? controlPointId;
  final String controlPointName;
  final String? manufacturingOrderId;
  final String? moReference;
  final String? workOrderId;
  final String? workOrderName;
  final String type;
  final String result;
  final double? measuredValue;
  final String? notes;
  final String? checkedBy;
  final String? checkedByName;
  final String? checkedAt;
  final String? productId;
  final String? productName;
  final String? companyId;
  final String? branchId;
  final String? createdAt;

  const QualityCheck({
    required this.id,
    this.controlPointId,
    required this.controlPointName,
    this.manufacturingOrderId,
    this.moReference,
    this.workOrderId,
    this.workOrderName,
    this.type = 'pass_fail',
    this.result = 'none',
    this.measuredValue,
    this.notes,
    this.checkedBy,
    this.checkedByName,
    this.checkedAt,
    this.productId,
    this.productName,
    this.companyId,
    this.branchId,
    this.createdAt,
  });

  String get resultLabel => qualityCheckStates[result] ?? result;
  String get typeLabel => qualityCheckTypes[type] ?? type;

  factory QualityCheck.fromJson(Map<String, dynamic> j) => QualityCheck(
        id: _str(j['id']),
        controlPointId: _strN(j['control_point_id']),
        controlPointName: _str(j['control_point_name']),
        manufacturingOrderId: _strN(j['manufacturing_order_id']),
        moReference: _strN(j['mo_reference']),
        workOrderId: _strN(j['work_order_id']),
        workOrderName: _strN(j['work_order_name']),
        type: _str(j['type']).isEmpty ? 'pass_fail' : _str(j['type']),
        result: _str(j['result']).isEmpty ? 'none' : _str(j['result']),
        measuredValue: j['measured_value'] != null ? _num(j['measured_value']) : null,
        notes: _strN(j['notes']),
        checkedBy: _strN(j['checked_by']),
        checkedByName: _strN(j['checked_by_name']),
        checkedAt: _strN(j['checked_at']),
        productId: _strN(j['product_id']),
        productName: _strN(j['product_name']),
        companyId: _strN(j['company_id']),
        branchId: _strN(j['branch_id']),
        createdAt: _strN(j['created_at']),
      );
}

class QualityCheckPage {
  final List<QualityCheck> items;
  final int total;
  final int page;

  const QualityCheckPage(this.items, this.total, this.page);

  bool get hasMore => items.isNotEmpty && page * 40 < total;

  factory QualityCheckPage.fromJson(Map<String, dynamic> j) {
    final data = (j['data'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(QualityCheck.fromJson)
        .toList();
    final meta = j['meta'] is Map ? j['meta'] as Map : const {};
    return QualityCheckPage(
      data,
      int.tryParse('${meta['total'] ?? data.length}') ?? data.length,
      int.tryParse('${meta['page'] ?? 1}') ?? 1,
    );
  }
}
