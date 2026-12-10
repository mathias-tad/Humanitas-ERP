import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/sales/models/sales_commission_models.dart';
import 'package:humanitas_erp_mobile/features/sales/providers/sales_providers.dart';
import 'package:humanitas_erp_mobile/features/sales/screens/my_commissions_screen.dart';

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
  test('CommissionLeaderboardResponse parses JSON cleanly', () {
    final parsed = CommissionLeaderboardResponse.fromJson({
      'period_key': '2026-12',
      'period_type': 'monthly',
      'sees_all': true,
      'entries': [
        {
          'user_id': 'u1',
          'user_name': 'Meron',
          'revenue': 120000,
          'margin': 30000,
          'quota_amount': 100000,
          'quota_attainment_percent': 120,
          'commission_earned': 2600,
          'payout_status': 'to_pay',
          'rank': 1,
        },
      ],
    });
    expect(parsed.periodKey, '2026-12');
    expect(parsed.entries.single.rank, 1);
    expect(parsed.entries.single.quotaAttainmentPercent, 120);
  });

  testWidgets('MyCommissionsScreen enforces view_commissions and shows summary & leaderboard', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        key: const ValueKey('denied'),
        overrides: [authProvider.overrideWith((_) => _TestAuthNotifier(const []))],
        child: const MaterialApp(home: MyCommissionsScreen()),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Access denied'), findsOneWidget);

    await tester.pumpWidget(
      ProviderScope(
        key: const ValueKey('allowed'),
        overrides: [
          authProvider.overrideWith((_) => _TestAuthNotifier(const ['view_commissions'])),
          salesCommissionLeaderboardProvider((periodKey: null, periodType: 'monthly')).overrideWith(
            (_) async => const CommissionLeaderboardResponse(
              periodKey: '2026-12',
              periodType: 'monthly',
              seesAll: true,
              entries: [
                CommissionLeaderboardEntry(
                  userId: 'u1',
                  userName: 'Meron',
                  revenue: 120000,
                  margin: 30000,
                  quotaAmount: 100000,
                  quotaAttainmentPercent: 120,
                  commissionEarned: 2600,
                  payoutStatus: 'to_pay',
                  rank: 1,
                ),
              ],
            ),
          ),
        ],
        child: const MaterialApp(home: MyCommissionsScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('2600.00'), findsOneWidget);
    expect(find.text('120.0%'), findsOneWidget);

    await tester.tap(find.text('Leaderboard'));
    await tester.pumpAndSettle();
    expect(find.text('Meron'), findsOneWidget);
    expect(find.text('#1'), findsOneWidget);
  });
}
