import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/sales/models/sales_return_models.dart';
import 'package:humanitas_erp_mobile/features/sales/providers/sales_providers.dart';
import 'package:humanitas_erp_mobile/features/sales/screens/returns_screen.dart';

class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _TestAuthNotifier extends AuthNotifier {
  _TestAuthNotifier(List<String> permissions) : super(_FakeAuthRepository()) {
    state = AuthState(
      status: AuthStatus.authenticated,
      enabledFeatures: const ['sales'],
      permissions: permissions,
    );
  }

  @override
  Future<void> checkAuthStatus() async {}
}

void main() {
  test('SalesReturnRow parses JSON cleanly', () {
    final row = SalesReturnRow.fromJson({
      'id': 'r1',
      'name': 'RMA/2026/00001',
      'state': 'received',
      'customer_id': 'c1',
      'customer_name': 'Abebe',
      'reason': 'damaged',
      'total_qty': 2,
      'lines': [
        {
          'id': 'l1',
          'product_id': 'p1',
          'product_name': 'Teff 50kg',
          'quantity': 2,
          'received_qty': 2,
          'restock_qty': 0,
          'scrap_qty': 0,
          'replace_qty': 0,
          'unit_price': 100,
        },
      ],
    });
    expect(row.name, 'RMA/2026/00001');
    expect(row.lines.single.receivedQty, 2);
  });

  testWidgets('ReturnsScreen enforces view_returns permission and lists RMAs', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        key: const ValueKey('denied'),
        overrides: [authProvider.overrideWith((_) => _TestAuthNotifier(const []))],
        child: const MaterialApp(home: ReturnsScreen()),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Access denied'), findsOneWidget);

    await tester.pumpWidget(
      ProviderScope(
        key: const ValueKey('allowed'),
        overrides: [
          authProvider.overrideWith((_) => _TestAuthNotifier(const ['view_returns'])),
          salesReturnsProvider(null).overrideWith(
            (_) async => const [
              SalesReturnRow(
                id: 'r1',
                name: 'RMA/2026/00001',
                state: 'received',
                customerId: 'c1',
                customerName: 'Abebe',
                reason: 'damaged',
                refundAmount: 0,
                totalQty: 2,
              ),
            ],
          ),
        ],
        child: const MaterialApp(home: ReturnsScreen()),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('RMA/2026/00001'), findsOneWidget);
    expect(find.text('Refresh'), findsNothing);
    expect(find.byTooltip('Refresh'), findsOneWidget);
  });

  testWidgets('ReturnDetailScreen shows Record Inspection button for received RMA', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((_) => _TestAuthNotifier(const ['view_returns', 'inspect_returns'])),
          salesReturnDetailProvider('r1').overrideWith(
            (_) async => const SalesReturnRow(
              id: 'r1',
              name: 'RMA/2026/00001',
              state: 'received',
              customerId: 'c1',
              customerName: 'Abebe',
              reason: 'damaged',
              refundAmount: 0,
              totalQty: 2,
              lines: [
                SalesReturnLine(
                  id: 'l1',
                  productId: 'p1',
                  productName: 'Teff 50kg',
                  quantity: 2,
                  receivedQty: 2,
                  restockQty: 0,
                  scrapQty: 0,
                  replaceQty: 0,
                  unitPrice: 100,
                ),
              ],
            ),
          ),
        ],
        child: const MaterialApp(home: ReturnDetailScreen(id: 'r1')),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Record Inspection'), findsOneWidget);
    expect(find.text('Restock'), findsOneWidget);
    expect(find.text('Scrap'), findsOneWidget);
    expect(find.text('Replace'), findsOneWidget);
  });
}
