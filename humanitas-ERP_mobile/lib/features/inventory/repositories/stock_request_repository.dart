import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/stock_request_models.dart';
import 'inventory_repository.dart' show InventoryApiException;

/// Stock requests API (/inventory/stock-requests).
class StockRequestRepository {
  final ApiClient _apiClient;

  StockRequestRepository(this._apiClient);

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

  Future<List<StockRequestRow>> list({String state = 'open'}) => _call(() async {
        final res = await _dio.get('/inventory/stock-requests', queryParameters: {if (state != 'all') 'state': state, 'limit': 100});
        final data = _map(res.data)['data'];
        return (data is List ? data.whereType<Map<String, dynamic>>() : const <Map<String, dynamic>>[]).map(StockRequestRow.fromJson).toList();
      }, 'Could not load the stock requests');

  Future<StockRequestDetail> get(String id) => _call(() async {
        final res = await _dio.get('/inventory/stock-requests/$id');
        return StockRequestDetail.fromJson(_map(res.data));
      }, 'Could not load the stock request');

  /// submit, approve (as asked), reject (with a note) or cancel.
  Future<StockRequestDetail> act(String id, String action, {String? note}) => _call(() async {
        final res = await _dio.post('/inventory/stock-requests/$id/$action', data: {'note': ?note});
        return StockRequestDetail.fromJson(_map(res.data));
      }, 'Could not update the stock request');
}
