import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/stock_route_models.dart';
import '../providers/stock_route_providers.dart';

class ConsignmentToBillScreen extends ConsumerStatefulWidget {
  const ConsignmentToBillScreen({super.key});

  @override
  ConsumerState<ConsignmentToBillScreen> createState() => _ConsignmentToBillScreenState();
}

class _ConsignmentToBillScreenState extends ConsumerState<ConsignmentToBillScreen> {
  final _searchController = TextEditingController();
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      ref.read(consignmentToBillProvider.notifier).search(value.isEmpty ? null : value);
    });
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_consignment_stock')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Consignment — To Bill')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final page = ref.watch(consignmentToBillProvider);
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Consignment — To Bill')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: TextField(
              controller: _searchController,
              decoration: InputDecoration(
                hintText: 'Search product or vendor…',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: _searchController.text.isNotEmpty
                    ? IconButton(
                        icon: const Icon(Icons.clear),
                        tooltip: 'Clear search',
                        onPressed: () {
                          _searchController.clear();
                          ref.read(consignmentToBillProvider.notifier).search(null);
                        },
                      )
                    : null,
                isDense: true,
                border: const OutlineInputBorder(),
              ),
              onChanged: _onSearchChanged,
            ),
          ),
          Expanded(
            child: page.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => RefreshIndicator(
                onRefresh: () async => ref.read(consignmentToBillProvider.notifier).refresh(),
                child: ListView(children: [ProductsErrorView(error: e, onRetry: () => ref.read(consignmentToBillProvider.notifier).refresh())]),
              ),
              data: (p) {
                if (p.rows.isEmpty) {
                  return RefreshIndicator(
                    onRefresh: () async => ref.read(consignmentToBillProvider.notifier).refresh(),
                    child: ListView(children: const [
                      SizedBox(height: 80),
                      Padding(
                        padding: EdgeInsets.symmetric(horizontal: 32),
                        child: Text(
                          'No unbilled consignment consumptions.\nConsumed vendor-owned goods that have not been added to a vendor bill appear here.',
                          textAlign: TextAlign.center,
                        ),
                      ),
                    ]),
                  );
                }
                return RefreshIndicator(
                  onRefresh: () async => ref.read(consignmentToBillProvider.notifier).refresh(),
                  child: NotificationListener<ScrollNotification>(
                    onNotification: (notification) {
                      if (notification is ScrollEndNotification && notification.metrics.extentAfter < 200) {
                        ref.read(consignmentToBillProvider.notifier).loadMore();
                      }
                      return false;
                    },
                    child: ListView.separated(
                      padding: const EdgeInsets.only(bottom: 32),
                      itemCount: p.rows.length + 1 + (p.hasMore ? 1 : 0),
                      separatorBuilder: (_, __) => const Divider(height: 1),
                      itemBuilder: (context, i) {
                        if (i == 0) {
                          return Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                            child: Row(
                              children: [
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                  decoration: BoxDecoration(
                                    color: theme.colorScheme.primaryContainer,
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Text('${p.total} unbilled', style: theme.textTheme.labelSmall?.copyWith(
                                    color: theme.colorScheme.onPrimaryContainer,
                                    fontFeatures: const [FontFeature.tabularFigures()],
                                  )),
                                ),
                                const Spacer(),
                                Text('Showing ${p.rows.length} of ${p.total}', style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.outline)),
                              ],
                            ),
                          );
                        }
                        if (i == p.rows.length + 1) {
                          return const Padding(
                            padding: EdgeInsets.symmetric(vertical: 16),
                            child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
                          );
                        }
                        final r = p.rows[i - 1];
                        return _ToBillTile(row: r, theme: theme);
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

class _ToBillTile extends StatelessWidget {
  final ConsignmentToBillRow row;
  final ThemeData theme;

  const _ToBillTile({required this.row, required this.theme});

  @override
  Widget build(BuildContext context) {
    return ListTile(
      title: Text(row.productName, maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: Text(
        '${row.ownerName ?? '—'}'
        '${row.sku != null ? ' · ${row.sku}' : ''}'
        '${row.reason != null ? '\n${row.reason}' : ''}'
        '${row.sourceDocument != null ? ' · ${row.sourceDocument}' : ''}',
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
      ),
      trailing: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Text('${qtyText(row.quantity)} × ${moneyText(row.unitCost)}',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.outline,
                fontFeatures: const [FontFeature.tabularFigures()],
              )),
          Text(moneyText(row.subtotal),
              style: theme.textTheme.titleSmall?.copyWith(
                fontFeatures: const [FontFeature.tabularFigures()],
              )),
        ],
      ),
      isThreeLine: row.reason != null || row.sourceDocument != null,
    );
  }
}
