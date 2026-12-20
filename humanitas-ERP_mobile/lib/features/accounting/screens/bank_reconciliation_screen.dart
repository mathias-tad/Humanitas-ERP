import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/accounting_models.dart' show formatEtb;
import '../models/bank_models.dart';
import '../providers/accounting_providers.dart';

/// Accounting -> Bank tab: bank and cash journals with their book balance, and their statements.
/// Statements are imported on the web (CSV); here they are reviewed and matched.
class BankTab extends ConsumerStatefulWidget {
  const BankTab({super.key});

  @override
  ConsumerState<BankTab> createState() => _BankTabState();
}

class _BankTabState extends ConsumerState<BankTab> {
  String? _journalId;

  @override
  Widget build(BuildContext context) {
    final journals = ref.watch(bankJournalsProvider);
    return journals.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(bankJournalsProvider)),
      data: (list) {
        if (list.isEmpty) {
          return const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('No bank or cash journal yet.')));
        }
        final current = list.firstWhere((j) => j.id == _journalId, orElse: () => list.first);
        final statements = ref.watch(bankStatementsProvider(current.id));
        return RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(bankJournalsProvider);
            ref.invalidate(bankStatementsProvider(current.id));
          },
          child: ListView(
            padding: const EdgeInsets.all(12),
            children: [
              // Cards take the height of their text (no fixed height that larger fonts could overflow).
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    for (final j in list)
                      Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: _JournalCard(journal: j, selected: j.id == current.id, onTap: () => setState(() => _journalId = j.id)),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              const Text('Statements', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 4),
              statements.when(
                loading: () => Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator())),
                error: (e, _) => Text(e.toString(), style: TextStyle(color: Theme.of(context).colorScheme.error)),
                data: (rows) => rows.isEmpty
                    ? const Padding(
                        padding: EdgeInsets.all(16),
                        child: Text('No statements yet. Import the bank\'s CSV on the web (Accounting -> Bank Reconciliation).'),
                      )
                    : Column(
                        children: [
                          for (final s in rows)
                            Card(
                              child: ListTile(
                                title: Text(s.name, style: const TextStyle(fontWeight: FontWeight.w600)),
                                subtitle: Text('${s.date} · ${s.reconciledCount}/${s.lineCount} matched · end ${formatEtb(s.balanceEnd)}'),
                                trailing: Chip(
                                  label: Text(s.confirmed ? 'Confirmed' : 'Open', style: const TextStyle(fontSize: 11)),
                                  visualDensity: VisualDensity.compact,
                                ),
                                onTap: () => Navigator.of(context).push(
                                  MaterialPageRoute(builder: (_) => BankStatementScreen(statementId: s.id)),
                                ),
                              ),
                            ),
                        ],
                      ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _JournalCard extends StatelessWidget {
  const _JournalCard({required this.journal, required this.selected, required this.onTap});

  final BankJournal journal;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        width: 200,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: selected ? scheme.primary : scheme.outlineVariant, width: selected ? 2 : 1),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('${journal.name} (${journal.code})', style: const TextStyle(fontWeight: FontWeight.w700), overflow: TextOverflow.ellipsis),
            const SizedBox(height: 4),
            const Text('In the books', style: TextStyle(fontSize: 11)),
            Text(formatEtb(journal.bookBalance), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
            const SizedBox(height: 6),
            Text(
              journal.linesToReconcile > 0 ? '${journal.linesToReconcile} line(s) to match' : 'All matched',
              style: TextStyle(fontSize: 11, color: journal.linesToReconcile > 0 ? AppColors.warning : AppColors.success),
            ),
          ],
        ),
      ),
    );
  }
}

/// One statement: its lines, match a line with payments, match automatically, confirm.
class BankStatementScreen extends ConsumerStatefulWidget {
  const BankStatementScreen({super.key, required this.statementId});

  final String statementId;

  @override
  ConsumerState<BankStatementScreen> createState() => _BankStatementScreenState();
}

class _BankStatementScreenState extends ConsumerState<BankStatementScreen> {
  bool _busy = false;

