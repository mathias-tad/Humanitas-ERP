double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
int _int(dynamic v) => v == null ? 0 : (v is int ? v : int.tryParse(v.toString()) ?? 0);
String _str(dynamic v) => v?.toString() ?? '';
String? _strN(dynamic v) => v?.toString();

class WorkCenter {
  final String id;
  final String name;
  final String? code;
  final String? description;
  final double capacity;
  final double costPerHour;
  final double setupTime;
  final double cleanupTime;
  final String? companyId;
  final String? branchId;
  final bool isActive;
  final int activeWorkOrders;
  final String? createdAt;

  const WorkCenter({
    required this.id,
    required this.name,
    this.code,
    this.description,
    this.capacity = 1,
    this.costPerHour = 0,
    this.setupTime = 0,
    this.cleanupTime = 0,
    this.companyId,
    this.branchId,
    this.isActive = true,
    this.activeWorkOrders = 0,
    this.createdAt,
  });

  factory WorkCenter.fromJson(Map<String, dynamic> j) => WorkCenter(
        id: _str(j['id']),
        name: _str(j['name']),
        code: _strN(j['code']),
        description: _strN(j['description']),
        capacity: _num(j['capacity']),
        costPerHour: _num(j['cost_per_hour']),
        setupTime: _num(j['setup_time']),
        cleanupTime: _num(j['cleanup_time']),
        companyId: _strN(j['company_id']),
        branchId: _strN(j['branch_id']),
        isActive: j['is_active'] != false,
        activeWorkOrders: _int(j['active_work_orders']),
        createdAt: _strN(j['created_at']),
      );

  Map<String, dynamic> toJson() => {
        'name': name,
        if (code != null) 'code': code,
        if (description != null) 'description': description,
        'capacity': capacity,
        'cost_per_hour': costPerHour,
        'setup_time': setupTime,
        'cleanup_time': cleanupTime,
      };
}

class WorkCenterPage {
  final List<WorkCenter> items;
  final int total;
  final int page;

  const WorkCenterPage(this.items, this.total, this.page);

  bool get hasMore => items.isNotEmpty && page * 40 < total;

  factory WorkCenterPage.fromJson(Map<String, dynamic> j) {
    final data = (j['data'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(WorkCenter.fromJson)
        .toList();
    final meta = j['meta'] is Map ? j['meta'] as Map : const {};
    return WorkCenterPage(
      data,
      int.tryParse('${meta['total'] ?? data.length}') ?? data.length,
      int.tryParse('${meta['page'] ?? 1}') ?? 1,
    );
  }
}
