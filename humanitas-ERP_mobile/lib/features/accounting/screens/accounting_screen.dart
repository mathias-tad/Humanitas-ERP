import 'dart:async';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../../core/widgets/dual_date_picker.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/accounting_models.dart';
import '../providers/accounting_providers.dart';
import 'accounting_more_screen.dart';
import 'bank_reconciliation_screen.dart';
import 'fixed_assets_screen.dart';
import 'receivables_screen.dart';
import 'tax_declarations_screen.dart';

String _todayIso() => DateTime.now().toIso8601String().split('T').first;
String _yearStartIso() => '${DateTime.now().year}-01-01';

/// Accounting (Home -> Accounting): Journal entries, Chart of accounts, Bank, Assets, Receivables, Reports, Tax declarations and Settings/Sync.
class AccountingScreen extends ConsumerStatefulWidget {
  const AccountingScreen({super.key});

  @override
  ConsumerState<AccountingScreen> createState() => _AccountingScreenState();
}

class _AccountingScreenState extends ConsumerState<AccountingScreen> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('accounting') || !auth.hasPermission('view_accounting')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Accounting')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final canReports = auth.hasPermission('view_accounting_reports');

    return DefaultTabController(
      length: canReports ? 9 : 6,
      initialIndex: _tab,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Accounting'),
          bottom: TabBar(
            isScrollable: true,
            onTap: (i) => setState(() => _tab = i),
            tabs: [
              const Tab(text: 'Entries'),
              const Tab(text: 'Accounts'),
              const Tab(text: 'Bank'),
              const Tab(text: 'Assets'),
              if (canReports) const Tab(text: 'Receivables'),
              if (canReports) const Tab(text: 'Reports'),
              if (canReports) const Tab(text: 'Tax'),
              const Tab(text: 'Settings'),
              const Tab(text: 'More'),
            ],
          ),
        ),
        body: TabBarView(
          children: [
            const _EntriesTab(),
            const _AccountsTab(),
            const BankTab(),
            const AssetsTab(),
            if (canReports) const ReceivablesTab(),
            if (canReports) const _ReportsTab(),
            if (canReports) const TaxTab(),
            const _SettingsTab(),
            const MoreTab(),
          ],
        ),
      ),
    );
  }
}

class _EntriesTab extends ConsumerStatefulWidget {
  const _EntriesTab();

  @override
  ConsumerState<_EntriesTab> createState() => _EntriesTabState();
}

class _EntriesTabState extends ConsumerState<_EntriesTab> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _state = '';
  String _q = '';

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final entries = ref.watch(accountingEntriesProvider((state: _state, q: _q)));

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
          child: SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: '', label: Text('All')),
              ButtonSegment(value: 'draft', label: Text('Draft')),
              ButtonSegment(value: 'posted', label: Text('Posted')),
            ],
            selected: {_state},
            onSelectionChanged: (s) => setState(() => _state = s.first),
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 4, 12, 6),
          child: TextField(
            controller: _search,
            decoration: const InputDecoration(
              prefixIcon: Icon(Icons.search),
              hintText: 'Number or reference',
              isDense: true,
              border: OutlineInputBorder(),
            ),
            onChanged: (v) {
              _debounce?.cancel();
              _debounce = Timer(const Duration(milliseconds: 300), () {
                if (mounted) setState(() => _q = v.trim());
              });
            },
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () async => ref.invalidate(accountingEntriesProvider((state: _state, q: _q))),
            child: entries.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ListView(children: [
                ProductsErrorView(error: e, onRetry: () => ref.invalidate(accountingEntriesProvider((state: _state, q: _q)))),
              ]),
              data: (rows) => rows.isEmpty
                  ? ListView(children: const [
                      Padding(
                        padding: EdgeInsets.all(32),
                        child: Center(child: Text('No journal entries.', style: TextStyle(color: Colors.grey))),
                      ),
                    ])
                  : ListView.separated(
                      itemCount: rows.length,
                      separatorBuilder: (_, _) => const Divider(height: 1),
                      itemBuilder: (_, i) {
                        final e = rows[i];
                        return ListTile(
                          title: Text(e.displayName, style: const TextStyle(fontWeight: FontWeight.w600)),
                          subtitle: Text([e.entryDate, e.journalCode, ?e.partnerName, ?e.ref].join(' · ')),
                          trailing: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Text(formatEtb(e.amountTotal), style: const TextStyle(fontWeight: FontWeight.w600)),
                              Text(
                                e.state == 'posted' ? 'Posted' : 'Draft',
                                style: TextStyle(
                                  fontSize: 11,
                                  color: e.state == 'posted' ? AppColors.success : Colors.grey,
                                ),
                              ),
                            ],
                          ),
                          onTap: () => Navigator.of(context).push(
                            MaterialPageRoute(builder: (_) => JournalEntryDetailScreen(id: e.id)),
                          ),
                        );
                      },
                    ),
            ),
          ),
        ),
      ],
    );
  }
}

