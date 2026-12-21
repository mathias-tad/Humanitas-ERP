import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/utils/dual_calendar.dart';

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/accounting/models/accounting_models.dart';
import 'package:humanitas_erp_mobile/features/accounting/models/bank_models.dart';
import 'package:humanitas_erp_mobile/features/accounting/repositories/bank_repository.dart';
import 'package:humanitas_erp_mobile/features/accounting/models/fixed_asset_models.dart';
import 'package:humanitas_erp_mobile/features/accounting/repositories/fixed_assets_repository.dart';
import 'package:humanitas_erp_mobile/features/accounting/models/tax_declaration_models.dart';
import 'package:humanitas_erp_mobile/features/accounting/repositories/tax_declarations_repository.dart';
import 'package:humanitas_erp_mobile/features/accounting/providers/accounting_providers.dart';
import 'package:humanitas_erp_mobile/features/accounting/repositories/accounting_repository.dart';
import 'package:humanitas_erp_mobile/features/accounting/screens/accounting_screen.dart';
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

class _FakeAccountingRepository implements AccountingRepository {
  int syncCalls = 0;
  int postCalls = 0;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);

  @override
  Future<AccountingSettings> getSettings() async =>
      const AccountingSettings(configured: true, startDate: '2026-01-01', lockDate: null, autoPost: true);

  @override
  Future<SyncStatus> getSyncStatus() async => const SyncStatus(items: [
        SyncPendingCount(model: 'invoice', label: 'Customer invoices', toPost: 2, toReverse: 0),
      ]);

  @override
  Future<SyncRunResult> runSync() async {
    syncCalls++;
    return const SyncRunResult(posted: 2, reversed: 0);
  }

  @override
  Future<List<AccountRow>> listAccounts({String q = '', String active = 'active'}) async => const [
        AccountRow(
          id: 'acc-1',
          code: '1101',
          name: 'Cash on Hand',
          accountType: 'asset_cash',
          accountTypeLabel: 'Bank and cash',
          debit: 5000,
          credit: 1200,
        ),
      ];

  @override
  Future<List<JournalEntryRow>> listEntries({String state = '', String q = '', int page = 1, int limit = 40}) async => const [
        JournalEntryRow(
          id: 'je-1',
          name: null,
          journalCode: 'MISC',
          journalName: 'Miscellaneous',
          entryDate: '2026-12-19',
          state: 'draft',
          amountTotal: 1500,
        ),
      ];

  @override
  Future<JournalEntryDetail> getEntry(String id) async => const JournalEntryDetail(
        row: JournalEntryRow(
          id: 'je-1',
          name: null,
          journalCode: 'MISC',
          journalName: 'Miscellaneous',
          entryDate: '2026-12-19',
          state: 'draft',
          amountTotal: 1500,
        ),
        items: [
          JournalEntryItem(accountCode: '1101', accountName: 'Cash on Hand', debit: 1500, credit: 0),
          JournalEntryItem(accountCode: '4001', accountName: 'Sales Revenue', debit: 0, credit: 1500),
        ],
      );

  @override
  Future<JournalEntryDetail> postEntry(String id) async {
    postCalls++;
    return getEntry(id);
  }

  @override
  Future<TrialBalanceReport> trialBalance({required String from, required String to, bool hideZero = true}) async =>
      TrialBalanceReport(
        from: from,
        to: to,
        balanced: true,
        totalDebit: 5000,
        totalCredit: 5000,
        lines: const [TrialBalanceLine(code: '1101', name: 'Cash on Hand', debit: 5000, credit: 0, closing: 5000)],
      );

  @override
  Future<PartnerBalancesReport> partnerBalances({required String kind, required String asOf}) async =>
      PartnerBalancesReport(kind: kind, asOf: asOf, total: 1000, data: const [PartnerBalanceRow(partnerName: 'Abebe', balance: 1000)]);
}

class _FakeBankRepository implements BankRepository {
  @override
  Future<List<BankJournal>> journals() async => const [
        BankJournal(id: 'j1', code: 'BNK', name: 'Bank', journalType: 'bank', bookBalance: 1687, linesToReconcile: 2),
      ];

