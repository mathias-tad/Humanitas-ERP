import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/scrap_models.dart';
import 'inventory_repository.dart' show InventoryApiException;

/// Scrap API (/inventory/scrap). The company/branch switcher's headers go with every call.
class ScrapRepository {
  final ApiClient _apiClient;

  ScrapRepository(this._apiClient);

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

  Future<ScrapPage> list({String? reason}) => _call(() async {
        final res = await _dio.get('/inventory/scrap', queryParameters: {'reason': ?reason, 'limit': 100});
        return ScrapPage.fromJson(_map(res.data));
      }, 'Could not load the scraps');

  Future<ScrapEntry> scrap({
    required String productId,
    required String locationId,
    String? lotId,
    required double quantity,
    required String reason,
    String? notes,
  }) =>
      _call(() async {
        final res = await _dio.post('/inventory/scrap', data: {
          'product_id': productId,
          'location_id': locationId,
          'lot_id': ?lotId,
          'quantity': quantity,
          'reason': reason,
          'notes': ?notes,
        });
        return ScrapEntry.fromJson(_map(res.data));
      }, 'Could not scrap');
}
