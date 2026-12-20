import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/bank_models.dart';
import 'accounting_repository.dart' show AccountingApiException;

/// Bank reconciliation API (/accounting/bank/*).
class BankRepository {
  final ApiClient _apiClient;
  BankRepository(this._apiClient);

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

  Future<List<BankJournal>> journals() => _call(() async {
        final res = await _apiClient.dio.get('/accounting/bank/journals');
        return (res.data as List).whereType<Map<String, dynamic>>().map(BankJournal.fromJson).toList();
      }, 'Could not load the bank journals');

  Future<List<BankStatementSummary>> statements(String journalId) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/bank/statements', queryParameters: {'journal_id': journalId});
        return (res.data as List).whereType<Map<String, dynamic>>().map(BankStatementSummary.fromJson).toList();
      }, 'Could not load the statements');

  Future<BankStatement> statement(String id) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/bank/statements/$id');
        return BankStatement.fromJson(res.data as Map<String, dynamic>);
      }, 'Could not load the statement');

  Future<List<BankCandidate>> candidates(String lineId, {String q = ''}) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/bank/lines/$lineId/candidates', queryParameters: {if (q.isNotEmpty) 'q': q});
        final list = (res.data as Map<String, dynamic>)['candidates'];
        return list is List ? list.whereType<Map<String, dynamic>>().map(BankCandidate.fromJson).toList() : <BankCandidate>[];
      }, 'Could not load the payments');

  Future<void> reconcile(String lineId, List<String> itemIds) => _call(() async {
        await _apiClient.dio.post('/accounting/bank/lines/$lineId/reconcile', data: {'item_ids': itemIds});
      }, 'Could not match the line');

  Future<void> unreconcile(String lineId) => _call(() async {
        await _apiClient.dio.post('/accounting/bank/lines/$lineId/unreconcile', data: const <String, dynamic>{});
      }, 'Could not undo the match');

  Future<int> autoReconcile(String statementId) => _call(() async {
        final res = await _apiClient.dio.post('/accounting/bank/statements/$statementId/auto-reconcile', data: const <String, dynamic>{});
        final m = res.data as Map<String, dynamic>;
        return int.tryParse(m['matched']?.toString() ?? '0') ?? 0;
      }, 'Could not match automatically');

  Future<void> confirm(String statementId) => _call(() async {
        await _apiClient.dio.post('/accounting/bank/statements/$statementId/confirm', data: const <String, dynamic>{});
      }, 'Could not confirm the statement');
}
