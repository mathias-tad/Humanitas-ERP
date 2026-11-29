/// Packages and pallets on mobile (Home -> Packages); mirrors GET /inventory/packages[/:id].
String? _str(dynamic v) {
  if (v == null) return null;
  final s = v.toString();
  return s.isEmpty ? null : s;
}

double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);

int _int(dynamic v) => v == null ? 0 : (v is num ? v.toInt() : int.tryParse(v.toString()) ?? 0);

List<Map<String, dynamic>> _list(dynamic v) => v is List ? v.whereType<Map<String, dynamic>>().toList() : const [];

const packageTypeLabels = <String, String>{
  'box': 'Box',
  'pallet': 'Pallet',
  'crate': 'Crate',
  'bag': 'Bag',
  'container': 'Container',
  'other': 'Other',
};

String _qty(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);

class PackageRow {
  final String id;
  final String name;
  final String packageType;
  final String? locationId;
  final String? locationCode;
  final String? warehouseName;
  final int productCount;
  final double quantity;

  const PackageRow({
    required this.id,
    required this.name,
    this.packageType = 'box',
    this.locationId,
    this.locationCode,
    this.warehouseName,
    this.productCount = 0,
    this.quantity = 0,
  });

  factory PackageRow.fromJson(Map<String, dynamic> j) => PackageRow(
        id: j['id'].toString(),
        name: _str(j['name']) ?? '—',
        packageType: _str(j['package_type']) ?? 'box',
        locationId: _str(j['location_id']),
        locationCode: _str(j['location_code']),
        warehouseName: _str(j['warehouse_name']),
        productCount: _int(j['product_count']),
        quantity: _num(j['quantity']),
      );

  String get typeLabel => packageTypeLabels[packageType] ?? packageType;
  bool get empty => locationId == null;

  /// "Pallet · WH/A1 · 2 products · 7 units", or "Box · Empty".
  String get summary => [
        typeLabel,
        locationCode ?? 'Empty',
        if (productCount > 0) '$productCount product${productCount == 1 ? '' : 's'} · ${_qty(quantity)} units',
      ].join(' · ');
}

class PackageContent {
  final String productName;
  final String? lotName;
  final String locationCode;
  final double quantity;

  const PackageContent({required this.productName, this.lotName, this.locationCode = '', this.quantity = 0});

  factory PackageContent.fromJson(Map<String, dynamic> j) => PackageContent(
        productName: _str(j['product_name']) ?? '—',
        lotName: _str(j['lot_name']),
        locationCode: _str(j['location_code']) ?? '',
        quantity: _num(j['quantity']),
      );

  String get quantityText => _qty(quantity);
}

class PackageDetail {
  final PackageRow row;
  final String state;
  final List<PackageContent> contents;

  const PackageDetail({required this.row, this.state = 'empty', this.contents = const []});

  factory PackageDetail.fromJson(Map<String, dynamic> j) => PackageDetail(
        row: PackageRow.fromJson(j),
        state: _str(j['state']) ?? 'empty',
        contents: _list(j['contents']).map(PackageContent.fromJson).toList(),
      );

  bool get split => state == 'split';
}

class StorageLocation {
  final String id;
  final String code;
  final String? warehouseName;

  const StorageLocation({required this.id, required this.code, this.warehouseName});

  factory StorageLocation.fromJson(Map<String, dynamic> j) =>
      StorageLocation(id: j['id'].toString(), code: _str(j['code']) ?? '—', warehouseName: _str(j['warehouse_name']));
}
