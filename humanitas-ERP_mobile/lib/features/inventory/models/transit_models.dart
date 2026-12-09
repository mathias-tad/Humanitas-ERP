/// In transit (Home -> Quick Actions -> In transit): shipments between warehouses still to receive,
/// and what each Transit location holds. Mirrors GET /inventory/transit (featureslist §2).
library;

String? _str(dynamic v) {
  if (v == null) return null;
  final s = v.toString();
  return s.isEmpty ? null : s;
}

double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);

double? _numOrNull(dynamic v) => v == null ? null : _num(v);

int? _intOrNull(dynamic v) => v == null ? null : (v is num ? v.toInt() : int.tryParse(v.toString()));

List<Map<String, dynamic>> _list(dynamic v) => v is List ? v.whereType<Map<String, dynamic>>().toList() : const [];

String _qty(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);

/// "Today", "1 day", "5 days".
String daysOnTheRoad(int? days) {
  if (days == null) return '—';
  if (days <= 0) return 'Today';
  return days == 1 ? '1 day' : '$days days';
}

/// A Receive from transit step still to do.
class TransitShipment {
  final String id;
  final String name;
  final String? origin;
  final String? fromWarehouse;
  final String? toWarehouse;
  final DateTime? shippedAt;
  final int? days;
  final bool overdue;
  final int lines;
  final double quantity;

  /// Only with view_stock_valuation.
  final double? value;

  const TransitShipment({
    required this.id,
    required this.name,
    this.origin,
    this.fromWarehouse,
    this.toWarehouse,
    this.shippedAt,
    this.days,
    this.overdue = false,
    this.lines = 0,
    this.quantity = 0,
    this.value,
  });

  factory TransitShipment.fromJson(Map<String, dynamic> j) => TransitShipment(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        origin: _str(j['origin']),
        fromWarehouse: _str(j['from_warehouse_name']),
        toWarehouse: _str(j['to_warehouse_name']),
        shippedAt: DateTime.tryParse(_str(j['shipped_at']) ?? ''),
        days: _intOrNull(j['days']),
        overdue: j['overdue'] == true,
        lines: _intOrNull(j['lines']) ?? 0,
        quantity: _num(j['quantity']),
        value: _numOrNull(j['stock_value']),
      );

  /// "Addis → Dire Dawa".
  String get route => '${fromWarehouse ?? '?'} → ${toWarehouse ?? '?'}';

  String get summary => '$lines line${lines == 1 ? '' : 's'} · ${_qty(quantity)} units · ${daysOnTheRoad(days)}';
}

/// What a Transit location holds.
class TransitStock {
  final String productId;
  final String productName;
  final String? sku;
  final String? lotName;
  final String? warehouse;
  final String locationCode;
  final double quantity;

  /// What no open receipt will take in (left out of a receipt): receive it again or scrap it.
  final double unclaimed;
  final double? value;

  const TransitStock({
    required this.productId,
    required this.productName,
    this.sku,
    this.lotName,
    this.warehouse,
    required this.locationCode,
    this.quantity = 0,
    this.unclaimed = 0,
    this.value,
  });

  factory TransitStock.fromJson(Map<String, dynamic> j) => TransitStock(
        productId: j['product_id']?.toString() ?? '',
        productName: j['product_name']?.toString() ?? '',
        sku: _str(j['sku']),
        lotName: _str(j['lot_name']),
        warehouse: _str(j['warehouse_name']),
        locationCode: j['location_code']?.toString() ?? '',
        quantity: _num(j['quantity']),
        unclaimed: _num(j['unclaimed']),
        value: _numOrNull(j['stock_value']),
      );

  String get quantityText => _qty(quantity);
  String get unclaimedText => _qty(unclaimed);
}

class TransitList {
  final int alertDays;
  final List<TransitShipment> shipments;
  final List<TransitStock> stock;
  final int overdue;
  final double quantity;
  final double unclaimed;
  final double? value;

  const TransitList({
    this.alertDays = 7,
    this.shipments = const [],
    this.stock = const [],
    this.overdue = 0,
    this.quantity = 0,
    this.unclaimed = 0,
    this.value,
  });

  factory TransitList.fromJson(Map<String, dynamic> j) {
    final totals = j['totals'] is Map<String, dynamic> ? j['totals'] as Map<String, dynamic> : const <String, dynamic>{};
    final shipments = _list(j['data']).map(TransitShipment.fromJson).toList()
      // Overdue first, then the longest on the road.
      ..sort((a, b) {
        if (a.overdue != b.overdue) return a.overdue ? -1 : 1;
        return (b.days ?? -1).compareTo(a.days ?? -1);
      });
    return TransitList(
      alertDays: _intOrNull(j['alert_days']) ?? 7,
      shipments: shipments,
      stock: _list(j['stock']).map(TransitStock.fromJson).toList(),
      overdue: _intOrNull(totals['overdue']) ?? 0,
      quantity: _num(totals['quantity']),
      unclaimed: _num(totals['unclaimed']),
      value: _numOrNull(totals['value']),
    );
  }
}
