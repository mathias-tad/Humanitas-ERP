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
}

Widget _buildApp(_FakeInvoicingRepo repo) {
  final auth = AuthState(
    status: AuthStatus.authenticated,
    enabledFeatures: const ['invoicing'],
    permissions: const ['view_invoices', 'retry_einvoices'],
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
}
