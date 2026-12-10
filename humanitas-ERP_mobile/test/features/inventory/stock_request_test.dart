import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/stock_request_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/stock_request_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/stock_requests_screen.dart';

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
  test('reads a request with its lines, stock at both warehouses and where the goods are', () {
    final d = StockRequestDetail.fromJson({
      'id': 'r1', 'name': 'WH/REQ/00001', 'state': 'approved', 'requesting_warehouse_name': 'Shop', 'supplying_warehouse_name': 'Main',
      'supplying_warehouse_id': 'w1', 'needed_by': '2026-12-20T00:00:00.000Z', 'fulfilment': 'in_transit', 'transfer_name': 'WH/INT/00009',
      'lines': [
        {'product_id': 'p1', 'product_name': 'Teff', 'uom_name': 'kg', 'quantity': '10', 'approved_quantity': 6, 'on_hand_requesting': 2, 'on_hand_supplying': 4},
      ],
    });
    expect(d.row.route, 'Shop ← Main');
    expect(d.row.neededBy, '2026-12-20');
    expect(d.row.stateLabel, 'Approved');
    expect(d.row.fulfilmentLabel, 'On the road');
    expect(d.row.lineCount, 1);
    expect(d.lines.single.quantityText, '10 kg');
    expect(d.lines.single.shortAtSupplier, 6);
    expect(d.transferName, 'WH/INT/00009');
  });

  testWidgets('a submitted request offers Approve and Reject to an approver', (tester) async {
    const detail = StockRequestDetail(
      row: StockRequestRow(id: 'r1', name: 'WH/REQ/00001', state: 'submitted', requestingWarehouse: 'Shop', supplyingWarehouse: 'Main', supplyingWarehouseId: 'w1'),
      lines: [StockRequestLine(productId: 'p1', productName: 'Teff', quantity: 10, onHandRequesting: 2, onHandSupplying: 4)],
    );
    await tester.pumpWidget(_app(const ['view_stock_requests', 'approve_stock_requests'], const StockRequestDetailScreen(id: 'r1'), [
      stockRequestDetailProvider('r1').overrideWith((ref) async => detail),
    ]));
    await tester.pumpAndSettle();
    expect(find.text('Teff'), findsOneWidget);
    expect(find.text('short 6'), findsOneWidget);
    expect(find.text('Approve'), findsOneWidget);
    expect(find.text('Reject'), findsOneWidget);
    expect(find.text('Submit'), findsNothing);
  });

  testWidgets('lists open requests', (tester) async {
    await tester.pumpWidget(_app(const ['view_stock_requests'], const StockRequestsScreen(), [
      stockRequestListProvider('open').overrideWith((ref) async => const [
            StockRequestRow(id: 'r1', name: 'WH/REQ/00001', state: 'submitted', requestingWarehouse: 'Shop', lineCount: 2),
          ]),
    ]));
    await tester.pumpAndSettle();
    expect(find.text('WH/REQ/00001'), findsOneWidget);
    expect(find.text('Waiting for approval'), findsOneWidget);
  });

  testWidgets('says access denied without view_stock_requests', (tester) async {
    await tester.pumpWidget(_app(const ['view_stock'], const StockRequestsScreen(), const []));
    await tester.pumpAndSettle();
    expect(find.text('Access denied'), findsOneWidget);
  });
}
