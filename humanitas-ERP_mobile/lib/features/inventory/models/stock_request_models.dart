/// Stock requests between warehouses (Home -> Quick Actions -> Requests, featureslist §2).
/// Mirrors /inventory/stock-requests.
library;

String? _str(dynamic v) {
  if (v == null) return null;
  final s = v.toString();
  return s.isEmpty ? null : s;
}

double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);

double? _numOrNull(dynamic v) => v == null ? null : _num(v);

int _int(dynamic v) => v == null ? 0 : (v is num ? v.toInt() : int.tryParse(v.toString()) ?? 0);

/// "2026-12-20" from a date or timestamp.
String? _day(dynamic v) {
  final s = _str(v);
  return s == null ? null : (s.length >= 10 ? s.substring(0, 10) : s);
}

String _qty(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);

const requestStateLabels = <String, String>{
  'draft': 'Draft',
  'submitted': 'Waiting for approval',
  'approved': 'Approved',
  'rejected': 'Rejected',
  'cancelled': 'Cancelled',
};

const fulfilmentLabels = <String, String>{
  'to_ship': 'To ship',
  'in_transit': 'On the road',
  'received': 'Received',
  'cancelled': 'Transfer cancelled',
};

class StockRequestRow {
  final String id;
  final String name;
  final String state;
  final String? requestingWarehouse;
  final String? supplyingWarehouse;
  final String? supplyingWarehouseId;
  final String? neededBy;
  final String? reason;
  final String? requestedByName;
  final String? requestedBy;
  final int lineCount;
  final String? fulfilment;

  const StockRequestRow({
    required this.id,
    required this.name,
    this.state = 'draft',
    this.requestingWarehouse,
    this.supplyingWarehouse,
    this.supplyingWarehouseId,
    this.neededBy,
    this.reason,
    this.requestedByName,
    this.requestedBy,
    this.lineCount = 0,
    this.fulfilment,
  });

  factory StockRequestRow.fromJson(Map<String, dynamic> j) => StockRequestRow(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        state: j['state']?.toString() ?? 'draft',
        requestingWarehouse: _str(j['requesting_warehouse_name']),
        supplyingWarehouse: _str(j['supplying_warehouse_name']),
        supplyingWarehouseId: _str(j['supplying_warehouse_id']),
        neededBy: _day(j['needed_by']),
        reason: _str(j['reason']),
        requestedByName: _str(j['requested_by_name']),
        requestedBy: _str(j['requested_by']),
        lineCount: _int(j['line_count'] ?? (j['lines'] is List ? (j['lines'] as List).length : 0)),
        fulfilment: _str(j['fulfilment']),
      );

  String get stateLabel => requestStateLabels[state] ?? state;
  String? get fulfilmentLabel => fulfilment == null ? null : fulfilmentLabels[fulfilment] ?? fulfilment;

  /// "Shop ← Main" (where it is needed, from where).
  String get route => '${requestingWarehouse ?? '?'} ← ${supplyingWarehouse ?? 'any warehouse'}';
}

class StockRequestLine {
  final String productId;
  final String productName;
  final String? uom;
  final double quantity;
  final double? approvedQuantity;
  final double onHandRequesting;
  final double? onHandSupplying;
  final String? notes;

  const StockRequestLine({
    required this.productId,
    required this.productName,
    this.uom,
    this.quantity = 0,
    this.approvedQuantity,
    this.onHandRequesting = 0,
    this.onHandSupplying,
    this.notes,
  });

  factory StockRequestLine.fromJson(Map<String, dynamic> j) => StockRequestLine(
        productId: j['product_id']?.toString() ?? '',
        productName: _str(j['product_name']) ?? j['product_id']?.toString() ?? '',
        uom: _str(j['uom_name']),
        quantity: _num(j['quantity']),
        approvedQuantity: _numOrNull(j['approved_quantity']),
        onHandRequesting: _num(j['on_hand_requesting']),
        onHandSupplying: _numOrNull(j['on_hand_supplying']),
        notes: _str(j['notes']),
      );

  String get quantityText => '${_qty(quantity)}${uom != null ? ' $uom' : ''}';

  /// How much the supplying warehouse lacks of this line (0 when it has enough or none is chosen).
  double get shortAtSupplier => onHandSupplying == null ? 0 : (quantity - onHandSupplying!).clamp(0, double.infinity).toDouble();
}

class StockRequestDetail {
  final StockRequestRow row;
  final List<StockRequestLine> lines;
  final String? decisionNote;
  final String? transferName;

  const StockRequestDetail({required this.row, this.lines = const [], this.decisionNote, this.transferName});

  factory StockRequestDetail.fromJson(Map<String, dynamic> j) => StockRequestDetail(
        row: StockRequestRow.fromJson(j),
        lines: (j['lines'] is List ? (j['lines'] as List).whereType<Map<String, dynamic>>() : const <Map<String, dynamic>>[])
            .map(StockRequestLine.fromJson)
            .toList(),
        decisionNote: _str(j['decision_note']),
        transferName: _str(j['transfer_name']),
      );
}
