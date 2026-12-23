import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/accounting_models.dart' show formatEtb;
import '../models/receivables_models.dart';
import '../providers/accounting_providers.dart';

String _iso(DateTime d) => d.toIso8601String().split('T').first;

/// Accounting -> Receivables tab: who owes us (or whom we owe) and how late, each partner's statement,
/// and the follow-up of overdue customers. Reminders are sent only when a person taps send.
class ReceivablesTab extends ConsumerStatefulWidget {
  const ReceivablesTab({super.key});

  @override
  ConsumerState<ReceivablesTab> createState() => _ReceivablesTabState();
}

class _ReceivablesTabState extends ConsumerState<ReceivablesTab> {
  String _view = 'receivable';

  @override
  Widget build(BuildContext context) {
    final asOf = _iso(DateTime.now());
    final followup = _view == 'followup';
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: SizedBox(
            width: double.infinity,
            child: SegmentedButton<String>(
              showSelectedIcon: false,
              segments: const [
                ButtonSegment(value: 'receivable', label: Text('Receivables')),
                ButtonSegment(value: 'payable', label: Text('Payables')),
                ButtonSegment(value: 'followup', label: Text('Follow-up')),
                ButtonSegment(value: 'topay', label: Text('To pay')),
              ],
              selected: {_view},
              onSelectionChanged: (s) => setState(() => _view = s.first),
            ),
          ),
        ),
        Expanded(child: _view == 'topay' ? const _BillsToPayList() : followup ? const _FollowupList() : _AgedList(kind: _view, asOf: asOf)),
      ],
    );
  }
}

class _AgedList extends ConsumerWidget {
  final String kind;
  final String asOf;
  const _AgedList({required this.kind, required this.asOf});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final key = (kind: kind, asOf: asOf);
    final async = ref.watch(agedBalancesProvider(key));
    return async.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(agedBalancesProvider(key))),
      data: (r) => RefreshIndicator(
        onRefresh: () async => ref.invalidate(agedBalancesProvider(key)),
        child: ListView(
          padding: const EdgeInsets.all(12),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(kind == 'payable' ? 'We owe on ${r.asOf}' : 'Owed to us on ${r.asOf}', style: Theme.of(context).textTheme.bodySmall),
                    Text(formatEtb(r.totals.total), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 4),
                    Text('Overdue ${formatEtb(r.totals.overdue)}', style: TextStyle(color: r.totals.overdue > 0 ? AppColors.error : AppColors.success)),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        for (final k in ageBucketKeys)
                          Chip(visualDensity: VisualDensity.compact, label: Text('${ageBucketLabels[k]}: ${formatEtb(r.totals.buckets[k] ?? 0)}')),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            if (r.ledgerMismatch)
              Card(
                color: AppColors.warning.withValues(alpha: 0.12),
                child: ListTile(
                  leading: const Icon(Icons.warning_amber_rounded, color: AppColors.warning),
                  title: const Text('The documents and the accounting ledger differ'),
                  subtitle: Text('Difference ${formatEtb(r.ledgerDifference ?? 0)}. Check it on the web.'),
                ),
              ),
            if (r.rows.isEmpty)
              const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('Nothing open on this date.'))),
            for (final row in r.rows)
              Card(
                child: ListTile(
                  title: Text(row.partnerName),
                  subtitle: Text('${row.documents} open · oldest ${row.worstBucket}${(row.difference ?? 0).abs() > 0.004 ? ' · ledger differs' : ''}'),
                  trailing: Column(
                    mainAxisSize: MainAxisSize.min,
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(formatEtb(row.total), style: const TextStyle(fontWeight: FontWeight.w600)),
                      if (row.overdue > 0) Text('${formatEtb(row.overdue)} late', style: const TextStyle(color: AppColors.error, fontSize: 12)),
                    ],
                  ),
                  onTap: row.partnerId == null
                      ? null
                      : () => Navigator.of(context).push(MaterialPageRoute(
                            builder: (_) => PartnerStatementScreen(partnerId: row.partnerId!, partnerName: row.partnerName, kind: kind),
                          )),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Bills to pay: what is owed to vendors by when it falls due, and the cash going out week by week (paying is done on the web).
class _BillsToPayList extends ConsumerWidget {
  const _BillsToPayList();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(billsToPayProvider);
    return async.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(billsToPayProvider)),
      data: (r) => RefreshIndicator(
        onRefresh: () async => ref.invalidate(billsToPayProvider),
        child: ListView(
          padding: const EdgeInsets.all(12),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('To pay vendors', style: Theme.of(context).textTheme.bodySmall),
                    Text(formatEtb(r.total), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
                    Text('Overdue ${formatEtb(r.overdue)}', style: TextStyle(color: r.overdue > 0 ? AppColors.error : AppColors.success)),
                    const SizedBox(height: 8),
                    Text('Cash going out', style: Theme.of(context).textTheme.titleSmall),
                    for (final w in r.forecast.where((w) => w.amount > 0))
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Row(children: [Expanded(child: Text(w.label)), Text(formatEtb(w.amount))]),
                      ),
                  ],
                ),
              ),
            ),
            if (r.bills.isEmpty) const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('No bills to pay.'))),
            for (final b in r.bills)
              Card(
                child: ListTile(
                  title: Text(b.vendorName),
                  subtitle: Text('${b.name} · ${b.dueText}'),
                  trailing: Text(formatEtb(b.residual),
                      style: TextStyle(fontWeight: FontWeight.w600, color: b.group == 'overdue' ? AppColors.error : null)),
                ),
              ),
            const SizedBox(height: 8),
            Text('Pay bills, alone or in a batch, from Bills to pay on the web.', style: Theme.of(context).textTheme.bodySmall),
          ],
        ),
      ),
    );
  }
}

