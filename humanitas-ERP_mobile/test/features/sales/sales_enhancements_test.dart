import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/sales/models/sales_enhancement_models.dart';
import 'package:humanitas_erp_mobile/features/sales/providers/sales_providers.dart';
import 'package:humanitas_erp_mobile/features/sales/repositories/sales_repository.dart';
import 'package:humanitas_erp_mobile/features/sales/screens/carriers_screen.dart';
import 'package:humanitas_erp_mobile/features/sales/screens/tax_rules_screen.dart';
import 'package:humanitas_erp_mobile/features/sales/screens/phone_orders_screen.dart';
import 'package:humanitas_erp_mobile/features/sales/screens/exchange_rates_screen.dart';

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

class _FakeSalesRepository extends Fake implements SalesRepository {
  @override
  Future<List<CarrierRow>> listCarriers() async => const [
        CarrierRow(id: 'c1', name: 'Addis Courier', code: 'AC', carrierType: 'local_courier', isDefault: true),
      ];

  @override
  Future<List<TaxRuleRow>> listTaxRules({String? search, String? taxType}) async => const [
        TaxRuleRow(id: 't1', name: 'GST 18%', code: 'GST18', taxType: 'gst', rate: 18),
      ];

  @override
  Future<List<PhoneOrderRow>> listPhoneOrders({String? state}) async => [
        PhoneOrderRow(id: 'po1', state: 'draft', notes: 'Customer wants 50 bags of teff', createdByName: 'Agent', createdAt: DateTime(2026, 12, 29)),
      ];

  @override
  Future<List<ExchangeRateRow>> listExchangeRates() async => const [
        ExchangeRateRow(id: 'fx1', fromCurrency: 'USD', toCurrency: 'ETB', rate: 56.50, rateDate: '2026-12-29'),
      ];
}

void main() {
  group('CarriersScreen', () {
    testWidgets('denies access without view_sales_carriers', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          key: const ValueKey('carriers-denied'),
          overrides: [authProvider.overrideWith((_) => _TestAuthNotifier(const []))],
          child: const MaterialApp(home: CarriersScreen()),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Access denied'), findsOneWidget);
    });

    testWidgets('renders carrier list when permitted', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          key: const ValueKey('carriers-ok'),
          overrides: [
            authProvider.overrideWith((_) => _TestAuthNotifier(const ['view_sales_carriers'])),
            salesRepositoryProvider.overrideWithValue(_FakeSalesRepository()),
          ],
          child: const MaterialApp(home: CarriersScreen()),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Addis Courier'), findsOneWidget);
      expect(find.text('AC · local_courier'), findsOneWidget);
    });

    testWidgets('FAB hidden without create_sales_carriers', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          key: const ValueKey('carriers-no-create'),
          overrides: [
            authProvider.overrideWith((_) => _TestAuthNotifier(const ['view_sales_carriers'])),
            salesRepositoryProvider.overrideWithValue(_FakeSalesRepository()),
          ],
          child: const MaterialApp(home: CarriersScreen()),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(FloatingActionButton), findsNothing);
    });
  });

  group('TaxRulesScreen', () {
    testWidgets('denies access without view_tax_rules', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          key: const ValueKey('tax-denied'),
          overrides: [authProvider.overrideWith((_) => _TestAuthNotifier(const []))],
          child: const MaterialApp(home: TaxRulesScreen()),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Access denied'), findsOneWidget);
    });

    testWidgets('renders tax rule list when permitted', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          key: const ValueKey('tax-ok'),
          overrides: [
            authProvider.overrideWith((_) => _TestAuthNotifier(const ['view_tax_rules'])),
            salesRepositoryProvider.overrideWithValue(_FakeSalesRepository()),
          ],
          child: const MaterialApp(home: TaxRulesScreen()),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('GST 18%'), findsOneWidget);
    });
  });

  group('PhoneOrdersScreen', () {
    testWidgets('denies access without view_phone_orders', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          key: const ValueKey('phone-denied'),
          overrides: [authProvider.overrideWith((_) => _TestAuthNotifier(const []))],
          child: const MaterialApp(home: PhoneOrdersScreen()),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Access denied'), findsOneWidget);
    });

    testWidgets('renders phone order list when permitted', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          key: const ValueKey('phone-ok'),
          overrides: [
            authProvider.overrideWith((_) => _TestAuthNotifier(const ['view_phone_orders'])),
            salesRepositoryProvider.overrideWithValue(_FakeSalesRepository()),
          ],
          child: const MaterialApp(home: PhoneOrdersScreen()),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Agent'), findsOneWidget);
      expect(find.textContaining('Customer wants 50 bags'), findsOneWidget);
    });
  });

  group('ExchangeRatesScreen', () {
    testWidgets('denies access without view_exchange_rates', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          key: const ValueKey('fx-denied'),
          overrides: [authProvider.overrideWith((_) => _TestAuthNotifier(const []))],
          child: const MaterialApp(home: ExchangeRatesScreen()),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('Access denied'), findsOneWidget);
    });

    testWidgets('renders exchange rate list when permitted', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          key: const ValueKey('fx-ok'),
          overrides: [
            authProvider.overrideWith((_) => _TestAuthNotifier(const ['view_exchange_rates'])),
            salesRepositoryProvider.overrideWithValue(_FakeSalesRepository()),
          ],
          child: const MaterialApp(home: ExchangeRatesScreen()),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('USD → ETB'), findsOneWidget);
    });

    testWidgets('FAB hidden without create_exchange_rates', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          key: const ValueKey('fx-no-create'),
          overrides: [
            authProvider.overrideWith((_) => _TestAuthNotifier(const ['view_exchange_rates'])),
            salesRepositoryProvider.overrideWithValue(_FakeSalesRepository()),
          ],
          child: const MaterialApp(home: ExchangeRatesScreen()),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(FloatingActionButton), findsNothing);
    });
  });

  group('Enhancement models', () {
    test('CarrierRow parses JSON', () {
      final c = CarrierRow.fromJson({'id': 'c1', 'name': 'DHL', 'code': 'DHL', 'carrier_type': 'manual', 'is_default': true, 'active': true});
      expect(c.name, 'DHL');
      expect(c.isDefault, true);
    });

    test('TaxRuleRow parses JSON', () {
      final r = TaxRuleRow.fromJson({'id': 't1', 'name': 'GST 18%', 'code': 'GST18', 'tax_type': 'gst', 'rate': 18, 'is_compound': false, 'is_group': false, 'sequence': 10});
      expect(r.name, 'GST 18%');
      expect(r.rate, 18);
    });

    test('PhoneOrderRow parses JSON', () {
      final p = PhoneOrderRow.fromJson({'id': 'po1', 'state': 'draft', 'notes': 'test', 'ai_draft': false, 'created_at': '2026-12-29T00:00:00Z'});
      expect(p.state, 'draft');
      expect(p.createdAt, isNotNull);
    });

    test('ExchangeRateRow parses JSON', () {
      final fx = ExchangeRateRow.fromJson({'id': 'fx1', 'from_currency': 'USD', 'to_currency': 'ETB', 'rate': 56.5, 'rate_date': '2026-12-29'});
      expect(fx.fromCurrency, 'USD');
      expect(fx.rate, 56.5);
    });

    test('PortalToken parses JSON', () {
      final pt = PortalToken.fromJson({'id': 'pt1', 'token': 'abc123', 'expires_at': '2027-01-05', 'created_at': '2026-12-29'});
      expect(pt.token, 'abc123');
      expect(pt.expiresAt, '2027-01-05');
    });
  });
}
