import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/models/user_model.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/core/theme/app_theme.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/purchasing/providers/purchasing_providers.dart';
import 'package:humanitas_erp_mobile/features/purchasing/screens/vendor_prices_screen.dart';

class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _StubAuthNotifier extends AuthNotifier {
  _StubAuthNotifier(AuthState initial) : super(_FakeAuthRepository()) {
    state = initial;
  }
}

AuthState _auth(List<String> permissions) => AuthState(
      status: AuthStatus.authenticated,
      user: UserModel(
        id: 'u1',
        email: 'user@example.com',
        fullName: 'Test User',
        role: 'employee',
      ),
      permissions: permissions,
      enabledFeatures: const ['purchasing'],
    );

void main() {
  testWidgets('VendorPricesScreen renders list and opens detail sheet', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((_) => _StubAuthNotifier(_auth(const ['view_vendor_prices']))),
          vendorPricesProvider.overrideWith(
            (_, _) async => const [
              {
                'id': 'vp1',
                'product_name': 'Steel Rod 12mm',
                'vendor_name': 'Addis Metals PLC',
                'price': 420,
                'currency': 'ETB',
                'min_quantity': 10,
                'delay_days': 3,
                'vendor_product_code': 'AM-12MM',
              },
            ],
          ),
        ],
        child: MaterialApp(theme: AppTheme.lightTheme, home: const VendorPricesScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Vendor Prices'), findsOneWidget);
    expect(find.text('Steel Rod 12mm'), findsOneWidget);
    expect(find.text('420 ETB'), findsOneWidget);

    await tester.tap(find.text('Steel Rod 12mm'));
    await tester.pumpAndSettle();

    expect(find.text('Vendor Code'), findsOneWidget);
    expect(find.text('AM-12MM'), findsOneWidget);
  });

  testWidgets('VendorPricesScreen denies access without view_vendor_prices', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((_) => _StubAuthNotifier(_auth(const []))),
        ],
        child: MaterialApp(theme: AppTheme.lightTheme, home: const VendorPricesScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Access denied'), findsOneWidget);
  });
}
