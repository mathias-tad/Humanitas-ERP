import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/purchase_alternatives.dart';
import '../models/purchase_models.dart';
import '../models/purchasing_round3_models.dart';
import '../models/purchasing_round4_models.dart';

class PurchasingApiException implements Exception {
  final String message;
  const PurchasingApiException(this.message);
  @override
  String toString() => message;
}

/// Requests for quotation and purchase orders (/purchasing/orders, featureslist §3).
class PurchasingRepository {
  final ApiClient _apiClient;
  PurchasingRepository(this._apiClient);

  Never _fail(DioException e, String fallback) {
    final data = e.response?.data;
    var message = fallback;
    if (data is Map && data['message'] != null) {
      final m = data['message'];
      message = m is List ? m.join('\n') : m.toString();
    } else if (e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout) {
      message = 'No connection to the server. Check your internet and try again.';
    }
    throw PurchasingApiException(message);
  }

  /// kind: rfqs, to_approve, orders, to_receive or all.
  Future<PurchasePage> list({String kind = 'rfqs', String search = '', int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/orders', queryParameters: {
        ...switch (kind) {
          'rfqs' => {'kind': 'rfqs'},
          'to_approve' => {'state': 'to_approve'},
          'orders' => {'kind': 'orders'},
          'to_receive' => {'kind': 'orders', 'receipt_status': 'to_receive'},
          _ => const <String, dynamic>{},
        },
        if (search.isNotEmpty) 'search': search,
        'page': page,
        'limit': limit,
      });
      return PurchasePage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load purchase orders');
    }
  }

  Future<PurchaseDetail> get(String id) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/orders/$id');
      return PurchaseDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the order');
    }
  }

  Future<PurchasePrintData> printData(String id) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/orders/$id/print');
      return PurchasePrintData.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the order for printing');
    }
  }

  /// send, confirm (also for "request approval"), approve, cancel, draft, lock, unlock.
  Future<PurchaseDetail> act(String id, String action, {String? reason}) async {
    try {
      final path = action == 'request_approval' ? 'confirm' : action;
      final res = await _apiClient.dio.post('/purchasing/orders/$id/$path', data: {
        if (action == 'cancel' && reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      });
      return PurchaseDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not update the order');
    }
  }

  Future<PurchaseDetail> create({required String vendorId, required List<DraftPurchaseLine> lines, String vendorReference = ''}) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/orders', data: {
        'vendor_id': vendorId,
        if (vendorReference.trim().isNotEmpty) 'vendor_reference': vendorReference.trim(),
        'lines': [for (final l in lines) l.toJson()],
      });
      return PurchaseDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create the request');
    }
  }

  /// Receipts of a confirmed order (Purchasing <-> Inventory bridge); empty without Inventory.
  Future<List<OrderReceipt>> receipts(String id) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/orders/$id/receipts');
      final list = (res.data is Map ? (res.data as Map)['receipts'] : null) as List? ?? const [];
      return list.whereType<Map<String, dynamic>>().map(OrderReceipt.fromJson).toList();
    } on DioException catch (e) {
      if (e.response?.statusCode == 403) return const [];
      _fail(e, 'Could not load the receipts');
    }
  }

  Future<List<({String id, String name, String? vatNumber})>> searchVendors(String q) async {
    try {
      final res = await _apiClient.dio.get('/contacts', queryParameters: {'role': 'vendor', 'q': ?(q.trim().isEmpty ? null : q.trim()), 'limit': 30});
      final data = res.data is Map ? (res.data as Map)['data'] : null;
      if (data is! List) return const [];
      return data.whereType<Map<String, dynamic>>().map((c) => (
            id: c['id'].toString(),
            name: c['name']?.toString() ?? '',
            vatNumber: c['vat_number']?.toString(),
          )).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not search vendors');
    }
  }

  /// Requests for the same products from other vendors (the order itself first).
  Future<List<PurchaseAlternative>> alternatives(String id) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/orders/$id/alternatives');
      final list = res.data is List ? res.data as List : const [];
      return list.whereType<Map<String, dynamic>>().map(PurchaseAlternative.fromJson).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load the alternatives');
    }
  }

  /// Ask [vendorId] for the same products; returns the new request's number.
  Future<String> createAlternative(String id, String vendorId) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/orders/$id/alternatives', data: {'vendor_id': vendorId});
      return (res.data is Map ? (res.data as Map)['name'] : null)?.toString() ?? '';
    } on DioException catch (e) {
      _fail(e, 'Could not create the alternative');
    }
  }

  Future<PurchaseComparison> compare(String id) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/orders/$id/compare');
      return PurchaseComparison.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not compare the offers');
    }
  }

  /// Confirm this request and cancel the other open ones; returns the cancelled numbers.
  Future<List<String>> chooseAlternative(String id) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/orders/$id/choose', data: const <String, dynamic>{});
      final list = res.data is Map ? (res.data as Map)['cancelled'] : null;
      return list is List ? list.map((e) => e.toString()).toList() : const [];
    } on DioException catch (e) {
      _fail(e, 'Could not choose this offer');
    }
  }

  /// Products that can be bought (variants, not their parents).
  Future<List<({String id, String name, String? sku})>> searchProducts(String q) async {
    try {
      final res = await _apiClient.dio.get('/products', queryParameters: {'q': ?(q.trim().isEmpty ? null : q.trim()), 'kind': 'sellable', 'limit': 30});
      final data = res.data is Map ? (res.data as Map)['data'] : null;
      if (data is! List) return const [];
      return data
          .whereType<Map<String, dynamic>>()
          .where((p) => p['can_be_purchased'] != false)
          .map((p) => (id: p['id'].toString(), name: p['name']?.toString() ?? '', sku: p['sku']?.toString()))
          .toList();
    } on DioException catch (e) {
      _fail(e, 'Could not search products');
    }
  }

  Future<List<Map<String, dynamic>>> vendorPrices({String search = ''}) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/vendor-prices', queryParameters: {
        if (search.isNotEmpty) 'search': search,
      });
      final data = res.data;
      if (data is List) {
        return data.map((e) => Map<String, dynamic>.from(e as Map)).toList();
      }
      return const [];
    } on DioException catch (e) {
      _fail(e, 'Could not load vendor prices');
    }
  }

  // ── Landed costs ───────────────────────────────────────────────

  Future<LandedCostPage> listLandedCosts({String state = '', String search = '', int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/landed-costs', queryParameters: {
        if (state.isNotEmpty) 'state': state,
        if (search.isNotEmpty) 'search': search,
        'page': page,
        'limit': limit,
      });
      return LandedCostPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load landed costs');
    }
  }

  Future<LandedCostDetail> getLandedCost(String id) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/landed-costs/$id');
      return LandedCostDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the landed cost');
    }
  }

  Future<LandedCostDetail> createLandedCost(Map<String, dynamic> body) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/landed-costs', data: body);
      return LandedCostDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create the landed cost');
    }
  }

  Future<LandedCostDetail> updateLandedCost(String id, Map<String, dynamic> body) async {
    try {
      final res = await _apiClient.dio.patch('/purchasing/landed-costs/$id', data: body);
      return LandedCostDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not update the landed cost');
    }
  }

  Future<void> deleteLandedCost(String id) async {
    try {
      await _apiClient.dio.delete('/purchasing/landed-costs/$id');
    } on DioException catch (e) {
      _fail(e, 'Could not delete the landed cost');
    }
  }

  Future<LandedCostDetail> postLandedCost(String id) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/landed-costs/$id/post');
      return LandedCostDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not post the landed cost');
    }
  }

  Future<LandedCostDetail> cancelLandedCost(String id, {String? reason}) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/landed-costs/$id/cancel', data: {
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      });
      return LandedCostDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not cancel the landed cost');
    }
  }

  // ── Requisitions ───────────────────────────────────────────────

  Future<RequisitionPage> listRequisitions({String state = '', String search = '', int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/requisitions', queryParameters: {
        if (state.isNotEmpty) 'state': state,
        if (search.isNotEmpty) 'search': search,
        'page': page,
        'limit': limit,
      });
      return RequisitionPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load requisitions');
    }
  }

  Future<RequisitionDetail> getRequisition(String id) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/requisitions/$id');
      return RequisitionDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the requisition');
    }
  }

  Future<RequisitionDetail> createRequisition(Map<String, dynamic> body) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/requisitions', data: body);
      return RequisitionDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create the requisition');
    }
  }

  Future<RequisitionDetail> updateRequisition(String id, Map<String, dynamic> body) async {
    try {
      final res = await _apiClient.dio.patch('/purchasing/requisitions/$id', data: body);
      return RequisitionDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not update the requisition');
    }
  }

  Future<void> deleteRequisition(String id) async {
    try {
      await _apiClient.dio.delete('/purchasing/requisitions/$id');
    } on DioException catch (e) {
      _fail(e, 'Could not delete the requisition');
    }
  }

  Future<RequisitionDetail> submitRequisition(String id) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/requisitions/$id/submit');
      return RequisitionDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not submit the requisition');
    }
  }

  Future<RequisitionDetail> approveRequisition(String id) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/requisitions/$id/approve');
      return RequisitionDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not approve the requisition');
    }
  }

  Future<RequisitionDetail> rejectRequisition(String id, {String? reason}) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/requisitions/$id/reject', data: {
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      });
      return RequisitionDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not reject the requisition');
    }
  }

  Future<RequisitionDetail> cancelRequisition(String id, {String? reason}) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/requisitions/$id/cancel', data: {
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      });
      return RequisitionDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not cancel the requisition');
    }
  }

  Future<RequisitionDetail> convertRequisition(String id, String vendorId) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/requisitions/$id/convert', data: {'vendor_id': vendorId});
      return RequisitionDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not convert the requisition');
    }
  }

  // ── Purchase returns (round 4 workflow) ────────────────────────

  Future<PurchaseReturnPageV2> listPurchaseReturnsV2({String state = '', String search = '', int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/returns', queryParameters: {
        if (state.isNotEmpty) 'state': state,
        if (search.isNotEmpty) 'search': search,
        'page': page,
        'limit': limit,
      });
      return PurchaseReturnPageV2.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load purchase returns');
    }
  }

  Future<PurchaseReturnDetailV2> getPurchaseReturn(String id) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/returns/$id');
      return PurchaseReturnDetailV2.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load purchase return');
    }
  }

  Future<List<PurchaseReturnReason>> listReturnReasons() async {
    try {
      final res = await _apiClient.dio.get('/purchasing/returns/reasons');
      return ((res.data as List?) ?? const []).whereType<Map<String, dynamic>>().map(PurchaseReturnReason.fromJson).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load return reasons');
    }
  }

  Future<PurchaseReturnDetailV2> createPurchaseReturn(Map<String, dynamic> body) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/returns', data: body);
      return PurchaseReturnDetailV2.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create purchase return');
    }
  }

  Future<PurchaseReturnDetailV2> updatePurchaseReturn(String id, Map<String, dynamic> body) async {
    try {
      final res = await _apiClient.dio.patch('/purchasing/returns/$id', data: body);
      return PurchaseReturnDetailV2.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not update purchase return');
    }
  }

  Future<void> deletePurchaseReturn(String id) async {
    try {
      await _apiClient.dio.delete('/purchasing/returns/$id');
    } on DioException catch (e) {
      _fail(e, 'Could not delete purchase return');
    }
  }

  Future<PurchaseReturnDetailV2> purchaseReturnAction(String id, String action, {Map<String, dynamic>? body}) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/returns/$id/$action', data: body ?? {});
      return PurchaseReturnDetailV2.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not $action this return');
    }
  }

  // ── Purchase agreements ──────────────────────────────────────

  Future<PurchaseAgreementPage> listAgreements({String type = '', String state = '', String search = '', int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/agreements', queryParameters: {
        if (type.isNotEmpty) 'agreement_type': type,
        if (state.isNotEmpty) 'state': state,
        if (search.isNotEmpty) 'search': search,
        'page': page,
        'limit': limit,
      });
      return PurchaseAgreementPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load purchase agreements');
    }
  }

  Future<PurchaseAgreementDetail> getAgreement(String id) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/agreements/$id');
      return PurchaseAgreementDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load agreement');
    }
  }

  Future<PurchaseAgreementDetail> createAgreement(Map<String, dynamic> body) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/agreements', data: body);
      return PurchaseAgreementDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create agreement');
    }
  }

  Future<PurchaseAgreementDetail> updateAgreement(String id, Map<String, dynamic> body) async {
    try {
      final res = await _apiClient.dio.patch('/purchasing/agreements/$id', data: body);
      return PurchaseAgreementDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not update agreement');
    }
  }

  Future<void> deleteAgreement(String id) async {
    try {
      await _apiClient.dio.delete('/purchasing/agreements/$id');
    } on DioException catch (e) {
      _fail(e, 'Could not delete agreement');
    }
  }

  Future<PurchaseAgreementDetail> agreementAction(String id, String action, {Map<String, dynamic>? body}) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/agreements/$id/$action', data: body ?? {});
      return PurchaseAgreementDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not $action this agreement');
    }
  }

  // ── Vendor directory / scorecards ────────────────────────────

  Future<VendorDirectoryPage> listVendorDirectory({String search = '', int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/vendors', queryParameters: {
        if (search.isNotEmpty) 'search': search,
        'page': page,
        'limit': limit,
      });
      return VendorDirectoryPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load vendor directory');
    }
  }

  Future<VendorScorecardDetail> getVendorScorecard(String id) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/vendors/$id');
      return VendorScorecardDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load vendor scorecard');
    }
  }

  Future<void> calculateScorecard(String vendorId, String period) async {
    try {
      await _apiClient.dio.post('/purchasing/vendors/$vendorId/scorecard', data: {'period': period});
    } on DioException catch (e) {
      _fail(e, 'Could not calculate scorecard');
    }
  }

  // ── Purchasing reports ───────────────────────────────────────

  Future<PurchaseReportDashboard> purchaseReportsDashboard({String? from, String? to}) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/reports', queryParameters: {
        if (from != null) 'from': from,
        if (to != null) 'to': to,
      });
      return PurchaseReportDashboard.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load purchasing reports');
    }
  }
}
