import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/printing/print_format.dart' show money;
import '../../../core/providers/auth_provider.dart';
import '../models/purchasing_round3_models.dart';
import '../providers/purchasing_providers.dart';

final _dateFmt = DateFormat('d MMM y');

Color _stateColor(String state) => switch (state) {
      'to_approve' => Colors.amber.shade800,
      'approved' => Colors.green,
      'rejected' => Colors.red,
      'done' => Colors.deepPurple,
      'cancelled' => Colors.red.shade300,
      _ => Colors.blueGrey,
    };

Color _priorityColor(String? priority) => switch (priority) {
      'urgent' => Colors.red,
      'low' => Colors.grey,
      _ => Colors.blue,
    };

class PurchaseRequisitionsScreen extends ConsumerStatefulWidget {
  const PurchaseRequisitionsScreen({super.key});

  @override
  ConsumerState<PurchaseRequisitionsScreen> createState() => _PurchaseRequisitionsScreenState();
}

class _PurchaseRequisitionsScreenState extends ConsumerState<PurchaseRequisitionsScreen> {
  final _searchCtrl = TextEditingController();
  Timer? _debounce;
  String _state = '';

  @override
  void dispose() {
    _debounce?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      ref.read(requisitionsPagerProvider.notifier).search(value.trim());
    });
  }

  void _onStateChanged(String s) {
    if (s == _state) return;
    setState(() => _state = s);
    ref.read(requisitionsPagerProvider.notifier).filterState(s);
  }

  Future<void> _openDetail(RequisitionRow row) async {
    await Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => _RequisitionDetailScreen(id: row.id),
    ));
    if (mounted) ref.invalidate(requisitionsPagerProvider);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('purchasing') || !auth.hasPermission('view_purchase_requisitions')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Purchase Requisitions')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final page = ref.watch(requisitionsPagerProvider);
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Purchase Requisitions')),
      floatingActionButton: auth.hasPermission('create_purchase_requisitions')
          ? FloatingActionButton(
              onPressed: () {},
              tooltip: 'New requisition',
              child: const Icon(Icons.add),
            )
          : null,
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: Row(children: [
              for (final entry in const [
                ('', 'All'),
                ('draft', 'Draft'),
                ('to_approve', 'To Approve'),
                ('approved', 'Approved'),
                ('rejected', 'Rejected'),
                ('done', 'Done'),
                ('cancelled', 'Cancelled'),
              ])
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ChoiceChip(
                    label: Text(entry.$2),
                    selected: _state == entry.$1,
                    onSelected: (_) => _onStateChanged(entry.$1),
                  ),
                ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            child: TextField(
              controller: _searchCtrl,
              decoration: InputDecoration(
                hintText: 'Search requisitions...',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: _searchCtrl.text.isNotEmpty
                    ? IconButton(
                        icon: const Icon(Icons.clear),
                        tooltip: 'Clear search',
                        onPressed: () {
                          _searchCtrl.clear();
                          ref.read(requisitionsPagerProvider.notifier).search('');
                        },
                      )
                    : null,
                isDense: true,
              ),
              onChanged: _onSearchChanged,
            ),
          ),
          Expanded(
            child: page.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => Center(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Text('$e', style: TextStyle(color: theme.colorScheme.error)),
                ),
              ),
              data: (data) {
                if (data.data.isEmpty) {
                  return RefreshIndicator(
                    onRefresh: () async => ref.read(requisitionsPagerProvider.notifier).refresh(),
                    child: ListView(children: [
                      const SizedBox(height: 80),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 32),
                        child: Text(
                          _searchCtrl.text.isNotEmpty ? 'Nothing matches this search.' : 'No purchase requisitions yet.',
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ]),
                  );
                }
                return RefreshIndicator(
                  onRefresh: () async => ref.read(requisitionsPagerProvider.notifier).refresh(),
                  child: NotificationListener<ScrollNotification>(
                    onNotification: (n) {
                      if (n is ScrollEndNotification && n.metrics.extentAfter < 200 && data.hasMore) {
                        ref.read(requisitionsPagerProvider.notifier).loadMore();
                      }
                      return false;
                    },
                    child: ListView.builder(
                      padding: const EdgeInsets.only(bottom: 80),
                      itemCount: data.data.length + (data.hasMore ? 1 : 0),
                      itemBuilder: (ctx, i) {
                        if (i >= data.data.length) {
                          return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator(strokeWidth: 2)));
                        }
                        final req = data.data[i];
                        return ListTile(
                          title: Row(children: [
                            Expanded(child: Text(req.name ?? 'Draft')),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                              decoration: BoxDecoration(
                                color: _priorityColor(req.priority).withValues(alpha: 0.12),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                req.priorityLabel,
                                style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: _priorityColor(req.priority)),
                              ),
                            ),
                          ]),
                          subtitle: Text([
                            if (req.requesterName != null) req.requesterName!,
                            if (req.requiredDate != null) 'by ${_dateFmt.format(req.requiredDate!)}',
                          ].join(' · ')),
                          trailing: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Text('${money(req.amountEstimated)} ${req.currency}', style: const TextStyle(fontWeight: FontWeight.w600)),
                              Text(req.displayState, style: TextStyle(fontSize: 11, color: _stateColor(req.state))),
                            ],
                          ),
                          onTap: () => _openDetail(req),
                        );
                      },
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

