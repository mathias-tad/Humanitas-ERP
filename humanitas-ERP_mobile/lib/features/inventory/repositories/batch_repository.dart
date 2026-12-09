import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/batch_models.dart';
import 'inventory_repository.dart' show InventoryApiException;

/// Batch and wave transfers API (/inventory/batch-transfers).
class BatchRepository {
  final ApiClient _apiClient;

  BatchRepository(this._apiClient);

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

  Future<List<BatchRow>> list({String state = 'open'}) => _call(() async {
        final res = await _dio.get('/inventory/batch-transfers', queryParameters: {'state': state, 'limit': 100});
        final data = _map(res.data)['data'];
        return (data is List ? data.whereType<Map<String, dynamic>>() : const <Map<String, dynamic>>[]).map(BatchRow.fromJson).toList();
      }, 'Could not load the batches');

  Future<BatchDetail> get(String id) => _call(() async {
        final res = await _dio.get('/inventory/batch-transfers/$id');
        return BatchDetail.fromJson(_map(res.data));
      }, 'Could not load the batch');

  /// start, validate (Mark done) or cancel.
  Future<BatchOutcome> act(String id, String action) => _call(() async {
        final res = await _dio.post('/inventory/batch-transfers/$id/$action');
        return BatchOutcome.fromJson(_map(res.data));
      }, 'Could not update the batch');
}