/// A customer's or vendor's statement: opening balance, every movement with the running balance, closing, what is overdue.
class PartnerStatementScreen extends ConsumerStatefulWidget {
  final String partnerId;
  final String partnerName;
  final String kind;
  const PartnerStatementScreen({super.key, required this.partnerId, required this.partnerName, required this.kind});

  @override
  ConsumerState<PartnerStatementScreen> createState() => _PartnerStatementScreenState();
}

class _PartnerStatementScreenState extends ConsumerState<PartnerStatementScreen> {
  int _months = 3;

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final from = _iso(DateTime(now.year, now.month - _months + 1, 1));
    final key = (partnerId: widget.partnerId, kind: widget.kind, from: from, to: _iso(now));
    final async = ref.watch(partnerStatementProvider(key));
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.partnerName),
        actions: [
          PopupMenuButton<int>(
            tooltip: 'Period',
            icon: const Icon(Icons.date_range),
            initialValue: _months,
            onSelected: (m) => setState(() => _months = m),
            itemBuilder: (_) => const [
              PopupMenuItem(value: 1, child: Text('This month')),
              PopupMenuItem(value: 3, child: Text('Last 3 months')),
              PopupMenuItem(value: 6, child: Text('Last 6 months')),
              PopupMenuItem(value: 12, child: Text('Last 12 months')),
            ],
          ),
        ],
      ),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(partnerStatementProvider(key))),
        data: (s) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(partnerStatementProvider(key)),
          child: ListView(
            padding: const EdgeInsets.all(12),
            children: [
              Text('Statement ${s.from} to ${s.to}', style: Theme.of(context).textTheme.bodySmall),
              ListTile(dense: true, title: const Text('Opening balance'), trailing: Text(formatEtb(s.opening))),
              const Divider(height: 1),
              if (s.lines.isEmpty) const Padding(padding: EdgeInsets.all(16), child: Text('No movements in this period.')),
              for (final l in s.lines)
                ListTile(
                  dense: true,
                  title: Text('${l.label} ${l.reference}'),
                  subtitle: Text([l.date, if (l.dueDate != null) 'due ${l.dueDate}', if (l.memo != null) l.memo!].join(' · ')),
                  trailing: Column(
                    mainAxisSize: MainAxisSize.min,
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(l.amountText, style: TextStyle(color: l.increase > 0 ? null : AppColors.success)),
                      Text(formatEtb(l.balance), style: Theme.of(context).textTheme.bodySmall),
                    ],
                  ),
                ),
              const Divider(height: 1),
              ListTile(
                title: Text('Closing balance on ${s.to}', style: const TextStyle(fontWeight: FontWeight.w700)),
                trailing: Text(formatEtb(s.closing), style: const TextStyle(fontWeight: FontWeight.w700)),
              ),
              if (s.overdue.isNotEmpty) ...[
                const SizedBox(height: 8),
                Text('Overdue', style: Theme.of(context).textTheme.titleSmall),
                for (final o in s.overdue)
                  ListTile(
                    dense: true,
                    title: Text(o.name),
                    subtitle: Text('${o.daysOverdue} days overdue${o.dueDate == null ? '' : ' · due ${o.dueDate}'}'),
                    trailing: Text(formatEtb(o.open), style: const TextStyle(color: AppColors.error)),
                  ),
              ],
              const SizedBox(height: 8),
              Text('Print or email the statement from the web.', style: Theme.of(context).textTheme.bodySmall),
            ],
          ),
        ),
      ),
    );
  }
}

class _FollowupList extends ConsumerStatefulWidget {
  const _FollowupList();

  @override
  ConsumerState<_FollowupList> createState() => _FollowupListState();
}

class _FollowupListState extends ConsumerState<_FollowupList> {
  bool _onlyDue = true;

