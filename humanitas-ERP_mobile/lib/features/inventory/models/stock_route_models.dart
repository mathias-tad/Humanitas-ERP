/// Stock routes and consignment models (featureslist §2 Odoo-parity).
String? _str(dynamic v) {
  if (v == null) return null;
  final s = v.toString();
  return s.isEmpty ? null : s;
}

double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);

int? _intOrNull(dynamic v) => v == null ? null : (v is num ? v.toInt() : int.tryParse(v.toString()));

String qtyText(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(4).replaceFirst(RegExp(r'0+$'), '').replaceFirst(RegExp(r'\.$'), '');

String moneyText(double v) => v.toStringAsFixed(2);

String routeTypeLabel(String type) {
  switch (type) {
    case 'make_to_order':
      return 'Make to Order';
    case 'dropship':
      return 'Dropship';
    case 'consignment':
      return 'Consignment';
    default:
      return 'Buy';
  }
}

class StockRoute {
  final String id;
  final String productId;
  final String? productName;
  final String? sku;
  final String? warehouseId;
  final String? warehouseName;
  final String routeType;
  final String? vendorName;
  final String? sourceWarehouseName;
  final int? leadDays;
  final String? notes;
  final bool isActive;

  const StockRoute({
    required this.id,
    required this.productId,
    this.productName,
    this.sku,
    this.warehouseId,
    this.warehouseName,
    this.routeType = 'buy',
    this.vendorName,
    this.sourceWarehouseName,
    this.leadDays,
    this.notes,
    this.isActive = true,
  });

  factory StockRoute.fromJson(Map<String, dynamic> j) => StockRoute(
        id: j['id'].toString(),
        productId: _str(j['product_id']) ?? '',
        productName: _str(j['product_name']),
        sku: _str(j['sku']),
        warehouseId: _str(j['warehouse_id']),
        warehouseName: _str(j['warehouse_name']),
        routeType: _str(j['route_type']) ?? 'buy',
        vendorName: _str(j['vendor_name']),
        sourceWarehouseName: _str(j['source_warehouse_name']),
        leadDays: _intOrNull(j['lead_days']),
        notes: _str(j['notes']),
        isActive: j['is_active'] == true,
      );

  String get supplierOrSource {
    if (routeType == 'consignment' || routeType == 'buy' || routeType == 'dropship') {
      return vendorName ?? '—';
    }
    return sourceWarehouseName ?? '—';
  }
}

class StockRoutePage {
  final List<StockRoute> routes;
  final int total;

  const StockRoutePage({this.routes = const [], this.total = 0});

  factory StockRoutePage.fromJson(Map<String, dynamic> j) {
    final data = j['data'];
    final meta = j['meta'];
    return StockRoutePage(
      routes: data is List ? data.whereType<Map<String, dynamic>>().map(StockRoute.fromJson).toList() : const [],
      total: meta is Map ? (_intOrNull(meta['total']) ?? 0) : 0,
    );
  }
}

class ConsignmentRow {
  final String productId;
  final String productName;
  final String? sku;
  final String? lotId;
  final String? lotName;
  final String warehouseId;
  final String warehouseName;
  final String locationName;
  final String ownerId;
  final String? ownerName;
  final double quantity;
  final double unitCost;

  const ConsignmentRow({
    required this.productId,
    required this.productName,
    this.sku,
    this.lotId,
    this.lotName,
    required this.warehouseId,
    required this.warehouseName,
    required this.locationName,
    required this.ownerId,
    this.ownerName,
    this.quantity = 0,
    this.unitCost = 0,
  });

  factory ConsignmentRow.fromJson(Map<String, dynamic> j) => ConsignmentRow(
        productId: _str(j['product_id']) ?? '',
        productName: _str(j['product_name']) ?? '',
        sku: _str(j['sku']),
        lotId: _str(j['lot_id']),
        lotName: _str(j['lot_name']),
        warehouseId: _str(j['warehouse_id']) ?? '',
        warehouseName: _str(j['warehouse_name']) ?? '',
        locationName: _str(j['location_name']) ?? '',
        ownerId: _str(j['owner_id']) ?? '',
        ownerName: _str(j['owner_name']),
        quantity: _num(j['quantity']),
        unitCost: _num(j['unit_cost']),
      );
}

class ConsignmentPage {
  final List<ConsignmentRow> rows;
  final int total;

  const ConsignmentPage({this.rows = const [], this.total = 0});

  factory ConsignmentPage.fromJson(Map<String, dynamic> j) {
    final data = j['data'];
    final meta = j['meta'];
    return ConsignmentPage(
      rows: data is List ? data.whereType<Map<String, dynamic>>().map(ConsignmentRow.fromJson).toList() : const [],
      total: meta is Map ? (_intOrNull(meta['total']) ?? 0) : 0,
    );
  }
}

class ConsignmentToBillRow {
  final String id;
  final String? productId;
  final String productName;
  final String? sku;
  final String? ownerId;
  final String? ownerName;
  final double quantity;
  final double unitCost;
  final String? reason;
  final String? sourceDocument;
  final String? createdAt;

  const ConsignmentToBillRow({
    required this.id,
    this.productId,
    required this.productName,
    this.sku,
    this.ownerId,
    this.ownerName,
    this.quantity = 0,
    this.unitCost = 0,
    this.reason,
    this.sourceDocument,
    this.createdAt,
  });

  double get subtotal => quantity * unitCost;

  factory ConsignmentToBillRow.fromJson(Map<String, dynamic> j) => ConsignmentToBillRow(
        id: j['id'].toString(),
        productId: _str(j['product_id']),
        productName: _str(j['product_name']) ?? '',
        sku: _str(j['sku']),
        ownerId: _str(j['owner_id']),
        ownerName: _str(j['owner_name']),
        quantity: _num(j['quantity']),
        unitCost: _num(j['unit_cost']),
        reason: _str(j['reason']),
        sourceDocument: _str(j['source_document']),
        createdAt: _str(j['created_at']),
      );
}

class ConsignmentToBillPage {
  final List<ConsignmentToBillRow> rows;
  final int total;
  final int page;
  final int limit;

  const ConsignmentToBillPage({this.rows = const [], this.total = 0, this.page = 1, this.limit = 40});

  factory ConsignmentToBillPage.fromJson(Map<String, dynamic> j) {
    final data = j['data'];
    final meta = j['meta'];
    return ConsignmentToBillPage(
      rows: data is List ? data.whereType<Map<String, dynamic>>().map(ConsignmentToBillRow.fromJson).toList() : const [],
      total: meta is Map ? (_intOrNull(meta['total']) ?? 0) : 0,
      page: meta is Map ? (_intOrNull(meta['page']) ?? 1) : 1,
      limit: meta is Map ? (_intOrNull(meta['limit']) ?? 40) : 40,
    );
  }

  bool get hasMore => rows.length < total;
}