// ── Requisition detail screen ────────────────────────────────────

class _RequisitionDetailScreen extends ConsumerWidget {
  final String id;
  const _RequisitionDetailScreen({required this.id});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detail = ref.watch(requisitionDetailProvider(id));
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Requisition')),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Padding(padding: const EdgeInsets.all(16), child: Text('$e', style: TextStyle(color: theme.colorScheme.error)))),
        data: (d) => ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(children: [
                      Expanded(child: Text(d.name ?? 'Draft', style: theme.textTheme.titleLarge)),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(color: _stateColor(d.state).withValues(alpha: 0.15), borderRadius: BorderRadius.circular(8)),
                        child: Text(d.displayState, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: _stateColor(d.state))),
                      ),
                    ]),
                    const SizedBox(height: 8),
                    if (d.requesterName != null) Text('Requester: ${d.requesterName}', style: theme.textTheme.bodyMedium),
                    if (d.department != null) Text('Department: ${d.department}', style: theme.textTheme.bodyMedium),
                    Text('Priority: ${d.priorityLabel}', style: theme.textTheme.bodyMedium),
                    if (d.requiredDate != null) Text('Required by: ${_dateFmt.format(d.requiredDate!)}', style: theme.textTheme.bodyMedium),
                    Text('Estimated: ${money(d.amountEstimated)} ${d.currency}', style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                    if (d.approverName != null) ...[
                      const SizedBox(height: 8),
                      Text('Approved by: ${d.approverName}', style: theme.textTheme.bodyMedium),
                    ],
                    if (d.rejectionReason != null && d.rejectionReason!.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text('Rejection reason: ${d.rejectionReason}', style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.error)),
                    ],
                    if (d.notes != null && d.notes!.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text(d.notes!, style: theme.textTheme.bodySmall),
                    ],
                  ],
                ),
              ),
            ),
            if (d.lines.isNotEmpty) ...[
              const SizedBox(height: 16),
              Text('Lines', style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              for (final line in d.lines)
                Card(
                  child: ListTile(
                    title: Text(line.productName ?? line.name ?? 'Item'),
                    subtitle: Text([
                      '${line.quantity} ${line.uomName ?? 'units'}',
                      if (line.estimatedPrice > 0) '@ ${money(line.estimatedPrice)}',
                    ].join(' ')),
                    trailing: line.estimatedPrice > 0
                        ? Text(money(line.quantity * line.estimatedPrice), style: const TextStyle(fontWeight: FontWeight.w600))
                        : null,
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
