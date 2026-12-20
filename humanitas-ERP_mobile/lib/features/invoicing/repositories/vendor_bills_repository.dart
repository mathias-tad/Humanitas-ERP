import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/vendor_bill_models.dart';

class VendorBillsApiException implements Exception {
  final String message;
  const VendorBillsApiException(this.message);
  @override
  String toString() => message;
}

/// Vendor bills and payments to vendors (/invoicing/bills).
class VendorBillsRepository {
  final ApiClient _apiClient;
  VendorBillsRepository(this._apiClient);

  Never _fail(DioException e, String fallback) {
    final data = e.response?.data;
    var message = fallback;
    if (data is Map && data['message'] != null) {
      final m = data['message'];
      message = m is List ? m.join('\n') : m.toString();
    } else if (e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout) {
      message = 'No connection to the server. Check your internet and try again.';
    }
    throw VendorBillsApiException(message);
  }

  /// tab: to_pay, overdue, drafts or all.
  Future<BillPage> list({String tab = 'to_pay', String search = '', int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/invoicing/bills', queryParameters: {
        ...switch (tab) {
          'to_pay' => {'filter': 'to_pay'},
          'overdue' => {'filter': 'overdue'},
          'drafts' => {'state': 'draft'},
          _ => const <String, dynamic>{},
        },
        'search': ?(search.isEmpty ? null : search),
        'page': page,
        'limit': limit,
      });
      return BillPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the bills');
    }
  }

  Future<BillDetail> get(String id) async {
    try {
      final res = await _apiClient.dio.get('/invoicing/bills/$id');
      return BillDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the bill');
    }
  }

  /// Active withholding tax rates for the rate selector.
  Future<List<WithholdingRate>> fetchWithholdingRates() async {
    try {
      final res = await _apiClient.dio.get('/invoicing/withholding-certificates/rates');
      return ((res.data as List?) ?? const []).whereType<Map<String, dynamic>>().map(WithholdingRate.fromJson).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load withholding rates');
    }
  }

  /// The bill reference, withholding rate and/or manual amount of a draft.
  Future<BillDetail> updateHeader(String id, {String? vendorReference, String? withholdingRateId, double? withholding, bool clearRate = false}) async {
    try {
      final data = <String, dynamic>{
        'vendor_reference': ?vendorReference,
      };
      if (clearRate) {
        data['withholding_rate_id'] = null;
        data['amount_withholding'] = 0;
      } else if (withholdingRateId != null) {
        data['withholding_rate_id'] = withholdingRateId;
      } else if (withholding != null) {
        data['amount_withholding'] = withholding;
      }
      final res = await _apiClient.dio.patch('/invoicing/bills/$id', data: data);
      return BillDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not save the bill');
    }
  }

  /// post (acceptDifferences for a bill that differs from its order), draft, cancel, set-draft.
  Future<BillDetail> act(String id, String action, {bool acceptDifferences = false, String? reason}) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/bills/$id/$action', data: {
        if (action == 'post' && acceptDifferences) 'accept_differences': true,
        if (action == 'cancel' && reason != null && reason.trim().isNotEmpty) 'reason': reason.trim(),
      });
      return BillDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not update the bill');
    }
  }

  Future<({BillDetail bill, String? warning})> registerPayment(String id, {required double amount, String? mode, String? reference, DateTime? date}) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/bills/$id/payments', data: {
        'amount': amount,
        'payment_mode': ?mode,
        'reference': ?(reference == null || reference.trim().isEmpty ? null : reference.trim()),
        'payment_date': ?(date?.toIso8601String().substring(0, 10)),
      });
      final data = res.data as Map<String, dynamic>;
      final warning = data['warning']?.toString();
      return (bill: BillDetail.fromJson(data), warning: warning);
    } on DioException catch (e) {
      _fail(e, 'Could not register the payment');
    }
  }

  /// An order's bills (Purchasing <-> Invoicing bridge).
  Future<OrderBills> orderBills(String orderId) async {
    try {
      final res = await _apiClient.dio.get('/purchasing/orders/$orderId/bills');
      return OrderBills.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the bills of this order');
    }
  }

  /// A draft bill for what can be billed on the order now; returns its id.
  Future<String> createOrderBill(String orderId) async {
    try {
      final res = await _apiClient.dio.post('/purchasing/orders/$orderId/bills', data: const <String, dynamic>{});
      return (res.data as Map)['id'].toString();
    } on DioException catch (e) {
      _fail(e, 'Could not create the bill');
    }
  }
}
