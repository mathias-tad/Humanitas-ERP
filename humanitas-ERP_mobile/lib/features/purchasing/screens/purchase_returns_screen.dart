import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/purchasing_round3_models.dart';
import '../providers/purchasing_providers.dart';

Color _stateColor(String state) => switch (state) {
      'waiting' || 'confirmed' => Colors.amber.shade800,
      'assigned' => Colors.blue,
      'done' => Colors.green,
      'cancel' => Colors.red,
      _ => Colors.blueGrey,
    };

class PurchaseReturnsScreen extends ConsumerStatefulWidget {
  const PurchaseReturnsScreen({super.key});

  @override
  ConsumerState<PurchaseReturnsScreen> createState() => _PurchaseReturnsScreenState();
}

class _PurchaseReturnsScreenState extends ConsumerState<PurchaseReturnsScreen> {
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
      ref.read(purchaseReturnsPagerProvider.notifier).search(value.trim());
    });
  }

  void _onStateChanged(String s) {
    if (s == _state) return;
    setState(() => _state = s);
    ref.read(purchaseReturnsPagerProvider.notifier).filterState(s);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('purchasing') || !auth.hasPermission('view_purchase_returns')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Purchase Returns')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final page = ref.watch(purchaseReturnsPagerProvider);
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Purchase Returns')),
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: Row(children: [
              for (final entry in const [
                ('', 'All'),
                ('draft', 'Draft'),
                ('waiting', 'Waiting'),
                ('confirmed', 'Confirmed'),
                ('assigned', 'Ready'),
                ('done', 'Done'),
                ('cancel', 'Cancelled'),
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
                hintText: 'Search returns...',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: _searchCtrl.text.isNotEmpty
                    ? IconButton(
                        icon: const Icon(Icons.clear),
                        tooltip: 'Clear search',
                        onPressed: () {
                          _searchCtrl.clear();
                          ref.read(purchaseReturnsPagerProvider.notifier).search('');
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
                    onRefresh: () async => ref.read(purchaseReturnsPagerProvider.notifier).refresh(),
                    child: ListView(children: [
                      const SizedBox(height: 80),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 32),
                        child: Text(
                          _searchCtrl.text.isNotEmpty
                              ? 'Nothing matches this search.'
                              : 'No purchase returns yet.\nReturn goods to vendors when they are defective or incorrect.',
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ]),
                  );
                }
                return RefreshIndicator(
                  onRefresh: () async => ref.read(purchaseReturnsPagerProvider.notifier).refresh(),
                  child: NotificationListener<ScrollNotification>(
                    onNotification: (n) {
                      if (n is ScrollEndNotification && n.metrics.extentAfter < 200 && data.hasMore) {
                        ref.read(purchaseReturnsPagerProvider.notifier).loadMore();
                      }
                      return false;
                    },
                    child: ListView.separated(
                      padding: const EdgeInsets.only(bottom: 32),
                      itemCount: data.data.length + 1 + (data.hasMore ? 1 : 0),
                      separatorBuilder: (_, __) => const Divider(height: 1),
                      itemBuilder: (ctx, i) {
                        if (i == 0) {
                          return Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                            child: Row(children: [
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                decoration: BoxDecoration(
                                  color: theme.colorScheme.primaryContainer,
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Text(
                                  '${data.total} return${data.total == 1 ? '' : 's'}',
                                  style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.onPrimaryContainer),
                                ),
                              ),
                              const Spacer(),
                              Text(
                                'Showing ${data.data.length} of ${data.total}',
                                style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.outline),
                              ),
                            ]),
                          );
                        }
                        if (i == data.data.length + 1) {
                          return const Padding(
                            padding: EdgeInsets.symmetric(vertical: 16),
                            child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
                          );
                        }
                        final ret = data.data[i - 1];
                        return ListTile(
                          title: Text(ret.name),
                          subtitle: Text([
                            if (ret.partnerName != null) ret.partnerName!,
                            if (ret.warehouseName != null) ret.warehouseName!,
                            if (ret.scheduledDate != null) ret.scheduledDate!,
                          ].join(' · ')),
                          trailing: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Text('${ret.moveCount} line${ret.moveCount == 1 ? '' : 's'}', style: theme.textTheme.bodySmall),
                              Text(ret.stateLabel, style: TextStyle(fontSize: 11, color: _stateColor(ret.state))),
                            ],
                          ),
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
