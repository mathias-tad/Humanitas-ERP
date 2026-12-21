import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/purchase_alternatives.dart';
import '../models/purchase_models.dart';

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
}
