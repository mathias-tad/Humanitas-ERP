import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/operation_models.dart';
import 'inventory_repository.dart' show InventoryApiException;

/// Operations to do (/inventory/operations) and doing one (/inventory/transfers/:id).
class OperationsRepository {
  final ApiClient _apiClient;

  OperationsRepository(this._apiClient);

  Never _fail(DioException e, String fallback) {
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

  Future<OperationsPage> list({String? step, String show = 'ready'}) async {
    try {
      final res = await _apiClient.dio.get('/inventory/operations', queryParameters: {'show': show, 'step': ?step});
      return OperationsPage.fromJson(res.data is Map<String, dynamic> ? res.data as Map<String, dynamic> : <String, dynamic>{});
    } on DioException catch (e) {
      _fail(e, 'Could not load the operations');
    }
  }

  Future<List<Map<String, dynamic>>> listDeliveries({String state = '', String search = '', int page = 1}) async {
    try {
      final res = await _apiClient.dio.get('/inventory/transfers', queryParameters: {
        'transfer_type': 'delivery',
        if (state.isNotEmpty) 'state': state,
        if (search.isNotEmpty) 'search': search,
        'page': page,
        'limit': 50,
      });
      final data = res.data;
      final rows = data is Map ? (data['data'] as List? ?? const []) : const [];
      return rows.map((e) => Map<String, dynamic>.from(e as Map)).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load delivery orders');
    }
  }

  Future<OperationDetail> get(String id) async {
    try {
      final res = await _apiClient.dio.get('/inventory/transfers/$id');
      return OperationDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the transfer');
    }
  }

  Future<TransferPrintData> getPrintData(String id) async {
    try {
      final res = await _apiClient.dio.get('/inventory/transfers/$id/print');
      return TransferPrintData.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the printable transfer');
    }
  }

  /// Look up a transfer by QR code (`HTR:<id>`) or plain reference (e.g. WH/INT/00012).
  Future<TransferLookupResult> lookupTransfer(String code) async {
    try {
      final res = await _apiClient.dio.get('/inventory/transfers/lookup', queryParameters: {'code': code.trim()});
      return TransferLookupResult.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Transfer not found');
    }
  }

  /// Mark done; returns the server's answer so the screen can say what comes next.
  /// Check availability: hold the free stock the open lines still need.
  Future<void> reserve(String id) async {
    try {
      await _apiClient.dio.post('/inventory/transfers/$id/reserve');
    } on DioException catch (e) {
      _fail(e, 'Could not check availability');
    }
  }

  Future<Map<String, dynamic>> validate(String id) async {
    try {
      final res = await _apiClient.dio.post('/inventory/transfers/$id/validate');
      return res.data is Map<String, dynamic> ? res.data as Map<String, dynamic> : <String, dynamic>{};
    } on DioException catch (e) {
      _fail(e, 'Could not mark it done');
    }
  }

  /// Proof of delivery: who received the goods and their signature (PNG). Replaces an earlier one.
  Future<void> saveProof(String id, {required String recipientName, String? recipientPhone, String? notes, required List<int> signaturePng}) async {
    try {
      await _apiClient.dio.post('/inventory/transfers/$id/proof',
          data: FormData.fromMap({
            'recipient_name': recipientName,
            if (recipientPhone != null && recipientPhone.trim().isNotEmpty) 'recipient_phone': recipientPhone.trim(),
            if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
            'file': MultipartFile.fromBytes(signaturePng, filename: 'signature.png', contentType: DioMediaType('image', 'png')),
          }));
    } on DioException catch (e) {
      _fail(e, 'Could not save the proof of delivery');
    }
  }

  /// A photo of the delivered goods (JPEG or PNG), after the signature; up to three.
  Future<void> addProofPhoto(String id, List<int> bytes, {String filename = 'photo.jpg'}) async {
    try {
      final png = filename.toLowerCase().endsWith('.png');
      await _apiClient.dio.post('/inventory/transfers/$id/proof/photos',
          data: FormData.fromMap({
            'file': MultipartFile.fromBytes(bytes, filename: filename, contentType: DioMediaType('image', png ? 'png' : 'jpeg')),
          }));
    } on DioException catch (e) {
      _fail(e, 'Could not add the photo');
    }
  }

  /// Pick lots first expiry first out for the tracked lines.
  Future<void> assignLots(String id) async {
    try {
      await _apiClient.dio.post('/inventory/transfers/$id/assign-lots');
    } on DioException catch (e) {
      _fail(e, 'Could not pick the lots');
    }
  }

  /// Record picked quantity on an open move before validating.
  Future<void> setMovePicked(String transferId, String moveId, double pickedQuantity, {bool allowOver = false, String? lotName}) async {
    try {
      await _apiClient.dio.patch('/inventory/transfers/$transferId/moves/$moveId/picked', data: {
        'picked_quantity': pickedQuantity,
        if (allowOver) 'allow_over': true,
        'lot_name': ?lotName,
      });
    } on DioException catch (e) {
      _fail(e, 'Could not save picked quantity');
    }
  }
}
