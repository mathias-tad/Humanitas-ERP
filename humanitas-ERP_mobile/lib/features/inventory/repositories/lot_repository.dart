import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/lot_models.dart';
import 'inventory_repository.dart' show InventoryApiException;

/// Lots & serial numbers API (/inventory/lots). The company/branch switcher's headers go with every call.
class LotRepository {
  final ApiClient _apiClient;

  LotRepository(this._apiClient);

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

  /// [status] is null (all) or one of [lotFilters]' keys.
  Future<LotPage> list({String? status, String? search, int page = 1}) => _call(() async {
        final res = await _dio.get('/inventory/lots', queryParameters: {
          'status': ?status,
          if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
          'page': page,
          'limit': 50,
        });
        return LotPage.fromJson(_map(res.data));
      }, 'Could not load the lots');

  Future<LotDetail> get(String id) => _call(() async {
        final res = await _dio.get('/inventory/lots/$id');
        return LotDetail.fromJson(_map(res.data));
      }, 'Could not load the lot');

  Future<LotDetail> trace(String id) => _call(() async {
        final res = await _dio.get('/inventory/lots/$id/trace');
        return LotDetail.fromJson(_map(res.data));
      }, 'Could not load the traceability');

  /// [action] is quarantine, release, reject, recall or end-recall; recall and quarantine need a reason.
  Future<void> setQuality(String id, String action, {String? note}) => _call(() async {
        if (action == 'recall' || action == 'end-recall') {
          await _dio.post('/inventory/lots/$id/$action', data: {'note': note ?? ''});
          return;
        }
        final state = action == 'quarantine' ? 'quarantined' : (action == 'reject' ? 'rejected' : 'available');
        await _dio.post('/inventory/lots/$id/quality', data: {'quality_state': state, 'note': ?note});
      }, 'Could not change the lot');
}
