import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/report_models.dart';
import 'inventory_repository.dart' show InventoryApiException;

/// Inventory reports API (/inventory/reports/*). The company/branch switcher's headers go with every call.
class ReportRepository {
  final ApiClient _apiClient;

  ReportRepository(this._apiClient);

  Future<Map<String, dynamic>> _get(String report, Map<String, dynamic> query) async {
    try {
      final res = await _apiClient.dio.get('/inventory/reports/$report', queryParameters: query..removeWhere((_, v) => v == null));
      final data = res.data;
      return data is Map<String, dynamic> ? data : <String, dynamic>{};
    } on DioException catch (e) {
      final data = e.response?.data;
      var message = 'Could not load the report';
      if (data is Map && data['message'] != null) {
        final m = data['message'];
        message = m is List ? m.join('\n') : m.toString();
      } else if (e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout) {
        message = 'No connection to the server. Check your internet and try again.';
      }
      throw InventoryApiException(message);
    }
  }

  Future<ValuationReport> valuation({String group = 'product'}) async =>
      ValuationReport.fromJson(await _get('valuation', {'group': group}));

  Future<AgingReport> aging() async => AgingReport.fromJson(await _get('aging', {}));

  Future<SlowMoversReport> slowMovers({String? status}) async => SlowMoversReport.fromJson(await _get('slow-movers', {'status': status}));

  Future<ExpiringReport> expiring({int within = 30}) async => ExpiringReport.fromJson(await _get('expiring', {'within': within}));

  Future<VarianceReport> variance() async => VarianceReport.fromJson(await _get('stocktake-variance', {}));

  /// Standard costing: purchase price variances and revaluations of the last 90 days (needs view_stock_valuation).
  Future<CostVarianceReport> costVariances() async => CostVarianceReport.fromJson(await _get('cost-variances', {}));
}
