import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/stock_route_models.dart';
import 'inventory_repository.dart' show InventoryApiException;

class StockRouteRepository {
  final ApiClient _apiClient;

  StockRouteRepository(this._apiClient);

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
      throw InventoryApiException(message);
    }
  }

  Map<String, dynamic> _map(dynamic data) => data is Map<String, dynamic> ? data : <String, dynamic>{};

  Future<StockRoutePage> list({String? search, String? routeType}) => _call(() async {
        final res = await _dio.get('/inventory/stock-routes', queryParameters: {
          if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
          if (routeType != null) 'route_type': routeType,
          'limit': 100,
        });
        return StockRoutePage.fromJson(_map(res.data));
      }, 'Could not load stock routes');

  Future<void> delete(String id) => _call(() async {
        await _dio.delete('/inventory/stock-routes/$id');
      }, 'Could not delete stock route');

  Future<ConsignmentPage> consignment({String? search}) => _call(() async {
        final res = await _dio.get('/inventory/consignment', queryParameters: {
          if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
          'limit': 100,
        });
        return ConsignmentPage.fromJson(_map(res.data));
      }, 'Could not load consignment stock');

  Future<ConsignmentToBillPage> toBill({String? search, int page = 1, int limit = 40}) => _call(() async {
        final res = await _dio.get('/inventory/consignment/to-bill', queryParameters: {
          if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
          'page': page,
          'limit': limit,
        });
        return ConsignmentToBillPage.fromJson(_map(res.data));
      }, 'Could not load unbilled consignment consumptions');

  Future<Map<String, dynamic>> consume({
    required String productId,
    String? lotId,
    required String warehouseId,
    required String ownerId,
    required double quantity,
    String reason = 'used',
    String? sourceDocument,
    String? notes,
  }) =>
      _call(() async {
        final res = await _dio.post('/inventory/consignment/consume', data: {
          'product_id': productId,
          if (lotId != null) 'lot_id': lotId,
          'warehouse_id': warehouseId,
          'owner_id': ownerId,
          'quantity': quantity,
          'reason': reason,
          if (sourceDocument != null && sourceDocument.isNotEmpty) 'source_document': sourceDocument,
          if (notes != null && notes.isNotEmpty) 'notes': notes,
        });
        return _map(res.data);
      }, 'Could not consume consignment stock');
}
