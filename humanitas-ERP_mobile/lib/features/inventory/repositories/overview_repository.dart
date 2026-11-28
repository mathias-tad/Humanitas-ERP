import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/overview_models.dart';
import 'inventory_repository.dart' show InventoryApiException;

/// Inventory overview API (/inventory/overview). The company/branch switcher's headers go with every call.
class OverviewRepository {
  final ApiClient _apiClient;

  OverviewRepository(this._apiClient);

  Future<InventoryOverview> get() async {
    try {
      final res = await _apiClient.dio.get('/inventory/overview');
      final data = res.data;
      return InventoryOverview.fromJson(data is Map<String, dynamic> ? data : <String, dynamic>{});
    } on DioException catch (e) {
      final data = e.response?.data;
      var message = 'Could not load the overview';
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
