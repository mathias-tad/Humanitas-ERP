import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/tax_declaration_models.dart';
import 'accounting_repository.dart' show AccountingApiException;

/// VAT and withholding declarations (/accounting/tax-declarations/*). Read here; saved and filed on the web.
class TaxDeclarationsRepository {
  final ApiClient _apiClient;
  TaxDeclarationsRepository(this._apiClient);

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

  Future<VatReturnView> vat(String from, String to) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/tax-declarations/vat', queryParameters: {'from': from, 'to': to});
        return VatReturnView.fromJson(res.data as Map<String, dynamic>);
      }, 'Could not load the VAT return');

  Future<WithholdingView> withholding(String from, String to) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/tax-declarations/withholding', queryParameters: {'from': from, 'to': to});
        return WithholdingView.fromJson(res.data as Map<String, dynamic>);
      }, 'Could not load the withholding declaration');

  Future<List<TaxDocument>> documents(String key, String from, String to) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/tax-declarations/documents', queryParameters: {'key': key, 'from': from, 'to': to});
        return (res.data as List).whereType<Map>().map((m) => TaxDocument.fromJson(Map<String, dynamic>.from(m))).toList();
      }, 'Could not load the documents');

  Future<TotView> tot(String from, String to) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/tax-declarations/tot', queryParameters: {'from': from, 'to': to});
        return TotView.fromJson(res.data as Map<String, dynamic>);
      }, 'Could not load the TOT return');

  Future<ExciseView> excise(String from, String to) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/tax-declarations/excise', queryParameters: {'from': from, 'to': to});
        return ExciseView.fromJson(res.data as Map<String, dynamic>);
      }, 'Could not load the excise return');

  Future<ProfitTaxView> profitTax(String from, String to) => _call(() async {
        final res = await _apiClient.dio.get('/accounting/tax-declarations/profit-tax', queryParameters: {'from': from, 'to': to});
        return ProfitTaxView.fromJson(res.data as Map<String, dynamic>);
      }, 'Could not load the profit tax return');
}
