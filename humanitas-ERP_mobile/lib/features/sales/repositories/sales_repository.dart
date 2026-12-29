import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/sales_models.dart';
import '../models/sales_report_models.dart';
import '../models/sales_commission_models.dart';
import '../models/sales_return_models.dart';
import '../models/sales_enhancement_models.dart';

class SalesApiException implements Exception {
  final String message;
  const SalesApiException(this.message);

  @override
  String toString() => message;
}

/// Quotations and sales orders (/sales/orders). Sales depends on Products and Contacts only (rule 30).
class SalesRepository {
  final ApiClient _apiClient;

  SalesRepository(this._apiClient);

  Never _fail(DioException e, String fallback) {
    final data = e.response?.data;
    var message = fallback;
    if (data is Map && data['message'] != null) {
      final m = data['message'];
      message = m is List ? m.join('\n') : m.toString();
    } else if (e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout) {
      message = 'No connection to the server. Check your internet and try again.';
    }
    throw SalesApiException(message);
  }

  /// kind: 'quotations' or 'orders'.
  Future<SalesOrderPage> list({required String kind, String search = '', int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/sales/orders', queryParameters: {
        'kind': kind,
        'search': ?(search.isEmpty ? null : search),
        'page': page,
        'limit': limit,
      });
      return SalesOrderPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the orders');
    }
  }

  Future<SalesOrderDetail> get(String id) async {
    try {
      final res = await _apiClient.dio.get('/sales/orders/$id');
      return SalesOrderDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the order');
    }
  }

  Future<SalesOrderPrintData> getPrintData(String id) async {
    try {
      final res = await _apiClient.dio.get('/sales/orders/$id/print');
      return SalesOrderPrintData.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the printable order');
    }
  }

  /// A new quotation at list prices.
  /// With a template and no lines, the template's lines and optional products fill the quotation.
  Future<SalesOrderDetail> create({
    required String customerId,
    required List<DraftLine> lines,
    String? customerReference,
    String? transactionType,
    String? templateId,
  }) async {
    try {
      final res = await _apiClient.dio.post('/sales/orders', data: {
        'customer_id': customerId,
        'transaction_type': ?transactionType,
        'customer_reference': ?(customerReference == null || customerReference.trim().isEmpty ? null : customerReference.trim()),
        'template_id': ?templateId,
        if (templateId == null || lines.isNotEmpty) 'lines': lines.map((l) => l.toJson()).toList(),
      });
      return SalesOrderDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create the quotation');
    }
  }

  /// The customer takes an optional product: it becomes a line of the quotation.
  Future<SalesOrderDetail> addOption(String orderId, String optionId) async {
    try {
      final res = await _apiClient.dio.post('/sales/orders/$orderId/options/$optionId/add', data: const <String, dynamic>{});
      return SalesOrderDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not add the optional product');
    }
  }

  /// Active quotation templates.
  Future<List<QuotationTemplateRow>> templates() async {
    try {
      final res = await _apiClient.dio.get('/sales/templates');
      return res.data is List ? (res.data as List).whereType<Map<String, dynamic>>().map(QuotationTemplateRow.fromJson).toList() : const [];
    } on DioException catch (e) {
      _fail(e, 'Could not load the quotation templates');
    }
  }

  /// confirm, send, cancel or draft (set back to quotation).
  Future<SalesOrderDetail> act(String id, String action, {Map<String, dynamic>? body}) async {
    try {
      final res = await _apiClient.dio.post('/sales/orders/$id/$action', data: body ?? const <String, dynamic>{});
      return SalesOrderDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'That did not work');
    }
  }

  /// Sellable products (variants, never a product with variants) for a new line.
  Future<List<({String id, String name, String? sku, double price})>> searchProducts(String q) async {
    try {
      final res = await _apiClient.dio.get('/products', queryParameters: {'q': ?(q.trim().isEmpty ? null : q.trim()), 'kind': 'sellable', 'limit': 30});
      final data = res.data is Map ? (res.data as Map)['data'] : null;
      if (data is! List) return const [];
      return data.whereType<Map<String, dynamic>>().map((p) {
        final price = p['sales_price'];
        return (
          id: p['id'].toString(),
          name: p['name']?.toString() ?? '',
          sku: p['sku']?.toString(),
          price: price is num ? price.toDouble() : double.tryParse(price?.toString() ?? '') ?? 0,
        );
      }).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not search the products');
    }
  }

  Future<SalesTrendsReport> getTrends({String granularity = 'month'}) async {
    try {
      final res = await _apiClient.dio.get('/sales/reports/trends', queryParameters: {'granularity': granularity});
      return SalesTrendsReport.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load revenue trends');
    }
  }

  Future<SalesFunnelReport> getFunnel() async {
    try {
      final res = await _apiClient.dio.get('/sales/reports/funnel');
      return SalesFunnelReport.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load sales funnel');
    }
  }

  Future<AgedReceivablesReport> getAgedReceivables() async {
    try {
      final res = await _apiClient.dio.get('/sales/reports/aged-receivables');
      return AgedReceivablesReport.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load aged receivables');
    }
  }

  Future<SalesTopReport> getTop() async {
    try {
      final res = await _apiClient.dio.get('/sales/reports/top');
      return SalesTopReport.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load top performers');
    }
  }

  Future<CommissionLeaderboardResponse> getCommissionLeaderboard({String? periodKey, String periodType = 'monthly'}) async {
    try {
      final res = await _apiClient.dio.get('/sales/commissions/leaderboard', queryParameters: {
        'period_key': ?periodKey,
        'period_type': periodType,
      });
      return CommissionLeaderboardResponse.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load commissions');
    }
  }

  Future<List<SalesReturnRow>> listReturns({String? state, String? saleOrderId}) async {
    try {
      final res = await _apiClient.dio.get('/sales/returns', queryParameters: {
        'state': ?state,
        'sale_order_id': ?saleOrderId,
      });
      final data = res.data is Map ? (res.data as Map)['data'] : null;
      if (data is! List) return const [];
      return data.whereType<Map<String, dynamic>>().map(SalesReturnRow.fromJson).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load returns');
    }
  }

  Future<SalesReturnRow> getReturn(String id) async {
    try {
      final res = await _apiClient.dio.get('/sales/returns/$id');
      return SalesReturnRow.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load return details');
    }
  }

  Future<SalesReturnRow> createReturn({
    required String customerId,
    String? saleOrderId,
    String? invoiceId,
    required String reason,
    String? reasonNote,
    required List<Map<String, dynamic>> lines,
  }) async {
    try {
      final res = await _apiClient.dio.post('/sales/returns', data: {
        'customer_id': customerId,
        'sale_order_id': ?saleOrderId,
        'invoice_id': ?invoiceId,
        'reason': reason,
        'reason_note': ?reasonNote,
        'lines': lines,
      });
      return SalesReturnRow.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create return');
    }
  }

  Future<SalesReturnRow> approveReturn(String id) async {
    try {
      final res = await _apiClient.dio.post('/sales/returns/$id/approve', data: const <String, dynamic>{});
      return SalesReturnRow.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not approve return');
    }
  }

  Future<SalesReturnRow> receiveReturn(String id) async {
    try {
      final res = await _apiClient.dio.post('/sales/returns/$id/receive', data: const <String, dynamic>{});
      return SalesReturnRow.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not receive return');
    }
  }

  Future<SalesReturnRow> inspectReturn(String id, List<Map<String, dynamic>> lines) async {
    try {
      final res = await _apiClient.dio.post('/sales/returns/$id/inspect', data: {'lines': lines});
      return SalesReturnRow.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not record inspection');
    }
  }

  // ── Carriers ────────────────────────────────────────────────────────────────

  Future<List<CarrierRow>> listCarriers() async {
    try {
      final res = await _apiClient.dio.get('/sales/carriers');
      return (res.data['data'] as List).map((j) => CarrierRow.fromJson(j as Map<String, dynamic>)).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load carriers');
    }
  }

  Future<CarrierRow> saveCarrier({String? id, required Map<String, dynamic> body}) async {
    try {
      final res = id != null
          ? await _apiClient.dio.put('/sales/carriers/$id', data: body)
          : await _apiClient.dio.post('/sales/carriers', data: body);
      return CarrierRow.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not save carrier');
    }
  }

  Future<void> deleteCarrier(String id) async {
    try {
      await _apiClient.dio.delete('/sales/carriers/$id');
    } on DioException catch (e) {
      _fail(e, 'Could not delete carrier');
    }
  }

  // ── Tax rules ───────────────────────────────────────────────────────────────

  Future<List<TaxRuleRow>> listTaxRules({String? search, String? taxType}) async {
    try {
      final res = await _apiClient.dio.get('/sales/tax-rules', queryParameters: {
        'search': ?(search?.isEmpty ?? true ? null : search),
        'tax_type': ?(taxType?.isEmpty ?? true ? null : taxType),
      });
      return (res.data['data'] as List).map((j) => TaxRuleRow.fromJson(j as Map<String, dynamic>)).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load tax rules');
    }
  }

  Future<TaxRuleRow> saveTaxRule({String? id, required Map<String, dynamic> body}) async {
    try {
      final res = id != null
          ? await _apiClient.dio.put('/sales/tax-rules/$id', data: body)
          : await _apiClient.dio.post('/sales/tax-rules', data: body);
      return TaxRuleRow.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not save tax rule');
    }
  }

  Future<void> deleteTaxRule(String id) async {
    try {
      await _apiClient.dio.delete('/sales/tax-rules/$id');
    } on DioException catch (e) {
      _fail(e, 'Could not delete tax rule');
    }
  }

  // ── Phone orders ────────────────────────────────────────────────────────────

  Future<List<PhoneOrderRow>> listPhoneOrders({String? state}) async {
    try {
      final res = await _apiClient.dio.get('/sales/phone-orders', queryParameters: {
        'state': ?(state?.isEmpty ?? true ? null : state),
      });
      return (res.data['data'] as List).map((j) => PhoneOrderRow.fromJson(j as Map<String, dynamic>)).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load phone orders');
    }
  }

  Future<void> linkPhoneOrderToSO(String id, String orderId) async {
    try {
      await _apiClient.dio.post('/sales/phone-orders/$id/link-order', data: {'order_id': orderId});
    } on DioException catch (e) {
      _fail(e, 'Could not link phone order');
    }
  }

  Future<void> requestAiDraft(String id) async {
    try {
      await _apiClient.dio.post('/sales/phone-orders/$id/ai-draft');
    } on DioException catch (e) {
      _fail(e, 'Could not request AI draft');
    }
  }

  // ── Exchange rates ──────────────────────────────────────────────────────────

  Future<List<ExchangeRateRow>> listExchangeRates() async {
    try {
      final res = await _apiClient.dio.get('/sales/exchange-rates');
      return (res.data['data'] as List).map((j) => ExchangeRateRow.fromJson(j as Map<String, dynamic>)).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load exchange rates');
    }
  }

  Future<ExchangeRateRow> setExchangeRate(Map<String, dynamic> body) async {
    try {
      final res = await _apiClient.dio.post('/sales/exchange-rates', data: body);
      return ExchangeRateRow.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not save exchange rate');
    }
  }

  // ── Portal tokens ───────────────────────────────────────────────────────────

  Future<PortalToken> generatePortalLink(String orderId, {int? expiryDays}) async {
    try {
      final data = expiryDays != null ? {'expiry_days': expiryDays} : <String, dynamic>{};
      final res = await _apiClient.dio.post('/sales/orders/$orderId/portal-link', data: data);
      return PortalToken.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not generate portal link');
    }
  }

  Future<List<PortalToken>> listPortalTokens(String orderId) async {
    try {
      final res = await _apiClient.dio.get('/sales/orders/$orderId/portal-tokens');
      return (res.data as List).map((j) => PortalToken.fromJson(j as Map<String, dynamic>)).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load portal tokens');
    }
  }
}
