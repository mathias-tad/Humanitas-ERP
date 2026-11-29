import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/operation_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/operations_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/operations_screen.dart';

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
      permissions: const ['view_transfers', 'validate_transfers', 'edit_transfers'],
    );

Widget _buildApp({required List<Override> overrides}) {
  return ProviderScope(
    overrides: [
      authProvider.overrideWith((_) => _TestAuthNotifier(_inventoryAuth())),
      ...overrides,
    ],
    child: const MaterialApp(home: OperationsScreen()),
  );
}

void main() {
  const samplePage = OperationsPage(
    rows: [
      OperationRow(
        id: 'op-1',
        name: 'WH/PICK/001',
        transferType: 'internal',
        state: 'ready',
        step: 'pick',
        warehouseName: 'Main Warehouse',
        moveCount: 2,
        quantity: 6,
      ),
      OperationRow(
        id: 'op-2',
        name: 'WH/IN/002',
        transferType: 'receipt',
        state: 'ready',
        step: 'receive',
        moveCount: 1,
        quantity: 4,
        late: true,
      ),
    ],
    counts: {'pick': 1, 'receive': 1},
  );

  const sampleDetail = OperationDetail(
    id: 'op-1',
    name: 'WH/PICK/001',
    transferType: 'internal',
    state: 'ready',
    step: 'pick',
    lines: [
      OperationLine(
        id: 'line-1',
        productName: 'Steel Rod',
        fromCode: 'WH/A1',
        toCode: 'WH/PACK',
        quantity: 6,
      ),
    ],
  );

  testWidgets('OperationsScreen renders operations list items', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      operationsProvider.overrideWith((ref, step) async => samplePage),
    ]));
    await tester.pumpAndSettle();

    expect(find.text('Pick · WH/PICK/001'), findsOneWidget);
    expect(find.text('Receive · WH/IN/002'), findsOneWidget);
    expect(find.text('All'), findsOneWidget);
    expect(find.text('Pick (1)'), findsOneWidget);
  });

  testWidgets('OperationsScreen renders empty state when nothing is to do', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      operationsProvider.overrideWith((ref, step) async => const OperationsPage()),
    ]));
    await tester.pumpAndSettle();

    expect(find.text('Nothing to do right now.'), findsOneWidget);
  });

  testWidgets('OperationsScreen renders error state on failure', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      operationsProvider.overrideWith((ref, step) async => throw Exception('Server unavailable')),
    ]));
    await tester.pumpAndSettle();

    expect(find.textContaining('Server unavailable'), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);
  });

  testWidgets('Tapping an operation opens OperationDetailScreen', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      operationsProvider.overrideWith((ref, step) async => samplePage),
      operationDetailProvider.overrideWith((ref, id) async => sampleDetail),
    ]));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Pick · WH/PICK/001'));
    await tester.pumpAndSettle();

    expect(find.byType(OperationDetailScreen), findsOneWidget);
    expect(find.text('Steel Rod'), findsOneWidget);
    expect(find.text('Mark done'), findsOneWidget);
  });

  testWidgets('Every IconButton on OperationsScreen has a tooltip', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      operationsProvider.overrideWith((ref, step) async => samplePage),
    ]));
    await tester.pumpAndSettle();

    for (final btn in tester.widgetList<IconButton>(find.byType(IconButton))) {
      expect(btn.tooltip, isNotNull);
      expect(btn.tooltip!.trim(), isNotEmpty);
    }
  });
}
