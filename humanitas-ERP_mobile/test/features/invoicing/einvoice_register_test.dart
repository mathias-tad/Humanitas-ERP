import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/models/user_model.dart';
import 'package:humanitas_erp_mobile/core/modules/launcher_cards.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/core/theme/app_theme.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/models/eims_reports.dart';
import 'package:humanitas_erp_mobile/features/invoicing/providers/invoicing_providers.dart';
import 'package:humanitas_erp_mobile/features/invoicing/repositories/invoicing_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/screens/einvoice_register_screen.dart';

// Recorded from GET /invoicing/e-invoicing/reports/register and /daily (real database, fake MoR).
final registerJson = <String, dynamic>{
  'data': [
    {
      'id': 'c1', 'name': 'RINV/2026/00001', 'document_type': 'CRE', 'transaction_type': 'B2C', 'customer_name': 'Walk-in Customer',
      'customer_tin': null, 'currency': 'ETB', 'amount_untaxed': '100.00', 'amount_tax': '15.00', 'amount_total': '115.00',
      'irn': 'IRN00000012XXXXXXXXXX', 'invoice_counter': 5, 'eims_document_number': '5', 'eims_system_number': 'SYS0000001',
      'eims_document_date': '2026-12-28T21:14:16.451Z', 'eims_ack_date': '2026-12-28T21:14:16.458Z', 'posted_at': '2026-12-28T21:14:16.451Z',
      'eims_error_code': null, 'eims_error_message': null, 'eims_cancelled_at': null, 'status': 'registered', 'has_qr': true, 'mor_day': '2026-12-29',
    },
    {
      'id': 'i9', 'name': 'INV/2026/00009', 'document_type': 'INV', 'transaction_type': 'B2B', 'customer_name': 'Abebe PLC', 'customer_tin': '0000000002',
      'currency': 'ETB', 'amount_untaxed': '1000.00', 'amount_tax': '150.00', 'amount_total': '1150.00', 'irn': null, 'invoice_counter': null,
      'eims_system_number': null, 'eims_error_code': '7014', 'eims_error_message': 'Item code is not valid', 'status': 'refused', 'has_qr': false, 'mor_day': '2026-12-29',
    },
  ],
  'meta': {'page': 1, 'limit': 50, 'total': 2},
  'totals': {'untaxed': 700, 'tax': 105, 'total': 805},
};
final dailyJson = <String, dynamic>{
  'date': '2026-12-29', 'kind': 'X', 'closed': false, 'generated_at': '2026-12-28T21:15:47.156Z',
  'systems': [
    {
      'system_number': 'SYS0000001',
      'documents': [
        {'document_type': 'CRE', 'label': 'Credit note', 'registered': 1, 'untaxed': 100, 'tax': 15, 'total': 115, 'cancelled': 0, 'cancelled_total': 0, 'ready': 0, 'queued': 0, 'refused': 0, 'first_counter': 5, 'last_counter': 5},
        {'document_type': 'INV', 'label': 'Invoice', 'registered': 4, 'untaxed': 800, 'tax': 120, 'total': 920, 'cancelled': 0, 'cancelled_total': 0, 'ready': 1, 'queued': 0, 'refused': 0, 'first_counter': 1, 'last_counter': 4},
      ],
      'taxes': [{'tax_code': 'VAT15', 'base': 700, 'tax': 105}],
      'receipts': [{'payment_mode': 'Card', 'registered': 1, 'collected': 230, 'waiting': 0, 'refused': 0}],
      'totals': {'registered': 5, 'net_untaxed': 700, 'net_tax': 105, 'net_total': 805, 'cancelled': 0, 'ready': 1, 'queued': 0, 'refused': 0, 'collected': 230},
      'first': {'name': 'INV/2026/00001', 'irn': 'IRN1', 'counter': 1},
      'last': {'name': 'RINV/2026/00001', 'irn': 'IRN5', 'counter': 5},
    },
  ],
};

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
  final statuses = <String?>[];
  @override
  Future<RegisterPage> einvoiceRegister({String? status, String? documentType, String? from, String? to, String search = '', int page = 1, int limit = 40}) async {
    statuses.add(status);
    return RegisterPage.fromJson(registerJson);
  }

  @override
  Future<DailySummary> einvoiceDaily({String? date}) async => DailySummary.fromJson(dailyJson);

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

