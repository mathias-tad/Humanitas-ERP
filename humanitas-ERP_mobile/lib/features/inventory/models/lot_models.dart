/// Lots and serial numbers on mobile (featureslist §2); mirrors GET /inventory/lots.
String? _str(dynamic v) {
  if (v == null) return null;
  final s = v.toString();
  return s.isEmpty ? null : s;
}

double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);

int? _intOrNull(dynamic v) => v == null ? null : (v is num ? v.toInt() : int.tryParse(v.toString()));

String? _day(dynamic v) {
  final s = _str(v);
  if (s == null) return null;
  return s.length >= 10 ? s.substring(0, 10) : s;
}

String _qty(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);

const lotStatusLabel = <String, String>{
  'available': 'Available',
  'alert': 'Expiring',
  'remove': 'To remove',
  'expired': 'Expired',
  'quarantined': 'Quarantined',
  'recalled': 'Recalled',
  'rejected': 'Rejected',
};

/// The filter chips of the lots list, as the API's ?status= takes them.
const lotFilters = <String, String>{
  'in_stock': 'In stock',
  'expiring': 'Expiring',
  'expired': 'Expired',
  'quarantined': 'Quarantined',
  'recalled': 'Recalled',
};

/// "in 12 days", "expires today", "expired 3 days ago", or null without an expiry date.
String? expiryText(int? days) {
  if (days == null) return null;
  if (days == 0) return 'expires today';
  if (days == 1) return 'expires tomorrow';
  if (days > 0) return 'in $days days';
  return days == -1 ? 'expired yesterday' : 'expired ${-days} days ago';
}

class Lot {
  final String id;
  final String productId;
  final String? productName;
  final String? sku;
  final String kind;
  final String name;
  final String? ref;
  final String? manufactureDate;
  final String? expiryDate;
  final String? bestBeforeDate;
  final String? removalDate;
  final String? alertDate;
  final String? supplierName;
  final String? notes;
  final String qualityState;
  final String? qualityNote;
  final String status;
  final int? daysToExpiry;
  final double onHand;

  const Lot({
    required this.id,
    required this.productId,
    required this.name,
    this.productName,
    this.sku,
    this.kind = 'lot',
    this.ref,
    this.manufactureDate,
    this.expiryDate,
    this.bestBeforeDate,
    this.removalDate,
    this.alertDate,
    this.supplierName,
    this.notes,
    this.qualityState = 'available',
    this.qualityNote,
    this.status = 'available',
    this.daysToExpiry,
    this.onHand = 0,
  });

  factory Lot.fromJson(Map<String, dynamic> j) => Lot(
        id: j['id'].toString(),
        productId: _str(j['product_id']) ?? '',
        productName: _str(j['product_name']),
        sku: _str(j['sku']),
        kind: _str(j['kind']) ?? 'lot',
        name: _str(j['name']) ?? '',
        ref: _str(j['ref']),
        manufactureDate: _day(j['manufacture_date']),
        expiryDate: _day(j['expiry_date']),
        bestBeforeDate: _day(j['best_before_date']),
        removalDate: _day(j['removal_date']),
        alertDate: _day(j['alert_date']),
        supplierName: _str(j['supplier_name']),
        notes: _str(j['notes']),
        qualityState: _str(j['quality_state']) ?? 'available',
        qualityNote: _str(j['quality_note']),
        status: _str(j['status']) ?? 'available',
        daysToExpiry: _intOrNull(j['days_to_expiry']),
        onHand: _num(j['on_hand']),
      );

  bool get isSerial => kind == 'serial';
  String get statusLabel => lotStatusLabel[status] ?? status;
  String get onHandLabel => _qty(onHand);

  /// Expired, recalled, rejected or quarantined: it cannot be delivered.
  bool get isBlocked => const ['expired', 'recalled', 'rejected', 'quarantined'].contains(status);

  /// Expiring or due for removal: deliver it first, or take it off the shelf.
  bool get needsAttention => status == 'alert' || status == 'remove';

