/// Operations to do (Home -> To do): transfers ready to do, by step, and one transfer's lines.
/// Mirrors GET /inventory/operations and GET /inventory/transfers/:id.
String? _str(dynamic v) {
  if (v == null) return null;
  final s = v.toString();
  return s.isEmpty ? null : s;
}

double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);

int _int(dynamic v) => v == null ? 0 : (v is num ? v.toInt() : int.tryParse(v.toString()) ?? 0);

List<Map<String, dynamic>> _list(dynamic v) => v is List ? v.whereType<Map<String, dynamic>>().toList() : const [];

const stepLabels = <String, String>{
  'receive': 'Receive',
  'quality': 'Quality check',
  'store': 'Store',
  'pick': 'Pick',
  'pack': 'Pack',
  'ship': 'Ship',
};

const typeLabels = <String, String>{
  'receipt': 'Receipt',
  'delivery': 'Delivery',
  'internal': 'Internal',
  'return_in': 'Customer return',
  'return_out': 'Vendor return',
};

/// "Pick", or the transfer type when it is not part of a route.
String operationLabel(String? step, String type) => stepLabels[step] ?? typeLabels[type] ?? type;

String _qty(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);

class OperationRow {
  final String id;
  final String name;
  final String transferType;
  final String state;
  final String? step;
  final String? origin;
  final String? partnerName;
  final String? scheduledDate;
  final String? warehouseName;
  final int moveCount;
  final double quantity;
  final bool late;

  const OperationRow({
    required this.id,
    required this.name,
    required this.transferType,
    required this.state,
    this.step,
    this.origin,
    this.partnerName,
    this.scheduledDate,
    this.warehouseName,
    this.moveCount = 0,
    this.quantity = 0,
    this.late = false,
  });

  factory OperationRow.fromJson(Map<String, dynamic> j) => OperationRow(
        id: j['id'].toString(),
        name: _str(j['name']) ?? '—',
        transferType: _str(j['transfer_type']) ?? 'internal',
        state: _str(j['state']) ?? 'draft',
        step: _str(j['step']),
        origin: _str(j['origin']),
        partnerName: _str(j['partner_name']),
        scheduledDate: _str(j['scheduled_date'])?.substring(0, 10),
        warehouseName: _str(j['warehouse_name']),
        moveCount: _int(j['move_count']),
        quantity: _num(j['quantity']),
        late: j['late'] == true,
      );

  String get label => operationLabel(step, transferType);

  /// "3 lines · 12 units · from WH/OUT/00004".
  String get summary => [
        '$moveCount line${moveCount == 1 ? '' : 's'}',
        '${_qty(quantity)} units',
        if (origin != null) 'from $origin',
        if (partnerName != null) partnerName!,
      ].join(' · ');
}

class OperationsPage {
  final List<OperationRow> rows;
  final Map<String, int> counts;

  const OperationsPage({this.rows = const [], this.counts = const {}});

  factory OperationsPage.fromJson(Map<String, dynamic> j) {
    final c = j['counts'];
    return OperationsPage(
      rows: _list(j['data']).map(OperationRow.fromJson).toList(),
      counts: c is Map ? {for (final e in c.entries) e.key.toString(): _int(e.value)} : const {},
    );
  }
}

class OperationLine {
  final String id;
  final String productName;
  final String? lotName;
  final String? tracking;
  final String? fromCode;
  final String? toCode;
  final double quantity;

  const OperationLine({required this.id, required this.productName, this.lotName, this.tracking, this.fromCode, this.toCode, this.quantity = 0});

  factory OperationLine.fromJson(Map<String, dynamic> j) => OperationLine(
        id: j['id'].toString(),
        productName: _str(j['product_name']) ?? '—',
        lotName: _str(j['lot_name']),
        tracking: _str(j['tracking']),
        fromCode: _str(j['from_location_code']),
        toCode: _str(j['to_location_code']),
        quantity: _num(j['quantity']),
      );

  /// A lot- or serial-tracked line without its number cannot be done yet.
  bool get needsLot => (tracking == 'lot' || tracking == 'serial') && lotName == null;

  String get route => '${fromCode ?? 'Outside'} → ${toCode ?? 'Outside'}';
}

class ChainStep {
  final String id;
  final String name;
  final String? step;
  final String state;

  const ChainStep({required this.id, required this.name, this.step, this.state = 'draft'});

  factory ChainStep.fromJson(Map<String, dynamic> j) =>
      ChainStep(id: j['id'].toString(), name: _str(j['name']) ?? '—', step: _str(j['step']), state: _str(j['state']) ?? 'draft');
}

class OperationDetail {
  final String id;
  final String name;
  final String transferType;
  final String state;
  final String? step;
  final String? previousTransferId;
  final List<OperationLine> lines;
  final List<ChainStep> chain;

  const OperationDetail({
    required this.id,
    required this.name,
    required this.transferType,
    required this.state,
    this.step,
    this.previousTransferId,
    this.lines = const [],
    this.chain = const [],
  });

  factory OperationDetail.fromJson(Map<String, dynamic> j) => OperationDetail(
        id: j['id'].toString(),
        name: _str(j['name']) ?? '—',
        transferType: _str(j['transfer_type']) ?? 'internal',
        state: _str(j['state']) ?? 'draft',
        step: _str(j['step']),
        previousTransferId: _str(j['previous_transfer_id']),
        lines: _list(j['moves']).map(OperationLine.fromJson).toList(),
        chain: _list(j['chain']).map(ChainStep.fromJson).toList(),
      );

  String get label => operationLabel(step, transferType);
  bool get finished => state == 'done' || state == 'cancelled';
  bool get waiting => state == 'waiting' && previousTransferId != null;
  bool get needsLots => lines.any((l) => l.needsLot);

  /// Receipts and customer returns bring their lots with them; everything else picks from stock.
  bool get outbound => transferType != 'receipt' && transferType != 'return_in';
}

/// The message after Mark done (or after a delivery was split into a Pick first).
String doneMessage(Map<String, dynamic> result) {
  final planned = result['planned'];
  if (planned is Map) return '${stepLabels[planned['step']] ?? 'Step'} ${planned['name']} created; this delivery waits for it';
  final next = result['next'];
  if (next is Map) return 'Done. Next: ${stepLabels[next['step']] ?? 'step'} ${next['name']} is ready';
  return 'Done: the stock has moved';
}
