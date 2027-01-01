import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/accounting_models.dart';

class AccountingApiException implements Exception {
  final String message;
  const AccountingApiException(this.message);

  @override
  String toString() => message;
}

/// Accounting API client (/accounting/*).
class AccountingRepository {
  final ApiClient _apiClient;
  AccountingRepository(this._apiClient);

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

  Future<AccountingSettings> getSettings() async {
    try {
      final res = await _apiClient.dio.get('/accounting/settings');
      return AccountingSettings.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load accounting settings');
    }
  }

  Future<SyncStatus> getSyncStatus() async {
    try {
      final res = await _apiClient.dio.get('/accounting/sync/status');
      return SyncStatus.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load sync status');
    }
  }

  Future<SyncRunResult> runSync() async {
    try {
      final res = await _apiClient.dio.post('/accounting/sync', data: const <String, dynamic>{});
      return SyncRunResult.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not post waiting documents');
    }
  }

  Future<StockAccountingStatus> getStockStatus() async {
    try {
      final res = await _apiClient.dio.get('/accounting/stock/status');
      return StockAccountingStatus.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the inventory valuation status');
    }
  }

  Future<SyncRunResult> runStockSync() async {
    try {
      final res = await _apiClient.dio.post('/accounting/stock/sync', data: const <String, dynamic>{});
      return SyncRunResult.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not post waiting stock moves');
    }
  }

  Future<List<AccountRow>> listAccounts({String q = '', String active = 'active'}) async {
    try {
      final res = await _apiClient.dio.get('/accounting/accounts', queryParameters: {
        if (q.trim().isNotEmpty) 'q': q.trim(),
        'active': active,
      });
      final data = (res.data as Map<String, dynamic>)['data'];
      return data is List ? data.whereType<Map<String, dynamic>>().map(AccountRow.fromJson).toList() : const [];
    } on DioException catch (e) {
      _fail(e, 'Could not load chart of accounts');
    }
  }

