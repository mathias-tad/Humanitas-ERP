import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/accounting/models/receivables_models.dart';
import 'package:humanitas_erp_mobile/features/accounting/providers/accounting_providers.dart';
import 'package:humanitas_erp_mobile/features/accounting/repositories/receivables_repository.dart';
import 'package:humanitas_erp_mobile/features/accounting/screens/receivables_screen.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';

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

Map<String, dynamic> _row(Map<String, dynamic> over) => {
      'partner_id': 'p1', 'partner_name': 'Abebe Trading', 'current': 0, 'd1_30': 0, 'd31_60': 0, 'd61_90': 0, 'd90_plus': 0,
      'credits': 0, 'total': 0, 'overdue': 0, 'documents': 1, 'oldest_days': 0, ...over,
    };

class _FakeReceivables implements ReceivablesRepository {
  final List<String> kinds = [];
  final List<Map<String, String?>> actions = [];

  @override
  Future<AgedReport> aged(String kind, String asOf) async {
    kinds.add(kind);
    return AgedReport.fromJson({
      'kind': kind,
      'as_of': asOf,
      'rows': kind == 'payable'
          ? [_row({'partner_id': 'v1', 'partner_name': 'Paper Supplier', 'current': 800, 'total': 800})]
          : [_row({'d31_60': '1500.5', 'current': 500, 'total': 2000.5, 'overdue': 1500.5, 'documents': 2, 'oldest_days': 40, 'difference': -100})],
      'totals': _row({'partner_id': null, 'partner_name': 'Total', 'current': 500, 'd31_60': 1500.5, 'total': 2000.5, 'overdue': 1500.5}),
      'ledger_difference': kind == 'payable' ? 0 : -100,
    });
  }

  @override
  Future<PartnerStatement> statement(String partnerId, String kind, String from, String to) async => PartnerStatement.fromJson({
        'kind': kind,
        'from': from,
        'to': to,
        'partner': {'id': partnerId, 'name': 'Abebe Trading'},
        'opening': 1000,
        'closing': 2000.5,
        'lines': [
          {'date': '2026-12-01', 'type': 'invoice', 'reference': 'INV/9', 'due_date': '2026-12-31', 'increase': 1500.5, 'decrease': 0, 'balance': 2500.5},
          {'date': '2026-12-05', 'type': 'payment', 'reference': 'PAY/3', 'increase': 0, 'decrease': 500, 'balance': 2000.5, 'memo': 'Cash'},
        ],
        'overdue': [
          {'id': 'i1', 'name': 'INV/4', 'due_date': '2026-11-10', 'open': 500, 'days_overdue': 40},
        ],
      });

  @override
  Future<FollowupList> followups({bool onlyDue = false}) async => FollowupList.fromJson({
        'totals': {'customers': 1, 'due': 1, 'overdue': 1500.5},
        'data': [
          {
            'partner_id': 'p1', 'partner_name': 'Abebe Trading', 'overdue': 1500.5, 'oldest_days': 40, 'overdue_documents': 2,
            'email': 'abebe@example.com', 'phone': '0911000000',
            'level': {'id': 'l2', 'name': 'Call', 'action': 'call', 'days_overdue': 30, 'message': ''},
            'last': {'date': '2026-12-01T08:00:00Z', 'action': 'email', 'status': 'failed', 'level_name': 'Second reminder'},
            'due': true, 'reminder_text': 'Please settle the overdue amount.',
          },
        ],
      });

  @override
  Future<BillsToPay> billsToPay() async => BillsToPay.fromJson({
        'total': 1900,
        'totals': {'overdue': {'amount': 1000, 'bills': 1}},
        'data': [
          {'id': 'b1', 'name': 'BILL/2026/00001', 'vendor_name': 'Addis Paper', 'due_date': '2026-12-10', 'amount_residual': '1000.00', 'group': 'overdue', 'days_to_due': -13},
          {'id': 'b3', 'name': 'BILL/2026/00003', 'vendor_name': 'Nile Fuel', 'due_date': null, 'amount_residual': '900.00', 'group': 'no_due_date', 'days_to_due': null},
        ],
        'forecast': [
          {'label': 'Overdue', 'amount': 1000, 'bills': 1},
          {'label': 'This week', 'amount': 0, 'bills': 0},
          {'label': 'Later or no due date', 'amount': 900, 'bills': 1},
        ],
      });

