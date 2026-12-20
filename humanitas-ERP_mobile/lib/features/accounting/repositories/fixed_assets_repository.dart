import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/fixed_asset_models.dart';
import 'accounting_repository.dart' show AccountingApiException;

/// Fixed assets API (/accounting/assets/*).
class FixedAssetsRepository {
  final ApiClient _apiClient;
  FixedAssetsRepository(this._apiClient);

  Never _fail(DioException e, String fallback) {
    final data = e.response?.data;
    var message = fallback;
    if (data is Map && data['message'] != null) {
      final m = data['message'];
      message = m is List ? m.join('\n') : m.toString();
    } else if (e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout) {
      message = 'No connection to the server.';
    }
    throw AccountingApiException(message);
  }

  Future<T> _call<T>(Future<T> Function() fn, String fallback) async {
    try {
      return await fn();
    } on DioException catch (e) {
      _fail(e, fallback);
    }
  }

  Future<FixedAssetList> list({String q = '', String? state}) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/assets', queryParameters: {
          if (q.isNotEmpty) 'q': q,
          if (state != null) 'state': state,
        });
        return FixedAssetList.fromJson(res.data as Map<String, dynamic>);
      }, 'Could not load the assets');

  Future<FixedAssetDetail> get(String id) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/assets/$id');
        return FixedAssetDetail.fromJson(res.data as Map<String, dynamic>);
      }, 'Could not load the asset');

  /// By asset code (the QR tag) or serial number.
  Future<FixedAssetDetail> lookup(String code) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/assets/lookup', queryParameters: {'code': code});
        return FixedAssetDetail.fromJson(res.data as Map<String, dynamic>);
      }, 'No asset with that code');

  Future<int> postDepreciation({List<String>? assetIds, String? upTo}) => _call(() async {
        final res = await _apiClient.dio.post('/accounting/assets/depreciation', data: {
          if (assetIds != null) 'asset_ids': assetIds,
          if (upTo != null) 'up_to': upTo,
        });
        final m = res.data as Map<String, dynamic>;
        final problems = m['problems'];
        if (problems is List && problems.isNotEmpty) {
          final p = problems.first as Map;
          throw AccountingApiException('${p['code']}: ${p['problem']}');
        }
        return int.tryParse(m['posted']?.toString() ?? '0') ?? 0;
      }, 'Could not post the depreciation');

  Future<void> update(String id, Map<String, dynamic> body) => _call(() async {
        await _apiClient.dio.patch('/accounting/assets/$id', data: body);
      }, 'Could not save the asset');
}
