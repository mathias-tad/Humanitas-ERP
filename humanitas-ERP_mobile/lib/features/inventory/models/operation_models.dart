/// Operations to do (Home -> To do): transfers ready to do, by step, and one transfer's lines.
/// Mirrors GET /inventory/operations and GET /inventory/transfers/:id.
library;

import '../../../core/printing/print_seller.dart';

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
  'dispatch': 'Ship to warehouse',
  'arrival': 'Receive from transit',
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
        ?partnerName,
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
  final String? sku;
  final String? barcode;
  final String? uomName;
  final String? lotName;
  final String? tracking;
  final String? fromCode;
  final String? toCode;
  final double quantity;
  final double? doneQuantity;
  final String? packageId;
  final String? packageName;
  final double? packageWeight;
  final String? resultPackageId;
  final String? resultPackageName;
  final double? resultPackageWeight;

  /// Dispatch (featureslist §4): weight of the line (kg) and how it breaks into whole packages.
  final double? weightKg;
  final String? packBreakdown;

  const OperationLine({
    required this.id,
    required this.productName,
    this.sku,
    this.barcode,
    this.uomName,
    this.lotName,
    this.tracking,
    this.fromCode,
    this.toCode,
    this.quantity = 0,
    this.doneQuantity,
    this.packageId,
    this.packageName,
    this.packageWeight,
    this.resultPackageId,
    this.resultPackageName,
    this.resultPackageWeight,
    this.weightKg,
    this.packBreakdown,
  });

  factory OperationLine.fromJson(Map<String, dynamic> j) => OperationLine(
        id: j['id'].toString(),
        productName: _str(j['product_name']) ?? '—',
        sku: _str(j['sku']),
        barcode: _str(j['barcode']),
        uomName: _str(j['uom_name']),
        lotName: _str(j['lot_name']),
        tracking: _str(j['tracking']),
        fromCode: _str(j['from_location_code']),
        toCode: _str(j['to_location_code']),
        quantity: _num(j['quantity']),
        doneQuantity: j['done_quantity'] == null ? null : _num(j['done_quantity']),
        packageId: _str(j['package_id']),
        packageName: _str(j['package_name']),
        packageWeight: j['package_weight'] == null ? null : _num(j['package_weight']),
        resultPackageId: _str(j['result_package_id']),
        resultPackageName: _str(j['result_package_name']),
        resultPackageWeight: j['result_package_weight'] == null ? null : _num(j['result_package_weight']),
        weightKg: j['weight_kg'] == null ? null : _num(j['weight_kg']),
        packBreakdown: _str(j['pack_breakdown']),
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

  /// How much of the stock it takes out is held for it: 'available', 'partial', 'waiting' or
  /// 'not_applicable' (receipts), with the held and needed quantities.
  final String availability;
  final double reserved;
  final double toReserve;

  /// Proof of delivery taken at the customer, when there is one.
  final DeliveryProofInfo? proof;

  const OperationDetail({
    required this.id,
    required this.name,
    required this.transferType,
    required this.state,
    this.step,
    this.previousTransferId,
    this.lines = const [],
    this.chain = const [],
    this.availability = 'not_applicable',
    this.reserved = 0,
    this.toReserve = 0,
    this.proof,
  });

  /// "Stock reserved · 10 / 10", or null when it does not apply.
  String? get availabilityText {
    if (finished || availability == 'not_applicable') return null;
    String f(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);
    final label = {'available': 'Stock reserved', 'partial': 'Partly reserved', 'waiting': 'Waiting for stock'}[availability] ?? availability;
    return '$label · ${f(reserved)} / ${f(toReserve)}';
  }

  factory OperationDetail.fromJson(Map<String, dynamic> j) => OperationDetail(
        id: j['id'].toString(),
        name: _str(j['name']) ?? '—',
        transferType: _str(j['transfer_type']) ?? 'internal',
        state: _str(j['state']) ?? 'draft',
        step: _str(j['step']),
        previousTransferId: _str(j['previous_transfer_id']),
        lines: _list(j['moves']).map(OperationLine.fromJson).toList(),
        chain: _list(j['chain']).map(ChainStep.fromJson).toList(),
        availability: j['availability'] is Map ? (_str((j['availability'] as Map)['status']) ?? 'not_applicable') : 'not_applicable',
        reserved: j['availability'] is Map ? _num((j['availability'] as Map)['reserved']) : 0,
        toReserve: j['availability'] is Map ? _num((j['availability'] as Map)['quantity']) : 0,
        proof: j['proof'] is Map<String, dynamic> ? DeliveryProofInfo.fromJson(j['proof'] as Map<String, dynamic>) : null,
      );

  /// The step whose goods are handed to the customer (a one-step delivery or the Ship step) takes a
  /// proof of delivery once it has left draft/waiting.
  bool get takesProof =>
      transferType == 'delivery' && (step == null || step == 'ship') && state != 'cancelled' && state != 'draft' && state != 'waiting';

  String get label => operationLabel(step, transferType);
  bool get finished => state == 'done' || state == 'cancelled';
  bool get waiting => state == 'waiting' && previousTransferId != null;
  bool get needsLots => lines.any((l) => l.needsLot);

  /// Receipts and customer returns bring their lots with them; everything else picks from stock.
  bool get outbound => transferType != 'receipt' && transferType != 'return_in';
}

