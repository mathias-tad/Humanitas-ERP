/// Batch and wave transfers (Home -> Quick Actions -> Batches, featureslist §2): several transfers
/// picked in one round from one pick list. Mirrors /inventory/batch-transfers.
library;

import 'operation_models.dart' show operationLabel;

String? _str(dynamic v) {
  if (v == null) return null;
  final s = v.toString();
  return s.isEmpty ? null : s;
}

double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);

int _int(dynamic v) => v == null ? 0 : (v is num ? v.toInt() : int.tryParse(v.toString()) ?? 0);

List<Map<String, dynamic>> _list(dynamic v) => v is List ? v.whereType<Map<String, dynamic>>().toList() : const [];

String _qty(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);

const batchStateLabels = <String, String>{
  'draft': 'Draft',
  'in_progress': 'In progress',
  'done': 'Done',
  'cancelled': 'Cancelled',
};

class BatchRow {
  final String id;
  final String name;
  final String kind;
  final String state;
  final String? warehouseName;
  final String? transferType;
  final String? step;
  final String? responsibleName;
  final int transferCount;
  final int doneCount;

  const BatchRow({
    required this.id,
    required this.name,
    this.kind = 'batch',
    this.state = 'draft',
    this.warehouseName,
    this.transferType,
    this.step,
    this.responsibleName,
    this.transferCount = 0,
    this.doneCount = 0,
  });

  factory BatchRow.fromJson(Map<String, dynamic> j) => BatchRow(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        kind: j['kind']?.toString() ?? 'batch',
        state: j['state']?.toString() ?? 'draft',
        warehouseName: _str(j['warehouse_name']),
        transferType: _str(j['transfer_type']),
        step: _str(j['step']),
        responsibleName: _str(j['responsible_name']),
        transferCount: _int(j['transfer_count']),
        doneCount: _int(j['done_count']),
      );

  bool get isOpen => state == 'draft' || state == 'in_progress';
  String get stateLabel => batchStateLabels[state] ?? state;
  String get progress => '$doneCount / $transferCount done';

  /// "Delivery · Main" or "Pick · Main".
  String get operation =>
      '${transferType == null ? 'Transfers' : operationLabel(step, transferType!)}${warehouseName != null ? ' · $warehouseName' : ''}';
}

class BatchPickRow {
  final String? locationCode;
  final String productName;
  final String? sku;
  final String? lotName;
  final double quantity;
  final List<String> transfers;

  const BatchPickRow({this.locationCode, required this.productName, this.sku, this.lotName, this.quantity = 0, this.transfers = const []});

  factory BatchPickRow.fromJson(Map<String, dynamic> j) => BatchPickRow(
        locationCode: _str(j['from_location_code']),
        productName: j['product_name']?.toString() ?? '',
        sku: _str(j['sku']),
        lotName: _str(j['lot_name']),
        quantity: _num(j['quantity']),
        transfers: (j['transfers'] is List ? (j['transfers'] as List) : const []).map((e) => e.toString()).toList(),
      );

  String get quantityText => _qty(quantity);
}

class BatchTransfer {
  final String id;
  final String name;
  final String state;
  final String? partner;
  final int lines;

  const BatchTransfer({required this.id, required this.name, this.state = 'ready', this.partner, this.lines = 0});

  factory BatchTransfer.fromJson(Map<String, dynamic> j) => BatchTransfer(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        state: j['state']?.toString() ?? 'ready',
        partner: _str(j['partner_name']) ?? _str(j['origin']),
        lines: _int(j['move_count']),
      );
}

class BatchDetail {
  final BatchRow row;
  final List<BatchPickRow> pickList;
  final List<BatchTransfer> transfers;

  const BatchDetail({required this.row, this.pickList = const [], this.transfers = const []});

  factory BatchDetail.fromJson(Map<String, dynamic> j) => BatchDetail(
        row: BatchRow.fromJson(j),
        pickList: _list(j['pick_list']).map(BatchPickRow.fromJson).toList(),
        transfers: _list(j['transfers']).map(BatchTransfer.fromJson).toList(),
      );
}

/// What Mark done did: the transfers done and the ones that could not be, with why.
class BatchOutcome {
  final List<String> done;
  final List<({String name, String message})> failed;

  const BatchOutcome({this.done = const [], this.failed = const []});

  factory BatchOutcome.fromJson(Map<String, dynamic> j) => BatchOutcome(
        done: (j['done'] is List ? (j['done'] as List) : const []).map((e) => e.toString()).toList(),
        failed: _list(j['failed']).map((f) => (name: f['name']?.toString() ?? '', message: f['message']?.toString() ?? '')).toList(),
      );

  /// "2 done" or "1 done; WH/OUT/00004 not done: Not enough stock".
  String get message {
    final head = '${done.length} done';
    if (failed.isEmpty) return head;
    return '$head; ${failed.map((f) => '${f.name} not done: ${f.message}').join('; ')}';
  }
}