class _AccountsTab extends ConsumerStatefulWidget {
  const _AccountsTab();

  @override
  ConsumerState<_AccountsTab> createState() => _AccountsTabState();
}

class _AccountsTabState extends ConsumerState<_AccountsTab> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _q = '';

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final accounts = ref.watch(accountingAccountsProvider(_q));

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 6),
          child: TextField(
            controller: _search,
            decoration: const InputDecoration(
              prefixIcon: Icon(Icons.search),
              hintText: 'Search account code or name',
              isDense: true,
              border: OutlineInputBorder(),
            ),
            onChanged: (v) {
              _debounce?.cancel();
              _debounce = Timer(const Duration(milliseconds: 300), () {
                if (mounted) setState(() => _q = v.trim());
              });
            },
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () async => ref.invalidate(accountingAccountsProvider(_q)),
            child: accounts.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ListView(children: [
                ProductsErrorView(error: e, onRetry: () => ref.invalidate(accountingAccountsProvider(_q))),
              ]),
              data: (rows) => rows.isEmpty
                  ? ListView(children: const [
                      Padding(
                        padding: EdgeInsets.all(32),
                        child: Center(child: Text('No accounts found.', style: TextStyle(color: Colors.grey))),
                      ),
                    ])
                  : ListView.separated(
                      itemCount: rows.length,
                      separatorBuilder: (_, _) => const Divider(height: 1),
                      itemBuilder: (_, i) {
                        final a = rows[i];
                        return ListTile(
                          title: Text('${a.code} · ${a.name}', style: const TextStyle(fontWeight: FontWeight.w600)),
                          subtitle: Text(a.accountTypeLabel),
                          trailing: Text(formatEtb(a.balance), style: const TextStyle(fontWeight: FontWeight.w600)),
                        );
                      },
                    ),
            ),
          ),
        ),
      ],
    );
  }
}

class _ReportsTab extends ConsumerStatefulWidget {
  const _ReportsTab();

  @override
  ConsumerState<_ReportsTab> createState() => _ReportsTabState();
}

class _ReportsTabState extends ConsumerState<_ReportsTab> {
  String _mode = 'tb';
  String _from = _yearStartIso();
  String _to = _todayIso();
  String _partnerKind = 'receivable';
  String _asOf = _todayIso();

