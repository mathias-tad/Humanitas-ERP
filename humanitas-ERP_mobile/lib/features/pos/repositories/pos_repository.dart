import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/pos_models.dart';

class PosApiException implements Exception {
  final String message;
  const PosApiException(this.message);
  @override
  String toString() => message;
}

/// Point of Sale API repository.
class PosRepository {
  final ApiClient _apiClient;
  PosRepository(this._apiClient);

  Never _fail(DioException e, String fallback) {
    final data = e.response?.data;
    var message = fallback;
    if (data is Map && data['message'] != null) {
      final m = data['message'];
      message = m is List ? m.join('\n') : m.toString();
    } else if (e.type == DioExceptionType.connectionError ||
        e.type == DioExceptionType.connectionTimeout) {
      message = 'No connection to the server. Check your internet and try again.';
    }
    throw PosApiException(message);
  }

  // ── Config ───────────────────────────────────────────────────────────────

  Future<List<PosConfig>> getConfigs() async {
    try {
      final res = await _apiClient.dio.get('/pos/config');
      return ((res.data as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(PosConfig.fromJson)
          .toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load POS configurations');
    }
  }

  Future<PosConfig> getConfig(String id) async {
    try {
      final res = await _apiClient.dio.get('/pos/config/$id');
      return PosConfig.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load POS configuration');
    }
  }

  Future<PosConfig> createConfig(Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/pos/config', data: data);
      return PosConfig.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create POS configuration');
    }
  }

  Future<PosConfig> updateConfig(String id, Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.put('/pos/config/$id', data: data);
      return PosConfig.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not update POS configuration');
    }
  }

  Future<void> deleteConfig(String id) async {
    try {
      await _apiClient.dio.delete('/pos/config/$id');
    } on DioException catch (e) {
      _fail(e, 'Could not delete POS configuration');
    }
  }

  // ── Payment Methods ──────────────────────────────────────────────────────

  Future<List<PosPaymentMethod>> getPaymentMethods() async {
    try {
      final res = await _apiClient.dio.get('/pos/payment-methods');
      return ((res.data as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(PosPaymentMethod.fromJson)
          .toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load payment methods');
    }
  }

  Future<PosPaymentMethod> createPaymentMethod(Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/pos/payment-methods', data: data);
      return PosPaymentMethod.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create payment method');
    }
  }

  Future<PosPaymentMethod> updatePaymentMethod(
      String id, Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.put('/pos/payment-methods/$id', data: data);
      return PosPaymentMethod.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not update payment method');
    }
  }

  Future<void> deletePaymentMethod(String id) async {
    try {
      await _apiClient.dio.delete('/pos/payment-methods/$id');
    } on DioException catch (e) {
      _fail(e, 'Could not delete payment method');
    }
  }

  // ── Categories ───────────────────────────────────────────────────────────

  Future<List<PosCategory>> getCategories() async {
    try {
      final res = await _apiClient.dio.get('/pos/categories');
      return ((res.data as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(PosCategory.fromJson)
          .toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load POS categories');
    }
  }

  Future<PosCategory> createCategory(Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/pos/categories', data: data);
      return PosCategory.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create category');
    }
  }

  Future<PosCategory> updateCategory(String id, Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.put('/pos/categories/$id', data: data);
      return PosCategory.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not update category');
    }
  }

  Future<void> deleteCategory(String id) async {
    try {
      await _apiClient.dio.delete('/pos/categories/$id');
    } on DioException catch (e) {
      _fail(e, 'Could not delete category');
    }
  }

  // ── Sessions ─────────────────────────────────────────────────────────────

  Future<PosSessionPage> getSessions({
    int page = 1,
    int limit = 40,
    String? state,
    String? configId,
    String? fromDate,
    String? toDate,
  }) async {
    try {
      final res = await _apiClient.dio.get('/pos/sessions', queryParameters: {
        'page': page,
        'limit': limit,
        if (state != null) 'state': state,
        if (configId != null) 'config_id': configId,
        if (fromDate != null) 'from_date': fromDate,
        if (toDate != null) 'to_date': toDate,
      });
      return PosSessionPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load POS sessions');
    }
  }

  Future<PosSession?> getCurrentSession() async {
    try {
      final res = await _apiClient.dio.get('/pos/sessions/current');
      if (res.data == null) return null;
      return PosSession.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      if (e.response?.statusCode == 404) return null;
      _fail(e, 'Could not load current session');
    }
  }

  Future<PosSession> getSession(String id) async {
    try {
      final res = await _apiClient.dio.get('/pos/sessions/$id');
      return PosSession.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load session');
    }
  }

