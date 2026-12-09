/// Product forecast view (GET /inventory/products/:id/forecast, featureslist §2).
library;

double _d(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
double? _dOpt(dynamic v) => v == null ? null : (v is num ? v.toDouble() : double.tryParse(v.toString()));
String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();

class ForecastTimelineEntry {
  final String id;
  final String transferId;
  final String date;
  final String documentName;
  final String transferType;
  final String? partnerName;
  final double quantity;
  final double balance;
  final String? warehouseName;

  const ForecastTimelineEntry({
    required this.id,
    required this.transferId,
    required this.date,
    required this.documentName,
    required this.transferType,
    this.partnerName,
    this.quantity = 0,
    this.balance = 0,
    this.warehouseName,
  });

  factory ForecastTimelineEntry.fromJson(Map<String, dynamic> j) => ForecastTimelineEntry(
        id: j['id']?.toString() ?? '',
        transferId: j['transfer_id']?.toString() ?? '',
        date: j['date']?.toString() ?? '',
        documentName: j['document_name']?.toString() ?? '—',
        transferType: j['transfer_type']?.toString() ?? '',
        partnerName: _s(j['partner_name']),
        quantity: _d(j['quantity']),
        balance: _d(j['balance']),
        warehouseName: _s(j['warehouse_name']),
      );
}

class ForecastWarehouse {
  final String id;
  final String name;
  final String? code;
  final double onHand;
  final double reserved;
  final double incoming;
  final double outgoing;
  final double forecast;

  const ForecastWarehouse({
    required this.id,
    required this.name,
    this.code,
    this.onHand = 0,
    this.reserved = 0,
    this.incoming = 0,
    this.outgoing = 0,
    this.forecast = 0,
  });

  factory ForecastWarehouse.fromJson(Map<String, dynamic> j) => ForecastWarehouse(
        id: j['warehouse_id']?.toString() ?? '',
        name: j['warehouse_name']?.toString() ?? '',
        code: _s(j['warehouse_code']),
        onHand: _d(j['on_hand']),
        reserved: _d(j['reserved']),
        incoming: _d(j['incoming']),
        outgoing: _d(j['outgoing']),
        forecast: _d(j['forecast']),
      );
}

class ProductForecast {
  final String productId;
  final String productName;
  final String? sku;
  final double onHand;
  final double reserved;
  final double incoming;
  final double outgoing;
  final double forecast;
  final double? minQty;
  final double? maxQty;
  final String? runsOutOn;
  final List<ForecastWarehouse> warehouses;
  final List<ForecastTimelineEntry> timeline;

  const ProductForecast({
    required this.productId,
    required this.productName,
    this.sku,
    this.onHand = 0,
    this.reserved = 0,
    this.incoming = 0,
    this.outgoing = 0,
    this.forecast = 0,
    this.minQty,
    this.maxQty,
    this.runsOutOn,
    this.warehouses = const [],
    this.timeline = const [],
  });

  factory ProductForecast.fromJson(Map<String, dynamic> j) {
    final p = j['product'] is Map<String, dynamic> ? j['product'] as Map<String, dynamic> : const <String, dynamic>{};
    return ProductForecast(
      productId: p['id']?.toString() ?? '',
      productName: p['name']?.toString() ?? '',
      sku: _s(p['sku']),
      onHand: _d(j['on_hand']),
      reserved: _d(j['reserved']),
      incoming: _d(j['incoming']),
      outgoing: _d(j['outgoing']),
      forecast: _d(j['forecast']),
      minQty: _dOpt(j['min_qty']),
      maxQty: _dOpt(j['max_qty']),
      runsOutOn: _s(j['runs_out_on']),
      warehouses: j['warehouses'] is List
          ? (j['warehouses'] as List).whereType<Map<String, dynamic>>().map(ForecastWarehouse.fromJson).toList()
          : const [],
      timeline: j['timeline'] is List
          ? (j['timeline'] as List).whereType<Map<String, dynamic>>().map(ForecastTimelineEntry.fromJson).toList()
          : const [],
    );
  }
}