  Future<void> _pickDate(String current, ValueChanged<String> onPicked) async {
    final init = DateTime.tryParse(current) ?? DateTime.now();
    final picked = await showAppDatePicker(
      context: context,
      initialDate: init,
      firstDate: DateTime(2020),
      lastDate: DateTime(2035),
    );
    if (picked != null) {
      onPicked(picked.toIso8601String().split('T').first);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tb = _mode == 'tb' ? ref.watch(accountingTrialBalanceProvider((from: _from, to: _to))) : null;
    final pb = _mode == 'partners' ? ref.watch(accountingPartnerBalancesProvider((kind: _partnerKind, asOf: _asOf))) : null;
    final pl = _mode == 'pl' ? ref.watch(accountingProfitLossProvider((from: _from, to: _to))) : null;
    final bs = _mode == 'bs' ? ref.watch(accountingBalanceSheetProvider(_asOf)) : null;

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
          child: SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(value: 'pl', label: Text('P&L', style: TextStyle(fontSize: 12)), tooltip: 'Profit and loss'),
              ButtonSegment(value: 'bs', label: Text('Balance', style: TextStyle(fontSize: 12)), tooltip: 'Balance sheet'),
              ButtonSegment(value: 'tb', label: Text('Trial', style: TextStyle(fontSize: 12)), tooltip: 'Trial balance'),
              ButtonSegment(value: 'partners', label: Text('Partners', style: TextStyle(fontSize: 12)), tooltip: 'Customer and vendor balances'),
            ],
            selected: {_mode},
            onSelectionChanged: (s) => setState(() => _mode = s.first),
          ),
        ),
        if (_mode == 'tb' || _mode == 'pl')
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            child: Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => _pickDate(_from, (d) => setState(() => _from = d)),
                    child: Text('From: $_from', style: const TextStyle(fontSize: 12)),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => _pickDate(_to, (d) => setState(() => _to = d)),
                    child: Text('To: $_to', style: const TextStyle(fontSize: 12)),
                  ),
                ),
              ],
            ),
          )
        else if (_mode == 'bs')
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            child: SizedBox(
              width: double.infinity,
              child: OutlinedButton(
                onPressed: () => _pickDate(_asOf, (d) => setState(() => _asOf = d)),
                child: Text('As of: $_asOf', style: const TextStyle(fontSize: 12)),
              ),
            ),
          )
        else
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            child: Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<String>(
                    initialValue: _partnerKind,
                    isDense: true,
                    decoration: const InputDecoration(border: OutlineInputBorder()),
                    items: const [
                      DropdownMenuItem(value: 'receivable', child: Text('Customers')),
                      DropdownMenuItem(value: 'payable', child: Text('Vendors')),
                    ],
                    onChanged: (v) {
                      if (v != null) setState(() => _partnerKind = v);
                    },
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton(
                    onPressed: () => _pickDate(_asOf, (d) => setState(() => _asOf = d)),
                    child: Text('As of: $_asOf', style: const TextStyle(fontSize: 12)),
                  ),
                ),
              ],
            ),
          ),
        Expanded(
          child: _mode == 'pl'
              ? pl!.when(
                  loading: () => const Center(child: CircularProgressIndicator()),
                  error: (e, _) => ProductsErrorView(
                    error: e,
                    onRetry: () => ref.invalidate(accountingProfitLossProvider((from: _from, to: _to))),
                  ),
                  data: (rep) => FinancialStatementView(statement: rep, problem: 'The statement does not match the ledger.'),
                )
              : _mode == 'bs'
              ? bs!.when(
                  loading: () => const Center(child: CircularProgressIndicator()),
                  error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(accountingBalanceSheetProvider(_asOf))),
                  data: (rep) => FinancialStatementView(
                    statement: rep,
                    problem: 'Assets differ from liabilities and equity by ${formatEtb(rep.difference)}.',
                  ),
                )
              : _mode == 'tb'
              ? tb!.when(
                  loading: () => const Center(child: CircularProgressIndicator()),
                  error: (e, _) => ProductsErrorView(
                    error: e,
                    onRetry: () => ref.invalidate(accountingTrialBalanceProvider((from: _from, to: _to))),
                  ),
                  data: (rep) => ListView(
                    padding: const EdgeInsets.all(12),
                    children: [
                      if (!rep.balanced)
                        Card(
                          color: Colors.red.withValues(alpha: 0.1),
                          child: const Padding(
                            padding: EdgeInsets.all(10),
                            child: Text('Trial balance is out of balance.', style: TextStyle(color: Colors.red, fontWeight: FontWeight.w600)),
                          ),
                        ),
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                const Text('Total Debit', style: TextStyle(fontSize: 11, color: Colors.grey)),
                                Text(formatEtb(rep.totalDebit), style: const TextStyle(fontWeight: FontWeight.w700)),
                              ]),
                              Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                                const Text('Total Credit', style: TextStyle(fontSize: 11, color: Colors.grey)),
                                Text(formatEtb(rep.totalCredit), style: const TextStyle(fontWeight: FontWeight.w700)),
                              ]),
                            ],
                          ),
                        ),
                      ),
                      for (final l in rep.lines)
                        ListTile(
                          dense: true,
                          title: Text('${l.code} · ${l.name}'),
                          subtitle: Text('Dr ${formatEtb(l.debit)} · Cr ${formatEtb(l.credit)}'),
                          trailing: Text(formatEtb(l.closing), style: const TextStyle(fontWeight: FontWeight.w600)),
                        ),
                    ],
                  ),
                )
              : pb!.when(
                  loading: () => const Center(child: CircularProgressIndicator()),
                  error: (e, _) => ProductsErrorView(
                    error: e,
                    onRetry: () => ref.invalidate(accountingPartnerBalancesProvider((kind: _partnerKind, asOf: _asOf))),
                  ),
                  data: (rep) => ListView(
                    padding: const EdgeInsets.all(12),
                    children: [
                      Card(
                        child: ListTile(
                          title: Text(rep.kind == 'payable' ? 'Total Payable' : 'Total Receivable', style: const TextStyle(fontWeight: FontWeight.w700)),
                          trailing: Text(formatEtb(rep.total), style: const TextStyle(fontWeight: FontWeight.w700)),
                        ),
                      ),
                      for (final r in rep.data)
                        ListTile(
                          title: Text(r.partnerName),
                          trailing: Text(formatEtb(r.balance), style: const TextStyle(fontWeight: FontWeight.w600)),
                        ),
                    ],
                  ),
                ),
        ),
      ],
    );
  }
}

