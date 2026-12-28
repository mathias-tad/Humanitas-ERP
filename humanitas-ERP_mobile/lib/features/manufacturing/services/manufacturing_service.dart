import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/bom.dart';
import '../models/manufacturing_order.dart';
import '../models/quality_check.dart';
import '../models/work_center.dart';
import '../models/work_order.dart';

class ManufacturingApiException implements Exception {
  final String message;
  const ManufacturingApiException(this.message);
  @override
  String toString() => message;
}

/// Manufacturing API (tenant backend). The company/branch switcher's headers go with every call.
class ManufacturingRepository {
  final ApiClient _apiClient;
  ManufacturingRepository(this._apiClient);

  Dio get _dio => _apiClient.dio;

  Future<T> _call<T>(Future<T> Function() run, String fallback) async {
    try {
      return await run();
    } on DioException catch (e) {
      final data = e.response?.data;
      var message = fallback;
      if (data is Map && data['message'] != null) {
        final m = data['message'];
        message = m is List ? m.join('\n') : m.toString();
      } else if (e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout) {
        message = 'No connection to the server. Check your internet and try again.';
      }
      throw ManufacturingApiException(message);
    }
  }

  Map<String, dynamic> _asMap(dynamic d) =>
      d is Map<String, dynamic> ? d : const {};

  // ── Manufacturing Orders ────────────────────────────────────────

