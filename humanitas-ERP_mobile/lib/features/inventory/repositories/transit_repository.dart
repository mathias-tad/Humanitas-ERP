import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/transit_models.dart';
import 'inventory_repository.dart' show InventoryApiException;

/// In transit API (/inventory/transit). The company/branch switcher's headers go with every call.
class TransitRepository {
  final ApiClient _apiClient;

  TransitRepository(this._apiClient);

  Future<TransitList> list({String? warehouseId}) async {
    try {
      final res = await _apiClient.dio.get('/inventory/transit', queryParameters: {'warehouse_id': ?warehouseId});
      return TransitList.fromJson(res.data is Map<String, dynamic> ? res.data as Map<String, dynamic> : <String, dynamic>{});
    } on DioException catch (e) {
      final data = e.response?.data;
      var message = 'Could not load what is in transit';
      if (data is Map && data['message'] != null) {
        final m = data['message'];
        message = m is List ? m.join('\n') : m.toString();
      } else if (e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout) {
        message = 'No connection to the server. Check your internet and try again.';
      }
      throw InventoryApiException(message);
    }
  }
}
