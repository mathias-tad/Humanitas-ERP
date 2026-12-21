import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../providers/operations_providers.dart';
import 'operations_screen.dart' show OperationDetailScreen;

/// Delivery Orders list (/inventory/transfers?transfer_type=delivery) with detail view.
class DeliveryOrdersScreen extends ConsumerStatefulWidget {
  const DeliveryOrdersScreen({super.key});

  @override
  ConsumerState<DeliveryOrdersScreen> createState() => _DeliveryOrdersScreenState();
}

class _DeliveryOrdersScreenState extends ConsumerState<DeliveryOrdersScreen> {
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
        'done' => AppColors.success,
        'ready' => Theme.of(context).colorScheme.primary,
        'cancel' || 'cancelled' => Theme.of(context).colorScheme.error,
        _ => Theme.of(context).colorScheme.onSurfaceVariant,
      };

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_transfers')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Delivery Orders')),
        body: const Center(child: Text('Access denied')),
      );
    }

    final cs = Theme.of(context).colorScheme;
    final async = ref.watch(deliveryOrdersProvider(_query));

    return Scaffold(
      appBar: AppBar(title: const Text('Delivery Orders')),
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
                hintText: 'Search delivery reference, customer, or order...',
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
                  (key: 'ready', label: 'Ready'),
                  (key: 'done', label: 'Done'),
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
            child: async.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ProductsErrorView(
                error: e,
                onRetry: () => ref.invalidate(deliveryOrdersProvider(_query)),
              ),
              data: (rows) {
                if (rows.isEmpty) {
                  return RefreshIndicator(
                    onRefresh: () async => ref.invalidate(deliveryOrdersProvider(_query)),
                    child: ListView(
                      children: [
                        SizedBox(height: MediaQuery.of(context).size.height * 0.22),
                        Center(
                          child: Column(
                            children: [
                              Icon(Icons.local_shipping_outlined, size: 48, color: cs.onSurfaceVariant),
                              const SizedBox(height: 12),
                              Text('No delivery orders found', style: Theme.of(context).textTheme.titleMedium),
                            ],
                          ),
                        ),
                      ],
                    ),
                  );
                }
                return RefreshIndicator(
                  onRefresh: () async => ref.invalidate(deliveryOrdersProvider(_query)),
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                    itemCount: rows.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (context, index) {
                      final r = rows[index];
                      final id = r['id']?.toString() ?? '';
                      final name = r['name']?.toString() ?? 'Delivery';
                      final partner = r['partner_name']?.toString() ?? '';
                      final origin = r['origin']?.toString() ?? '';
                      final state = r['state']?.toString() ?? 'draft';
                      final moveCount = r['move_count'] ?? 0;
                      return Card(
                        child: ListTile(
                          onTap: () async {
                            await Navigator.of(context).push(
                              MaterialPageRoute(builder: (_) => OperationDetailScreen(id: id)),
                            );
                            if (mounted) ref.invalidate(deliveryOrdersProvider(_query));
                          },
                          title: Text(name, style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Text(
                            [if (partner.isNotEmpty) partner, if (origin.isNotEmpty) origin, '$moveCount lines']
                                .join(' · '),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          trailing: Text(
                            state.toUpperCase(),
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: _stateColor(context, state),
                            ),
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
