import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../providers/invoicing_providers.dart';
import 'invoices_screen.dart' show InvoiceDetailScreen;

/// Credit Notes list (/invoicing/invoices?document_type=CRE) with detail view.
class CreditNotesScreen extends ConsumerStatefulWidget {
  const CreditNotesScreen({super.key});

  @override
  ConsumerState<CreditNotesScreen> createState() => _CreditNotesScreenState();
}

class _CreditNotesScreenState extends ConsumerState<CreditNotesScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _term = '';
  String _state = '';

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  ({String state, String search}) get _query => (state: _state, search: _term);

  Color _stateColor(BuildContext context, String state) => switch (state) {
        'posted' => AppColors.success,
        'cancel' || 'cancelled' => Theme.of(context).colorScheme.error,
        _ => Theme.of(context).colorScheme.onSurfaceVariant,
      };

  Future<void> _open(String id) async {
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => InvoiceDetailScreen(id: id)),
    );
    if (!mounted) return;
    ref.invalidate(creditNotePagesProvider);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('invoicing') || !auth.hasPermission('view_invoices')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Credit Notes')),
        body: const Center(child: Text('Access denied')),
      );
    }

    final cs = Theme.of(context).colorScheme;
    final pages = ref.watch(creditNotePagesProvider(_query));

    return Scaffold(
      appBar: AppBar(title: const Text('Credit Notes')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: TextField(
              controller: _search,
              onChanged: (v) {
                _debounce?.cancel();
                _debounce = Timer(const Duration(milliseconds: 280), () {
                  if (mounted) setState(() => _term = v.trim());
                });
              },
              decoration: InputDecoration(
                hintText: 'Search credit notes by number or customer...',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _term.isNotEmpty
                    ? IconButton(
                        tooltip: 'Clear search',
                        onPressed: () {
                          _search.clear();
                          setState(() => _term = '');
                        },
                        icon: const Icon(Icons.clear_rounded),
                      )
                    : null,
                isDense: true,
              ),
            ),
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Row(
              children: [
                for (final item in const [
                  (key: '', label: 'All'),
                  (key: 'draft', label: 'Drafts'),
                  (key: 'posted', label: 'Posted'),
                ])
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: FilterChip(
                      selected: _state == item.key,
                      label: Text(item.label),
                      onSelected: (_) => setState(() => _state = item.key),
                    ),
                  ),
              ],
            ),
          ),
          Expanded(
            child: pages.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ProductsErrorView(
                error: e,
                onRetry: () => ref.read(creditNotePagesProvider(_query).notifier).refresh(),
              ),
              data: (page) {
                if (page.items.isEmpty) {
                  return RefreshIndicator(
                    onRefresh: () => ref.read(creditNotePagesProvider(_query).notifier).refresh(),
                    child: ListView(
                      children: [
                        SizedBox(height: MediaQuery.of(context).size.height * 0.22),
                        Center(
                          child: Column(
                            children: [
                              Icon(Icons.assignment_return_outlined, size: 48, color: cs.onSurfaceVariant),
                              const SizedBox(height: 12),
                              Text('No credit notes found', style: Theme.of(context).textTheme.titleMedium),
                            ],
                          ),
                        ),
                      ],
                    ),
                  );
                }
                return RefreshIndicator(
                  onRefresh: () => ref.read(creditNotePagesProvider(_query).notifier).refresh(),
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                    itemCount: page.items.length + (page.hasMore ? 1 : 0),
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (context, index) {
                      if (index >= page.items.length) {
                        ref.read(creditNotePagesProvider(_query).notifier).loadMore();
                        return const Padding(
                          padding: EdgeInsets.all(16),
                          child: Center(child: CircularProgressIndicator()),
                        );
                      }
                      final row = page.items[index];
                      final stateColor = _stateColor(context, row.state);
                      return Card(
                        child: ListTile(
                          onTap: () => _open(row.id),
                          title: Text(
                            row.displayName,
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          subtitle: Text(
                            row.customerName.isEmpty ? row.stateLabel : row.customerName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          trailing: Column(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Text(
                                '${row.amountTotal.toStringAsFixed(2)} ${row.currency}',
                                style: const TextStyle(fontWeight: FontWeight.w700),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                row.state.toUpperCase(),
                                style: TextStyle(
                                  fontSize: 11,
                                  fontWeight: FontWeight.w600,
                                  color: stateColor,
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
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