/// A financial statement as sections of account lines with their totals and subtotals.
class FinancialStatementView extends StatelessWidget {
  const FinancialStatementView({super.key, required this.statement, required this.problem});

  final FinancialStatement statement;
  final String problem;

  Widget _total(BuildContext context, StatementTotal t, {bool strong = false}) => Card(
        color: strong ? Theme.of(context).colorScheme.primary.withValues(alpha: 0.08) : null,
        child: ListTile(
          dense: true,
          title: Text(t.label, style: const TextStyle(fontWeight: FontWeight.w700)),
          trailing: Text(formatEtb(t.amount), style: const TextStyle(fontWeight: FontWeight.w700)),
        ),
      );

  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.all(12),
      children: [
        if (!statement.ok)
          Card(
            color: Colors.red.withValues(alpha: 0.1),
            child: Padding(
              padding: const EdgeInsets.all(10),
              child: Text(problem, style: const TextStyle(color: Colors.red, fontWeight: FontWeight.w600)),
            ),
          ),
        for (final s in statement.sections) ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 12, 4, 4),
            child: Text(s.label.toUpperCase(),
                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Colors.grey)),
          ),
          if (s.lines.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(horizontal: 4, vertical: 2),
              child: Text('Nothing in this section.', style: TextStyle(fontSize: 12, color: Colors.grey)),
            ),
          for (final l in s.lines)
            ListTile(
              dense: true,
              title: Text(l.code.isEmpty ? l.name : '${l.code} · ${l.name}',
                  style: TextStyle(fontStyle: l.accountId == null ? FontStyle.italic : FontStyle.normal)),
              trailing: Text(formatEtb(l.amount)),
            ),
          ListTile(
            dense: true,
            title: Text('Total ${s.label.toLowerCase()}', style: const TextStyle(fontWeight: FontWeight.w600)),
            trailing: Text(formatEtb(s.total), style: const TextStyle(fontWeight: FontWeight.w600)),
          ),
          for (final t in statement.totalsAfter(s.key)) _total(context, t),
        ],
        for (final t in statement.closingTotals) _total(context, t, strong: true),
      ],
    );
  }
}

class _SettingsTab extends ConsumerStatefulWidget {
  const _SettingsTab();

  @override
  ConsumerState<_SettingsTab> createState() => _SettingsTabState();
}

class _SettingsTabState extends ConsumerState<_SettingsTab> {
  bool _busy = false;
  SyncRunResult? _lastRun;

  bool _stockBusy = false;

