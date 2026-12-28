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
          if (moId != null) 'manufacturing_order_id': moId,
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
            await _dio.get('/manufacturing/quality', queryParameters: {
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
            await _dio.post('/manufacturing/quality', data: data);
        return QualityCheck.fromJson(_asMap(res.data));
      }, 'Could not record the quality check');

  // ── Scrap ───────────────────────────────────────────────────────

  Future<void> scrapFromMo({
    required String moId,
    required String productId,
    required double quantity,
    required String reason,
    String? notes,
  }) =>
      _call(() async {
        await _dio.post('/manufacturing/scrap', data: {
          'manufacturing_order_id': moId,
          'product_id': productId,
          'quantity': quantity,
          'reason': reason,
          if (notes != null) 'notes': notes,
        });
      }, 'Could not create scrap record');

  // ── Reports ─────────────────────────────────────────────────────

  Future<Map<String, dynamic>> getReports({String? period}) =>
      _call(() async {
        final res =
            await _dio.get('/manufacturing/reports', queryParameters: {
          if (period != null) 'period': period,
        });
        return _asMap(res.data);
      }, 'Could not load manufacturing reports');

  // ── Settings ────────────────────────────────────────────────────

  Future<Map<String, dynamic>> getSettings() => _call(() async {
        final res = await _dio.get('/manufacturing/settings');
        return _asMap(res.data);
      }, 'Could not load manufacturing settings');
}