  @override
  Widget build(BuildContext context) {
    final canAct = ref.watch(authProvider).hasPermission('manage_payment_followups');
    final async = ref.watch(followupsProvider(_onlyDue));
    return async.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(followupsProvider(_onlyDue))),
      data: (f) => RefreshIndicator(
        onRefresh: () async => ref.invalidate(followupsProvider(_onlyDue)),
        child: ListView(
          padding: const EdgeInsets.all(12),
          children: [
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Only customers due for a follow-up'),
              subtitle: Text('${f.dueCount} due · ${formatEtb(f.overdueTotal)} overdue'),
              value: _onlyDue,
              onChanged: (v) => setState(() => _onlyDue = v),
            ),
            if (f.rows.isEmpty) const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('No overdue customers to follow up.'))),
            for (final row in f.rows)
              Card(
                child: ListTile(
                  leading: Icon(row.due ? Icons.notifications_active_outlined : Icons.check_circle_outline,
                      color: row.due ? AppColors.warning : AppColors.success),
                  title: Text(row.partnerName),
                  subtitle: Text(row.summary),
                  trailing: Text(formatEtb(row.overdue), style: const TextStyle(color: AppColors.error, fontWeight: FontWeight.w600)),
                  onTap: canAct ? () => _openAction(row) : null,
                ),
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _openAction(FollowupRow row) async {
    final saved = await showModalBottomSheet<FollowupResult>(
      context: context,
      isScrollControlled: true,
      builder: (_) => FollowupActionSheet(row: row),
    );
    if (saved == null || !mounted) return;
    ref.invalidate(followupsProvider(_onlyDue));
    final text = saved.status == 'failed'
        ? 'Not sent: ${saved.error ?? 'the mail server refused it'}'
        : saved.status == 'sent'
            ? 'Reminder sent to ${saved.sentTo}'
            : 'Follow-up saved';
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(text)));
  }
}

/// Follow up one customer: send the email reminder (prefilled with the level's text), or log a call or a note.
class FollowupActionSheet extends ConsumerStatefulWidget {
  final FollowupRow row;
  const FollowupActionSheet({super.key, required this.row});

  @override
  ConsumerState<FollowupActionSheet> createState() => _FollowupActionSheetState();
}

class _FollowupActionSheetState extends ConsumerState<FollowupActionSheet> {
  late String _action = widget.row.levelAction == 'call' || widget.row.levelAction == 'note' ? widget.row.levelAction! : 'email';
  late final _to = TextEditingController(text: widget.row.email ?? '');
  late final _message = TextEditingController(text: widget.row.reminderText);
  final _note = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _to.dispose();
    _message.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final email = _action == 'email';
    if (email && !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(_to.text.trim())) {
      setState(() => _error = 'Enter the email address to send to.');
      return;
    }
    if (!email && _note.text.trim().isEmpty) {
      setState(() => _error = 'Write what was said or agreed.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final r = await ref.read(receivablesRepositoryProvider).act(
            widget.row.partnerId,
            action: _action,
            levelId: widget.row.levelId,
            sendTo: email ? _to.text : null,
            message: email ? _message.text : null,
            note: email ? null : _note.text,
          );
      if (mounted) Navigator.of(context).pop(r);
    } catch (e) {
      if (mounted) setState(() => _error = '$e');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final email = _action == 'email';
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Follow up ${widget.row.partnerName}', style: Theme.of(context).textTheme.titleMedium),
            Text('${formatEtb(widget.row.overdue)} overdue · ${widget.row.overdueDocuments} documents', style: Theme.of(context).textTheme.bodySmall),
            const SizedBox(height: 12),
            SegmentedButton<String>(
              showSelectedIcon: false,
              segments: const [
                ButtonSegment(value: 'email', label: Text('Email'), icon: Icon(Icons.email_outlined)),
                ButtonSegment(value: 'call', label: Text('Call'), icon: Icon(Icons.phone_outlined)),
                ButtonSegment(value: 'note', label: Text('Note'), icon: Icon(Icons.sticky_note_2_outlined)),
              ],
              selected: {_action},
              onSelectionChanged: (s) => setState(() {
                _action = s.first;
                _error = null;
              }),
            ),
            const SizedBox(height: 12),
            if (email) ...[
              TextField(controller: _to, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Send to')),
              const SizedBox(height: 8),
              TextField(controller: _message, minLines: 3, maxLines: 8, decoration: const InputDecoration(labelText: 'Message')),
              const SizedBox(height: 4),
              Text('The open documents are listed under the message.', style: Theme.of(context).textTheme.bodySmall),
            ] else ...[
              if (_action == 'call' && widget.row.phone != null) Text('Phone: ${widget.row.phone}'),
              TextField(controller: _note, minLines: 2, maxLines: 6, decoration: const InputDecoration(labelText: 'What was said or agreed')),
            ],
            if (_error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error!, style: const TextStyle(color: AppColors.error))),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _busy ? null : _save,
              child: Text(_busy ? 'Saving…' : (email ? 'Send reminder' : 'Save')),
            ),
          ],
        ),
      ),
    );
  }
}