  Future<void> _runStockSync() async {
    setState(() => _stockBusy = true);
    try {
      final res = await ref.read(accountingRepositoryProvider).runStockSync();
      if (!mounted) return;
      ref.invalidate(accountingStockStatusProvider);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(res.problems.isEmpty
            ? 'Stock: ${res.posted} posted, ${res.reversed} reversed'
            : 'Stock: ${res.posted} posted; ${res.problems.length} could not be posted (${res.problems.first})')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.toString()), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _stockBusy = false);
    }
  }

  Future<void> _runSync() async {
    setState(() => _busy = true);
    try {
      final res = await ref.read(accountingRepositoryProvider).runSync();
      if (!mounted) return;
      setState(() => _lastRun = res);
      ref.invalidate(accountingSyncStatusProvider);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Synced: ${res.posted} posted, ${res.reversed} reversed')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.toString()), backgroundColor: Colors.red),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final settings = ref.watch(accountingSettingsProvider);
    final sync = ref.watch(accountingSyncStatusProvider);
    final canSync = auth.hasPermission('run_accounting_sync');

    return settings.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(accountingSettingsProvider)),
      data: (s) {
        if (!s.configured) {
          return const Center(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Text('Accounting is not set up yet. Open Accounting Settings on the web to install the chart.'),
            ),
          );
        }
        return ListView(
          padding: const EdgeInsets.all(12),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Configuration', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 8),
                    Text('Start date: ${s.startDate ?? '—'}'),
                    Text('Lock date: ${s.lockDate ?? 'Unlocked'}'),
                    Text('Auto-post Invoicing: ${s.autoPost ? 'On' : 'Off'}'),
                    Text(s.perpetualInventory
                        ? 'Inventory valuation: Perpetual from ${s.inventoryValuationStart ?? '—'}'
                        : 'Inventory valuation: Manual (stock is not posted)'),
                  ],
                ),
              ),
            ),
            if (s.perpetualInventory) ...[
              const SizedBox(height: 8),
              _StockValuationCard(canSync: canSync, busy: _stockBusy, onRun: _runStockSync),
            ],
            const SizedBox(height: 8),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text('Waiting documents', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                        if (canSync)
                          FilledButton.icon(
                            onPressed: _busy ? null : _runSync,
                            icon: const Icon(Icons.play_arrow),
                            label: const Text('Post now'),
                          ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    sync.when(
                      loading: () => const Text('Checking…'),
                      error: (e, _) => Text(e.toString(), style: const TextStyle(color: Colors.red)),
                      data: (st) => Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          for (final item in st.items)
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: 2),
                              child: Text('${item.label}: ${item.toPost} to post · ${item.toReverse} to reverse'),
                            ),
                        ],
                      ),
                    ),
                    if (_lastRun != null) ...[
                      const Divider(),
                      Text('Last run: ${_lastRun!.posted} posted, ${_lastRun!.reversed} reversed'),
                      for (final p in _lastRun!.problems)
                        Text(p, style: const TextStyle(color: Colors.red, fontSize: 12)),
                    ],
                  ],
                ),
              ),
            ),
          ],
        );
      },
    );
  }
}

/// Inventory valuation in the ledger: what waits, the opening stock and the inventory account check.
class _StockValuationCard extends ConsumerWidget {
  const _StockValuationCard({required this.canSync, required this.busy, required this.onRun});

