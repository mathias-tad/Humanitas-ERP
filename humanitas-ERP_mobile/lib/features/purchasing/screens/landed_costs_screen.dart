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
      'posted' => Colors.green,
      'cancelled' => Colors.red,
      _ => Colors.blueGrey,
    };

class LandedCostsScreen extends ConsumerStatefulWidget {
  const LandedCostsScreen({super.key});

  @override
  ConsumerState<LandedCostsScreen> createState() => _LandedCostsScreenState();
}

class _LandedCostsScreenState extends ConsumerState<LandedCostsScreen> {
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
      ref.read(landedCostsPagerProvider.notifier).search(value.trim());
    });
  }

  void _onStateChanged(String s) {
    if (s == _state) return;
    setState(() => _state = s);
    ref.read(landedCostsPagerProvider.notifier).filterState(s);
  }

  Future<void> _openDetail(LandedCostRow row) async {
    await Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => _LandedCostDetailScreen(id: row.id),
    ));
    if (mounted) ref.invalidate(landedCostsPagerProvider);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('purchasing') || !auth.hasPermission('view_landed_costs')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Landed Costs')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final page = ref.watch(landedCostsPagerProvider);
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Landed Costs')),
      floatingActionButton: auth.hasPermission('create_landed_costs')
          ? FloatingActionButton(
              onPressed: () {},
              tooltip: 'New landed cost',
              child: const Icon(Icons.add),
            )
          : null,
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: Row(children: [
              for (final entry in const [('', 'All'), ('draft', 'Draft'), ('posted', 'Posted'), ('cancelled', 'Cancelled')])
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
                hintText: 'Search landed costs...',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: _searchCtrl.text.isNotEmpty
                    ? IconButton(
                        icon: const Icon(Icons.clear),
                        tooltip: 'Clear search',
                        onPressed: () {
                          _searchCtrl.clear();
                          ref.read(landedCostsPagerProvider.notifier).search('');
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
                    onRefresh: () async => ref.read(landedCostsPagerProvider.notifier).refresh(),
                    child: ListView(children: [
                      const SizedBox(height: 80),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 32),
                        child: Text(
                          _searchCtrl.text.isNotEmpty ? 'Nothing matches this search.' : 'No landed costs yet.',
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ]),
                  );
                }
                return RefreshIndicator(
                  onRefresh: () async => ref.read(landedCostsPagerProvider.notifier).refresh(),
                  child: NotificationListener<ScrollNotification>(
                    onNotification: (n) {
                      if (n is ScrollEndNotification && n.metrics.extentAfter < 200 && data.hasMore) {
                        ref.read(landedCostsPagerProvider.notifier).loadMore();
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
                        final lc = data.data[i];
                        return ListTile(
                          title: Text(lc.name ?? 'Draft'),
                          subtitle: Text([
                            if (lc.date != null) _dateFmt.format(lc.date!),
                            if (lc.methodLabel.isNotEmpty) lc.methodLabel,
                          ].join(' · ')),
                          trailing: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Text(money(lc.amountTotal), style: const TextStyle(fontWeight: FontWeight.w600)),
                              Text(lc.stateLabel, style: TextStyle(fontSize: 11, color: _stateColor(lc.state))),
                            ],
                          ),
                          onTap: () => _openDetail(lc),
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

// ── Landed cost detail screen ────────────────────────────────────

class _LandedCostDetailScreen extends ConsumerWidget {
  final String id;
  const _LandedCostDetailScreen({required this.id});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detail = ref.watch(landedCostDetailProvider(id));
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Landed Cost')),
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
                        child: Text(d.stateLabel, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: _stateColor(d.state))),
                      ),
                    ]),
                    const SizedBox(height: 8),
                    if (d.date != null) Text('Date: ${_dateFmt.format(d.date!)}', style: theme.textTheme.bodyMedium),
                    Text('Method: ${d.methodLabel}', style: theme.textTheme.bodyMedium),
                    Text('Total: ${money(d.amountTotal)}', style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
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
              Text('Cost Lines', style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              for (final line in d.lines)
                Card(
                  child: ListTile(
                    title: Text(line.name ?? 'Cost line'),
                    subtitle: line.costType != null ? Text(line.costType!) : null,
                    trailing: Text(money(line.amount), style: const TextStyle(fontWeight: FontWeight.w600)),
                  ),
                ),
            ],
            if (d.receipts.isNotEmpty) ...[
              const SizedBox(height: 16),
              Text('Receipts', style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              for (final r in d.receipts)
                Card(
                  child: ListTile(
                    title: Text(r.transferName ?? r.transferId ?? ''),
                    trailing: r.transferState != null ? Text(r.transferState!) : null,
                  ),
                ),
            ],
            if (d.adjustments.isNotEmpty) ...[
              const SizedBox(height: 16),
              Text('Valuation Adjustments', style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              for (final a in d.adjustments)
                Card(
                  child: ListTile(
                    title: Text(a.productName ?? 'Product'),
                    subtitle: Text('Original: ${money(a.originalValue)} + ${money(a.additionalCost)}'),
                    trailing: Text(money(a.newCost), style: const TextStyle(fontWeight: FontWeight.w600)),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }
}