AuthState _auth(List<String> permissions, List<String> modules) => AuthState(
      status: AuthStatus.authenticated,
      user: UserModel(id: 'u1', email: 'user@example.com', fullName: 'Test User', role: 'employee'),
      permissions: permissions,
      enabledFeatures: modules,
    );

Widget _wrap(_FakeRepo repo, {List<String> permissions = const ['view_einvoice_reports'], List<String> modules = const ['invoicing', 'einvoicing']}) =>
    ProviderScope(
      overrides: [
        authProvider.overrideWith((_) => _StubAuthNotifier(_auth(permissions, modules))),
        invoicingRepositoryProvider.overrideWithValue(repo),
      ],
      child: MaterialApp(theme: AppTheme.lightTheme, home: const EinvoiceRegisterScreen()),
    );

void main() {
  test('parses the register with string amounts and the net totals', () {
    final p = RegisterPage.fromJson(registerJson);
    expect(p.total, 2);
    expect(p.netTotal, 805);
    final r = p.items.first;
    expect(r.documentLabel, 'Credit note');
    expect(r.total, 115);
    expect(r.counter, 5);
    expect(r.statusLabel, 'Registered');
    expect(p.items.last.counter, isNull);
    expect(p.items.last.errorCode, '7014');
  });

  test('parses the daily X summary per source system', () {
    final d = DailySummary.fromJson(dailyJson);
    expect(d.title, 'X report (day still running)');
    final s = d.systems.single;
    expect(s.systemNumber, 'SYS0000001');
    expect(s.netTotal, 805);
    expect(s.firstCounter, 1);
    expect(s.lastCounter, 5);
    expect(s.waiting, 1);
    expect(s.taxes.single.taxCode, 'VAT15');
    expect(s.receipts.single.collected, 230);
  });

  testWidgets('shows the register and filters by status', (tester) async {
    final repo = _FakeRepo();
    await tester.pumpWidget(_wrap(repo));
    await tester.pumpAndSettle();
    expect(find.text('RINV/2026/00001 · Credit note'), findsOneWidget);
    expect(find.text('Refused by MoR'), findsWidgets);
    expect(find.text('Net registered 805.00'), findsOneWidget);
    final refused = find.widgetWithText(ChoiceChip, 'Refused by MoR');
    await tester.ensureVisible(refused);
    await tester.pumpAndSettle();
    await tester.tap(refused);
    await tester.pumpAndSettle();
    expect(repo.statuses.last, 'refused');
  });

  testWidgets('shows the daily X report', (tester) async {
    await tester.pumpWidget(_wrap(_FakeRepo()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Daily X/Z'));
    await tester.pumpAndSettle();
    expect(find.textContaining('X report (day still running)'), findsOneWidget);
    expect(find.text('Source system SYS0000001'), findsOneWidget);
    expect(find.text('Counters 1 to 5'), findsOneWidget);
  });

  testWidgets('says so when e-invoicing is off', (tester) async {
    await tester.pumpWidget(_wrap(_FakeRepo(), modules: const ['invoicing']));
    await tester.pumpAndSettle();
    expect(find.textContaining('E-invoicing is not on'), findsOneWidget);
  });

  test('the Accounting launcher links to the register', () {
    final acc = launcherModuleSpecs.firstWhere((m) => m.key == 'accounting');
    final link = acc.links.firstWhere((l) => l.id == 'accounting-einvoice-register');
    expect(link.permissions, ['view_einvoice_reports']);
  });
}