  Future<void> _run(Future<void> Function() fn, String done) async {
    setState(() => _busy = true);
    try {
      await fn();
      ref.invalidate(bankStatementProvider(widget.statementId));
      ref.invalidate(bankJournalsProvider);
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(done)));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final canEdit = ref.watch(authProvider).hasPermission('reconcile_bank_statements');
    final st = ref.watch(bankStatementProvider(widget.statementId));
    final repo = ref.read(bankRepositoryProvider);
    return Scaffold(
      appBar: AppBar(
        title: Text(st.valueOrNull?.summary.name ?? 'Statement'),
        actions: [
          if (canEdit && st.valueOrNull?.summary.confirmed == false) ...[
            IconButton(
              tooltip: 'Match automatically',
              icon: const Icon(Icons.auto_fix_high),
              onPressed: _busy
                  ? null
                  : () => _run(() async {
                        final n = await repo.autoReconcile(widget.statementId);
                        if (n == 0 && mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('Nothing could be matched for sure; match the rest by hand')),
                          );
                        }
                      }, 'Automatic matching done'),
            ),
            IconButton(
              tooltip: 'Confirm the statement',
              icon: const Icon(Icons.lock_outline),
              onPressed: _busy || st.valueOrNull?.problem != null ? null : () => _run(() => repo.confirm(widget.statementId), 'Statement confirmed'),
            ),
          ],
        ],
      ),
      body: st.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(bankStatementProvider(widget.statementId))),
        data: (s) => ListView(
          padding: const EdgeInsets.all(12),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Start ${formatEtb(s.summary.balanceStart)} + lines ${formatEtb(s.linesTotal)} = ${formatEtb(s.computedEnd)}'),
                    Text('Bank end balance ${formatEtb(s.summary.balanceEnd)}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    Text('${s.summary.reconciledCount} of ${s.lines.length} lines matched'),
                    if (s.problem != null && !s.summary.confirmed)
                      Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Text(s.problem!, style: const TextStyle(color: AppColors.warning, fontWeight: FontWeight.w600)),
                      ),
                  ],
                ),
              ),
            ),
            for (final l in s.lines)
              Card(
                color: l.needsReview ? Theme.of(context).colorScheme.error.withValues(alpha: 0.08) : null,
                child: ListTile(
                  title: Text(l.label, maxLines: 2, overflow: TextOverflow.ellipsis),
                  subtitle: Text([l.date, if (l.ref != null) l.ref!, if (l.partner != null) l.partner!].join(' · ')),
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        formatEtb(l.amount),
                        style: TextStyle(fontWeight: FontWeight.w700, color: l.amount < 0 ? Theme.of(context).colorScheme.error : AppColors.success),
                      ),
                      Text(
                        l.needsReview ? 'Entry reversed: redo' : l.reconciled ? 'Matched' : 'To match',
                        style: TextStyle(fontSize: 11, color: l.needsReview ? Theme.of(context).colorScheme.error : l.reconciled ? AppColors.success : AppColors.warning),
                      ),
                    ],
                  ),
                  onTap: !canEdit || s.summary.confirmed
                      ? null
                      : l.matchCount > 0
                          ? () => _run(() => repo.unreconcile(l.id), 'Match undone')
                          : () => _openMatch(l),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _openMatch(BankStatementLine line) async {
    final ids = await showModalBottomSheet<List<String>>(
      context: context,
      isScrollControlled: true,
      builder: (_) => BankMatchSheet(line: line),
    );
    if (ids == null || ids.isEmpty) return;
    await _run(() => ref.read(bankRepositoryProvider).reconcile(line.id, ids), 'Line matched');
  }
}

/// Choose the payments that make up a bank line. Fees and interest (a difference to post) are done on the web.
class BankMatchSheet extends ConsumerStatefulWidget {
  const BankMatchSheet({super.key, required this.line});

  final BankStatementLine line;

  @override
  ConsumerState<BankMatchSheet> createState() => _BankMatchSheetState();
}

class _BankMatchSheetState extends ConsumerState<BankMatchSheet> {
  final Map<String, BankCandidate> _chosen = {};
  List<BankCandidate>? _list;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load('');
  }

  Future<void> _load(String q) async {
    try {
      final list = await ref.read(bankRepositoryProvider).candidates(widget.line.id, q: q);
      if (mounted) setState(() => _list = list);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final left = remainderCents(widget.line.amount, _chosen.values);
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: SizedBox(
          height: MediaQuery.of(context).size.height * 0.75,
          child: Column(
            children: [
              ListTile(
                title: Text('Match ${formatEtb(widget.line.amount)}', style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text(widget.line.label, maxLines: 2),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: TextField(
                  decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Payment number, reference or name'),
                  onSubmitted: _load,
                ),
              ),
              Expanded(
                child: _error != null
                    ? Center(child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)))
                    : _list == null
                        ? const Center(child: CircularProgressIndicator())
                        : _list!.isEmpty
                            ? const Center(child: Text('No open payment fits. Fees and interest are posted on the web.'))
                            : ListView(
                                children: [
                                  for (final c in _list!)
                                    CheckboxListTile(
                                      value: _chosen.containsKey(c.id),
                                      onChanged: (v) => setState(() {
                                        if (v == true) {
                                          _chosen[c.id] = c;
                                        } else {
                                          _chosen.remove(c.id);
                                        }
                                      }),
                                      title: Text('${c.entryName}${c.exact ? ' · same amount' : ''}'),
                                      subtitle: Text([c.date, if (c.partner != null) c.partner!, if (c.ref != null) c.ref!].join(' · ')),
                                      secondary: Text(formatEtb(c.amount)),
                                    ),
                                ],
                              ),
              ),
              Padding(
                padding: const EdgeInsets.all(12),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        left == 0 ? 'Adds up' : 'Left ${formatEtb(left / 100)}',
                        style: TextStyle(fontWeight: FontWeight.w700, color: left == 0 ? AppColors.success : AppColors.warning),
                      ),
                    ),
                    FilledButton(
                      onPressed: _chosen.isEmpty || left != 0 ? null : () => Navigator.of(context).pop(_chosen.keys.toList()),
                      child: const Text('Match'),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
