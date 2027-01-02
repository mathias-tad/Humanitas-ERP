import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/cancel_request_models.dart';
import '../models/eims_reports.dart';
import '../models/invoicing_models.dart';

class InvoicingApiException implements Exception {
  final String message;
  const InvoicingApiException(this.message);

  @override
  String toString() => message;
}

/// Customer invoices, credit notes, and payments (/invoicing/invoices).
class InvoicingRepository {
  final ApiClient _apiClient;

  InvoicingRepository(this._apiClient);

  Never _fail(DioException e, String fallback) {
    final data = e.response?.data;
    var message = fallback;
    if (data is Map && data['message'] != null) {
      final m = data['message'];
      message = m is List ? m.join('\n') : m.toString();
    } else if (e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout) {
      message = 'No connection to the server. Check your internet and try again.';
    }
    throw InvoicingApiException(message);
  }

  Future<InvoicePage> list({
    String state = '',
    String documentType = '',
    String filter = '',
    String search = '',
    String? customerId,
    String paymentState = '',
    int page = 1,
    int limit = 40,
  }) async {
    try {
      final res = await _apiClient.dio.get('/invoicing/invoices', queryParameters: {
        'state': ?(state.isEmpty ? null : state),
        'payment_state': ?(paymentState.isEmpty ? null : paymentState),
        'document_type': ?(documentType.isEmpty ? null : documentType),
        'filter': ?(filter.isEmpty ? null : filter),
        'search': ?(search.isEmpty ? null : search),
        'customer_id': ?(customerId == null || customerId.isEmpty ? null : customerId),
        'page': page,
        'limit': limit,
      });
      return InvoicePage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the invoices');
    }
  }

  Future<InvoiceDetail> get(String id) async {
    try {
      final res = await _apiClient.dio.get('/invoicing/invoices/$id');
      return InvoiceDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the invoice');
    }
  }