  String get subtitle => [
        productName ?? '',
        if (expiryDate != null) 'exp $expiryDate',
        ?expiryText(daysToExpiry),
      ].where((s) => s.isNotEmpty).join(' · ');
}

class LotStock {
  final String locationId;
  final String locationCode;
  final String? warehouseName;
  final double quantity;
  final double free;

  const LotStock({required this.locationId, required this.locationCode, this.warehouseName, this.quantity = 0, this.free = 0});

  factory LotStock.fromJson(Map<String, dynamic> j) => LotStock(
        locationId: j['location_id'].toString(),
        locationCode: _str(j['location_code']) ?? '',
        warehouseName: _str(j['warehouse_name']),
        quantity: _num(j['quantity']),
        free: _num(j['free_quantity']),
      );

  String get quantityLabel => _qty(quantity);
}

/// One done move of a lot, for its traceability.
class LotMove {
  final String id;
  final String? date;
  final String document;
  final String? partnerName;
  final String? fromCode;
  final String? toCode;
  final double quantity;

  const LotMove({required this.id, required this.document, this.date, this.partnerName, this.fromCode, this.toCode, this.quantity = 0});

  factory LotMove.fromJson(Map<String, dynamic> j) => LotMove(
        id: j['id'].toString(),
        date: _day(j['done_at']),
        document: _str(j['transfer_name']) ?? _str(j['reference']) ?? _str(j['move_type']) ?? '',
        partnerName: _str(j['partner_name']),
        fromCode: _str(j['from_location_code']),
        toCode: _str(j['to_location_code']),
        quantity: _num(j['quantity']),
      );

  String get route => '${fromCode ?? '—'} → ${toCode ?? '—'}';
  String get quantityLabel => _qty(quantity);
}

class LotPartner {
  final String name;
  final double quantity;
  final List<String> transfers;

  const LotPartner({required this.name, this.quantity = 0, this.transfers = const []});

  factory LotPartner.fromJson(Map<String, dynamic> j) {
    final transfers = j['transfers'];
    return LotPartner(
      name: _str(j['partner_name']) ?? '—',
      quantity: _num(j['quantity']),
      transfers: transfers is List ? transfers.map((e) => e.toString()).toList() : const [],
    );
  }

  String get quantityLabel => _qty(quantity);
}

/// A lot with where it is, and — once traced — where it came from and went.
class LotDetail {
  final Lot lot;
  final List<LotStock> stock;
  final String tracking;
  final List<LotMove> moves;
  final List<LotPartner> suppliers;
  final List<LotPartner> customers;

  const LotDetail({
    required this.lot,
    this.stock = const [],
    this.tracking = 'lot',
    this.moves = const [],
    this.suppliers = const [],
    this.customers = const [],
  });

  factory LotDetail.fromJson(Map<String, dynamic> j) {
    List<T> list<T>(String key, T Function(Map<String, dynamic>) f) {
      final v = j[key];
      return v is List ? v.whereType<Map<String, dynamic>>().map(f).toList() : <T>[];
    }

    final t = j['tracking'];
    return LotDetail(
      lot: Lot.fromJson(j),
      stock: list('stock', LotStock.fromJson),
      tracking: t is Map ? (_str(t['tracking']) ?? 'lot') : 'lot',
      moves: list('moves', LotMove.fromJson),
      suppliers: list('suppliers', LotPartner.fromJson),
      customers: list('customers', LotPartner.fromJson),
    );
  }
}

class LotPage {
  final List<Lot> lots;
  final int total;
  final Map<String, int> counts;

  const LotPage({this.lots = const [], this.total = 0, this.counts = const {}});

  factory LotPage.fromJson(Map<String, dynamic> j) {
    final data = j['data'];
    final meta = j['meta'];
    final counts = j['counts'];
    return LotPage(
      lots: data is List ? data.whereType<Map<String, dynamic>>().map(Lot.fromJson).toList() : const [],
      total: meta is Map ? (_intOrNull(meta['total']) ?? 0) : 0,
      counts: counts is Map ? counts.map((k, v) => MapEntry(k.toString(), _intOrNull(v) ?? 0)) : const {},
    );
  }
}
