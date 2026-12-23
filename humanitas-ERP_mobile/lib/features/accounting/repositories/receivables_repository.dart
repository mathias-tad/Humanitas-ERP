import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/receivables_models.dart';
import 'accounting_repository.dart' show AccountingApiException;

/// Aged balances, partner statements and payment follow-up. Reminders go out only when a person taps send.
class ReceivablesRepository {
  final ApiClient _apiClient;
  ReceivablesRepository(this._apiClient);

  Future<T> _call<T>(Future<T> Function() fn, String fallback) async {
    try {
      return await fn();
    } on DioException catch (e) {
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
  }

  Future<AgedReport> aged(String kind, String asOf) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/reports/aged', queryParameters: {'kind': kind, 'as_of': asOf});
        return AgedReport.fromJson(Map<String, dynamic>.from(res.data as Map));
      }, 'Could not load the aged balances');

  Future<PartnerStatement> statement(String partnerId, String kind, String from, String to) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/statements/$partnerId', queryParameters: {'kind': kind, 'from': from, 'to': to});
        return PartnerStatement.fromJson(Map<String, dynamic>.from(res.data as Map));
      }, 'Could not load the statement');

  Future<FollowupList> followups({bool onlyDue = false}) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/follow-ups', queryParameters: {if (onlyDue) 'only_due': 'true'});
        return FollowupList.fromJson(Map<String, dynamic>.from(res.data as Map));
      }, 'Could not load the follow-ups');

  Future<BillsToPay> billsToPay() => _call(() async {
        final res = await _apiClient.dio.get('/invoicing/bills-to-pay');
        return BillsToPay.fromJson(Map<String, dynamic>.from(res.data as Map));
      }, 'Could not load the bills to pay');

  Future<FollowupResult> act(String partnerId, {required String action, String? levelId, String? note, String? sendTo, String? message}) =>
      _call(() async {
        final res = await _apiClient.dio.post('/accounting/follow-ups/$partnerId/actions', data: {
          'action': action,
          if (levelId != null) 'level_id': levelId,
          if (note != null && note.trim().isNotEmpty) 'note': note.trim(),
          if (sendTo != null && sendTo.trim().isNotEmpty) 'send_to': sendTo.trim(),
          if (message != null && message.trim().isNotEmpty) 'message': message.trim(),
        });
        return FollowupResult.fromJson(Map<String, dynamic>.from(res.data as Map));
      }, 'Could not save the follow-up');
}
