/// Models for §38 Manufacturing features: Lab, IoT, Energy, Compliance,
/// Standards, Trade, Parks, AI Manufacturing, Excise Stamps, Sector Templates.

class S38GenericItem {
  final String id;
  final String? name;
  final String? status;
  final String? createdAt;
  final Map<String, dynamic> raw;

  const S38GenericItem({
    required this.id,
    this.name,
    this.status,
    this.createdAt,
    required this.raw,
  });

  factory S38GenericItem.fromJson(Map<String, dynamic> j) => S38GenericItem(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? j['method_name']?.toString() ?? j['reference']?.toString() ?? j['device_name']?.toString() ?? '',
        status: j['status']?.toString() ?? j['state']?.toString(),
        createdAt: j['created_at']?.toString(),
        raw: j,
      );

  String field(String key) => raw[key]?.toString() ?? '';
  double number(String key) => double.tryParse(raw[key]?.toString() ?? '') ?? 0;
}

class S38Page {
  final List<S38GenericItem> items;
  final int total;
  final int page;

  const S38Page(this.items, this.total, this.page);

  bool get hasMore => items.isNotEmpty && page * 40 < total;

  factory S38Page.fromJson(Map<String, dynamic> j) {
    final data = (j['data'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(S38GenericItem.fromJson)
        .toList();
    final meta = j['meta'] is Map ? j['meta'] as Map : const {};
    return S38Page(
      data,
      int.tryParse('${meta['total'] ?? data.length}') ?? data.length,
      int.tryParse('${meta['page'] ?? 1}') ?? 1,
    );
  }
}
