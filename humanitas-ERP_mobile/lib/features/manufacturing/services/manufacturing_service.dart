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

  // ── Subcontracting ──────────────────────────────────────────────

  Future<GenericPage> listSubcontractingOrders({
    String? search, String? state, int page = 1,
  }) => _call(() async {
        final res = await _dio.get('/manufacturing/subcontracting/orders', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (state != null && state.isNotEmpty) 'state': state,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load subcontracting orders');

  Future<Map<String, dynamic>> createSubcontractingOrder(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/subcontracting/orders', data: data);
        return _asMap(res.data);
      }, 'Could not create subcontracting order');

  Future<Map<String, dynamic>> sendSubcontractingOrder(String id) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/subcontracting/orders/$id/send');
        return _asMap(res.data);
      }, 'Could not send the order');

  Future<Map<String, dynamic>> receiveSubcontractingOrder(String id, {double? quantity}) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/subcontracting/orders/$id/receive',
            data: {if (quantity != null) 'received_qty': quantity});
        return _asMap(res.data);
      }, 'Could not receive the order');

  Future<Map<String, dynamic>> cancelSubcontractingOrder(String id) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/subcontracting/orders/$id/cancel');
        return _asMap(res.data);
      }, 'Could not cancel the order');

  // ── Quality: Non-Conformances ───────────────────────────────────

  Future<GenericPage> listNonConformances({
    String? search, String? state, String? severity, int page = 1,
  }) => _call(() async {
        final res = await _dio.get('/manufacturing/quality/non-conformances', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (state != null && state.isNotEmpty) 'state': state,
          if (severity != null && severity.isNotEmpty) 'severity': severity,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load non-conformances');

  Future<Map<String, dynamic>> createNonConformance(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/quality/non-conformances', data: data);
        return _asMap(res.data);
      }, 'Could not create non-conformance');

  Future<Map<String, dynamic>> updateNonConformance(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.put('/manufacturing/quality/non-conformances/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update non-conformance');

  // ── Quality: CAPA ───────────────────────────────────────────────

  Future<GenericPage> listCapa({
    String? search, String? state, String? capaType, int page = 1,
  }) => _call(() async {
        final res = await _dio.get('/manufacturing/quality/capa', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (state != null && state.isNotEmpty) 'state': state,
          if (capaType != null && capaType.isNotEmpty) 'capa_type': capaType,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load CAPAs');

  Future<Map<String, dynamic>> createCapa(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/quality/capa', data: data);
        return _asMap(res.data);
      }, 'Could not create CAPA');

  Future<Map<String, dynamic>> updateCapa(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.put('/manufacturing/quality/capa/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update CAPA');

  // ── Maintenance: Equipment ──────────────────────────────────────

  Future<GenericPage> listEquipment({
    String? search, String? status, int page = 1,
  }) => _call(() async {
        final res = await _dio.get('/manufacturing/maintenance/equipment', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (status != null && status.isNotEmpty) 'status': status,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load equipment');

  Future<Map<String, dynamic>> createEquipment(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/maintenance/equipment', data: data);
        return _asMap(res.data);
      }, 'Could not create equipment');

  Future<Map<String, dynamic>> updateEquipment(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.put('/manufacturing/maintenance/equipment/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update equipment');

  Future<void> deleteEquipment(String id) =>
      _call(() async {
        await _dio.delete('/manufacturing/maintenance/equipment/$id');
      }, 'Could not delete equipment');

  /// Report a machine as down. Company/branch headers are sent by the ApiClient.
  Future<void> reportEquipmentDown(
    String equipmentId,
    String description, {
    String? priority,
  }) =>
      _call(() async {
        await _dio.post(
          '/manufacturing/equipment/$equipmentId/report-down',
          data: {
            'description': description,
            if (priority != null) 'priority': priority,
          },
        );
      }, 'Could not report machine down');

  // ── Maintenance: Requests ───────────────────────────────────────

  Future<GenericPage> listMaintenanceRequests({
    String? search, String? state, String? requestType, String? priority, int page = 1,
  }) => _call(() async {
        final res = await _dio.get('/manufacturing/maintenance/requests', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (state != null && state.isNotEmpty) 'state': state,
          if (requestType != null && requestType.isNotEmpty) 'request_type': requestType,
          if (priority != null && priority.isNotEmpty) 'priority': priority,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load maintenance requests');

  Future<Map<String, dynamic>> createMaintenanceRequest(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/maintenance/requests', data: data);
        return _asMap(res.data);
      }, 'Could not create maintenance request');

  Future<Map<String, dynamic>> updateMaintenanceRequest(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.put('/manufacturing/maintenance/requests/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update maintenance request');

  // ── Maintenance: Preventive Schedules ───────────────────────────

  Future<GenericPage> listPreventiveSchedules({
    String? search, int page = 1,
  }) => _call(() async {
        final res = await _dio.get('/manufacturing/maintenance/preventive-schedules', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load preventive schedules');

  Future<GenericPage> listDueSchedules() => _call(() async {
        final res = await _dio.get('/manufacturing/maintenance/preventive-schedules/due');
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load due schedules');

  Future<Map<String, dynamic>> createPreventiveSchedule(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/maintenance/preventive-schedules', data: data);
        return _asMap(res.data);
      }, 'Could not create preventive schedule');

  Future<Map<String, dynamic>> updatePreventiveSchedule(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.put('/manufacturing/maintenance/preventive-schedules/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update preventive schedule');

  Future<void> deletePreventiveSchedule(String id) =>
      _call(() async {
        await _dio.delete('/manufacturing/maintenance/preventive-schedules/$id');
      }, 'Could not delete preventive schedule');

  // ── Maintenance: OEE ────────────────────────────────────────────

  Future<GenericPage> listOeeSnapshots({int page = 1}) => _call(() async {
        final res = await _dio.get('/manufacturing/maintenance/oee', queryParameters: {
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load OEE snapshots');

  Future<Map<String, dynamic>> recordOeeSnapshot(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/maintenance/oee', data: data);
        return _asMap(res.data);
      }, 'Could not record OEE snapshot');

  // ── PLM: ECOs ───────────────────────────────────────────────────

  Future<GenericPage> listEcos({
    String? search, String? state, int page = 1,
  }) => _call(() async {
        final res = await _dio.get('/manufacturing/plm/ecos', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (state != null && state.isNotEmpty) 'state': state,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load ECOs');

  Future<Map<String, dynamic>> getEco(String id) => _call(() async {
        final res = await _dio.get('/manufacturing/plm/ecos/$id');
        return _asMap(res.data);
      }, 'Could not load ECO');

  Future<Map<String, dynamic>> createEco(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/plm/ecos', data: data);
        return _asMap(res.data);
      }, 'Could not create ECO');

  Future<Map<String, dynamic>> updateEco(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.put('/manufacturing/plm/ecos/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update ECO');

  Future<Map<String, dynamic>> addEcoLine(String ecoId, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/plm/ecos/$ecoId/lines', data: data);
        return _asMap(res.data);
      }, 'Could not add ECO line');

  // ── PLM: BoM Versions ──────────────────────────────────────────

  Future<GenericPage> listBomVersions({
    String? bomId, String? state, int page = 1,
  }) => _call(() async {
        final res = await _dio.get('/manufacturing/plm/bom-versions', queryParameters: {
          if (bomId != null && bomId.isNotEmpty) 'bom_id': bomId,
          if (state != null && state.isNotEmpty) 'state': state,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load BoM versions');

  Future<Map<String, dynamic>> createBomVersion(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/plm/bom-versions', data: data);
        return _asMap(res.data);
      }, 'Could not create BoM version');

  Future<Map<String, dynamic>> updateBomVersion(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.put('/manufacturing/plm/bom-versions/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update BoM version');

  // ── PLM: Process Recipes ────────────────────────────────────────

  Future<GenericPage> listProcessRecipes({
    String? search, int page = 1,
  }) => _call(() async {
        final res = await _dio.get('/manufacturing/plm/recipes', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load process recipes');

  Future<Map<String, dynamic>> getProcessRecipe(String id) => _call(() async {
        final res = await _dio.get('/manufacturing/plm/recipes/$id');
        return _asMap(res.data);
      }, 'Could not load process recipe');

  Future<Map<String, dynamic>> createProcessRecipe(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/plm/recipes', data: data);
        return _asMap(res.data);
      }, 'Could not create process recipe');

  Future<Map<String, dynamic>> updateProcessRecipe(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.put('/manufacturing/plm/recipes/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update process recipe');

  Future<void> deleteProcessRecipe(String id) =>
      _call(() async {
        await _dio.delete('/manufacturing/plm/recipes/$id');
      }, 'Could not delete process recipe');

  // ── Ethiopia: Production Certificates ───────────────────────────

  Future<GenericPage> listProductionCertificates({
    String? search, String? status, int page = 1,
  }) => _call(() async {
        final res = await _dio.get('/manufacturing/ethiopia/certificates', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (status != null && status.isNotEmpty) 'status': status,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load production certificates');

  Future<Map<String, dynamic>> createProductionCertificate(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/ethiopia/certificates', data: data);
        return _asMap(res.data);
      }, 'Could not create production certificate');

  Future<Map<String, dynamic>> updateProductionCertificate(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.put('/manufacturing/ethiopia/certificates/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update production certificate');

  // ── Ethiopia: Label Templates ───────────────────────────────────

  Future<GenericPage> listLabelTemplates({
    String? search, String? labelType, int page = 1,
  }) => _call(() async {
        final res = await _dio.get('/manufacturing/ethiopia/label-templates', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (labelType != null && labelType.isNotEmpty) 'type': labelType,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load label templates');

  Future<Map<String, dynamic>> createLabelTemplate(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/ethiopia/label-templates', data: data);
        return _asMap(res.data);
      }, 'Could not create label template');

  Future<Map<String, dynamic>> updateLabelTemplate(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.put('/manufacturing/ethiopia/label-templates/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update label template');

  Future<void> deleteLabelTemplate(String id) =>
      _call(() async {
        await _dio.delete('/manufacturing/ethiopia/label-templates/$id');
      }, 'Could not delete label template');

  // ── Ethiopia: Local Units ───────────────────────────────────────

  Future<GenericPage> listLocalUnits({
    String? search, int page = 1,
  }) => _call(() async {
        final res = await _dio.get('/manufacturing/ethiopia/local-units', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load local units');

  Future<Map<String, dynamic>> createLocalUnit(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/ethiopia/local-units', data: data);
        return _asMap(res.data);
      }, 'Could not create local unit');

  Future<Map<String, dynamic>> updateLocalUnit(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.put('/manufacturing/ethiopia/local-units/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update local unit');

  Future<void> deleteLocalUnit(String id) =>
      _call(() async {
        await _dio.delete('/manufacturing/ethiopia/local-units/$id');
      }, 'Could not delete local unit');

  // ── Reports (Advanced) ──────────────────────────────────────────

  Future<Map<String, dynamic>> getQualityReport() => _call(() async {
        final res = await _dio.get('/manufacturing/reports/quality');
        return _asMap(res.data);
      }, 'Could not load quality report');

  Future<Map<String, dynamic>> getMaintenanceReport() => _call(() async {
        final res = await _dio.get('/manufacturing/reports/maintenance');
        return _asMap(res.data);
      }, 'Could not load maintenance report');

  Future<Map<String, dynamic>> getOeeTrendReport() => _call(() async {
        final res = await _dio.get('/manufacturing/reports/oee-trend');
        return _asMap(res.data);
      }, 'Could not load OEE trend report');

  // ── Lab: Test Methods ──────────────────────────────────────────

  Future<GenericPage> listLabTestMethods({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/lab/test-methods', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load test methods');

  Future<Map<String, dynamic>> createLabTestMethod(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/lab/test-methods', data: data);
        return _asMap(res.data);
      }, 'Could not create test method');

  Future<Map<String, dynamic>> updateLabTestMethod(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/lab/test-methods/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update test method');

  Future<void> deleteLabTestMethod(String id) =>
      _call(() async {
        await _dio.delete('/manufacturing/lab/test-methods/$id');
      }, 'Could not delete test method');

  // ── Lab: Specifications ────────────────────────────────────────

  Future<GenericPage> listLabSpecifications({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/lab/specifications', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load specifications');

  Future<Map<String, dynamic>> createLabSpecification(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/lab/specifications', data: data);
        return _asMap(res.data);
      }, 'Could not create specification');

  Future<Map<String, dynamic>> updateLabSpecification(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/lab/specifications/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update specification');

  Future<void> deleteLabSpecification(String id) =>
      _call(() async {
        await _dio.delete('/manufacturing/lab/specifications/$id');
      }, 'Could not delete specification');

  // ── Lab: Stability Studies ─────────────────────────────────────

  Future<GenericPage> listStabilityStudies({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/lab/stability-studies', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load stability studies');

  Future<Map<String, dynamic>> createStabilityStudy(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/lab/stability-studies', data: data);
        return _asMap(res.data);
      }, 'Could not create stability study');

  Future<Map<String, dynamic>> updateStabilityStudy(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/lab/stability-studies/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update stability study');

  Future<Map<String, dynamic>> addStabilityResult(String studyId, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/lab/stability-studies/$studyId/results', data: data);
        return _asMap(res.data);
      }, 'Could not add stability result');

  // ── Lab: Retained Samples ──────────────────────────────────────

  Future<GenericPage> listRetainedSamples({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/lab/retained-samples', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load retained samples');

  Future<Map<String, dynamic>> createRetainedSample(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/lab/retained-samples', data: data);
        return _asMap(res.data);
      }, 'Could not create retained sample');

  Future<Map<String, dynamic>> updateRetainedSample(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/lab/retained-samples/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update retained sample');

  Future<void> disposeRetainedSample(String id, Map<String, dynamic> data) =>
      _call(() async {
        await _dio.post('/manufacturing/lab/retained-samples/$id/dispose', data: data);
      }, 'Could not dispose retained sample');

  // ── IoT: Devices ───────────────────────────────────────────────

  Future<GenericPage> listIotDevices({String? search, String? protocol, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/iot/devices', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (protocol != null && protocol.isNotEmpty) 'protocol': protocol,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load IoT devices');

  Future<Map<String, dynamic>> createIotDevice(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/iot/devices', data: data);
        return _asMap(res.data);
      }, 'Could not create IoT device');

  Future<Map<String, dynamic>> updateIotDevice(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/iot/devices/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update IoT device');

  Future<void> deleteIotDevice(String id) =>
      _call(() async {
        await _dio.delete('/manufacturing/iot/devices/$id');
      }, 'Could not delete IoT device');

  Future<GenericPage> listIotReadings(String deviceId, {int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/iot/devices/$deviceId/readings', queryParameters: {
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load readings');

  Future<Map<String, dynamic>> ingestIotReading(String deviceId, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/iot/devices/$deviceId/readings', data: data);
        return _asMap(res.data);
      }, 'Could not ingest reading');

  /// All IoT readings across devices (most recent first).
  Future<GenericPage> listAllIotReadings({int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/iot/readings', queryParameters: {
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load IoT readings');

  // ── IoT: Alerts ────────────────────────────────────────────────

  Future<GenericPage> listIotAlerts({String? severity, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/iot/alerts', queryParameters: {
          if (severity != null && severity.isNotEmpty) 'severity': severity,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load IoT alerts');

  Future<void> acknowledgeIotAlert(String id) =>
      _call(() async {
        await _dio.patch('/manufacturing/iot/alerts/$id/acknowledge');
      }, 'Could not acknowledge alert');

  Future<void> resolveIotAlert(String id) =>
      _call(() async {
        await _dio.patch('/manufacturing/iot/alerts/$id/resolve');
      }, 'Could not resolve alert');

  // ── IoT: Alert Rules ───────────────────────────────────────────

  Future<GenericPage> listIotAlertRules({int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/iot/alert-rules', queryParameters: {
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load alert rules');

  Future<Map<String, dynamic>> createIotAlertRule(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/iot/alert-rules', data: data);
        return _asMap(res.data);
      }, 'Could not create alert rule');

  Future<void> deleteIotAlertRule(String id) =>
      _call(() async {
        await _dio.delete('/manufacturing/iot/alert-rules/$id');
      }, 'Could not delete alert rule');

  // ── Energy: Meters ─────────────────────────────────────────────

  Future<GenericPage> listEnergyMeters({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/energy/meters', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load energy meters');

  Future<Map<String, dynamic>> createEnergyMeter(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/energy/meters', data: data);
        return _asMap(res.data);
      }, 'Could not create energy meter');

  Future<Map<String, dynamic>> updateEnergyMeter(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/energy/meters/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update energy meter');

  Future<void> deleteEnergyMeter(String id) =>
      _call(() async {
        await _dio.delete('/manufacturing/energy/meters/$id');
      }, 'Could not delete energy meter');

  Future<Map<String, dynamic>> addEnergyReading(String meterId, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/energy/meters/$meterId/readings', data: data);
        return _asMap(res.data);
      }, 'Could not add energy reading');

  /// All energy meter readings (most recent first).
  Future<GenericPage> listEnergyReadings({int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/energy/readings', queryParameters: {
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load energy readings');

  /// Energy cost allocations per work center / product.
  Future<GenericPage> listEnergyAllocations({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/energy/allocations', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load energy allocations');

  Future<Map<String, dynamic>> createEnergyAllocation(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/energy/allocations', data: data);
        return _asMap(res.data);
      }, 'Could not create energy allocation');

  // ── Energy: Generator Logs ─────────────────────────────────────

  Future<GenericPage> listGeneratorLogs({int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/energy/generator-logs', queryParameters: {
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load generator logs');

  Future<Map<String, dynamic>> addGeneratorLog(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/energy/generator-logs', data: data);
        return _asMap(res.data);
      }, 'Could not add generator log');

  // ── Energy: Reports ────────────────────────────────────────────

  Future<Map<String, dynamic>> getEnergyCostPerUnit({String? from, String? to}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/energy/reports/cost-per-unit', queryParameters: {
          if (from != null) 'from': from,
          if (to != null) 'to': to,
        });
        return _asMap(res.data);
      }, 'Could not load energy cost report');

  // ── Compliance: Batch Records ──────────────────────────────────

  Future<GenericPage> listBatchRecords({String? search, String? status, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/compliance/batch-records', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (status != null && status.isNotEmpty) 'status': status,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load batch records');

  Future<Map<String, dynamic>> createBatchRecord(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/compliance/batch-records', data: data);
        return _asMap(res.data);
      }, 'Could not create batch record');

  Future<Map<String, dynamic>> updateBatchRecord(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/compliance/batch-records/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update batch record');

  Future<void> approveBatchRecord(String id) =>
      _call(() async {
        await _dio.post('/manufacturing/compliance/batch-records/$id/approve');
      }, 'Could not approve batch record');

  // ── Compliance: Cleaning Logs ──────────────────────────────────

  Future<GenericPage> listCleaningLogs({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/compliance/cleaning-logs', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load cleaning logs');

  Future<Map<String, dynamic>> createCleaningLog(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/compliance/cleaning-logs', data: data);
        return _asMap(res.data);
      }, 'Could not create cleaning log');

  Future<void> verifyCleaningLog(String id, Map<String, dynamic> data) =>
      _call(() async {
        await _dio.post('/manufacturing/compliance/cleaning-logs/$id/verify', data: data);
      }, 'Could not verify cleaning log');

  // ── Compliance: Calibration ────────────────────────────────────

  Future<GenericPage> listCalibrationRecords({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/compliance/calibration', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load calibration records');

  Future<Map<String, dynamic>> createCalibrationRecord(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/compliance/calibration', data: data);
        return _asMap(res.data);
      }, 'Could not create calibration record');

  Future<Map<String, dynamic>> updateCalibrationRecord(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/compliance/calibration/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update calibration record');

  // ── Compliance: Deviations ─────────────────────────────────────

  Future<GenericPage> listDeviationLogs({String? search, String? severity, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/compliance/deviations', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          if (severity != null && severity.isNotEmpty) 'severity': severity,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load deviation logs');

  Future<Map<String, dynamic>> createDeviationLog(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/compliance/deviations', data: data);
        return _asMap(res.data);
      }, 'Could not create deviation log');

  Future<Map<String, dynamic>> updateDeviationLog(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/compliance/deviations/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update deviation log');

  Future<void> resolveDeviationLog(String id, Map<String, dynamic> data) =>
      _call(() async {
        await _dio.post('/manufacturing/compliance/deviations/$id/resolve', data: data);
      }, 'Could not resolve deviation');

  // ── Compliance: Environmental Monitoring ───────────────────────

  Future<GenericPage> listEnvironmentalMonitoring({int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/compliance/environmental', queryParameters: {
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load environmental readings');

  Future<Map<String, dynamic>> addEnvironmentalReading(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/compliance/environmental', data: data);
        return _asMap(res.data);
      }, 'Could not add environmental reading');

  // ── Compliance: Product Registrations ──────────────────────────

  Future<GenericPage> listProductRegistrations({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/compliance/registrations', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load product registrations');

  Future<Map<String, dynamic>> createProductRegistration(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/compliance/registrations', data: data);
        return _asMap(res.data);
      }, 'Could not create product registration');

  Future<Map<String, dynamic>> updateProductRegistration(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/compliance/registrations/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update product registration');

  // ── Standards: Product Standards ───────────────────────────────

  Future<GenericPage> listProductStandards({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/standards/product-standards', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load product standards');

  Future<Map<String, dynamic>> createProductStandard(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/standards/product-standards', data: data);
        return _asMap(res.data);
      }, 'Could not create product standard');

  Future<Map<String, dynamic>> updateProductStandard(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/standards/product-standards/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update product standard');

  Future<void> deleteProductStandard(String id) =>
      _call(() async {
        await _dio.delete('/manufacturing/standards/product-standards/$id');
      }, 'Could not delete product standard');

  // ── Standards: ES Mark Authorizations ──────────────────────────

  Future<GenericPage> listEsMarkAuthorizations({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/standards/es-marks', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load ES mark authorizations');

  Future<Map<String, dynamic>> createEsMarkAuthorization(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/standards/es-marks', data: data);
        return _asMap(res.data);
      }, 'Could not create ES mark authorization');

  Future<Map<String, dynamic>> updateEsMarkAuthorization(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/standards/es-marks/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update ES mark authorization');

  // ── Standards: Conformity Certificates ─────────────────────────

  Future<GenericPage> listConformityCertificates({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/standards/conformity-certificates', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load conformity certificates');

  Future<Map<String, dynamic>> createConformityCertificate(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/standards/conformity-certificates', data: data);
        return _asMap(res.data);
      }, 'Could not create conformity certificate');

  Future<Map<String, dynamic>> updateConformityCertificate(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/standards/conformity-certificates/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update conformity certificate');

  // ── Standards: Metrology Records ───────────────────────────────

  Future<GenericPage> listMetrologyRecords({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/standards/metrology', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load metrology records');

  Future<Map<String, dynamic>> createMetrologyRecord(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/standards/metrology', data: data);
        return _asMap(res.data);
      }, 'Could not create metrology record');

  Future<Map<String, dynamic>> updateMetrologyRecord(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/standards/metrology/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update metrology record');

  // ── Standards: Accredited Lab Results ──────────────────────────

  Future<GenericPage> listAccreditedLabResults({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/standards/lab-results', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load accredited lab results');

  Future<Map<String, dynamic>> createAccreditedLabResult(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/standards/lab-results', data: data);
        return _asMap(res.data);
      }, 'Could not create accredited lab result');

  // ── Trade: LC Allocations ──────────────────────────────────────

  Future<GenericPage> listLcAllocations({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/trade/lc-allocations', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load LC allocations');

  Future<Map<String, dynamic>> createLcAllocation(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/trade/lc-allocations', data: data);
        return _asMap(res.data);
      }, 'Could not create LC allocation');

  Future<Map<String, dynamic>> updateLcAllocation(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/trade/lc-allocations/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update LC allocation');

  Future<void> deleteLcAllocation(String id) =>
      _call(() async {
        await _dio.delete('/manufacturing/trade/lc-allocations/$id');
      }, 'Could not delete LC allocation');

  // ── Trade: Customs Declarations ────────────────────────────────

  Future<GenericPage> listCustomsDeclarations({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/trade/customs', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load customs declarations');

  Future<Map<String, dynamic>> createCustomsDeclaration(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/trade/customs', data: data);
        return _asMap(res.data);
      }, 'Could not create customs declaration');

  Future<Map<String, dynamic>> updateCustomsDeclaration(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/trade/customs/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update customs declaration');


  // ── Trade: Duty Drawbacks ──────────────────────────────────────

  Future<GenericPage> listDutyDrawbacks({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/trade/duty-drawbacks', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load duty drawbacks');

  Future<Map<String, dynamic>> createDutyDrawback(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/trade/duty-drawbacks', data: data);
        return _asMap(res.data);
      }, 'Could not create duty drawback');

  Future<Map<String, dynamic>> updateDutyDrawback(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/trade/duty-drawbacks/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update duty drawback');

  // ── Trade: Export Permits ──────────────────────────────────────

  Future<GenericPage> listExportPermits({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/trade/export-permits', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load export permits');

  Future<Map<String, dynamic>> createExportPermit(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/trade/export-permits', data: data);
        return _asMap(res.data);
      }, 'Could not create export permit');

  Future<Map<String, dynamic>> updateExportPermit(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/trade/export-permits/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update export permit');

  // ── Trade: Buyer Compliance ────────────────────────────────────

  Future<GenericPage> listBuyerCompliance({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/trade/buyer-compliance', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load buyer compliance');

  Future<Map<String, dynamic>> createBuyerCompliance(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/trade/buyer-compliance', data: data);
        return _asMap(res.data);
      }, 'Could not create buyer compliance');

  Future<Map<String, dynamic>> updateBuyerCompliance(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/trade/buyer-compliance/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update buyer compliance');

  // ── Trade: Coffee Traceability ─────────────────────────────────

  Future<GenericPage> listCoffeeTraceability({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/trade/coffee-traceability', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load coffee traceability');

  Future<Map<String, dynamic>> createCoffeeTraceability(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/trade/coffee-traceability', data: data);
        return _asMap(res.data);
      }, 'Could not create coffee traceability record');

  // ── Parks: Registrations ───────────────────────────────────────

  Future<GenericPage> listParkRegistrations({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/parks/registrations', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load park registrations');

  Future<Map<String, dynamic>> createParkRegistration(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/parks/registrations', data: data);
        return _asMap(res.data);
      }, 'Could not create park registration');

  Future<Map<String, dynamic>> updateParkRegistration(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/parks/registrations/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update park registration');

  // ── Parks: Reports ─────────────────────────────────────────────

  Future<GenericPage> listParkReports({String? search, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/parks/reports', queryParameters: {
          if (search != null && search.isNotEmpty) 'search': search,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load park reports');

  Future<Map<String, dynamic>> createParkReport(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/parks/reports', data: data);
        return _asMap(res.data);
      }, 'Could not create park report');

  Future<Map<String, dynamic>> updateParkReport(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.patch('/manufacturing/parks/reports/$id', data: data);
        return _asMap(res.data);
      }, 'Could not update park report');

  Future<void> submitParkReport(String id) =>
      _call(() async {
        await _dio.post('/manufacturing/parks/reports/$id/submit');
      }, 'Could not submit park report');

  // ── Parks: Effluent Logs ───────────────────────────────────────

  Future<GenericPage> listEffluentLogs({int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/parks/effluent-logs', queryParameters: {
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load effluent logs');

  Future<Map<String, dynamic>> createEffluentLog(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/parks/effluent-logs', data: data);
        return _asMap(res.data);
      }, 'Could not create effluent log');

  // ── AI: Planning Runs ──────────────────────────────────────────

  Future<GenericPage> listAiPlanningRuns({int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/ai/planning-runs', queryParameters: {
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load AI planning runs');

  Future<Map<String, dynamic>> getAiPlanningRun(String id) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/ai/planning-runs/$id');
        return _asMap(res.data);
      }, 'Could not load planning run');

  Future<Map<String, dynamic>> requestAiPlanningRun(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/ai/planning-runs', data: data);
        return _asMap(res.data);
      }, 'Could not request AI planning run');

  // ── AI: Quality Analyses ───────────────────────────────────────

  Future<GenericPage> listAiQualityAnalyses({int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/ai/quality-analyses', queryParameters: {
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load AI quality analyses');

  Future<Map<String, dynamic>> getAiQualityAnalysis(String id) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/ai/quality-analyses/$id');
        return _asMap(res.data);
      }, 'Could not load quality analysis');

  Future<Map<String, dynamic>> requestAiQualityAnalysis(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/ai/quality-analyses', data: data);
        return _asMap(res.data);
      }, 'Could not request AI quality analysis');

  // ── Excise Stamps ──────────────────────────────────────────────

  Future<GenericPage> listExciseStamps({String? status, int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/ethiopia/excise-stamps', queryParameters: {
          if (status != null && status.isNotEmpty) 'status': status,
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load excise stamps');

  Future<Map<String, dynamic>> createExciseStamp(Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/ethiopia/excise-stamps', data: data);
        return _asMap(res.data);
      }, 'Could not create excise stamp');

  Future<Map<String, dynamic>> applyExciseStamp(String id, Map<String, dynamic> data) =>
      _call(() async {
        final res = await _dio.post('/manufacturing/ethiopia/excise-stamps/$id/apply', data: data);
        return _asMap(res.data);
      }, 'Could not apply excise stamp');

  Future<void> voidExciseStamp(String id, String reason) =>
      _call(() async {
        await _dio.post('/manufacturing/ethiopia/excise-stamps/$id/void', data: {'reason': reason});
      }, 'Could not void excise stamp');

  // ── Sector Templates ───────────────────────────────────────────

  Future<GenericPage> listSectorTemplates({int page = 1}) =>
      _call(() async {
        final res = await _dio.get('/manufacturing/settings/sector-templates', queryParameters: {
          'page': page, 'limit': 40,
        });
        return GenericPage.fromJson(_asMap(res.data));
      }, 'Could not load sector templates');
}

class GenericPage {
  final List<Map<String, dynamic>> items;
  final int total;
  final int page;

  const GenericPage(this.items, this.total, this.page);

  bool get hasMore => items.isNotEmpty && page * 40 < total;

  factory GenericPage.fromJson(Map<String, dynamic> j) {
    final data = (j['data'] as List? ?? const [])
        .whereType<Map<String, dynamic>>()
        .toList();
    final meta = j['meta'] is Map ? j['meta'] as Map : const {};
    return GenericPage(
      data,
      int.tryParse('${meta['total'] ?? data.length}') ?? data.length,
      int.tryParse('${meta['page'] ?? 1}') ?? 1,
    );
  }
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
