import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/batch_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/batch_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/batches_screen.dart';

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

Widget _app(List<String> permissions, Widget home, List<Override> overrides) => ProviderScope(
      overrides: [
        authProvider.overrideWith((_) => _TestAuthNotifier(AuthState(
              status: AuthStatus.authenticated,
              enabledFeatures: const ['inventory'],
              permissions: permissions,
            ))),
        ...overrides,
      ],
      child: MaterialApp(home: home),
    );

void main() {
  const batch = BatchRow(id: 'b1', name: 'BATCH/00001', state: 'draft', warehouseName: 'Main', transferType: 'delivery', transferCount: 2);

  testWidgets('lists open batches with their operation and progress', (tester) async {
    await tester.pumpWidget(_app(const ['view_batch_transfers'], const BatchesScreen(), [
      batchListProvider('open').overrideWith((ref) async => [batch]),
    ]));
    await tester.pumpAndSettle();
    expect(find.text('BATCH/00001'), findsOneWidget);
    expect(find.textContaining('Delivery · Main'), findsOneWidget);
    expect(find.textContaining('0 / 2 done'), findsOneWidget);
  });

  testWidgets('shows the pick list and Mark done only with the permission', (tester) async {
    const detail = BatchDetail(
      row: batch,
      pickList: [BatchPickRow(locationCode: 'WH/A-01', productName: 'Teff', quantity: 7, transfers: ['WH/OUT/1'])],
      transfers: [BatchTransfer(id: 't1', name: 'WH/OUT/1', lines: 1)],
    );
    await tester.pumpWidget(_app(const ['view_batch_transfers', 'validate_batch_transfers'], const BatchDetailScreen(id: 'b1'), [
      batchDetailProvider('b1').overrideWith((ref) async => detail),
    ]));
    await tester.pumpAndSettle();
    expect(find.text('Teff'), findsOneWidget);
    expect(find.text('WH/A-01'), findsOneWidget);
    expect(find.text('Mark done'), findsOneWidget);
    expect(find.text('Start'), findsNothing);
  });

  testWidgets('says access denied without view_batch_transfers', (tester) async {
    await tester.pumpWidget(_app(const ['view_stock'], const BatchesScreen(), const []));
    await tester.pumpAndSettle();
    expect(find.text('Access denied'), findsOneWidget);
  });
}
