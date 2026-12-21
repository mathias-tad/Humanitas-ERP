import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/users/models/biometric_enrollment.dart';
import 'package:humanitas_erp_mobile/features/users/models/user_model.dart';
import 'package:humanitas_erp_mobile/features/users/providers/users_provider.dart';
import 'package:humanitas_erp_mobile/features/users/screens/users_screen.dart';

void main() {
  group('Employee biometrics', () {
    test('says what of the fingerprints, face and palm a terminal holds', () {
      expect(terminalTemplatesLine(null), isNull);
      expect(terminalTemplatesLine({'loaded': 0, 'waiting': 0}), isNull);
      expect(terminalTemplatesLine({'loaded': 2}), 'Fingerprint / face / palm: 2 loaded');
      expect(terminalTemplatesLine({'loaded': 1, 'waiting': 1, 'failed': 1, 'skipped': 1}),
          'Fingerprint / face / palm: 1 loaded, 1 on the way, 2 to enroll on this terminal');
    });

    test('lists fingerprint, palm, face and card from the biometric status', () {
      final methods = enrollmentMethods({
        'biometricPin': '12',
        'hasFingerprint': true,
        'hasFace': false,
        'hasPalm': false,
        'hasCard': true,
        'cardNumber': '0012345',
        'templatesSummary': {'fingerprints': 2, 'faces': 0, 'palms': 0},
      });
      expect(methods.map((m) => [m.key, m.enrolled, m.detail]).toList(), [
        ['fingerprint', true, '2 fingers registered'],
        ['palm', false, 'Not registered'],
        ['face', false, 'Not registered'],
        ['card', true, 'Card 0012345'],
      ]);
    });

    test('a registered template counts even before the flag is set, and nothing is registered without a status', () {
      final methods = enrollmentMethods({'templatesSummary': {'palms': 1, 'faces': 1}});
      expect(methods.firstWhere((m) => m.key == 'palm').detail, '1 palm registered');
      expect(methods.firstWhere((m) => m.key == 'face').enrolled, isTrue);
      expect(enrollmentMethods(null).every((m) => !m.enrolled), isTrue);
    });

    test('reads the employee name, role and Biometric ID the API sends', () {
      final u = UserModel.fromJson({
        'id': 'u1',
        'full_name': 'Sara Kebede',
        'email': 's@x.et',
        'role_name': 'HR Manager',
        'is_active': true,
        'biometric_pin': '41',
      });
      expect(u.displayName, 'Sara Kebede');
      expect(u.role, 'HR Manager');
      expect(u.biometricPin, '41');
      expect(UserModel.fromJson({'id': 'u2', 'first_name': 'Abebe', 'last_name': 'T'}).displayName, 'Abebe T');
    });

    testWidgets('the Employees screen lists employees only (HRMS)', (tester) async {
      const employee = UserModel(id: 'e1', displayName: 'Abebe Employee', email: 'a@x.et', role: 'employee', isActive: true);
      const admin = UserModel(id: 'u1', displayName: 'Admin User', email: 'admin@x.et', role: 'admin', isActive: true);
      await tester.pumpWidget(ProviderScope(
        overrides: [
          usersProvider.overrideWith((ref) async => [employee, admin]),
          employeesProvider.overrideWith((ref) async => [employee]),
        ],
        child: const MaterialApp(home: UsersScreen(employeesOnly: true)),
      ));
      await tester.pumpAndSettle();
      expect(find.text('Employees'), findsOneWidget);
      expect(find.text('Abebe Employee'), findsOneWidget);
      expect(find.text('Admin User'), findsNothing);
    });

    testWidgets('the Team screen lists every user', (tester) async {
      const employee = UserModel(id: 'e1', displayName: 'Abebe Employee', email: 'a@x.et', role: 'employee', isActive: true);
      const admin = UserModel(id: 'u1', displayName: 'Admin User', email: 'admin@x.et', role: 'admin', isActive: true);
      await tester.pumpWidget(ProviderScope(
        overrides: [
          usersProvider.overrideWith((ref) async => [employee, admin]),
          employeesProvider.overrideWith((ref) async => [employee]),
        ],
        child: const MaterialApp(home: UsersScreen()),
      ));
      await tester.pumpAndSettle();
      expect(find.text('Team'), findsOneWidget);
      expect(find.text('Admin User'), findsOneWidget);
    });
  });
}
