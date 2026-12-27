import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/models/user_model.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/core/theme/app_theme.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/models/invoicing_models.dart';
import 'package:humanitas_erp_mobile/features/invoicing/providers/invoicing_providers.dart';
import 'package:humanitas_erp_mobile/features/invoicing/repositories/invoicing_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/screens/customer_payments_screen.dart';

class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _StubAuthNotifier extends AuthNotifier {
  _StubAuthNotifier(AuthState initial) : super(_FakeAuthRepository()) {
    state = initial;
  }
}

class _FakeRepo implements InvoicingRepository {
  final CustomerPaymentPage page;
  final tabs = <String>[];
  final cancelled = <String>[];
  _FakeRepo(this.page);

  @override
  Future<CustomerPaymentPage> listPayments({String tab = 'posted', String search = '', int page = 1, int limit = 40}) async {
    tabs.add(tab);
    return this.page;
  }

  @override
  Future<void> cancelPayment(String paymentId, {String? reason}) async {
    cancelled.add('$paymentId:$reason');
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

AuthState _auth(List<String> permissions) => AuthState(
      status: AuthStatus.authenticated,
      user: UserModel(id: 'u1', email: 'user@example.com', fullName: 'Test User', role: 'employee'),
      permissions: permissions,
      enabledFeatures: const ['invoicing'],
    );

Widget _wrap(_FakeRepo repo, List<String> permissions) => ProviderScope(
      overrides: [
        authProvider.overrideWith((_) => _StubAuthNotifier(_auth(permissions))),
        invoicingRepositoryProvider.overrideWithValue(repo),
      ],
      child: MaterialApp(theme: AppTheme.lightTheme, home: const CustomerPaymentsScreen()),
    );

const _page = CustomerPaymentPage(
  items: [
    CustomerPayment(id: 'p1', name: 'PAY/2026/00008', paymentDate: '2026-12-27', amount: 1300, paymentMode: 'Telebirr',
        transactionNumber: 'TB-77812', invoiceId: 'i2', invoiceName: 'INV/2026/00002', customerName: 'Abebe Trading', coverage: 'FULL'),
    CustomerPayment(id: 'p2', name: 'PAY/2026/00007', paymentDate: '2026-12-26', amount: 1000, paymentMode: 'CASH',
        invoiceId: 'i2', invoiceName: 'INV/2026/00002', customerName: 'Abebe Trading', rrn: 'RRN1', eimsStatus: 'registered'),
  ],
  total: 2,
  received: 2300,
  posted: 2,
);

void main() {
  testWidgets('lists the payments received with what was received', (tester) async {
    final repo = _FakeRepo(_page);
    await tester.pumpWidget(_wrap(repo, const ['view_invoices']));
    await tester.pumpAndSettle();
    expect(repo.tabs, everyElement('posted'));
    expect(find.text('PAY/2026/00008'), findsOneWidget);
    expect(find.textContaining('Abebe Trading · INV/2026/00002'), findsNWidgets(2));
    expect(find.textContaining('TB-77812'), findsOneWidget);
    expect(find.text('Received: 2300.00 ETB'), findsOneWidget);
    // Without the E-invoicing module there is no MoR tab.
    expect(find.textContaining('Not sent to MoR'), findsNothing);
  });

  testWidgets('cancels a payment not sent to MoR; a registered receipt cannot be cancelled', (tester) async {
    final repo = _FakeRepo(_page);
    await tester.pumpWidget(_wrap(repo, const ['view_invoices', 'cancel_invoice_payments']));
    await tester.pumpAndSettle();

    await tester.tap(find.text('PAY/2026/00007'));
    await tester.pumpAndSettle();
    expect(find.text('Print the receipt'), findsOneWidget);
    expect(find.text('Cancel the payment'), findsNothing);
    await tester.tapAt(const Offset(10, 10));
    await tester.pumpAndSettle();

    await tester.tap(find.text('PAY/2026/00008'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cancel the payment'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).last, 'Bounced');
    await tester.tap(find.widgetWithText(FilledButton, 'Cancel the payment'));
    await tester.pumpAndSettle();
    expect(repo.cancelled, ['p1:Bounced']);
  });

  testWidgets('denies access without permission', (tester) async {
    await tester.pumpWidget(_wrap(_FakeRepo(_page), const []));
    await tester.pumpAndSettle();
    expect(find.text('Access denied'), findsOneWidget);
  });
}
