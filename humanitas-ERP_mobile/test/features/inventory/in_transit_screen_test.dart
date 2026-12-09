import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/transit_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/transit_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/in_transit_screen.dart';

class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _TestAuthNotifier extends AuthNotifier {
  _TestAuthNotifier(AuthState initial) : super(_FakeAuthRepository()) {
    state = initial;
  }

  @override
  Future<void> checkAuthStatus() async {}
}

Widget _app(List<String> permissions, TransitList list) => ProviderScope(
      overrides: [
        authProvider.overrideWith((_) => _TestAuthNotifier(AuthState(
              status: AuthStatus.authenticated,
              enabledFeatures: const ['inventory'],
              permissions: permissions,
            ))),
        transitListProvider.overrideWith((ref) async => list),
      ],
      child: const MaterialApp(home: InTransitScreen()),
    );

void main() {
  const list = TransitList(
    alertDays: 7,
    shipments: [
      TransitShipment(id: 'a', name: 'WH/INT/00002', origin: 'WH/INT/00001', fromWarehouse: 'Addis', toWarehouse: 'Dire Dawa', days: 9, overdue: true, lines: 1, quantity: 4),
    ],
    stock: [
      TransitStock(productId: 'p1', productName: 'Teff', warehouse: 'Addis', locationCode: 'ADD/TRANSIT', quantity: 6, unclaimed: 2),
    ],
    overdue: 1,
    quantity: 6,
    unclaimed: 2,
  );

  testWidgets('shows shipments on the road, late ones flagged, and what Transit holds', (tester) async {
    await tester.pumpWidget(_app(const ['view_transfers'], list));
    await tester.pumpAndSettle();
    expect(find.text('WH/INT/00002'), findsOneWidget);
    expect(find.textContaining('Addis → Dire Dawa'), findsOneWidget);
    expect(find.text('Late'), findsOneWidget);
    expect(find.text('Teff'), findsOneWidget);
    expect(find.text('2 not expected'), findsOneWidget);
    expect(find.byTooltip('Refresh'), findsOneWidget);
  });

  testWidgets('says access denied without view_transfers', (tester) async {
    await tester.pumpWidget(_app(const ['view_stock'], list));
    await tester.pumpAndSettle();
    expect(find.text('Access denied'), findsOneWidget);
  });
}
