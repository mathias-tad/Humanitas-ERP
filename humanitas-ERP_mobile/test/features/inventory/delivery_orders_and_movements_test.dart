import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/models/user_model.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/core/theme/app_theme.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/inventory_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/operations_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/delivery_orders_screen.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/stock_movements_screen.dart';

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
      enabledFeatures: const ['inventory'],
    );

void main() {
  testWidgets('DeliveryOrdersScreen renders rows', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((_) => _StubAuthNotifier(_auth(const ['view_transfers']))),
          deliveryOrdersProvider.overrideWith(
            (_, _) async => const [
              {
                'id': 'del1',
                'name': 'WH/OUT/0001',
                'state': 'ready',
                'partner_name': 'Selam Retail',
                'origin': 'SO0012',
              },
            ],
          ),
        ],
        child: MaterialApp(theme: AppTheme.lightTheme, home: const DeliveryOrdersScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Delivery Orders'), findsOneWidget);
    expect(find.text('WH/OUT/0001'), findsOneWidget);
    expect(find.textContaining('Selam Retail'), findsOneWidget);
  });

  testWidgets('DeliveryOrdersScreen denies access without view_transfers', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((_) => _StubAuthNotifier(_auth(const []))),
        ],
        child: MaterialApp(theme: AppTheme.lightTheme, home: const DeliveryOrdersScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Access denied'), findsOneWidget);
  });

  testWidgets('StockMovementsScreen renders rows and opens detail sheet', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((_) => _StubAuthNotifier(_auth(const ['view_stock']))),
          stockMovementsProvider.overrideWith(
            (_) async => const [
              {
                'id': 'mv1',
                'product_name': 'Arabica Beans 1kg',
                'reference': 'WH/IN/0005',
                'quantity': 24,
                'move_type': 'in',
                'from_location': 'Vendors',
                'to_location': 'WH/Stock',
                'done_at': '2026-12-20',
                'reason': 'Purchase receipt',
              },
            ],
          ),
        ],
        child: MaterialApp(theme: AppTheme.lightTheme, home: const StockMovementsScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Stock Movements'), findsOneWidget);
    expect(find.text('Arabica Beans 1kg'), findsOneWidget);

    await tester.tap(find.text('Arabica Beans 1kg'));
    await tester.pumpAndSettle();

    expect(find.text('Move Type'), findsOneWidget);
    expect(find.text('Purchase receipt'), findsOneWidget);
  });

  testWidgets('StockMovementsScreen denies access without view_stock', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((_) => _StubAuthNotifier(_auth(const []))),
        ],
        child: MaterialApp(theme: AppTheme.lightTheme, home: const StockMovementsScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Access denied'), findsOneWidget);
  });
}
