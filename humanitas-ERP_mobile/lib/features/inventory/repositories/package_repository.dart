import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/package_models.dart';
import 'inventory_repository.dart' show InventoryApiException;

/// Packages and pallets (/inventory/packages).
class PackageRepository {
  final ApiClient _apiClient;

  PackageRepository(this._apiClient);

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

  Future<List<PackageRow>> list({String search = ''}) async {
    try {
      final res = await _apiClient.dio.get('/inventory/packages', queryParameters: {'search': ?(search.isEmpty ? null : search)});
      final data = res.data is Map ? (res.data as Map)['data'] : null;
      return data is List ? data.whereType<Map<String, dynamic>>().map(PackageRow.fromJson).toList() : const [];
    } on DioException catch (e) {
      _fail(e, 'Could not load the packages');
    }
  }

  Future<PackageDetail> get(String id) async {
    try {
      final res = await _apiClient.dio.get('/inventory/packages/$id');
      return PackageDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the package');
    }
  }

  /// A scanned package label.
  Future<PackageDetail> lookup(String code) async {
    try {
      final res = await _apiClient.dio.get('/inventory/packages/lookup', queryParameters: {'code': code});
      return PackageDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'No package $code');
    }
  }

  Future<PackageDetail> move(String id, String locationId) async {
    try {
      final res = await _apiClient.dio.post('/inventory/packages/$id/move', data: {'location_id': locationId});
      return PackageDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not move the package');
    }
  }

  Future<PackageDetail> unpack(String id) async {
    try {
      final res = await _apiClient.dio.post('/inventory/packages/$id/unpack');
      return PackageDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not unpack the package');
    }
  }

  /// Storage locations a package can be moved to.
  Future<List<StorageLocation>> storageLocations() async {
    try {
      final res = await _apiClient.dio.get('/inventory/locations', queryParameters: {'usage': 'internal'});
      final data = res.data is Map ? (res.data as Map)['data'] : null;
      return data is List ? data.whereType<Map<String, dynamic>>().map(StorageLocation.fromJson).toList() : const [];
    } on DioException catch (e) {
      _fail(e, 'Could not load the locations');
    }
  }
}
