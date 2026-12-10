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

Widget _app(List<String> permissions) => ProviderScope(
      overrides: [
        authProvider.overrideWith((_) => _TestAuthNotifier(AuthState(
              status: AuthStatus.authenticated,
              enabledFeatures: const ['inventory'],
              permissions: permissions,
            ))),
        valuationReportProvider.overrideWith((ref, group) async => const ValuationReport()),
        costVarianceReportProvider.overrideWith((ref) async => CostVarianceReport.fromJson(const {
              'totals': {'purchase_price_variance': 150, 'unfavourable': 160, 'favourable': 10, 'revaluation': 40, 'receipts': 3},
              'products': [
                {'product_id': 'p1', 'product_name': 'Teff', 'quantity': 20, 'standard_cost': 50, 'average_paid': 58, 'variance': 160, 'gap_percent': 16, 'suggested_standard': 58},
              ],
              'vendors': [
                {'partner_name': 'Abay Mills', 'receipts': 2, 'variance': 160},
              ],
              'revaluations': [
                {'product_name': 'Oil', 'warehouse_name': 'Main', 'old_cost': 100, 'new_cost': 105, 'amount': 40, 'date': '2026-12-05'},
              ],
            })),
      ],
      child: const MaterialApp(home: InventoryReportsScreen()),
    );

void main() {
  test('reads the cost variance report and signs the amounts', () {
    final r = CostVarianceReport.fromJson(const {
      'totals': {'purchase_price_variance': -12.5, 'unfavourable': 0, 'favourable': 12.5, 'revaluation': 0, 'receipts': 1},
      'products': [
        {'product_id': 'p2', 'product_name': 'Oil', 'quantity': '5', 'standard_cost': '100', 'average_paid': '97.5', 'variance': '-12.5', 'gap_percent': -2.5, 'suggested_standard': null},
      ],
    });
    expect(r.purchasePriceVariance, -12.5);
    expect(r.products.single.averagePaid, 97.5);
    expect(r.products.single.suggestedStandard, isNull);
    expect(signedMoney(r.purchasePriceVariance), '−12.50');
    expect(signedMoney(40), '+40.00');
    expect(signedMoney(0), '0.00');
    expect(visibleReportTabs(true), contains('cost-variances'));
    expect(visibleReportTabs(false), isNot(contains('cost-variances')));
  });

  testWidgets('shows Cost variances to people who may see stock values', (tester) async {
    await tester.pumpWidget(_app(const ['view_inventory_reports', 'view_stock_valuation']));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Cost variances'));
    await tester.tap(find.text('Cost variances'));
    await tester.pumpAndSettle();
    expect(find.text('Teff'), findsOneWidget);
    expect(find.textContaining('suggest 58.00'), findsOneWidget);
    expect(find.text('Abay Mills'), findsOneWidget);
    expect(find.text('Oil'), findsOneWidget);
  });

  testWidgets('hides Cost variances without the stock value permission', (tester) async {
    await tester.pumpWidget(_app(const ['view_inventory_reports']));
    await tester.pumpAndSettle();
    expect(find.text('Cost variances'), findsNothing);
    expect(find.text('Valuation'), findsWidgets);
  });
}