  @override
  Future<FollowupResult> act(String partnerId, {required String action, String? levelId, String? note, String? sendTo, String? message}) async {
    actions.add({'partner': partnerId, 'action': action, 'level': levelId, 'note': note, 'to': sendTo, 'message': message});
    return FollowupResult(status: action == 'email' ? 'sent' : 'done', sentTo: sendTo);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Widget _wrap(_FakeReceivables repo, {List<String> perms = const ['view_accounting', 'view_accounting_reports', 'manage_payment_followups']}) {
  final auth = AuthState(status: AuthStatus.authenticated, enabledFeatures: const ['accounting'], permissions: perms);
  return ProviderScope(
    overrides: [
      authProvider.overrideWith((_) => _TestAuthNotifier(auth)),
      receivablesRepositoryProvider.overrideWithValue(repo),
    ],
    child: const MaterialApp(home: Scaffold(body: ReceivablesTab())),
  );
}

void main() {
  test('aged rows read numbers sent as text and name the oldest bucket', () {
    final r = AgedRow.fromJson(_row({'d61_90': '250.25', 'current': 10, 'total': '260.25'}));
    expect(r.buckets['d61_90'], 250.25);
    expect(r.total, 260.25);
    expect(r.worstBucket, '61-90 days');
    expect(AgedRow.fromJson(_row({'current': 5})).worstBucket, 'Not due');
  });

  test('a follow-up says the level, how late, and when the last reminder failed', () {
    final row = FollowupRow.fromJson({
      'partner_id': 'p', 'partner_name': 'X', 'overdue': 1, 'oldest_days': 20, 'due': false,
      'level': {'name': 'Friendly reminder', 'action': 'email'},
      'last': {'date': '2026-12-01T08:00:00Z', 'action': 'email', 'status': 'failed'},
    });
    expect(row.summary, 'Friendly reminder · 20 days overdue · last: Email reminder 2026-12-01 (not sent)');
  });

  testWidgets('aged receivables and payables, the ledger warning and a partner statement', (tester) async {
    final repo = _FakeReceivables();
    await tester.pumpWidget(_wrap(repo));
    await tester.pumpAndSettle();
    expect(find.text('2,000.50 ETB'), findsWidgets);
    expect(find.text('The documents and the accounting ledger differ'), findsOneWidget);
    expect(find.textContaining('oldest 31-60 days · ledger differs'), findsOneWidget);

    await tester.tap(find.text('Abebe Trading'));
    await tester.pumpAndSettle();
    expect(find.text('Opening balance'), findsOneWidget);
    expect(find.text('Invoice INV/9'), findsOneWidget);
    expect(find.text('-500.00 ETB'), findsOneWidget);
    expect(find.textContaining('Closing balance on'), findsOneWidget);
    expect(find.text('40 days overdue · due 2026-11-10'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();

    await tester.tap(find.text('Payables'));
    await tester.pumpAndSettle();
    expect(repo.kinds.last, 'payable');
    expect(find.text('Paper Supplier'), findsOneWidget);
    expect(find.text('The documents and the accounting ledger differ'), findsNothing);
  });

  testWidgets('follow-up logs a call with a note and sends an email only when tapped', (tester) async {
    final repo = _FakeReceivables();
    await tester.pumpWidget(_wrap(repo));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Follow-up'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Call · 40 days overdue · last: Email reminder 2026-12-01 (not sent)'), findsOneWidget);
    expect(repo.actions, isEmpty);

    await tester.tap(find.text('Abebe Trading'));
    await tester.pumpAndSettle();
    // The level is a call: the sheet opens on Call and needs a note.
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(find.text('Write what was said or agreed.'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'What was said or agreed'), 'Will pay Friday');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    expect(repo.actions.single, containsPair('action', 'call'));
    expect(repo.actions.single, containsPair('note', 'Will pay Friday'));
    expect(repo.actions.single, containsPair('level', 'l2'));
    expect(find.text('Follow-up saved'), findsOneWidget);

    await tester.tap(find.text('Abebe Trading'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Email'));
    await tester.pumpAndSettle();
    expect(find.text('Please settle the overdue amount.'), findsOneWidget);
    await tester.tap(find.text('Send reminder'));
    await tester.pumpAndSettle();
    expect(repo.actions.last, containsPair('to', 'abebe@example.com'));
    expect(repo.actions.last, containsPair('message', 'Please settle the overdue amount.'));
    expect(find.text('Reminder sent to abebe@example.com'), findsOneWidget);
  });

  testWidgets('without the follow-up permission the customers cannot be acted on', (tester) async {
    final repo = _FakeReceivables();
    await tester.pumpWidget(_wrap(repo, perms: const ['view_accounting', 'view_accounting_reports']));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Follow-up'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Abebe Trading'));
    await tester.pumpAndSettle();
    expect(find.text('Send reminder'), findsNothing);
    expect(find.text('Save'), findsNothing);
  });

  testWidgets('bills to pay: what is owed by due date and the cash going out', (tester) async {
    final repo = _FakeReceivables();
    await tester.pumpWidget(_wrap(repo));
    await tester.pumpAndSettle();
    await tester.tap(find.text('To pay'));
    await tester.pumpAndSettle();
    expect(find.text('1,900.00 ETB'), findsOneWidget);
    expect(find.text('Overdue 1,000.00 ETB'), findsOneWidget);
    expect(find.text('BILL/2026/00001 · 13 days late'), findsOneWidget);
    expect(find.text('BILL/2026/00003 · No due date'), findsOneWidget);
    // weeks with nothing to pay are left out
    expect(find.text('This week'), findsNothing);
    expect(find.text('Later or no due date'), findsOneWidget);
  });

  test('due text of a bill to pay', () {
    BillToPay b(int? d) => BillToPay(id: 'x', name: 'B', vendorName: 'V', residual: 1, group: 'later', daysToDue: d);
    expect(b(-1).dueText, '1 day late');
    expect(b(0).dueText, 'Due today');
    expect(b(1).dueText, 'In 1 day');
    expect(b(5).dueText, 'In 5 days');
    expect(b(null).dueText, 'No due date');
  });
}