  final bool canSync;
  final bool busy;
  final VoidCallback onRun;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final status = ref.watch(accountingStockStatusProvider);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                const Text('Inventory valuation', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                if (canSync)
                  FilledButton.icon(
                    onPressed: busy ? null : onRun,
                    icon: const Icon(Icons.inventory_2_outlined),
                    label: const Text('Post stock'),
                  ),
              ],
            ),
            const SizedBox(height: 8),
            status.when(
              loading: () => const Text('Checking…'),
              error: (e, _) => Text(e.toString(), style: const TextStyle(color: Colors.red)),
              data: (st) => Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  for (final item in st.items)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 2),
                      child: Text('${item.label}: ${item.toPost} to post · ${item.toReverse} to reverse'),
                    ),
                  Text('Waiting for the valuation engine: ${st.waitingValuation} move(s)'),
                  if (st.openingStart != null)
                    Text(
                      'Opening stock on ${st.openingStart}: ${formatEtb(st.openingValue)} · '
                      '${!st.openingPosted ? 'not posted (post it on the web)' : st.openingUpToDate ? 'posted' : 'out of date (post it again on the web)'}',
                    ),
                  if (st.ledgerValue != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 6),
                      child: Text(
                        st.matches
                            ? 'Inventory account matches the stock value (${formatEtb(st.ledgerValue!)})'
                            : 'Inventory account ${formatEtb(st.ledgerValue!)} · stock ${formatEtb(st.stockValue ?? 0)} · difference ${formatEtb(st.difference ?? 0)}',
                        style: TextStyle(
                          fontWeight: FontWeight.w600,
                          color: st.matches ? AppColors.success : AppColors.warning,
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Detail screen for a single Journal Entry (/accounting/entries/:id) with Post & Reverse.
class JournalEntryDetailScreen extends ConsumerStatefulWidget {
  final String id;
  const JournalEntryDetailScreen({super.key, required this.id});

  @override
  ConsumerState<JournalEntryDetailScreen> createState() => _JournalEntryDetailScreenState();
}

class _JournalEntryDetailScreenState extends ConsumerState<JournalEntryDetailScreen> {
  bool _busy = false;

  Future<void> _post() async {
    setState(() => _busy = true);
    try {
      await ref.read(accountingRepositoryProvider).postEntry(widget.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Journal entry posted')));
      ref.invalidate(accountingEntryDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Colors.red));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _reverse() async {
    final reasonCtrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Reverse entry'),
        content: TextField(
          controller: reasonCtrl,
          decoration: const InputDecoration(labelText: 'Reason (optional)', border: OutlineInputBorder()),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Reverse')),
        ],
      ),
    );
    final reason = reasonCtrl.text.trim();
    reasonCtrl.dispose();
    if (ok != true || !mounted) return;

    setState(() => _busy = true);
    try {
      await ref.read(accountingRepositoryProvider).reverseEntry(widget.id, reason: reason);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Journal entry reversed')));
      ref.invalidate(accountingEntryDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Colors.red));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final detail = ref.watch(accountingEntryDetailProvider(widget.id));

    return Scaffold(
      appBar: AppBar(title: Text(detail.asData?.value.row.displayName ?? 'Journal entry')),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(accountingEntryDetailProvider(widget.id))),
        data: (d) {
          final canPost = d.canPost && auth.hasPermission('post_journal_entries');
          final canReverse = d.canReverse && auth.hasPermission('reverse_journal_entries');

          return ListView(
            padding: const EdgeInsets.all(12),
            children: [
              Text('${d.row.journalCode} · ${d.row.journalName}', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
              Text(
                [d.row.entryDate, d.row.state == 'posted' ? 'Posted' : 'Draft', ?d.row.partnerName, ?d.row.ref].join(' · '),
                style: const TextStyle(color: Colors.grey),
              ),
              const SizedBox(height: 10),
              for (final item in d.items)
                Card(
                  child: ListTile(
                    title: Text('${item.accountCode} · ${item.accountName}'),
                    subtitle: Text([?item.partnerName, ?item.label].join(' · ')),
                    trailing: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          item.debit > 0 ? 'Dr ${formatEtb(item.debit)}' : 'Cr ${formatEtb(item.credit)}',
                          style: const TextStyle(fontWeight: FontWeight.w600),
                        ),
                        if (item.currency != null && item.amountCurrency != null)
                          Text(
                            '${formatEtb(item.amountCurrency!.abs())} ${item.currency}',
                            style: TextStyle(fontSize: 12, color: Colors.grey[600]),
                          ),
                      ],
                    ),
                  ),
                ),
              const Divider(),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Total', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                  Text(formatEtb(d.row.amountTotal), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 15)),
                ],
              ),
              const SizedBox(height: 16),
              if (_busy) const LinearProgressIndicator(),
              Wrap(
                spacing: 8,
                children: [
                  if (canPost)
                    FilledButton.icon(onPressed: _busy ? null : _post, icon: const Icon(Icons.check), label: const Text('Post')),
                  if (canReverse)
                    OutlinedButton.icon(onPressed: _busy ? null : _reverse, icon: const Icon(Icons.undo), label: const Text('Reverse')),
                ],
              ),
              const SizedBox(height: 20),
              _EntryAttachmentsSection(
                entryId: widget.id,
                canManage: auth.hasPermission('manage_entry_attachments'),
                isDraft: d.row.state == 'draft',
              ),
            ],
          );
        },
      ),
    );
  }
}

