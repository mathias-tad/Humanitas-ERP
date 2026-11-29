import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/report_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/report_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/inventory_reports_screen.dart';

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

AuthState _inventoryAuth() => AuthState(
      status: AuthStatus.authenticated,
      enabledFeatures: const ['inventory'],
      permissions: const ['view_inventory_reports', 'view_stock_valuation'],
    );

Widget _buildApp({required List<Override> overrides}) {
  return ProviderScope(
    overrides: [
      authProvider.overrideWith((_) => _TestAuthNotifier(_inventoryAuth())),
      ...overrides,
    ],
    child: const MaterialApp(home: InventoryReportsScreen()),
  );
}

void main() {
  const sampleValuation = ValuationReport(
    products: 2,
    quantity: 15,
    value: 2500,
    groups: [
      ValuationGroupRow(
        key: 'p-1',
        label: 'Copper Cable',
        quantity: 10,
        value: 2000,
        share: 80,
      ),
      ValuationGroupRow(
        key: 'p-2',
        label: 'Brass Fitting',
        quantity: 5,
        value: 500,
        share: 20,
      ),
    ],
  );

  testWidgets('InventoryReportsScreen renders valuation report items', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      valuationReportProvider.overrideWith((ref, group) async => sampleValuation),
    ]));
    await tester.pumpAndSettle();

    expect(find.text('Stock reports'), findsOneWidget);
    expect(find.text('Copper Cable'), findsOneWidget);
    expect(find.text('Brass Fitting'), findsOneWidget);
    expect(find.text('2500.00'), findsOneWidget);
  });

  testWidgets('InventoryReportsScreen renders empty state when report has no stock', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      valuationReportProvider.overrideWith((ref, group) async => const ValuationReport()),
    ]));
    await tester.pumpAndSettle();

    expect(find.text('No stock here.'), findsOneWidget);
  });

  testWidgets('InventoryReportsScreen renders error state on failure', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      valuationReportProvider.overrideWith((ref, group) async => throw Exception('Report error')),
    ]));
    await tester.pumpAndSettle();

    expect(find.textContaining('Report error'), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);
  });

  testWidgets('InventoryReportsScreen switches to Aging tab', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      valuationReportProvider.overrideWith((ref, group) async => sampleValuation),
      agingReportProvider.overrideWith((ref) async => const AgingReport(
            buckets: [AgeBucket(key: 'd30', label: '0-30 days', quantity: 10)],
            lines: [AgingLine(productName: 'Copper Cable', quantity: 10, averageAgeDays: 12)],
          )),
    ]));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Aging'));
    await tester.pumpAndSettle();

    expect(find.text('0-30 days'), findsOneWidget);
    expect(find.text('Copper Cable'), findsOneWidget);
  });

  testWidgets('Every IconButton on InventoryReportsScreen has a tooltip', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      valuationReportProvider.overrideWith((ref, group) async => sampleValuation),
    ]));
    await tester.pumpAndSettle();

    for (final btn in tester.widgetList<IconButton>(find.byType(IconButton))) {
      expect(btn.tooltip, isNotNull);
      expect(btn.tooltip!.trim(), isNotEmpty);
    }
  });
}
