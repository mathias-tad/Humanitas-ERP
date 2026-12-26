import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qr_flutter/qr_flutter.dart';

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/models/invoicing_models.dart';
import 'package:humanitas_erp_mobile/features/invoicing/providers/invoicing_providers.dart';
import 'package:humanitas_erp_mobile/features/invoicing/repositories/invoicing_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/screens/invoices_screen.dart';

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

class _FakeInvoicingRepo implements InvoicingRepository {
  InvoiceDetail detail;
  int retryCalls = 0;
  int sendCalls = 0;
  int sendPaymentCalls = 0;

  _FakeInvoicingRepo(this.detail);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);

  @override
  Future<InvoiceDetail> get(String id) async => detail;

  @override
  Future<InvoiceDetail> retryEinvoice(String id) async {
    retryCalls++;
    return detail;
  }

  @override
  Future<InvoiceDetail> sendEinvoice(String id) async {
    sendCalls++;
    return detail;
  }

  @override
  Future<InvoiceDetail> sendPaymentEinvoice(String paymentId) async {
    sendPaymentCalls++;
    return detail;
  }
}

Widget _buildApp(_FakeInvoicingRepo repo) {
  final auth = AuthState(
    status: AuthStatus.authenticated,
    enabledFeatures: const ['invoicing'],
    permissions: const ['view_invoices', 'retry_einvoices', 'send_einvoices'],
  );
  return ProviderScope(
    overrides: [
      authProvider.overrideWith((_) => _TestAuthNotifier(auth)),
      invoicingRepositoryProvider.overrideWithValue(repo),
    ],
    child: const MaterialApp(home: InvoiceDetailScreen(id: 'inv-1')),
  );
}

void main() {
  testWidgets('E-invoice card shows Registered with MoR, IRN, QR and tooltips', (tester) async {
    final repo = _FakeInvoicingRepo(const InvoiceDetail(
      row: InvoiceRow(id: 'inv-1', name: 'INV/2026/0001', state: 'posted', customerName: 'Abebe'),
      stateLabel: 'Posted',
      irn: 'ET-IRN-123456',
      eimsStatus: 'registered',
      eimsSignedQr: 'SIGNED-QR-DATA',
    ));

    await tester.pumpWidget(_buildApp(repo));
    await tester.pumpAndSettle();

    expect(find.text('Registered with MoR'), findsOneWidget);
    expect(find.text('ET-IRN-123456'), findsOneWidget);
    expect(find.byType(QrImageView), findsOneWidget);
    expect(find.text('Retry'), findsNothing);

    for (final btn in tester.widgetList<IconButton>(find.byType(IconButton))) {
      expect(btn.tooltip, isNotNull);
      expect(btn.tooltip!.trim(), isNotEmpty);
    }
  });

  testWidgets('E-invoice card shows the WORM queue and Retry when MoR did not answer', (tester) async {
    final repo = _FakeInvoicingRepo(const InvoiceDetail(
      row: InvoiceRow(id: 'inv-1', name: 'INV/2026/0002', state: 'posted', customerName: 'Abebe'),
      stateLabel: 'Posted',
      eimsStatus: 'queued',
    ));

    await tester.pumpWidget(_buildApp(repo));
    await tester.pumpAndSettle();

    expect(find.text('In WORM queue (MoR did not answer)'), findsOneWidget);
    expect(find.text('Retry'), findsOneWidget);
  });

  testWidgets('E-invoice card shows MoR refused, error message, and Retry triggers call', (tester) async {
    final repo = _FakeInvoicingRepo(const InvoiceDetail(
      row: InvoiceRow(id: 'inv-1', name: 'INV/2026/0003', state: 'posted', customerName: 'Abebe'),
      stateLabel: 'Posted',
      eimsStatus: 'failed',
      eimsErrorMessage: '7008: Valid Buyer TIN required',
    ));

    await tester.pumpWidget(_buildApp(repo));
    await tester.pumpAndSettle();

    expect(find.text('MoR refused'), findsOneWidget);
    expect(find.text('7008: Valid Buyer TIN required'), findsOneWidget);
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();

    expect(repo.retryCalls, 1);
  });

  testWidgets('E-invoice card shows Cancelled at MoR', (tester) async {
    final repo = _FakeInvoicingRepo(const InvoiceDetail(
      row: InvoiceRow(id: 'inv-1', name: 'INV/2026/0004', state: 'cancel', customerName: 'Abebe'),
      stateLabel: 'Cancelled',
      eimsStatus: 'cancelled',
    ));

    await tester.pumpWidget(_buildApp(repo));
    await tester.pumpAndSettle();

    expect(find.text('Cancelled at MoR'), findsOneWidget);
  });

  testWidgets('E-invoice card shows Waiting for MoR and Send to MoR triggers sendEinvoice', (tester) async {
    final repo = _FakeInvoicingRepo(const InvoiceDetail(
      row: InvoiceRow(id: 'inv-1', name: 'INV/2026/0005', state: 'posted', customerName: 'Abebe'),
      stateLabel: 'Posted',
      eimsStatus: 'ready',
    ));

    await tester.pumpWidget(_buildApp(repo));
    await tester.pumpAndSettle();

    expect(find.text('Waiting for MoR'), findsAtLeastNWidgets(1));
    expect(find.text('Send to MoR'), findsOneWidget);
    await tester.tap(find.text('Send to MoR'));
    await tester.pumpAndSettle();
    expect(repo.sendCalls, 1);
  });

  testWidgets('Payment send receipt button shows for Telebirr ready payment and never for Store Credit', (tester) async {
    final repo = _FakeInvoicingRepo(const InvoiceDetail(
      row: InvoiceRow(id: 'inv-1', name: 'INV/2026/0006', state: 'posted', customerName: 'Abebe'),
      stateLabel: 'Posted',
      irn: 'ET-IRN-999',
      eimsStatus: 'registered',
      payments: [
        InvoicePayment(id: 'p1', name: 'PAY/2026/0001', state: 'posted', amount: 100, paymentMode: 'Telebirr', eimsStatus: 'ready'),
        InvoicePayment(id: 'p2', name: 'PAY/2026/0002', state: 'posted', amount: 50, paymentMode: 'Store Credit', eimsStatus: 'not_required'),
      ],
    ));

    await tester.pumpWidget(_buildApp(repo));
    await tester.pumpAndSettle();

    expect(find.byTooltip('Send receipt to MoR'), findsOneWidget);
    await tester.tap(find.byTooltip('Send receipt to MoR'));
    await tester.pumpAndSettle();
    expect(repo.sendPaymentCalls, 1);
  });

  testWidgets("E-invoice card shows MoR's QR image as it is (no new QR code)", (tester) async {
    final repo = _FakeInvoicingRepo(const InvoiceDetail(
      row: InvoiceRow(id: 'inv-1', name: 'INV/2026/0004', state: 'posted', customerName: 'Abebe'),
      stateLabel: 'Posted',
      irn: 'ET-IRN-654321',
      eimsStatus: 'registered',
      eimsSignedQr: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    ));

    await tester.pumpWidget(_buildApp(repo));
    await tester.pumpAndSettle();

    expect(find.text('Registered with MoR'), findsOneWidget);
    expect(find.byWidgetPredicate((w) => w is Image && w.semanticLabel == 'MoR QR code'), findsOneWidget);
    expect(find.byType(QrImageView), findsNothing);
  });
}
