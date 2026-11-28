/// The Inventory overview on mobile (featureslist §2); mirrors GET /inventory/overview.
int _int(dynamic v) => v == null ? 0 : (v is num ? v.toInt() : int.tryParse(v.toString()) ?? 0);

double? _numOrNull(dynamic v) => v == null ? null : (v is num ? v.toDouble() : double.tryParse(v.toString()));

const operationLabels = <String, String>{
  'receipt': 'Receipts',
  'delivery': 'Deliveries',
  'internal': 'Internal',
  'return_in': 'Returns in',
  'return_out': 'Returns out',
};

class OperationCount {
  final String type;
  final int toProcess;
  final int late;
  final int waiting;
  final int doneToday;

  const OperationCount({required this.type, this.toProcess = 0, this.late = 0, this.waiting = 0, this.doneToday = 0});

  factory OperationCount.fromJson(Map<String, dynamic> j) => OperationCount(
        type: j['transfer_type'].toString(),
        toProcess: _int(j['to_process']),
        late: _int(j['late']),
        waiting: _int(j['waiting']),
        doneToday: _int(j['done_today']),
      );

  String get label => operationLabels[type] ?? type;

  /// "2 late · 1 waiting · 5 done today", only what is not zero.
  String get details => [
        if (late > 0) '$late late',
        if (waiting > 0) '$waiting waiting',
        if (doneToday > 0) '$doneToday done today',
      ].join(' · ');
}

class InventoryOverview {
  final List<OperationCount> operations;
  final int products;
  final double? stockValue;
  final int belowMin;
  final int expiring;
  final int expired;
  final int onHold;
  final int counting;
  final int toApprove;
  final int scrapCount;
  final double? scrapValue;
  final bool alerts;

  const InventoryOverview({
    this.operations = const [],
    this.products = 0,
    this.stockValue,
    this.belowMin = 0,
    this.expiring = 0,
    this.expired = 0,
    this.onHold = 0,
    this.counting = 0,
    this.toApprove = 0,
    this.scrapCount = 0,
    this.scrapValue,
    this.alerts = true,
  });

  factory InventoryOverview.fromJson(Map<String, dynamic> j) {
    Map<String, dynamic> m(String k) => j[k] is Map<String, dynamic> ? j[k] as Map<String, dynamic> : const <String, dynamic>{};
    final ops = j['operations'];
    return InventoryOverview(
      operations: ops is List ? ops.whereType<Map<String, dynamic>>().map(OperationCount.fromJson).toList() : const [],
      products: _int(m('stock')['products']),
      stockValue: _numOrNull(m('stock')['value']),
      belowMin: _int(m('reorder')['below_min']),
      expiring: _int(m('lots')['expiring']),
      expired: _int(m('lots')['expired']),
      onHold: _int(m('lots')['quarantined']) + _int(m('lots')['recalled']),
      counting: _int(m('stocktakes')['counting']),
      toApprove: _int(m('stocktakes')['review']),
      scrapCount: _int(m('scrap')['count']),
      scrapValue: _numOrNull(m('scrap')['value']),
      alerts: j['alerts'] != false,
    );
  }

  int get totalToProcess => operations.fold(0, (s, o) => s + o.toProcess);
  int get totalLate => operations.fold(0, (s, o) => s + o.late);
}
