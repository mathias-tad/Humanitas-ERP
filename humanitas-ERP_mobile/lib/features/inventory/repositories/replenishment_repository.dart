import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/replenishment_models.dart';
import 'inventory_repository.dart' show InventoryApiException;

/// Replenishment API (/inventory/replenishment). The company/branch switcher's headers go with every call.
class ReplenishmentRepository {
  final ApiClient _apiClient;

  ReplenishmentRepository(this._apiClient);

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

  /// [filter] is to_order, all or snoozed.
  Future<RulePage> list({String filter = 'to_order', String? search}) => _call(() async {
        final res = await _dio.get('/inventory/replenishment', queryParameters: {
          'filter': filter,
          if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
          'limit': 100,
        });
        return RulePage.fromJson(_map(res.data));
      }, 'Could not load the replenishment');

  /// Order one rule (its suggestion, or [quantity]).
  Future<OrderOutcome> order(String id, {double? quantity}) => _call(() async {
        final res = await _dio.post('/inventory/replenishment/order', data: {
          'lines': [
            {'id': id, 'quantity': ?quantity},
          ],
        });
        return OrderOutcome.fromJson(_map(res.data));
      }, 'Could not order');

  /// Order every rule that needs it.
  Future<OrderOutcome> orderAll() => _call(() async {
        final res = await _dio.post('/inventory/replenishment/run');
        return OrderOutcome.fromJson(_map(res.data));
      }, 'Could not order');

  /// [period] is day, week, month or none (wake it up).
  Future<void> snooze(String id, String period) => _call(() async {
        await _dio.post('/inventory/replenishment/$id/snooze', data: {'period': period});
      }, 'Could not snooze the rule');
}
