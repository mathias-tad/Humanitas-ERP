import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/printing/print_format.dart' show money;
import '../../../core/providers/auth_provider.dart';
import '../models/subscription_models.dart';
import '../providers/subscriptions_providers.dart';

final _dateFmt = DateFormat('d MMM y');

Color _stateColor(BuildContext context, String state) => switch (state) {
      'active' => Colors.green,
      'paused' => Colors.orange,
      'to_renew' => Colors.amber.shade700,
      'closed' => Theme.of(context).colorScheme.onSurfaceVariant,
      _ => Theme.of(context).colorScheme.primary,
    };

class SubscriptionsScreen extends ConsumerStatefulWidget {
  const SubscriptionsScreen({super.key});

  @override
  ConsumerState<SubscriptionsScreen> createState() => _SubscriptionsScreenState();
}

class _SubscriptionsScreenState extends ConsumerState<SubscriptionsScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _term = '';
  String? _stateFilter;

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  ({String? state, String search}) get _query => (state: _stateFilter, search: _term);

  Future<void> _open(String id) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => SubscriptionDetailScreen(id: id)));
    if (!mounted) return;
    ref.invalidate(subscriptionPagesProvider);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('sales') || !auth.hasPermission('view_subscriptions')) {
      return Scaffold(appBar: AppBar(title: const Text('Subscriptions')), body: const Center(child: Text('Access denied')));
    }
    final pages = ref.watch(subscriptionPagesProvider(_query));
    return Scaffold(
      appBar: AppBar(
        title: const Text('Subscriptions'),
        actions: [
          IconButton(
            tooltip: 'MRR Dashboard',
            icon: const Icon(Icons.bar_chart),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const MrrDashboardScreen())),
          ),
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: SegmentedButton<String?>(
              segments: const [
                ButtonSegment(value: null, label: Text('All')),
                ButtonSegment(value: 'active', label: Text('Active')),
                ButtonSegment(value: 'to_renew', label: Text('To renew')),
                ButtonSegment(value: 'paused', label: Text('Paused')),
              ],
              selected: {_stateFilter},
              onSelectionChanged: (s) => setState(() => _stateFilter = s.first),
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            child: TextField(
              controller: _search,
              decoration: const InputDecoration(hintText: 'Search subscriptions…', prefixIcon: Icon(Icons.search), isDense: true),
              onChanged: (v) {
                _debounce?.cancel();
                _debounce = Timer(const Duration(milliseconds: 400), () {
                  if (mounted) setState(() => _term = v.trim());
                });
              },
            ),
          ),
          Expanded(
            child: pages.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => Center(child: Text('Error: $e')),
              data: (data) {
                if (data.items.isEmpty) return const Center(child: Text('No subscriptions found'));
                return RefreshIndicator(
                  onRefresh: () => ref.read(subscriptionPagesProvider(_query).notifier).refresh(),
                  child: NotificationListener<ScrollNotification>(
                    onNotification: (n) {
                      if (n is ScrollEndNotification && n.metrics.extentAfter < 300 && data.hasMore) {
                        ref.read(subscriptionPagesProvider(_query).notifier).loadMore();
                      }
                      return false;
                    },
                    child: ListView.builder(
                      itemCount: data.items.length + (data.hasMore ? 1 : 0),
                      itemBuilder: (ctx, i) {
                        if (i >= data.items.length) {
                          return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()));
                        }
                        final sub = data.items[i];
                        return ListTile(
                          leading: CircleAvatar(backgroundColor: _stateColor(context, sub.state), child: Text(sub.stateLabel[0], style: TextStyle(color: Colors.white))),
                          title: Text(sub.name ?? sub.id.substring(0, 8)),
                          subtitle: Text(sub.subtitle),
                          trailing: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Text(sub.stateLabel, style: TextStyle(color: _stateColor(context, sub.state), fontWeight: FontWeight.w600, fontSize: 12)),
                              if (sub.nextInvoiceDate != null) Text(_dateFmt.format(sub.nextInvoiceDate!), style: TextStyle(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                            ],
                          ),
                          onTap: () => _open(sub.id),
                        );
                      },
                    ),
                  ),
                );
              },
            ),
          ),
          pages.whenOrNull(data: (d) => Padding(
                padding: const EdgeInsets.all(8),
                child: Text('Showing ${d.items.length} of ${d.total}', style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
              )) ??
              const SizedBox.shrink(),
        ],
      ),
    );
  }
}