  @override
  Future<List<BankStatementSummary>> statements(String journalId) async => const [
        BankStatementSummary(id: 's1', name: 'BNK 2026-12', date: '2026-12-10', balanceEnd: 62487, lineCount: 5, reconciledCount: 3),
      ];

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeFixedAssetsRepository implements FixedAssetsRepository {
  @override
  Future<FixedAssetList> list({String q = '', String? state}) async => const FixedAssetList(
        cost: 2400000,
        accumulated: 162000,
        bookValue: 2238000,
        dueLines: 2,
        assets: [
          FixedAsset(id: 'a1', code: 'AST/2026/0001', name: 'Toyota Hilux', categoryName: 'Vehicles', state: 'running', cost: 2400000, accumulated: 162000, bookValue: 2238000, location: 'Addis HQ'),
        ],
      );

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _FakeTaxRepository implements TaxDeclarationsRepository {
  final docs = <String>[];

  @override
  Future<VatReturnView> vat(String from, String to) async => VatReturnView.fromJson({
        'company_name': 'Abebe Trading PLC',
        'filed': false,
        'declaration': null,
        'output': [
          {'key': 'taxable_sales', 'label': 'Taxable sales at 15%', 'base': 10000, 'tax': 1500, 'documents': 3},
        ],
        'input': [
          {'key': 'local_purchases', 'label': 'Local purchases with VAT (claimable)', 'base': 2000, 'tax': 300, 'documents': 1},
          {'key': 'imported_inputs', 'label': 'Imported inputs (customs declarations)', 'base': 0, 'tax': 0, 'manual': true},
        ],
        'turnover': [],
        'credits': [
          {'key': 'credit_brought_forward', 'label': 'Credit brought forward from the last return', 'base': null, 'tax': 0},
        ],
        'totals': {'output_vat': 1500, 'input_vat': 300, 'credits': 0, 'net': 1200, 'payable': 1200, 'credit_carried_forward': 0},
        'ledger_check': [
          {'key': 'output_vat', 'documents': 1500, 'ledger': 1500, 'difference': 0},
        ],
        'warnings': ['15.00 of VAT is on bills without the vendor\'s VAT number: it is not claimed.'],
      });

  @override
  Future<List<TaxDocument>> documents(String key, String from, String to) async {
    docs.add(key);
    return const [TaxDocument(id: 'i1', model: 'invoice', name: 'INV/2026/00007', date: '2026-11-05', partnerName: 'Kebede', tax: 1500)];
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Widget _wrap(_FakeAccountingRepository repo, Widget child, {List<String> perms = const ['view_accounting', 'view_accounting_reports', 'run_accounting_sync', 'post_journal_entries'], _FakeTaxRepository? tax}) {
  final auth = AuthState(
    status: AuthStatus.authenticated,
    enabledFeatures: const ['accounting'],
    permissions: perms,
  );
  return ProviderScope(
    overrides: [
      authProvider.overrideWith((_) => _TestAuthNotifier(auth)),
      accountingRepositoryProvider.overrideWithValue(repo),
      bankRepositoryProvider.overrideWithValue(_FakeBankRepository()),
      fixedAssetsRepositoryProvider.overrideWithValue(_FakeFixedAssetsRepository()),
      taxDeclarationsRepositoryProvider.overrideWithValue(tax ?? _FakeTaxRepository()),
    ],
    child: MaterialApp(home: child),
  );
}

void main() {
  test('AccountRow normal balance computes debit - credit for assets and credit - debit for income', () {
    const asset = AccountRow(id: '1', accountType: 'asset_cash', debit: 5000, credit: 1200);
    const income = AccountRow(id: '2', accountType: 'income', debit: 100, credit: 2500);
    expect(asset.balance, 3800);
    expect(income.balance, 2400);
  });

  testWidgets('AccountingScreen denies access without view_accounting', (tester) async {
    final repo = _FakeAccountingRepository();
    await tester.pumpWidget(_wrap(repo, const AccountingScreen(), perms: const []));
    await tester.pumpAndSettle();
    expect(find.text('Access denied'), findsOneWidget);
  });

  testWidgets('AccountingScreen shows entries, accounts, and settings Post now', (tester) async {
    final repo = _FakeAccountingRepository();
    await tester.pumpWidget(_wrap(repo, const AccountingScreen()));
    await tester.pumpAndSettle();

    expect(find.text('Draft entry'), findsOneWidget);

    await tester.tap(find.text('Accounts'));
    await tester.pumpAndSettle();
    expect(find.text('1101 · Cash on Hand'), findsOneWidget);
    expect(find.text('3,800.00 ETB'), findsOneWidget);

    // The tab bar scrolls: bring the tab into view before tapping it.
    await tester.ensureVisible(find.text('Settings'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Settings'));
    await tester.pumpAndSettle();
    expect(find.text('Post now'), findsOneWidget);
    await tester.tap(find.text('Post now'));
    await tester.pumpAndSettle();
    expect(repo.syncCalls, 1);
  });

  testWidgets('AccountingScreen Bank tab shows the journals and their statements', (tester) async {
    final repo = _FakeAccountingRepository();
    await tester.pumpWidget(_wrap(repo, const AccountingScreen()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Bank'));
    await tester.pumpAndSettle();
    expect(find.text('Bank (BNK)'), findsOneWidget);
    expect(find.text('2 line(s) to match'), findsOneWidget);
    expect(find.text('BNK 2026-12'), findsOneWidget);
  });

  testWidgets('AccountingScreen Assets tab shows the register totals and the assets', (tester) async {
    final repo = _FakeAccountingRepository();
    await tester.pumpWidget(_wrap(repo, const AccountingScreen()));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Assets'));
    await tester.pumpAndSettle();
    expect(find.text('Toyota Hilux'), findsOneWidget);
    expect(find.text('2 month(s) of depreciation to post'), findsOneWidget);
    expect(find.byTooltip('Scan an asset tag'), findsOneWidget);
  });

  testWidgets('AccountingScreen Tax tab shows the VAT return and opens the documents of a line', (tester) async {
    final repo = _FakeAccountingRepository();
    final tax = _FakeTaxRepository();
    await tester.pumpWidget(_wrap(repo, const AccountingScreen(), tax: tax));
    await tester.pumpAndSettle();
    // The tab bar scrolls: bring the tab into view before tapping it.
    await tester.ensureVisible(find.text('Tax'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Tax'));
    await tester.pumpAndSettle();
    expect(find.text('Abebe Trading PLC'), findsOneWidget);
    expect(find.text('VAT payable'), findsOneWidget);
    expect(find.text('1,200.00 ETB'), findsOneWidget);
    expect(find.text('The ledger agrees with the documents'), findsOneWidget);
    expect(find.textContaining('not claimed'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Taxable sales at 15%'), 200, scrollable: find.byType(Scrollable).last);
    await tester.tap(find.text('Taxable sales at 15%'));
    await tester.pumpAndSettle();
    expect(tax.docs, ['taxable_sales']);
    expect(find.text('INV/2026/00007'), findsOneWidget);
  });

  test('tax periods: calendar months, Pagume declared with Nehase', () {
    final g = taxPeriod(CalendarKind.gregorian, 2026, 2);
    expect(g.from, '2026-02-01');
    expect(g.to, '2026-02-28');
    final n = taxPeriod(CalendarKind.ethiopian, 2018, 12);
    expect(n.from, '2026-08-07');
    expect(n.to, '2026-09-10');
    expect(n.label, contains('Pagume'));
    expect(shiftTaxMonth(2018, 12, 1), (year: 2019, month: 1));
    expect(lastTaxMonth(CalendarKind.gregorian, DateTime(2027, 1, 15)), (year: 2026, month: 12));
    final line = ReturnLine.fromJson({'key': 'imported_inputs', 'label': 'x', 'tax': 10, 'manual': true});
    expect(line.openable, isFalse);
  });

  testWidgets('JournalEntryDetailScreen posts a draft entry', (tester) async {
    final repo = _FakeAccountingRepository();
    await tester.pumpWidget(_wrap(repo, const JournalEntryDetailScreen(id: 'je-1')));
    await tester.pumpAndSettle();

    expect(find.text('1101 · Cash on Hand'), findsOneWidget);
    await tester.tap(find.text('Post'));
    await tester.pumpAndSettle();
    expect(repo.postCalls, 1);
  });

  test('FinancialStatement reads sections, totals and places subtotals after their section', () {
    final st = FinancialStatement.fromJson({
      'as_of': '2026-12-31',
      'fiscal_year_start': '2026-07-08',
      'balanced': false,
      'difference': '10.00',
      'sections': [
        {'key': 'current_assets', 'label': 'Current assets', 'total': '100.00', 'lines': [
          {'account_id': 'a1', 'code': '1010', 'name': 'Cash', 'amount': '100.00'},
        ]},
        {'key': 'non_current_assets', 'label': 'Non-current assets', 'total': '0.00', 'lines': []},
        {'key': 'equity', 'label': 'Equity', 'total': '90.00', 'lines': [
          {'account_id': null, 'code': '', 'name': 'Profit for the current year', 'amount': '90.00', 'key': 'current_year_profit'},
        ]},
      ],
      'totals': [
        {'key': 'total_assets', 'label': 'Total assets', 'amount': '100.00'},
        {'key': 'total_liabilities_equity', 'label': 'Total liabilities and equity', 'amount': '90.00'},
      ],
    });
    expect(st.ok, isFalse);
    expect(st.difference, 10);
    expect(st.sections.first.lines.single.amount, 100);
    expect(st.sections.last.lines.single.accountId, isNull);
    expect(st.totalsAfter('non_current_assets').single.key, 'total_assets');
    expect(st.closingTotals.map((t) => t.key), ['total_liabilities_equity']);
    expect(FinancialStatement.fromJson({'consistent': true, 'sections': [], 'totals': []}).ok, isTrue);
  });

  testWidgets('FinancialStatementView shows sections, totals and the problem banner', (tester) async {
    final st = FinancialStatement.fromJson({
      'consistent': false,
      'sections': [
        {'key': 'revenue', 'label': 'Revenue', 'total': '1000.00', 'lines': [
          {'account_id': 'r1', 'code': '4100', 'name': 'Sales', 'amount': '1000.00'},
        ]},
        {'key': 'cost_of_sales', 'label': 'Cost of sales', 'total': '400.00', 'lines': []},
      ],
      'totals': [
        {'key': 'gross_profit', 'label': 'Gross profit', 'amount': '600.00'},
        {'key': 'profit', 'label': 'Profit for the period', 'amount': '600.00'},
      ],
    });
    await tester.pumpWidget(MaterialApp(
      home: Scaffold(body: FinancialStatementView(statement: st, problem: 'The statement does not match the ledger.')),
    ));
    expect(find.text('The statement does not match the ledger.'), findsOneWidget);
    expect(find.text('4100 · Sales'), findsOneWidget);
    expect(find.text('Gross profit'), findsOneWidget);
    expect(find.text('Profit for the period'), findsOneWidget);
    expect(find.text('Nothing in this section.'), findsOneWidget);
  });

  test('StockAccountingStatus and perpetual settings are read from the API', () {
    final s = AccountingSettings.fromJson({'configured': true, 'inventory_valuation': 'perpetual', 'inventory_valuation_start': '2026-12-10'});
    expect(s.perpetualInventory, isTrue);
    expect(s.inventoryValuationStart, '2026-12-10');
    expect(AccountingSettings.fromJson({'configured': true}).perpetualInventory, isFalse);

    final st = StockAccountingStatus.fromJson({
      'sources': [
        {'model': 'stock_move', 'label': 'Stock moves'},
      ],
      'pending': {
        'stock_move': {'to_post': 3, 'to_reverse': 1},
      },
      'waiting_valuation': 2,
      'opening': {'start': '2026-12-10', 'value': '500.00', 'entry_id': 'e1', 'up_to_date': true},
      'check': {'ledger': '1060.00', 'stock': '1060.00', 'difference': '0.00', 'matches': true},
    });
    expect(st.items.single.label, 'Stock moves');
    expect(st.items.single.toPost, 3);
    expect(st.waitingValuation, 2);
    expect(st.openingValue, 500);
    expect(st.openingPosted && st.openingUpToDate, isTrue);
    expect(st.matches, isTrue);
    expect(st.ledgerValue, 1060);
    expect(StockAccountingStatus.fromJson({'check': {'ledger': '10', 'stock': '5', 'difference': '5', 'matches': false}}).matches, isFalse);
  });
}
