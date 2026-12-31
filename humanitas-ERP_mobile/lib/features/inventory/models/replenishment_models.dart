/// Replenishment on mobile (featureslist §2); mirrors GET /inventory/replenishment.
String? _str(dynamic v) {
  if (v == null) return null;
  final s = v.toString();
  return s.isEmpty ? null : s;
}

double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);

int? _intOrNull(dynamic v) => v == null ? null : (v is num ? v.toInt() : int.tryParse(v.toString()));

/// A quantity as people read it: "46", "2.5".
String qtyText(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);

/// "15 days", "runs out today", or "—" when nothing is used.
String coverText(int? days) {
  if (days == null) return '—';
  if (days == 0) return 'runs out today';
  return days == 1 ? '1 day' : '$days days';
}

class ReorderRule {
  final String id;
  final String productId;
  final String productName;
  final String? sku;
  final String? warehouseName;
  final String route;
  final String? vendorName;
  final String? sourceWarehouseName;
  final String triggerMode;
  final double minQty;
  final double maxQty;
  final double onHand;
  final double incoming;
  final double outgoing;
  final double forecast;
  final double qtyToOrder;
  final double dailyUsage;
  final int? daysOfCover;
  final String? arrivalDate;
  final bool isSnoozed;
  final String? snoozedUntil;

  const ReorderRule({
    required this.id,
    required this.productId,
    required this.productName,
    this.sku,
    this.warehouseName,
    this.route = 'buy',
    this.vendorName,
    this.sourceWarehouseName,
    this.triggerMode = 'manual',
    this.minQty = 0,
    this.maxQty = 0,
    this.onHand = 0,
    this.incoming = 0,
    this.outgoing = 0,
    this.forecast = 0,
    this.qtyToOrder = 0,
    this.dailyUsage = 0,
    this.daysOfCover,
    this.arrivalDate,
    this.isSnoozed = false,
    this.snoozedUntil,
  });

  factory ReorderRule.fromJson(Map<String, dynamic> j) {
    final until = _str(j['snoozed_until']);
    return ReorderRule(
      id: j['id'].toString(),
      productId: _str(j['product_id']) ?? '',
      productName: _str(j['product_name']) ?? '',
      sku: _str(j['sku']),
      warehouseName: _str(j['warehouse_name']),
      route: _str(j['route']) ?? 'buy',
      vendorName: _str(j['vendor_name']),
      sourceWarehouseName: _str(j['source_warehouse_name']),
      triggerMode: _str(j['trigger_mode']) ?? 'manual',
      minQty: _num(j['min_qty']),
      maxQty: _num(j['max_qty']),
      onHand: _num(j['on_hand']),
      incoming: _num(j['incoming']),
      outgoing: _num(j['outgoing']),
      forecast: _num(j['forecast']),
      qtyToOrder: _num(j['qty_to_order']),
      dailyUsage: _num(j['daily_usage']),
      daysOfCover: _intOrNull(j['days_of_cover']),
      arrivalDate: _str(j['arrival_date']),
      isSnoozed: j['is_snoozed'] == true,
      snoozedUntil: until == null ? null : (until.length >= 10 ? until.substring(0, 10) : until),
    );
  }

  bool get needsOrder => qtyToOrder > 0;

  /// "Buy · Abebe Farms", "From Central", "Make to Order" or "Dropship".
  String get routeLabel {
    switch (route) {
      case 'resupply':
        return 'From ${sourceWarehouseName ?? 'another warehouse'}';
      case 'make_to_order':
        return vendorName == null ? 'Make to Order' : 'MTO · $vendorName';
      case 'dropship':
        return vendorName == null ? 'Dropship' : 'Dropship · $vendorName';
      default:
        return vendorName == null ? 'Buy' : 'Buy · $vendorName';
    }
  }

  String get ruleLabel => 'min ${qtyText(minQty)} · max ${qtyText(maxQty)}';

  String get figures => 'On hand ${qtyText(onHand)} · forecast ${qtyText(forecast)} · cover ${coverText(daysOfCover)}';
}

class RulePage {
  final List<ReorderRule> rules;
  final int total;
  final Map<String, int> counts;

  const RulePage({this.rules = const [], this.total = 0, this.counts = const {}});

  factory RulePage.fromJson(Map<String, dynamic> j) {
    final data = j['data'];
    final meta = j['meta'];
    final counts = j['counts'];
    return RulePage(
      rules: data is List ? data.whereType<Map<String, dynamic>>().map(ReorderRule.fromJson).toList() : const [],
      total: meta is Map ? (_intOrNull(meta['total']) ?? 0) : 0,
      counts: counts is Map ? counts.map((k, v) => MapEntry(k.toString(), _intOrNull(v) ?? 0)) : const {},
    );
  }
}

/// What an order made: the draft transfers' numbers.
class OrderOutcome {
  final List<String> transferNames;
  final int lines;

  const OrderOutcome({this.transferNames = const [], this.lines = 0});

  factory OrderOutcome.fromJson(Map<String, dynamic> j) {
    final t = j['transfers'];
    return OrderOutcome(
      transferNames: t is List ? t.whereType<Map<String, dynamic>>().map((e) => e['name'].toString()).toList() : const [],
      lines: _intOrNull(j['lines']) ?? 0,
    );
  }

  String get message => transferNames.isEmpty ? 'Nothing needed ordering' : '${transferNames.join(', ')} created';
}