  Future<PosSession> openSession(Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/pos/sessions/open', data: data);
      return PosSession.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not open session');
    }
  }

  Future<PosCashMove> cashIn(String sessionId, Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/pos/sessions/$sessionId/cash-in', data: data);
      return PosCashMove.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not record cash in');
    }
  }

  Future<PosCashMove> cashOut(String sessionId, Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/pos/sessions/$sessionId/cash-out', data: data);
      return PosCashMove.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not record cash out');
    }
  }

  Future<PosSession> closeSession(String sessionId, Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/pos/sessions/$sessionId/close', data: data);
      return PosSession.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not close session');
    }
  }

  // ── User Switching ───────────────────────────────────────────────────────

  /// Cashiers who set a POS PIN, to pick from when switching.
  Future<List<Map<String, dynamic>>> cashiers() async {
    try {
      final res = await _apiClient.dio.get('/pos/sessions/cashiers');
      return (res.data as List).cast<Map<String, dynamic>>();
    } on DioException catch (e) {
      _fail(e, 'Could not load cashiers');
    }
  }

  Future<Map<String, dynamic>> switchUser(String sessionId, {String? userId, String? pin, String? badgeCode}) async {
    try {
      final res = await _apiClient.dio.post('/pos/sessions/$sessionId/switch-user', data: {
        'user_id': ?userId,
        if (pin != null) 'pin': pin,
        if (badgeCode != null) 'badge_code': badgeCode,
      });
      return res.data as Map<String, dynamic>;
    } on DioException catch (e) {
      _fail(e, 'Could not switch user');
    }
  }

  Future<void> setPin(String pin) async {
    try {
      await _apiClient.dio.post('/pos/sessions/pin', data: {'pin': pin});
    } on DioException catch (e) {
      _fail(e, 'Could not set POS PIN');
    }
  }

  Future<void> setBadgeCode(String badgeCode) async {
    try {
      await _apiClient.dio.post('/pos/sessions/badge-code', data: {'badge_code': badgeCode});
    } on DioException catch (e) {
      _fail(e, 'Could not set badge code');
    }
  }

  // ── Denominations ────────────────────────────────────────────────────────

  Future<List<Denomination>> fetchDenominations({String? currencyCode}) async {
    try {
      final res = await _apiClient.dio.get('/pos/denominations', queryParameters: {
        if (currencyCode != null) 'currency_code': currencyCode,
      });
      return ((res.data as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(Denomination.fromJson)
          .toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load denominations');
    }
  }

  // ── Orders ───────────────────────────────────────────────────────────────

  Future<PosOrderPage> getOrders({
    int page = 1,
    int limit = 40,
    String? state,
    String? sessionId,
    String? customerId,
    String? fromDate,
    String? toDate,
  }) async {
    try {
      final res = await _apiClient.dio.get('/pos/orders', queryParameters: {
        'page': page,
        'limit': limit,
        if (state != null) 'state': state,
        if (sessionId != null) 'session_id': sessionId,
        if (customerId != null) 'customer_id': customerId,
        if (fromDate != null) 'from_date': fromDate,
        if (toDate != null) 'to_date': toDate,
      });
      return PosOrderPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load orders');
    }
  }

  Future<PosOrder> getOrder(String id) async {
    try {
      final res = await _apiClient.dio.get('/pos/orders/$id');
      return PosOrder.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load order');
    }
  }

  /// Sales of the session whose final receipt waits for MoR.
  Future<PosMorPending> getMorPending(String sessionId) async {
    try {
      final res = await _apiClient.dio.get('/pos/orders/mor-pending', queryParameters: {'session_id': sessionId});
      return PosMorPending.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the sales waiting for MoR');
    }
  }

  /// Records a print of the final receipt (refused until MoR registered the sale). True for a reprint.
  Future<bool> markReceiptPrinted(String id) async {
    try {
      final res = await _apiClient.dio.post('/pos/orders/$id/receipt-printed', data: const <String, dynamic>{});
      return (res.data as Map<String, dynamic>)['copy'] == true;
    } on DioException catch (e) {
      _fail(e, 'The receipt cannot be printed yet');
    }
  }

  Future<PosOrder> createOrder(Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/pos/orders', data: data);
      return PosOrder.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create order');
    }
  }

  Future<PosOrder> payOrder(String id, Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/pos/orders/$id/pay', data: data);
      return PosOrder.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not process payment');
    }
  }

  Future<PosOrder> refundOrder(String id, Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/pos/orders/$id/refund', data: data);
      return PosOrder.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not process refund');
    }
  }

  // ── Reports ──────────────────────────────────────────────────────────────

  Future<SalesSummary> getSalesSummary({
    String? fromDate,
    String? toDate,
    String? configId,
  }) async {
    try {
      final res = await _apiClient.dio.get('/pos/reports/sales-summary', queryParameters: {
        if (fromDate != null) 'from_date': fromDate,
        if (toDate != null) 'to_date': toDate,
        if (configId != null) 'config_id': configId,
      });
      return SalesSummary.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load sales summary');
    }
  }

  Future<ZReportPage> getZReports({
    int page = 1,
    int limit = 40,
    String? fromDate,
    String? toDate,
    String? configId,
  }) async {
    try {
      final res = await _apiClient.dio.get('/pos/reports/z-reports', queryParameters: {
        'page': page,
        'limit': limit,
        if (fromDate != null) 'from_date': fromDate,
        if (toDate != null) 'to_date': toDate,
        if (configId != null) 'config_id': configId,
      });
      return ZReportPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load Z-Reports');
    }
  }

  Future<List<TopProduct>> getTopProducts({
    String? fromDate,
    String? toDate,
    String? configId,
    int limit = 20,
  }) async {
    try {
      final res = await _apiClient.dio.get('/pos/reports/top-products', queryParameters: {
        if (fromDate != null) 'from_date': fromDate,
        if (toDate != null) 'to_date': toDate,
        if (configId != null) 'config_id': configId,
        'limit': limit,
      });
      return ((res.data as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(TopProduct.fromJson)
          .toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load top products');
    }
  }

  Future<List<HourlySales>> getHourlySales({
    String? date,
    String? configId,
  }) async {
    try {
      final res = await _apiClient.dio.get('/pos/reports/hourly', queryParameters: {
        if (date != null) 'date': date,
        if (configId != null) 'config_id': configId,
      });
      return ((res.data as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(HourlySales.fromJson)
          .toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load hourly sales');
    }
  }

  // ── Customer (contacts) for POS ─────────────────────────────────────────

  Future<List<Map<String, dynamic>>> searchCustomers(String query) async {
    try {
      final res = await _apiClient.dio.get('/contacts', queryParameters: {
        'q': query,
        'role': 'customer',
        'limit': 20,
      });
      final data = res.data;
      final items = data is Map
          ? ((data['data'] as List?) ?? const [])
          : (data is List ? data : const []);
      return items.whereType<Map<String, dynamic>>().toList();
    } on DioException catch (e) {
      _fail(e, 'Could not search customers');
    }
  }

  Future<Map<String, dynamic>> createCustomer(Map<String, dynamic> data) async {
    try {
      final res = await _apiClient.dio.post('/contacts', data: {
        ...data,
        'role': 'customer',
      });
      return res.data as Map<String, dynamic>;
    } on DioException catch (e) {
      _fail(e, 'Could not create customer');
    }
  }

  // ── Payment Gateway ─────────────────────────────────────────────────────

  Future<Map<String, dynamic>> initiateTelebirrPayment({
    required String paymentMethodId,
    required double amount,
    String? orderId,
  }) async {
    try {
      final res = await _apiClient.dio.post('/pos/gateway/telebirr', data: {
        'payment_method_id': paymentMethodId,
        'amount': amount,
        if (orderId != null) 'order_id': orderId,
      });
      return res.data as Map<String, dynamic>;
    } on DioException catch (e) {
      _fail(e, 'Could not initiate Telebirr payment');
    }
  }

  Future<Map<String, dynamic>> initiateCardTerminalPayment({
    required String paymentMethodId,
    required double amount,
    String? orderId,
  }) async {
    try {
      final res = await _apiClient.dio.post('/pos/gateway/card-terminal', data: {
        'payment_method_id': paymentMethodId,
        'amount': amount,
        if (orderId != null) 'order_id': orderId,
      });
      return res.data as Map<String, dynamic>;
    } on DioException catch (e) {
      _fail(e, 'Could not initiate card terminal payment');
    }
  }

  Future<Map<String, dynamic>> checkGatewayStatus(String transactionId) async {
    try {
      final res = await _apiClient.dio.get('/pos/gateway/$transactionId/status');
      return res.data as Map<String, dynamic>;
    } on DioException catch (e) {
      _fail(e, 'Could not check payment status');
    }
  }

  Future<Map<String, dynamic>> cancelGatewayPayment(String transactionId) async {
    try {
      final res = await _apiClient.dio.post('/pos/gateway/$transactionId/cancel');
      return res.data as Map<String, dynamic>;
    } on DioException catch (e) {
      _fail(e, 'Could not cancel payment');
    }
  }

  Future<Map<String, dynamic>> confirmGatewayPayment(String transactionId, {String? gatewayRef}) async {
    try {
      final res = await _apiClient.dio.post('/pos/gateway/$transactionId/confirm', data: {
        if (gatewayRef != null) 'gateway_ref': gatewayRef,
      });
      return res.data as Map<String, dynamic>;
    } on DioException catch (e) {
      _fail(e, 'Could not confirm payment');
    }
  }
}
