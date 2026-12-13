class UserModel {
  final String id;
  final String displayName;
  final String email;
  final String? position;
  final String? department;
  final String role;
  final bool isActive;
  final String? avatarUrl;
  final String? phone;
  final String? employeeId;
  final String? hireDate;
  final String? companyId;
  final String? branchId;

  /// The number the employee has on every biometric terminal (given automatically, never reused).
  final String? biometricPin;

  const UserModel({
    required this.id,
    required this.displayName,
    required this.email,
    this.position,
    this.department,
    required this.role,
    required this.isActive,
    this.avatarUrl,
    this.phone,
    this.employeeId,
    this.hireDate,
    this.companyId,
    this.branchId,
    this.biometricPin,
  });

  factory UserModel.fromJson(Map<String, dynamic> json) {
    final fullName = json['full_name']?.toString() ?? json['fullName']?.toString();
    return UserModel(
      id: json['id']?.toString() ?? '',
      // The API sends full_name; display_name and first/last name are kept for older answers.
      displayName: (fullName != null && fullName.trim().isNotEmpty)
          ? fullName.trim()
          : json['display_name']?.toString() ??
              json['displayName']?.toString() ??
              '${json['first_name'] ?? ''} ${json['last_name'] ?? ''}'.trim(),
      email: json['email']?.toString() ?? '',
      position: json['position']?.toString(),
      department: json['department']?.toString(),
      role: json['role_name']?.toString() ?? json['role']?.toString() ?? 'employee',
      isActive: json['is_active'] == true || json['isActive'] == true || json['status'] == 'active',
      avatarUrl: json['avatar_url']?.toString() ?? json['avatarUrl']?.toString(),
      phone: json['phone']?.toString(),
      employeeId: json['employee_id']?.toString() ?? json['employeeId']?.toString(),
      hireDate: json['hire_date']?.toString() ?? json['hireDate']?.toString(),
      companyId: json['company_id']?.toString() ?? json['companyId']?.toString(),
      branchId: json['branch_id']?.toString() ?? json['branchId']?.toString(),
      biometricPin: json['biometric_pin']?.toString() ?? json['biometricPin']?.toString(),
    );
  }
}