class SubscriptionDetailScreen extends ConsumerWidget {
  final String id;
  const SubscriptionDetailScreen({super.key, required this.id});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    final detail = ref.watch(subscriptionDetailProvider(id));
    return Scaffold(
      appBar: AppBar(title: const Text('Subscription')),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Error: $e')),
        data: (d) {
          final actions = d.actions(auth.hasPermission);
          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(subscriptionDetailProvider(id)),
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(child: Text(d.row.name ?? id.substring(0, 8), style: Theme.of(context).textTheme.titleLarge)),
                        Chip(label: Text(d.row.stateLabel), backgroundColor: _stateColor(context, d.row.state).withValues(alpha: 0.15)),
                      ]),
                      const SizedBox(height: 8),
                      Text(d.row.customerName, style: const TextStyle(fontSize: 15)),
                      const SizedBox(height: 4),
                      Text('${d.row.recurrenceLabel} · ${d.billingMode == 'advance' ? 'Billed in advance' : 'Billed in arrears'}'),
                      if (d.row.startDate != null) Text('Start: ${_dateFmt.format(d.row.startDate!)}'),
                      if (d.row.endDate != null) Text('End: ${_dateFmt.format(d.row.endDate!)}'),
                      if (d.row.nextInvoiceDate != null) Text('Next invoice: ${_dateFmt.format(d.row.nextInvoiceDate!)}'),
                      const SizedBox(height: 8),
                      Text('MRR: ${money(d.row.mrr)} ${d.row.currency}', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16)),
                    ]),
                  ),
                ),
                if (actions.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    children: actions.map((a) => ElevatedButton(
                          onPressed: () => _runAction(context, ref, a, d),
                          child: Text(_actionLabel(a)),
                        )).toList(),
                  ),
                ],
                SizedBox(height: 16),
                Text('Lines', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 4),
                ...d.lines.map((l) => ListTile(
                      dense: true,
                      title: Text(l.name),
                      subtitle: Text(l.detail),
                      trailing: Text('${money(l.quantity * l.unitPrice)} ${d.row.currency}'),
                    )),
                if (d.invoices.isNotEmpty) ...[
                  SizedBox(height: 16),
                  Text('Invoices', style: Theme.of(context).textTheme.titleMedium),
                  const SizedBox(height: 4),
                  ...d.invoices.map((inv) => ListTile(
                        dense: true,
                        title: Text(inv.invoiceName ?? inv.id.substring(0, 8)),
                        subtitle: Text([
                          if (inv.periodStart != null) '${_dateFmt.format(inv.periodStart!)} – ${inv.periodEnd != null ? _dateFmt.format(inv.periodEnd!) : ''}',
                          if (inv.isProrated) 'Prorated',
                          inv.invoiceState ?? '',
                        ].where((s) => s.isNotEmpty).join(' · ')),
                        trailing: Text('${money(inv.invoiceAmount)} ${d.row.currency}'),
                      )),
                ],
                if (d.row.lastInvoiceError != null) ...[
                  const SizedBox(height: 8),
                  Card(
                    color: Colors.red.shade50,
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Row(children: [
                        const Icon(Icons.error_outline, color: Colors.red, size: 20),
                        const SizedBox(width: 8),
                        Expanded(child: Text(d.row.lastInvoiceError!, style: const TextStyle(color: Colors.red))),
                      ]),
                    ),
                  ),
                ],
              ],
            ),
          );
        },
      ),
    );
  }

  String _actionLabel(String a) => switch (a) {
        'activate' => 'Activate',
        'invoice' => 'Generate invoice',
        'pause' => 'Pause',
        'resume' => 'Resume',
        'close' => 'Close',
        'renew' => 'Renew',
        _ => a,
      };

  Future<void> _runAction(BuildContext context, WidgetRef ref, String action, SubscriptionDetail d) async {
    final repo = ref.read(subscriptionsRepositoryProvider);
    final messenger = ScaffoldMessenger.of(context);
    try {
      switch (action) {
        case 'activate':
          await repo.activate(id);
          messenger.showSnackBar(const SnackBar(content: Text('Subscription activated')));
        case 'pause':
          await repo.pause(id);
          messenger.showSnackBar(const SnackBar(content: Text('Subscription paused')));
        case 'resume':
          await repo.activate(id);
          messenger.showSnackBar(const SnackBar(content: Text('Subscription resumed')));
        case 'invoice':
          await repo.generateInvoice(id);
          messenger.showSnackBar(const SnackBar(content: Text('Invoice generated')));
        case 'renew':
          await repo.renew(id);
          messenger.showSnackBar(const SnackBar(content: Text('Subscription renewed')));
        case 'close':
          final reason = await showDialog<String>(
            context: context,
            builder: (ctx) => SimpleDialog(
              title: const Text('Close subscription'),
              children: closeReasonLabels.entries
                  .map((e) => SimpleDialogOption(onPressed: () => Navigator.pop(ctx, e.key), child: Text(e.value)))
                  .toList(),
            ),
          );
          if (reason == null) return;
          await repo.close(id, reason: reason);
          messenger.showSnackBar(const SnackBar(content: Text('Subscription closed')));
      }
      ref.invalidate(subscriptionDetailProvider(id));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e')));
    }
  }
}

