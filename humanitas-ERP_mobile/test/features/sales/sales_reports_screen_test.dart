import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/sales/models/sales_report_models.dart';
import 'package:humanitas_erp_mobile/features/sales/providers/sales_providers.dart';
import 'package:humanitas_erp_mobile/features/sales/screens/sales_reports_screen.dart';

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
  test('Sales report models parse JSON cleanly', () {
    final trends = SalesTrendsReport.fromJson({
      'granularity': 'month',
      'from': '2026-06-01',
      'to': '2026-12-01',
      'summary': {'current_revenue': 1200, 'previous_revenue': 1000, 'growth_percent': 20},
      'rows': [
        {'period': '2026-11', 'revenue': 1200, 'previous_revenue': 1000, 'growth_percent': 20, 'order_count': 2, 'invoice_count': 2},
      ],
    });
    expect(trends.currentRevenue, 1200);
    expect(trends.rows.single.period, '2026-11');

    final aged = AgedReceivablesReport.fromJson({
      'as_of': '2026-12-10',
      'totals': {'total': 350, 'd90_plus': 50},
      'rows': [
        {'customer_id': 'c1', 'customer_name': 'Abebe', 'current': 100, 'd1_30': 200, 'd31_60': 0, 'd61_90': 0, 'd90_plus': 50, 'total': 350, 'invoice_count': 2},
      ],
    });
    expect(aged.rows.single.d90Plus, 50);
  });

  testWidgets('SalesReportsScreen enforces view_sales_reports permission and shows all 4 tabs', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        key: const ValueKey('denied'),
        overrides: [authProvider.overrideWith((_) => _TestAuthNotifier(const []))],
        child: const MaterialApp(home: SalesReportsScreen()),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Access denied'), findsOneWidget);

    await tester.pumpWidget(
      ProviderScope(
        key: const ValueKey('authorized'),
        overrides: [
          authProvider.overrideWith((_) => _TestAuthNotifier(const ['view_sales_reports'])),
          salesTrendsProvider('month').overrideWith(
            (_) async => const SalesTrendsReport(
              granularity: 'month',
              from: '2026-06-01',
              to: '2026-12-01',
              currentRevenue: 1200,
              previousRevenue: 1000,
              growthPercent: 20,
              rows: [SalesTrendRow(period: '2026-11', revenue: 1200, previousRevenue: 1000, growthPercent: 20, orderCount: 2, invoiceCount: 2)],
            ),
          ),
          salesFunnelProvider.overrideWith(
            (_) async => const SalesFunnelReport(
              overallConversionPercent: 50,
              stages: [SalesFunnelStage(stage: 'created', label: 'Quotations Created', count: 4, value: 400, conversionPercent: 100, dropOffPercent: 0)],
            ),
          ),
          salesAgedReceivablesProvider.overrideWith(
            (_) async => const AgedReceivablesReport(
              asOf: '2026-12-10',
              total: 350,
              d90PlusTotal: 50,
              rows: [AgedCustomerRow(customerId: 'c1', customerName: 'Abebe', current: 100, d1_30: 200, d31_60: 0, d61_90: 0, d90Plus: 50, total: 350, invoiceCount: 2)],
            ),
          ),
          salesTopProvider.overrideWith(
            (_) async => const SalesTopReport(
              customers: [SalesTopCustomer(customerId: 'c1', customerName: 'Abebe', orderCount: 3, revenue: 1500)],
              products: [SalesTopProduct(productId: 'p1', productName: 'Teff 50kg', quantity: 10, revenue: 1500, margin: 500, marginPercent: 33.33)],
              regions: [SalesTopRegion(region: 'Addis Ababa', city: 'Bole', orderCount: 3, revenue: 1500)],
            ),
          ),
        ],
        child: const MaterialApp(home: SalesReportsScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byTooltip('Refresh'), findsOneWidget);
    expect(find.text('2026-11'), findsOneWidget);

    await tester.tap(find.text('Aged'));
    await tester.pumpAndSettle();
    expect(find.text('Abebe'), findsOneWidget);

    await tester.tap(find.text('Top'));
    await tester.pumpAndSettle();
    expect(find.text('Teff 50kg'), findsOneWidget);
    expect(find.text('Addis Ababa — Bole'), findsOneWidget);
  });
}
