import '../../../core/api/api_client.dart';
import '../../../core/api/api_constants.dart';
import '../models/device_model.dart';

class DevicesRepository {
  final ApiClient _apiClient;

  DevicesRepository(this._apiClient);

  /// Fetches all registered biometric devices.
  Future<List<DeviceModel>> getDevices() async {
    final res = await _apiClient.dio.get(ApiConstants.biometricDevices);
    final data = res.data;
    if (data is List) {
      return data
          .map((e) => DeviceModel.fromJson(e as Map<String, dynamic>))
          .toList();
    }
    return [];
  }

  /// Authorizes a pending device by ID (PATCH, as the API declares it).
  Future<void> authorizeDevice(String id) async {
    await _apiClient.dio.patch(ApiConstants.biometricDeviceAuthorize(id));
  }

  /// Revokes authorization from a device by ID (PATCH /:id/revoke, as the API declares it).
  Future<void> revokeDevice(String id) async {
    await _apiClient.dio.patch('/biometric-devices/$id/revoke');
  }

  /// Sync queue: every employee sent to the device and whether the device accepted them.
  Future<Map<String, dynamic>> getSyncQueue(String id) async {
    final res = await _apiClient.dio.get('/biometric-devices/$id/sync-queue');
    return Map<String, dynamic>.from(res.data as Map);
  }

  /// Employees on every device: {deviceId: {summary, schedule}}.
  Future<Map<String, dynamic>> getSyncSummaries() async {
    final res = await _apiClient.dio.get('/biometric-devices/sync-summary');
    return Map<String, dynamic>.from(res.data as Map);
  }

  /// Asks the device which employees it still has; the ones deleted on it are sent again.
  Future<String> checkDeviceUsers(String id) async {
    final res = await _apiClient.dio.post('/biometric-devices/$id/sync-queue/check');
    return (res.data is Map ? (res.data as Map)['message']?.toString() : null) ?? 'Checking the device';
  }

  /// Sends again only the employees the device refused.
  Future<String> retryFailedSync(String id) async {
    final res = await _apiClient.dio.post('/biometric-devices/$id/sync-queue/retry');
    return (res.data is Map ? (res.data as Map)['message']?.toString() : null) ?? 'Sent again';
  }

  /// Triggers a user sync on the device.
  Future<void> syncUsers(String id) async {
    await _apiClient.dio.post(ApiConstants.biometricDeviceSyncUsers(id));
  }

  /// Fetches ADMS server info (push URL, port, etc.).
  Future<Map<String, dynamic>> getServerInfo() async {
    final res = await _apiClient.dio.get(ApiConstants.biometricDeviceServerInfo);
    return (res.data as Map<String, dynamic>?) ?? {};
  }

  /// What the terminal takes (fingerprint / face / palm); null = as the terminal reports it.
  Future<void> setBioKinds(String id, List<String>? kinds) async {
    await _apiClient.dio.patch('/biometric-devices/$id', data: {'bio_kinds': kinds});
  }

  /// Permanently deletes a device record.
  Future<void> deleteDevice(String id) async {
    await _apiClient.dio.delete(ApiConstants.biometricDeviceDelete(id));
  }
}