/// Who received a delivery, when, and how many photos were taken (featureslist §4).
class DeliveryProofInfo {
  final String recipientName;
  final String? recipientPhone;
  final DateTime? capturedAt;
  final String? capturedByName;
  final int photos;

  const DeliveryProofInfo({required this.recipientName, this.recipientPhone, this.capturedAt, this.capturedByName, this.photos = 0});

  factory DeliveryProofInfo.fromJson(Map<String, dynamic> j) => DeliveryProofInfo(
        recipientName: _str(j['recipient_name']) ?? '—',
        recipientPhone: _str(j['recipient_phone']),
        capturedAt: DateTime.tryParse(j['captured_at']?.toString() ?? '')?.toLocal(),
        capturedByName: _str(j['captured_by_name']),
        photos: j['photo_paths'] is List ? (j['photo_paths'] as List).length : 0,
      );

  /// "Received by Almaz · 2 photos".
  String get summary => ['Received by $recipientName', if (photos > 0) '$photos photo${photos == 1 ? '' : 's'}'].join(' · ');
}

/// The message after Mark done (or after a delivery was split into a Pick first).
String doneMessage(Map<String, dynamic> result) {
  final planned = result['planned'];
  if (planned is Map) return '${stepLabels[planned['step']] ?? 'Step'} ${planned['name']} created; this delivery waits for it';
  final next = result['next'];
  if (next is Map) return 'Done. Next: ${stepLabels[next['step']] ?? 'step'} ${next['name']} is ready';
  return 'Done: the stock has moved';
}

class TransferPrintPartner {
  final String? name;
  final String? legalName;
  final String? tin;
  final String? vatNumber;
  final String? phone;
  final String? email;
  final String? city;
  final String? subcity;
  final String? zone;
  final String? woreda;

  const TransferPrintPartner({
    this.name,
    this.legalName,
    this.tin,
    this.vatNumber,
    this.phone,
    this.email,
    this.city,
    this.subcity,
    this.zone,
    this.woreda,
  });

  factory TransferPrintPartner.fromJson(Map<String, dynamic> j) => TransferPrintPartner(
        name: _str(j['name']),
        legalName: _str(j['legal_name']),
        tin: _str(j['tin']),
        vatNumber: _str(j['vat_number']),
        phone: _str(j['phone']),
        email: _str(j['email']),
        city: _str(j['city']),
        subcity: _str(j['subcity']),
        zone: _str(j['zone']),
        woreda: _str(j['woreda']),
      );
}

