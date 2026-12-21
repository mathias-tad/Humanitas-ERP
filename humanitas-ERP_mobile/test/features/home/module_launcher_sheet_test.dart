import 'dart:io' show Platform;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/models/user_model.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/core/theme/app_theme.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/home/widgets/module_launcher_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _StubAuthNotifier extends AuthNotifier {
  _StubAuthNotifier(AuthState initial) : super(_FakeAuthRepository()) {
    state = initial;
  }
}

AuthState _buildAuth({
  String role = 'employee',
  List<String> permissions = const [],
  List<String> enabledFeatures = const ['*'],
}) {
  return AuthState(
    status: AuthStatus.authenticated,
    user: UserModel(
      id: 'u1',
      email: 'user@example.com',
      fullName: 'Test User',
      role: role,
    ),
    permissions: permissions,
    enabledFeatures: enabledFeatures,
  );
}

Widget _wrapLauncher({
  required AuthState auth,
  Brightness brightness = Brightness.light,
  String? activeModuleKey,
}) {
  return ProviderScope(
    overrides: [
      authProvider.overrideWith((_) => _StubAuthNotifier(auth)),
    ],
    child: MaterialApp(
      debugShowCheckedModeBanner: false,
      theme: brightness == Brightness.light ? AppTheme.lightTheme : AppTheme.darkTheme,
      home: Scaffold(
        body: ModuleLauncherSheet(activeModuleKey: activeModuleKey),
      ),
    ),
  );
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  testWidgets('filters modules by area chip', (tester) async {
    await tester.pumpWidget(_wrapLauncher(
      auth: _buildAuth(
        role: 'employee',
        permissions: const [
          'view_sales_orders',
          'view_invoices',
          'view_accounting',
        ],
        enabledFeatures: const ['hrms', 'sales', 'accounting'],
      ),
    ));
    await tester.pumpAndSettle();

    expect(find.text('HR & Payroll'), findsOneWidget);
    expect(find.text('Sales'), findsOneWidget);
    expect(find.text('Accounting'), findsOneWidget);

    await tester.tap(find.textContaining('Finance (1)'));
    await tester.pumpAndSettle();

    expect(find.text('Accounting'), findsOneWidget);
    expect(find.text('HR & Payroll'), findsNothing);
    expect(find.text('Sales'), findsNothing);
  });

  testWidgets('search finds screens by keyword (payslip, trial balance)', (tester) async {
    await tester.pumpWidget(_wrapLauncher(
      auth: _buildAuth(
        role: 'employee',
        permissions: const ['view_accounting'],
        enabledFeatures: const ['hrms', 'accounting'],
      ),
    ));
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextField), 'trial balance');
    await tester.pumpAndSettle();

    expect(find.text('Accounting'), findsOneWidget);
    expect(find.text('Entries & Reports'), findsOneWidget);
    expect(find.text('HR & Payroll'), findsNothing);

    await tester.enterText(find.byType(TextField), 'payslip');
    await tester.pumpAndSettle();

    expect(find.text('HR & Payroll'), findsOneWidget);
    expect(find.text('Payslips'), findsOneWidget);
    expect(find.text('Accounting'), findsNothing);
  });

  testWidgets('hides unsubscribed modules and quick links without permission', (tester) async {
    await tester.pumpWidget(_wrapLauncher(
      auth: _buildAuth(
        role: 'employee',
        permissions: const ['view_sales_orders'], // no view_users, no view_invoices, no view_subscriptions
        enabledFeatures: const ['hrms', 'sales'], // no accounting, no fleet
      ),
    ));
    await tester.pumpAndSettle();

    // Unsubscribed modules hidden
    expect(find.text('Accounting'), findsNothing);
    expect(find.text('Fleet'), findsNothing);

    // Subscribed modules shown
    expect(find.text('HR & Payroll'), findsOneWidget);
    expect(find.text('Sales'), findsOneWidget);

    // Quick links without permission are hidden
    expect(find.text('Employees'), findsNothing); // requires view_users
    expect(find.text('Invoices'), findsNothing); // requires view_invoices
    expect(find.text('Subscriptions'), findsNothing); // requires view_subscriptions

    // Quick links with permission / no permission required are shown
    expect(find.text('Attendance'), findsOneWidget);
    expect(find.text('Sales Orders'), findsOneWidget);
  });

  testWidgets('renders module launcher goldens in light and dark mode', (tester) async {
    // The golden images were drawn on Windows, where run.bat compares them every round. Linux
    // (CI) renders text and anti-aliasing a little differently, so the pixels are compared on
    // Windows only; on every platform the launcher must still render both themes without errors.
    final comparePixels = Platform.isWindows;
    final auth = _buildAuth(
      role: 'admin',
      enabledFeatures: const ['hrms', 'pms', 'sales', 'purchasing', 'inventory', 'accounting', 'crm', 'pos', 'fleet', 'ai', 'system'],
    );

    tester.view.physicalSize = const Size(420, 840);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(_wrapLauncher(
      auth: auth,
      brightness: Brightness.light,
      activeModuleKey: 'sales',
    ));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.byType(ModuleLauncherSheet), findsOneWidget);
    if (comparePixels) {
      await expectLater(
        find.byType(MaterialApp),
        matchesGoldenFile('goldens/module_launcher_light.png'),
      );
    }

    await tester.pumpWidget(_wrapLauncher(
      auth: auth,
      brightness: Brightness.dark,
      activeModuleKey: 'sales',
    ));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.byType(ModuleLauncherSheet), findsOneWidget);
    if (comparePixels) {
      await expectLater(
        find.byType(MaterialApp),
        matchesGoldenFile('goldens/module_launcher_dark.png'),
      );
    }
  });
}