  Future<InvoiceDetail> postInvoice(String id) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/invoices/$id/post', data: const <String, dynamic>{});
      return InvoiceDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not post the invoice');
    }
  }

  Future<InvoiceDetail> registerPayment(
    String id, {
    required double amount,
    String? paymentDate,
    String? paymentMode,
    String? transactionNumber,
    String? chequeNumber,
    String? memo,
    double? discountAmount,
  }) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/invoices/$id/payments', data: {
        'amount': amount,
        'discount_amount': ?(discountAmount == null || discountAmount <= 0 ? null : discountAmount),
        'payment_date': ?(paymentDate == null || paymentDate.trim().isEmpty ? null : paymentDate.trim()),
        'payment_mode': ?(paymentMode == null || paymentMode.trim().isEmpty ? null : paymentMode.trim()),
        'transaction_number': ?(transactionNumber == null || transactionNumber.trim().isEmpty ? null : transactionNumber.trim()),
        'cheque_number': ?(chequeNumber == null || chequeNumber.trim().isEmpty ? null : chequeNumber.trim()),
        'memo': ?(memo == null || memo.trim().isEmpty ? null : memo.trim()),
      });
      return InvoiceDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not register payment');
    }
  }

  /// MoR regions for the region picker (the product catalog's MoR code lists).
  Future<List<MorCode>> morRegions() async {
    try {
      final res = await _apiClient.dio.get('/products/eims-codes', queryParameters: {'list': 'region'});
      final data = res.data;
      return data is List ? data.whereType<Map<String, dynamic>>().map(MorCode.fromJson).toList() : const [];
    } on DioException catch (e) {
      _fail(e, 'Could not load the MoR regions');
    }
  }

  Future<SalesOrderInvoices> orderInvoices(String orderId) async {
    try {
      final res = await _apiClient.dio.get('/sales/orders/$orderId/invoices');
      return SalesOrderInvoices.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load order invoices');
    }
  }

  Future<InvoiceDetail> createFromOrder(String orderId) async {
    try {
      final res = await _apiClient.dio.post('/sales/orders/$orderId/invoices', data: const <String, dynamic>{});
      return InvoiceDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create the invoice');
    }
  }

  Future<InvoicePrintData> getPrintData(String id) async {
    try {
      final res = await _apiClient.dio.get('/invoicing/invoices/$id/print');
      return InvoicePrintData.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load invoice print data');
    }
  }

  /// Cancellations at MoR waiting for (or decided by) a second person.
  Future<List<CancelRequest>> cancelRequests({String? state}) async {
    try {
      final res = await _apiClient.dio.get('/invoicing/invoices/einvoice/cancel-requests', queryParameters: {'state': ?state});
      return [for (final r in (res.data as List)) CancelRequest.fromJson(Map<String, dynamic>.from(r as Map))];
    } on DioException catch (e) {
      _fail(e, 'Could not load the cancellation requests');
    }
  }

  /// approve | reject | withdraw. Approving cancels the documents at MoR now.
  Future<Map<String, dynamic>> decideCancelRequest(String id, String action, {String? note}) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/invoices/einvoice/cancel-requests/$id/$action',
          data: action == 'withdraw' ? const <String, dynamic>{} : {'note': ?note});
      return Map<String, dynamic>.from(res.data as Map);
    } on DioException catch (e) {
      _fail(e, 'Could not save the decision');
    }
  }

  Future<InvoiceDetail> retryEinvoice(String id) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/invoices/$id/einvoice/retry', data: const <String, dynamic>{});
      return InvoiceDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not retry e-invoice');
    }
  }

  Future<InvoiceDetail> sendEinvoice(String id) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/invoices/$id/einvoice/send', data: const <String, dynamic>{});
      return InvoiceDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not send e-invoice to MoR');
    }
  }

  Future<InvoiceDetail> sendPaymentEinvoice(String paymentId) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/payments/$paymentId/einvoice/send', data: const <String, dynamic>{});
      return InvoiceDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not send receipt to MoR');
    }
  }

  /// A draft credit note on a posted invoice: everything still creditable, or the lines given.
  Future<InvoiceDetail> creditNote(String id, {required String reason, List<CreditLineRequest>? lines}) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/invoices/$id/credit-note', data: {
        'reason': reason,
        if (lines != null) 'lines': [for (final l in lines) l.toJson()],
      });
      return InvoiceDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create the credit note');
    }
  }

  /// A draft debit note on a posted invoice, empty or starting from its lines.
  Future<InvoiceDetail> debitNote(String id, {required String reason, bool copyLines = true}) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/invoices/$id/debit-note', data: {'reason': reason, 'copy_lines': copyLines});
      return InvoiceDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create the debit note');
    }
  }

  /// Sends every document waiting for MoR (up to 200), in posting order.
  Future<BulkSendResult> sendWaitingToMor() async {
    try {
      final list = await this.list(filter: 'waiting_mor', limit: 200);
      final ids = [for (final r in list.items) r.id];
      if (ids.isEmpty) return const BulkSendResult();
      final res = await _apiClient.dio.post('/invoicing/invoices/einvoice/send-bulk', data: {'ids': ids});
      return BulkSendResult.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not send to MoR');
    }
  }

  /// Asks MoR what it holds for this document's IRN and compares it with ours.
  Future<MorVerifyResult> verifyAtMor(String id) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/invoices/$id/einvoice/verify', data: const <String, dynamic>{});
      return MorVerifyResult.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not ask MoR');
    }
  }

  /// Saves a draft's lines (lines left out are removed).
  Future<InvoiceDetail> saveDraftLines(String id, List<Map<String, dynamic>> lines) async {
    try {
      final res = await _apiClient.dio.patch('/invoicing/invoices/$id', data: {'lines': lines});
      return InvoiceDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not save the lines');
    }
  }

  /// Customer payments: tab posted | cancelled | mor (posted receipts still to send to MoR).
  Future<CustomerPaymentPage> listPayments({String tab = 'posted', String search = '', int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/invoicing/payments', queryParameters: {
        'state': tab == 'cancelled' ? 'cancelled' : 'posted',
        'mor': ?(tab == 'mor' ? 'not_sent' : null),
        'search': ?(search.isEmpty ? null : search),
        'page': page,
        'limit': limit,
      });
      return CustomerPaymentPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the payments');
    }
  }

  /// E-invoice register (documents sent to MoR); [status] / [documentType] / dates are optional filters.
  Future<RegisterPage> einvoiceRegister({String? status, String? documentType, String? from, String? to, String search = '', int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/invoicing/e-invoicing/reports/register', queryParameters: {
        'status': ?status,
        'document_type': ?documentType,
        'from': ?from,
        'to': ?to,
        'search': ?(search.trim().isEmpty ? null : search.trim()),
        'page': page,
        'limit': limit,
      });
      return RegisterPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the e-invoice register');
    }
  }

  /// The X (today) or Z (a past day) summary per source system; [date] is YYYY-MM-DD.
  Future<DailySummary> einvoiceDaily({String? date}) async {
    try {
      final res = await _apiClient.dio.get('/invoicing/e-invoicing/reports/daily', queryParameters: {'date': ?date});
      return DailySummary.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the daily report');
    }
  }

  Future<void> cancelPayment(String paymentId, {String? reason}) async {
    try {
      await _apiClient.dio.post('/invoicing/payments/$paymentId/cancel', data: {'reason': ?reason});
    } on DioException catch (e) {
      _fail(e, 'Could not cancel the payment');
    }
  }

  Future<PaymentPrintData> getPaymentPrintData(String paymentId) async {
    try {
      final res = await _apiClient.dio.get('/invoicing/payments/$paymentId/print');
      return PaymentPrintData.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load receipt print data');
    }
  }
}