class TransferPrintData {
  final OperationDetail detail;
  final String qrCode;
  final String? origin;
  final String? partnerName;
  final String? fromWarehouseName;
  final String? toWarehouseName;
  final DateTime? scheduledDate;
  final DateTime? doneDate;
  final String? responsibleName;
  final String? notes;
  final String? reason;
  final List<OperationLine> pickingMoves;
  final PrintSeller seller;
  final TransferPrintPartner? partner;
  final bool hasBackorder;

  /// Shipment totals: weight (null when a line has none; [weightKnownKg] then adds up the rest),
  /// volume (m³) and packages.
  final double? totalWeightKg;
  final double weightKnownKg;
  final double? totalVolumeM3;
  final int packages;

  const TransferPrintData({
    required this.detail,
    this.qrCode = '',
    this.origin,
    this.partnerName,
    this.fromWarehouseName,
    this.toWarehouseName,
    this.scheduledDate,
    this.doneDate,
    this.responsibleName,
    this.notes,
    this.reason,
    this.pickingMoves = const [],
    this.seller = const PrintSeller(legalName: ''),
    this.partner,
    this.hasBackorder = false,
    this.totalWeightKg,
    this.weightKnownKg = 0,
    this.totalVolumeM3,
    this.packages = 0,
  });

  /// "12.5 kg", "at least 8 kg (some products have no weight)", or null.
  String? get weightLabel {
    String f(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(3).replaceFirst(RegExp(r'0+$'), '');
    if (totalWeightKg != null) return '${f(totalWeightKg!)} kg';
    if (weightKnownKg > 0) return 'at least ${f(weightKnownKg)} kg (some products have no weight)';
    return null;
  }

  String get effectiveQrCode => qrCode.isNotEmpty ? qrCode : 'HTR:${detail.id}';

  factory TransferPrintData.fromJson(Map<String, dynamic> j) {
    final sellerMap = j['seller'] is Map<String, dynamic> ? j['seller'] as Map<String, dynamic> : const <String, dynamic>{};
    final partnerMap = j['partner'] is Map<String, dynamic> ? j['partner'] as Map<String, dynamic> : null;
    final detail = OperationDetail.fromJson(j);
    final picking = _list(j['picking_moves']).map(OperationLine.fromJson).toList();
    final totals = j['totals'] is Map ? j['totals'] as Map : const {};
    return TransferPrintData(
      detail: detail,
      qrCode: _str(j['qr_code']) ?? 'HTR:${detail.id}',
      origin: _str(j['origin']),
      partnerName: _str(j['partner_name']),
      fromWarehouseName: _str(j['from_warehouse_name']),
      toWarehouseName: _str(j['to_warehouse_name']),
      scheduledDate: DateTime.tryParse(_str(j['scheduled_date']) ?? ''),
      doneDate: DateTime.tryParse(_str(j['done_date']) ?? ''),
      responsibleName: _str(j['responsible_name']),
      notes: _str(j['notes']),
      reason: _str(j['reason']),
      pickingMoves: picking.isNotEmpty ? picking : detail.lines,
      seller: PrintSeller.fromJson(sellerMap),
      partner: partnerMap == null ? null : TransferPrintPartner.fromJson(partnerMap),
      hasBackorder: j['has_backorder'] == true,
      totalWeightKg: totals['weight_kg'] == null ? null : _num(totals['weight_kg']),
      weightKnownKg: _num(totals['weight_known_kg']),
      totalVolumeM3: totals['volume_m3'] == null ? null : _num(totals['volume_m3']),
      packages: _int(totals['packages']),
    );
  }
}

class TransferLookupResult {
  final String id;
  final String name;
  final String state;
  final String? step;
  final String transferType;

  const TransferLookupResult({
    required this.id,
    required this.name,
    required this.state,
    this.step,
    required this.transferType,
  });

  factory TransferLookupResult.fromJson(Map<String, dynamic> j) => TransferLookupResult(
        id: _str(j['id']) ?? '',
        name: _str(j['name']) ?? '',
        state: _str(j['state']) ?? '',
        step: _str(j['step']),
        transferType: _str(j['transfer_type']) ?? '',
      );
}