class MrrDashboardScreen extends ConsumerWidget {
  const MrrDashboardScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mrr = ref.watch(subscriptionMrrProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('MRR Dashboard')),
      body: mrr.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Error: $e')),
        data: (data) => ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Row(children: [
              _KpiCard(label: 'MRR', value: money(data.totalMrr)),
              const SizedBox(width: 8),
              _KpiCard(label: 'ARR', value: money(data.totalArr)),
            ]),
            const SizedBox(height: 8),
            Row(children: [
              _KpiCard(label: 'Active', value: data.activeCount.toString()),
              const SizedBox(width: 8),
              _KpiCard(label: 'To renew', value: data.toRenewCount.toString()),
              const SizedBox(width: 8),
              _KpiCard(label: 'Paused', value: data.pausedCount.toString()),
            ]),
            SizedBox(height: 16),
            Text('Monthly breakdown', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
            ...data.months.map((m) => Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(m.month, style: const TextStyle(fontWeight: FontWeight.w600)),
                      const SizedBox(height: 4),
                      Wrap(spacing: 16, children: [
                        _Metric('Net', m.netMrr, Colors.blue),
                        _Metric('New', m.newMrr, Colors.green),
                        _Metric('Expansion', m.expansionMrr, Colors.teal),
                        _Metric('Contraction', m.contractionMrr, Colors.orange),
                        _Metric('Churn', m.churnMrr, Colors.red),
                      ]),
                    ]),
                  ),
                )),
          ],
        ),
      ),
    );
  }
}

class _KpiCard extends StatelessWidget {
  final String label;
  final String value;
  const _KpiCard({required this.label, required this.value});
  @override
  Widget build(BuildContext context) => Expanded(
        child: Card(
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
            child: Column(children: [
              Text(value, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
              SizedBox(height: 4),
              Text(label, style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
            ]),
          ),
        ),
      );
}

class _Metric extends StatelessWidget {
  final String label;
  final double value;
  final Color color;
  const _Metric(this.label, this.value, this.color);
  @override
  Widget build(BuildContext context) => Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(money(value), style: TextStyle(color: color, fontWeight: FontWeight.w600)),
          Text(label, style: const TextStyle(fontSize: 11)),
        ],
      );
}
