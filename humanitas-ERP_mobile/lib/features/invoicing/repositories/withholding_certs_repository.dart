import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/withholding_cert_models.dart';

class WithholdingCertsApiException implements Exception {
  final String message;
  const WithholdingCertsApiException(this.message);
  @override
  String toString() => message;
}

class WithholdingCertsRepository {
  final ApiClient _apiClient;
  WithholdingCertsRepository(this._apiClient);

  Never _fail(DioException e, String fallback) {
    final data = e.response?.data;
    var message = fallback;
    if (data is Map && data['message'] != null) {
      final m = data['message'];
      message = m is List ? m.join('\n') : m.toString();
    } else if (e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout) {
      message = 'No connection to the server. Check your internet and try again.';
    }
    throw WithholdingCertsApiException(message);
  }

  Future<CertPage> list({String? state, String? eimsStatus, String search = '', String? vendorBillId, int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/invoicing/withholding-certificates', queryParameters: {
        'page': page,
        'limit': limit,
        'state': ?(state?.isEmpty == true ? null : state),
        'eims_status': ?(eimsStatus?.isEmpty == true ? null : eimsStatus),
        'search': ?(search.isEmpty ? null : search),
        'vendor_bill_id': ?(vendorBillId?.isEmpty == true ? null : vendorBillId),
      });
      return CertPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load withholding certificates');
    }
  }

  Future<CertDetail> get(String id) async {
    try {
      final res = await _apiClient.dio.get('/invoicing/withholding-certificates/$id');
      return CertDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the certificate');
    }
  }

  /// Ask MoR for the supplier's invoice by its IRN (checked: issued to this company, not withheld yet).
  Future<IrnLookup> lookup(String irn) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/withholding-certificates/lookup', data: {'irn': irn.trim()});
      return IrnLookup.fromJson(Map<String, dynamic>.from(res.data as Map));
    } on DioException catch (e) {
      _fail(e, 'MoR could not be asked for this invoice');
    }
  }

  /// From the supplier's IRN (the bill is found at MoR when e-invoicing is on) or from a vendor bill.
  Future<CertDetail> create({
    String? vendorBillId,
    required String invoiceIrn,
    String? billPaymentId,
    String withholdType = 'TWHT',
    double withholdRate = 3,
    double? preTaxAmount,
    double? withholdingAmount,
    String? reason,
    String? manualReceiptNumber,
    String? certificateDate,
    String? notes,
  }) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/withholding-certificates', data: {
        'vendor_bill_id': ?vendorBillId,
        'invoice_irn': invoiceIrn,
        'bill_payment_id': ?billPaymentId,
        'withhold_type': withholdType,
        'withhold_rate': withholdRate,
        'pre_tax_amount': ?preTaxAmount,
        'withholding_amount': ?withholdingAmount,
        'reason': ?(reason?.trim().isEmpty == true ? null : reason?.trim()),
        'manual_receipt_number': ?(manualReceiptNumber?.trim().isEmpty == true ? null : manualReceiptNumber?.trim()),
        'certificate_date': ?certificateDate,
        'notes': ?(notes?.trim().isEmpty == true ? null : notes?.trim()),
      });
      return CertDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not create the certificate');
    }
  }

  Future<CertDetail> update(String id, {
    String? invoiceIrn,
    String? withholdType,
    double? withholdRate,
    double? preTaxAmount,
    double? withholdingAmount,
    String? reason,
    String? manualReceiptNumber,
    String? certificateDate,
    String? notes,
  }) async {
    try {
      final res = await _apiClient.dio.patch('/invoicing/withholding-certificates/$id', data: {
        'invoice_irn': ?invoiceIrn,
        'withhold_type': ?withholdType,
        'withhold_rate': ?withholdRate,
        'pre_tax_amount': ?preTaxAmount,
        'withholding_amount': ?withholdingAmount,
        'reason': ?reason,
        'manual_receipt_number': ?manualReceiptNumber,
        'certificate_date': ?certificateDate,
        'notes': ?notes,
      });
      return CertDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not update the certificate');
    }
  }

  Future<void> delete(String id) async {
    try {
      await _apiClient.dio.delete('/invoicing/withholding-certificates/$id');
    } on DioException catch (e) {
      _fail(e, 'Could not delete the certificate');
    }
  }

  Future<CertDetail> confirm(String id, {String? invoiceIrn}) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/withholding-certificates/$id/confirm', data: {
        'invoice_irn': ?invoiceIrn,
      });
      return CertDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not confirm the certificate');
    }
  }

  Future<Map<String, dynamic>> send(String id) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/withholding-certificates/$id/send', data: const <String, dynamic>{});
      return res.data as Map<String, dynamic>;
    } on DioException catch (e) {
      _fail(e, 'Could not send to MoR');
    }
  }

  Future<Map<String, dynamic>> retry(String id) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/withholding-certificates/$id/retry', data: const <String, dynamic>{});
      return res.data as Map<String, dynamic>;
    } on DioException catch (e) {
      _fail(e, 'Could not retry sending to MoR');
    }
  }

  Future<CertDetail> cancel(String id, {required String reason}) async {
    try {
      final res = await _apiClient.dio.post('/invoicing/withholding-certificates/$id/cancel', data: {'reason': reason});
      return CertDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not cancel the certificate');
    }
  }

  Future<List<CertRow>> forBill(String billId) async {
    try {
      final res = await _apiClient.dio.get('/invoicing/withholding-certificates/for-bill/$billId');
      return (res.data as List).whereType<Map<String, dynamic>>().map(CertRow.fromJson).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load certificates for this bill');
    }
  }
}
