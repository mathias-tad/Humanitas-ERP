import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/models/user_model.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/stocktake_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/stocktake_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/count_screen.dart';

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

Widget _app(String userId, List<String> permissions, Stocktake count) => ProviderScope(
      overrides: [
        authProvider.overrideWith((_) => _TestAuthNotifier(AuthState(
              status: AuthStatus.authenticated,
              user: UserModel(id: userId, email: '$userId@example.test', role: 'staff'),
              enabledFeatures: const ['inventory'],
              permissions: permissions,
            ))),
        stocktakeProvider(count.id).overrideWith((ref) async => count),
        countLinesProvider(CountLinesQuery(count.id)).overrideWith((ref) async => const CountLinePage(items: [
              CountLine(id: 'x1', productId: 'p1', productName: 'Teff', locationId: 'l1', expected: 10, counted: 4, variance: -6, recountRequested: true),
            ], total: 1)),
      ],
      child: MaterialApp(home: CountScreen(countId: count.id)),
    );

void main() {
  test('reads the approval fields and who may give the second approval', () {
    final c = Stocktake.fromJson({
      'id': 'k1', 'name': 'WH/CNT/00001', 'state': 'approval', 'needs_second_approval': true,
      'first_approved_by': 'u1', 'first_approved_by_name': 'Abebe', 'totals': {'lines': 2, 'counted': 2},
    });
    expect(c.stateLabel, 'Waiting for second approval');
    expect(c.firstApprovedByName, 'Abebe');
    expect(c.approvalIsFirstOfTwo, isFalse);
    bool has(String p) => p == 'approve_large_stocktakes';
    expect(c.canApproveFinal('u2', has), isTrue);
    expect(c.canApproveFinal('u1', has), isFalse);
    expect(c.canApproveFinal('u2', (_) => false), isFalse);
    final review = Stocktake.fromJson({'id': 'k2', 'name': 'N', 'state': 'review', 'needs_second_approval': true});
    expect(review.approvalIsFirstOfTwo, isTrue);
    expect(review.canApproveFinal('u2', has), isFalse);
    final back = Stocktake.fromJson({'id': 'k3', 'name': 'N', 'state': 'counting', 'rejection_reason': 'Aisle 3 short', 'rejected_by_name': 'Sara'});
    expect(back.rejectionReason, 'Aisle 3 short');
    final line = CountLine.fromJson({'id': 'x1', 'product_id': 'p1', 'product_name': 'Teff', 'location_id': 'l1', 'recount_requested': true});
    expect(line.recountRequested, isTrue);
  });

  testWidgets('a reviewer sees Send back and Approve (1 of 2) when a second approval is needed', (tester) async {
    const count = Stocktake(id: 'k1', name: 'WH/CNT/00001', state: 'review', needsSecondApproval: true, lines: 1, counted: 1);
    await tester.pumpWidget(_app('u1', const ['view_stocktakes', 'count_stocktakes', 'approve_stocktakes'], count));
    await tester.pumpAndSettle();
    expect(find.text('Send back'), findsOneWidget);
    expect(find.text('Approve (1 of 2)'), findsOneWidget);
    expect(find.text('Second approval'), findsNothing);
    expect(find.textContaining('count again'), findsOneWidget);
  });

  testWidgets('the first approver cannot give the second approval; someone else can', (tester) async {
    const count = Stocktake(id: 'k1', name: 'WH/CNT/00001', state: 'approval', needsSecondApproval: true, firstApprovedBy: 'u1', firstApprovedByName: 'Abebe');
    const perms = ['view_stocktakes', 'approve_stocktakes', 'approve_large_stocktakes'];
    await tester.pumpWidget(_app('u1', perms, count));
    await tester.pumpAndSettle();
    expect(find.text('Second approval'), findsNothing);
    expect(find.textContaining('You cannot give the second approval'), findsOneWidget);
    expect(find.text('Send back'), findsOneWidget);
  });

  testWidgets('a second approver sees Second approval', (tester) async {
    const count = Stocktake(id: 'k1', name: 'WH/CNT/00001', state: 'approval', needsSecondApproval: true, firstApprovedBy: 'u1', firstApprovedByName: 'Abebe');
    await tester.pumpWidget(_app('u2', const ['view_stocktakes', 'approve_large_stocktakes'], count));
    await tester.pumpAndSettle();
    expect(find.text('Second approval'), findsOneWidget);
    expect(find.text('Send back'), findsNothing);
  });
}