  Future<List<JournalEntryRow>> listEntries({String state = '', String q = '', int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/accounting/entries', queryParameters: {
        if (state.isNotEmpty) 'state': state,
        if (q.trim().isNotEmpty) 'q': q.trim(),
        'page': page,
        'limit': limit,
      });
      final data = (res.data as Map<String, dynamic>)['data'];
      return data is List ? data.whereType<Map<String, dynamic>>().map(JournalEntryRow.fromJson).toList() : const [];
    } on DioException catch (e) {
      _fail(e, 'Could not load journal entries');
    }
  }

  Future<JournalEntryDetail> getEntry(String id) async {
    try {
      final res = await _apiClient.dio.get('/accounting/entries/$id');
      return JournalEntryDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load journal entry');
    }
  }

  Future<JournalEntryDetail> postEntry(String id) async {
    try {
      final res = await _apiClient.dio.post('/accounting/entries/$id/post', data: const <String, dynamic>{});
      return JournalEntryDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not post journal entry');
    }
  }

  Future<JournalEntryDetail> reverseEntry(String id, {String? date, String? reason}) async {
    try {
      final res = await _apiClient.dio.post('/accounting/entries/$id/reverse', data: {
        if (date != null && date.isNotEmpty) 'date': date,
        if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      });
      return JournalEntryDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not reverse journal entry');
    }
  }

  Future<TrialBalanceReport> trialBalance({required String from, required String to, bool hideZero = true}) async {
    try {
      final res = await _apiClient.dio.get('/accounting/reports/trial-balance', queryParameters: {
        'from': from,
        'to': to,
        'hide_zero': hideZero ? 'true' : 'false',
      });
      return TrialBalanceReport.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load trial balance');
    }
  }

  Future<PartnerBalancesReport> partnerBalances({required String kind, required String asOf}) async {
    try {
      final res = await _apiClient.dio.get('/accounting/reports/partner-balances', queryParameters: {
        'kind': kind,
        'as_of': asOf,
      });
      return PartnerBalancesReport.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load partner balances');
    }
  }

  Future<FinancialStatement> profitAndLoss({required String from, required String to}) async {
    try {
      final res = await _apiClient.dio.get('/accounting/reports/profit-loss', queryParameters: {'from': from, 'to': to});
      return FinancialStatement.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load profit and loss');
    }
  }

  Future<FinancialStatement> balanceSheet({required String asOf}) async {
    try {
      final res = await _apiClient.dio.get('/accounting/reports/balance-sheet', queryParameters: {'as_of': asOf});
      return FinancialStatement.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load balance sheet');
    }
  }

  Future<List<FiscalPeriod>> listFiscalPeriods({String? state}) async {
    try {
      final res = await _apiClient.dio.get('/accounting/fiscal-periods', queryParameters: {
        if (state != null && state.isNotEmpty) 'state': state,
      });
      final data = res.data is List ? res.data as List : (res.data as Map<String, dynamic>)['data'] as List? ?? const [];
      return data.whereType<Map<String, dynamic>>().map(FiscalPeriod.fromJson).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load fiscal periods');
    }
  }

  Future<List<RecurringEntry>> listRecurringEntries() async {
    try {
      final res = await _apiClient.dio.get('/accounting/recurring-entries');
      final data = res.data is List ? res.data as List : (res.data as Map<String, dynamic>)['data'] as List? ?? const [];
      return data.whereType<Map<String, dynamic>>().map(RecurringEntry.fromJson).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load recurring entries');
    }
  }

  Future<List<AuditLogEntry>> listAuditLog({String? from, String? to}) async {
    try {
      final res = await _apiClient.dio.get('/accounting/audit-log', queryParameters: {
        if (from != null && from.isNotEmpty) 'from': from,
        if (to != null && to.isNotEmpty) 'to': to,
      });
      final data = res.data is List ? res.data as List : (res.data as Map<String, dynamic>)['data'] as List? ?? const [];
      return data.whereType<Map<String, dynamic>>().map(AuditLogEntry.fromJson).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load audit log');
    }
  }

  Future<List<PaymentTerm>> listPaymentTerms() async {
    try {
      final res = await _apiClient.dio.get('/accounting/payment-terms');
      final data = res.data is List ? res.data as List : (res.data as Map<String, dynamic>)['data'] as List? ?? const [];
      return data.whereType<Map<String, dynamic>>().map(PaymentTerm.fromJson).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load payment terms');
    }
  }

  Future<List<PayrollMapping>> listPayrollMappings() async {
    try {
      final res = await _apiClient.dio.get('/accounting/payroll-bridge');
      final data = res.data is List ? res.data as List : (res.data as Map<String, dynamic>)['data'] as List? ?? const [];
      return data.whereType<Map<String, dynamic>>().map(PayrollMapping.fromJson).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load payroll mappings');
    }
  }

  Future<List<FleetMapping>> listFleetMappings() async {
    try {
      final res = await _apiClient.dio.get('/accounting/fleet-bridge');
      final data = res.data is List ? res.data as List : (res.data as Map<String, dynamic>)['data'] as List? ?? const [];
      return data.whereType<Map<String, dynamic>>().map(FleetMapping.fromJson).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load fleet mappings');
    }
  }

  Future<List<EntryAttachment>> listEntryAttachments(String entryId) async {
    try {
      final res = await _apiClient.dio.get('/accounting/entries/$entryId/attachments');
      final data = res.data is List ? res.data as List : const [];
      return data.whereType<Map<String, dynamic>>().map(EntryAttachment.fromJson).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load attachments');
    }
  }

  /// Uploads a supporting document (PDF, picture, Office, CSV or text; up to 5 MB) to a journal entry.
  Future<EntryAttachment> addEntryAttachment(String entryId, List<int> bytes, String filename) async {
    try {
      final form = FormData.fromMap({'file': MultipartFile.fromBytes(bytes, filename: filename)});
      final res = await _apiClient.dio.post(
        '/accounting/entries/$entryId/attachments',
        data: form,
        options: Options(headers: {'Content-Type': 'multipart/form-data'}),
      );
      return EntryAttachment.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not add attachment');
    }
  }

  Future<void> removeEntryAttachment(String id) async {
    try {
      await _apiClient.dio.delete('/accounting/attachments/$id');
    } on DioException catch (e) {
      _fail(e, 'Could not remove attachment');
    }
  }
}