  Future<ManufacturingOrderPage> listOrders({
    String? search,
    String? state,
    int page = 1,
  }) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/orders', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (state != null && state.isNotEmpty) 'state': state,
          'page': page,
          'limit': 40,
        });
        return ManufacturingOrderPage.fromJson(_asMap(res.data));
      }, 'Could not load manufacturing orders');

  Future<ManufacturingOrder> getOrder(String id) => _call(() async {
        final res = await _dio.get('/manufacturing/orders/$id');
        return ManufacturingOrder.fromJson(_asMap(res.data));
      }, 'Could not load the manufacturing order');

  Future<ManufacturingOrder> createOrder(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/orders', data: data);
        return ManufacturingOrder.fromJson(_asMap(res.data));
      }, 'Could not create the manufacturing order');

  Future<ManufacturingOrder> updateOrder(
      String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/orders/$id', data: data);
        return ManufacturingOrder.fromJson(_asMap(res.data));
      }, 'Could not update the manufacturing order');

  Future<ManufacturingOrder> confirmOrder(String id) => _call(() async {
        final res =
            await _dio.post('/manufacturing/orders/$id/confirm');
        return ManufacturingOrder.fromJson(_asMap(res.data));
      }, 'Could not confirm the order');

  Future<ManufacturingOrder> startOrder(String id) => _call(() async {
        final res =
            await _dio.post('/manufacturing/orders/$id/start');
        return ManufacturingOrder.fromJson(_asMap(res.data));
      }, 'Could not start the order');

  Future<ManufacturingOrder> produceOrder(
      String id, {double? quantity}) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/orders/$id/produce',
            data: {if (quantity != null) 'quantity': quantity});
        return ManufacturingOrder.fromJson(_asMap(res.data));
      }, 'Could not record production');

  Future<ManufacturingOrder> markDone(String id) => _call(() async {
        final res =
            await _dio.post('/manufacturing/orders/$id/done');
        return ManufacturingOrder.fromJson(_asMap(res.data));
      }, 'Could not mark the order done');

  Future<ManufacturingOrder> cancelOrder(String id) => _call(() async {
        final res =
            await _dio.post('/manufacturing/orders/$id/cancel');
        return ManufacturingOrder.fromJson(_asMap(res.data));
      }, 'Could not cancel the order');

  // ── Bills of Materials ──────────────────────────────────────────

  Future<BomPage> listBoms({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/boms', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page,
          'limit': 40,
        });
        return BomPage.fromJson(_asMap(res.data));
      }, 'Could not load bills of materials');

  Future<Bom> getBom(String id) => _call(() async {
        final res = await _dio.get('/manufacturing/boms/$id');
        return Bom.fromJson(_asMap(res.data));
      }, 'Could not load the bill of materials');

  /// The active BoMs of one product, the current one first (for a new order).
  Future<List<Bom>> listBomsForProduct(String productId) => _call(() async {
        final res = await _dio.get('/manufacturing/boms', queryParameters: {
          'product_id': productId,
          'active_only': true,
          'limit': 50,
        });
        return BomPage.fromJson(_asMap(res.data)).items;
      }, 'Could not load the bills of materials');

  /// Warehouse stock locations to choose from (internal locations only).
  Future<List<({String id, String name})>> searchLocations(String q) => _call(() async {
        final res = await _dio.get('/inventory/locations', queryParameters: {
          'usage': 'internal',
          if (q.trim().isNotEmpty) 'search': q.trim(),
        });
        final raw = res.data;
        final data = raw is Map ? raw['data'] : raw;
        if (data is! List) return const <({String id, String name})>[];
        return data.whereType<Map<String, dynamic>>().map((l) {
          final code = l['code']?.toString();
          final name = l['name']?.toString() ?? '';
          return (id: l['id'].toString(), name: code != null && code.isNotEmpty ? code : name);
        }).toList();
      }, 'Could not load locations');

  /// Products to choose from (the shared product catalog).
  Future<List<({String id, String name, String? sku})>> searchProducts(String q) => _call(() async {
        final res = await _dio.get('/products', queryParameters: {
          if (q.trim().isNotEmpty) 'q': q.trim(),
          'limit': 30,
        });
        final data = res.data is Map ? (res.data as Map)['data'] : null;
        if (data is! List) return const <({String id, String name, String? sku})>[];
        return data
            .whereType<Map<String, dynamic>>()
            .map((p) => (id: p['id'].toString(), name: p['name']?.toString() ?? '', sku: p['sku']?.toString()))
            .toList();
      }, 'Could not load products');

  Future<Bom> createBom(Map<String, dynamic> data) => _call(() async {
        final res = await _dio.post('/manufacturing/boms', data: data);
        return Bom.fromJson(_asMap(res.data));
      }, 'Could not create the bill of materials');

  // ── Work Centers ────────────────────────────────────────────────

  Future<WorkCenterPage> listWorkCenters({
    String? search,
    int page = 1,
  }) =>
      _call(() async {
        final res =
            await _dio.get('/manufacturing/work-centers', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page,
          'limit': 40,
        });
        return WorkCenterPage.fromJson(_asMap(res.data));
      }, 'Could not load work centers');

  Future<WorkCenter> createWorkCenter(Map<String, dynamic> data) =>
      _call(() async {
        final res =
            await _dio.post('/manufacturing/work-centers', data: data);
        return WorkCenter.fromJson(_asMap(res.data));
      }, 'Could not create the work center');

  // ── Work Orders ─────────────────────────────────────────────────

  Future<WorkOrderPage> listWorkOrders({
    String? search,
    String? state,
    String? moId,
    int page = 1,
  }) =>
      _call(() async {
        final res =
            await _dio.get('/manufacturing/work-orders', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (state != null && state.isNotEmpty) 'state': state,
          if (moId != null) 'mo_id': moId,
          'page': page,
          'limit': 40,
        });
        return WorkOrderPage.fromJson(_asMap(res.data));
      }, 'Could not load work orders');

  Future<WorkOrder> startWorkOrder(String id) => _call(() async {
        final res =
            await _dio.post('/manufacturing/work-orders/$id/start');
        return WorkOrder.fromJson(_asMap(res.data));
      }, 'Could not start the work order');

  Future<WorkOrder> pauseWorkOrder(String id) => _call(() async {
        final res =
            await _dio.post('/manufacturing/work-orders/$id/pause');
        return WorkOrder.fromJson(_asMap(res.data));
      }, 'Could not pause the work order');

  Future<WorkOrder> finishWorkOrder(String id) => _call(() async {
        final res =
            await _dio.post('/manufacturing/work-orders/$id/finish');
        return WorkOrder.fromJson(_asMap(res.data));
      }, 'Could not finish the work order');

  // ── Quality Checks ──────────────────────────────────────────────

  Future<QualityCheckPage> listQualityChecks({
    String? search,
    String? result,
    int page = 1,
  }) =>
      _call(() async {
        final res =
            await _dio.get('/manufacturing/quality/checks', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (result != null && result.isNotEmpty) 'result': result,
          'page': page,
          'limit': 40,
        });
        return QualityCheckPage.fromJson(_asMap(res.data));
      }, 'Could not load quality checks');

  Future<QualityCheck> recordQualityCheck(Map<String, dynamic> data) =>
      _call(() async {
        final res =
            await _dio.post('/manufacturing/quality/checks', data: data);
        return QualityCheck.fromJson(_asMap(res.data));
      }, 'Could not record the quality check');

  // ── Scrap ───────────────────────────────────────────────────────

  /// Scraps a product from an order: the scrap is created, then confirmed so the stock moves
  /// to the warehouse's scrap location (Odoo validates a scrap at once).
  Future<void> scrapFromMo({
    required String moId,
    required String productId,
    required double quantity,
    required String reason,
    String? notes,
  }) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/scrap', data: {
          'mo_id': moId,
          'product_id': productId,
          'quantity': quantity,
          'reason': [reason, if (notes != null && notes.trim().isNotEmpty) notes.trim()].join(' · '),
        });
        final id = _asMap(res.data)['id'];
        if (id != null) await _dio.post('/manufacturing/scrap/$id/confirm');
      }, 'Could not scrap the product');

  // ── Reports ─────────────────────────────────────────────────────

  /// The combined report. [period] is today | week | month | quarter, or null for all time;
  /// the server takes a from/to date range.
  Future<Map<String, dynamic>> getReports({String? period, DateTime? now}) =>
      _call(() async {
        final range = reportRange(period, now ?? DateTime.now());
        final res = await _dio.get('/manufacturing/reports', queryParameters: {
          'from': range.from,
          'to': range.to,
        });
        return _asMap(res.data);
      }, 'Could not load manufacturing reports');

  // ── Settings ────────────────────────────────────────────────────

  Future<Map<String, dynamic>> getSettings() => _call(() async {
        final res = await _dio.get('/manufacturing/settings');
        return _asMap(res.data);
      }, 'Could not load manufacturing settings');
}

String _ymd(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// The from/to dates (YYYY-MM-DD) of a report period. The week starts on Monday.
({String from, String to}) reportRange(String? period, DateTime now) {
  final today = DateTime(now.year, now.month, now.day);
  final from = switch (period) {
    'today' => today,
    'week' => today.subtract(Duration(days: today.weekday - 1)),
    'month' => DateTime(today.year, today.month, 1),
    'quarter' => DateTime(today.year, ((today.month - 1) ~/ 3) * 3 + 1, 1),
    _ => DateTime(2000, 1, 1),
  };
  return (from: _ymd(from), to: _ymd(today));
}