class _EntryAttachmentsSection extends ConsumerStatefulWidget {
  final String entryId;
  final bool canManage;
  /// Documents are attached while the entry is a draft; a posted entry keeps the ones it has.
  final bool isDraft;
  const _EntryAttachmentsSection({required this.entryId, required this.canManage, required this.isDraft});

  @override
  ConsumerState<_EntryAttachmentsSection> createState() => _EntryAttachmentsSectionState();
}

class _EntryAttachmentsSectionState extends ConsumerState<_EntryAttachmentsSection> {
  bool _busy = false;

  String _formatSize(int bytes) {
    if (bytes < 1024) return '$bytes B';
    if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
    return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
  }

  Future<void> _add() async {
    final picked = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: const ['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'docx', 'xlsx', 'pptx', 'doc', 'xls', 'csv', 'txt'],
      withData: true,
    );
    final file = picked?.files.single;
    final bytes = file?.bytes;
    if (file == null || bytes == null || !mounted) return;
    if (bytes.length > 5 * 1024 * 1024) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${file.name} is larger than 5 MB'), backgroundColor: AppColors.error));
      return;
    }

    setState(() => _busy = true);
    try {
      await ref.read(accountingRepositoryProvider).addEntryAttachment(widget.entryId, bytes, file.name);
      if (!mounted) return;
      ref.invalidate(entryAttachmentsProvider(widget.entryId));
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${file.name} attached')));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _remove(EntryAttachment att) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Remove attachment?'),
        content: Text('Remove "${att.fileName}"?'),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Keep')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: AppColors.error),
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Remove'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;

    setState(() => _busy = true);
    try {
      await ref.read(accountingRepositoryProvider).removeEntryAttachment(att.id);
      if (!mounted) return;
      ref.invalidate(entryAttachmentsProvider(widget.entryId));
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Attachment removed')));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final attachments = ref.watch(entryAttachmentsProvider(widget.entryId));
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            const Icon(Icons.attach_file, size: 18, color: Colors.grey),
            const SizedBox(width: 6),
            const Text('Attachments', style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14)),
            const Spacer(),
            if (widget.canManage && widget.isDraft)
              IconButton(
                icon: const Icon(Icons.attach_file, size: 20),
                tooltip: 'Attach a file',
                onPressed: _busy ? null : _add,
              ),
          ],
        ),
        if (_busy) const LinearProgressIndicator(),
        attachments.when(
          loading: () => const Padding(padding: EdgeInsets.all(8), child: Center(child: CircularProgressIndicator(strokeWidth: 2))),
          error: (e, _) => Text(e.toString(), style: const TextStyle(color: AppColors.error, fontSize: 12)),
          data: (items) {
            if (items.isEmpty) {
              return const Padding(
                padding: EdgeInsets.symmetric(vertical: 8),
                child: Text('No attachments.', style: TextStyle(color: Colors.grey, fontSize: 13)),
              );
            }
            return Column(
              children: [
                for (final att in items)
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.description_outlined, size: 20),
                    title: Text(att.fileName, style: const TextStyle(fontSize: 13)),
                    subtitle: Text(_formatSize(att.fileSize), style: const TextStyle(fontSize: 11)),
                    trailing: widget.canManage && widget.isDraft
                        ? IconButton(
                            icon: const Icon(Icons.close, size: 18),
                            tooltip: 'Remove attachment',
                            onPressed: _busy ? null : () => _remove(att),
                          )
                        : null,
                  ),
              ],
            );
          },
        ),
      ],
    );
  }
}
