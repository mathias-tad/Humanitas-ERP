import '../../../core/api/api_client.dart';
import '../models/user_model.dart';

class UsersRepository {
  final ApiClient _apiClient;
  UsersRepository(this._apiClient);

  /// [employeesOnly]: the people HR manages (HRMS); every user otherwise.
  Future<List<UserModel>> getUsers({String? search, bool employeesOnly = false}) async {
    final params = <String, dynamic>{
      if (search != null && search.isNotEmpty) 'search': search,
      if (employeesOnly) 'employees': 'true',
    };
    final res = await _apiClient.dio.get('/users/list', queryParameters: params.isEmpty ? null : params);
    if (res.data is List) {
      return (res.data as List)
          .map((e) => UserModel.fromJson(e as Map<String, dynamic>))
          .toList();
    }
    return [];
  }

  /// Everything about one employee (needs view_users), for the employee page.
  Future<Map<String, dynamic>> getEmployee(String userId) async {
    final res = await _apiClient.dio.get('/users/$userId');
    final data = res.data is Map && (res.data as Map)['data'] is Map ? (res.data as Map)['data'] : res.data;
    return Map<String, dynamic>.from(data as Map);
  }

  Future<Map<String, dynamic>> getBiometricStatus(String userId) async {
    final res = await _apiClient.dio.get('/biometric-devices/users/$userId/biometric-status');
    return Map<String, dynamic>.from(res.data as Map);
  }
}
