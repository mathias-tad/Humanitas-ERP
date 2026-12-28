double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
int _int(dynamic v) => v == null ? 0 : (v is int ? v : int.tryParse(v.toString()) ?? 0);
String _str(dynamic v) => v?.toString() ?? '';
String? _strN(dynamic v) => v?.toString();

class BomLine {
  final String id;
  final String productId;
  final String productName;
  final String? sku;
  final double quantity;
  final String? unitLabel;
  final String? workCenterId;
  final String? workCenterName;
  final int sequence;
  /// component | byproduct
  final String lineType;
  /// Expected scrap, as a percentage of the quantity.
  final double scrapRate;

  bool get isByproduct => lineType == 'byproduct';

  const BomLine({
    required this.id,
    required this.productId,
    required this.productName,
    this.sku,
    required this.quantity,
    this.unitLabel,
    this.workCenterId,
    this.workCenterName,
    this.sequence = 0,
    this.lineType = 'component',
    this.scrapRate = 0,
  });

  factory BomLine.fromJson(Map<String, dynamic> j) => BomLine(
        id: _str(j['id']),
        productId: _str(j['product_id']),
        productName: _str(j['product_name']),
        sku: _strN(j['product_sku']),
        quantity: _num(j['quantity']),
        unitLabel: _strN(j['uom_name']),
        workCenterId: _strN(j['work_center_id']),
        workCenterName: _strN(j['work_center_name']),
        sequence: _int(j['sequence']),
        lineType: _str(j['line_type']).isEmpty ? 'component' : _str(j['line_type']),
        scrapRate: _num(j['scrap_rate']),
      );

  /// The shape POST/PATCH /manufacturing/boms accepts for a line.
  Map<String, dynamic> toJson() => {
        'product_id': productId,
        'quantity': quantity,
        'line_type': lineType,
        if (scrapRate > 0) 'scrap_rate': scrapRate,
        'sequence': sequence,
      };
}

class BomOperation {
  final String id;
  final String name;
  final String workCenterId;
  final String workCenterName;
  final double duration;
  final String? description;
  final int sequence;

  const BomOperation({
    required this.id,
    required this.name,
    required this.workCenterId,
    required this.workCenterName,
    this.duration = 0,
    this.description,
    this.sequence = 0,
  });

  factory BomOperation.fromJson(Map<String, dynamic> j) => BomOperation(
        id: _str(j['id']),
        name: _str(j['name']),
        workCenterId: _str(j['work_center_id']),
        workCenterName: _str(j['work_center_name']),
        duration: _num(j['duration']),
        description: _strN(j['description']),
        sequence: _int(j['sequence']),
      );
}

class Bom {
  final String id;
  final String reference;
  final String productId;
  final String productName;
  final double quantity;
  final String? unitLabel;
  final String type;
  final bool isActive;
  final String? companyId;
  final String? branchId;
  final List<BomLine> lines;
  final List<BomOperation> operations;
  final String? createdAt;

  const Bom({
    required this.id,
    required this.reference,
    required this.productId,
    required this.productName,
    this.quantity = 1,
    this.unitLabel,
    this.type = 'normal',
    this.isActive = true,
    this.companyId,
    this.branchId,
    this.lines = const [],
    this.operations = const [],
    this.createdAt,
  });

  factory Bom.fromJson(Map<String, dynamic> j) => Bom(
        id: _str(j['id']),
        // A BoM's reference is optional: the product's name stands in, as in Odoo.
        reference: _str(j['reference']).isNotEmpty ? _str(j['reference']) : _str(j['product_name']),
        productId: _str(j['product_id']),
        productName: _str(j['product_name']),
        quantity: _num(j['quantity']),
        unitLabel: _strN(j['uom_name']),
        type: _str(j['bom_type']).isEmpty ? 'normal' : _str(j['bom_type']),
        isActive: j['active'] != false,
        companyId: _strN(j['company_id']),
        branchId: _strN(j['branch_id']),
        lines: (j['lines'] as List? ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(BomLine.fromJson)
            .toList(),
        operations: (j['operations'] as List? ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(BomOperation.fromJson)
            .toList(),
        createdAt: _strN(j['created_at']),
      );

  /// The shape POST /manufacturing/boms accepts.
  Map<String, dynamic> toJson() => {
        'product_id': productId,
        'quantity': quantity,
        'bom_type': type,
        if (lines.isNotEmpty) 'lines': [for (final l in lines) l.toJson()],
      };
}

class BomPage {
  final List<Bom> items;
  final int total;
  final int page;

  const BomPage(this.items, this.total, this.page);

  bool get hasMore => items.isNotEmpty && page * 40 < total;

  factory BomPage.fromJson(Map<String, dynamic> j) {
    final data = (j['data'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(Bom.fromJson)
        .toList();
    final meta = j['meta'] is Map ? j['meta'] as Map : const {};
    return BomPage(
      data,
      int.tryParse('${meta['total'] ?? data.length}') ?? data.length,
      int.tryParse('${meta['page'] ?? 1}') ?? 1,
    );
  }
}
