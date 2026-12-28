import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/manufacturing_order.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';
import 'manufacturing_order_detail_screen.dart';

/// Manufacturing orders list with state filter chips, search, paged loading,
/// and a FAB to create new MOs (AGENTS.md rules 21, 28).
class ManufacturingOrdersScreen extends ConsumerStatefulWidget {
  const ManufacturingOrdersScreen({super.key});

  @override
  ConsumerState<ManufacturingOrdersScreen> createState() =>
      _ManufacturingOrdersScreenState();
}

class _ManufacturingOrdersScreenState
    extends ConsumerState<ManufacturingOrdersScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String? _stateFilter;
  final List<ManufacturingOrder> _items = [];
  int _page = 1;
  int _total = 0;
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load(reset: true);
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  Future<void> _load({bool reset = false}) async {
    if (_loading) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final page = await ref.read(manufacturingRepositoryProvider).listOrders(
            search: _search.text.trim(),
            state: _stateFilter,
            page: reset ? 1 : _page + 1,
          );
      if (!mounted) return;
      setState(() {
        if (reset) _items.clear();
        _items.addAll(page.items);
        _page = page.page;
        _total = page.total;
      });
    } on ManufacturingApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openCreate() async {
    final created = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => const _CreateMoSheet()),
    );
    if (created == true && mounted) _load(reset: true);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') ||
        !auth.hasPermission('view_manufacturing_orders')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Manufacturing')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final canCreate = auth.hasPermission('create_manufacturing_orders');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Manufacturing Orders')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(
              onPressed: _openCreate,
              icon: const Icon(Icons.add),
              label: const Text('New MO'),
            )
          : null,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
            child: TextField(
              controller: _search,
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Search by reference, product...',
                border: OutlineInputBorder(),
                isDense: true,
              ),
              onChanged: (_) {
                _debounce?.cancel();
                _debounce = Timer(
                    const Duration(milliseconds: 350), () => _load(reset: true));
              },
            ),
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            child: Row(
              children: [
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ChoiceChip(
                    label: const Text('All'),
                    selected: _stateFilter == null,
                    onSelected: (_) {
                      setState(() => _stateFilter = null);
                      _load(reset: true);
                    },
                  ),
                ),
                for (final entry in moStates.entries)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: ChoiceChip(
                      label: Text(entry.value),
                      selected: _stateFilter == entry.key,
                      onSelected: (_) {
                        setState(() => _stateFilter =
                            _stateFilter == entry.key ? null : entry.key);
                        _load(reset: true);
                      },
                    ),
                  ),
              ],
            ),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.all(12),
              child: Text(_error!, style: TextStyle(color: cs.error)),
            ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () => _load(reset: true),
              child: _items.isEmpty && !_loading
                  ? ListView(
                      children: const [
                        SizedBox(height: 80),
                        Center(child: Icon(Icons.precision_manufacturing_outlined, size: 48)),
                        SizedBox(height: 12),
                        Center(child: Text('No manufacturing orders yet.')),
                      ],
                    )
                  : ListView.builder(
                      padding: const EdgeInsets.only(bottom: 96),
                      itemCount: _items.length + 1,
                      itemBuilder: (context, i) {
                        if (i == _items.length) {
                          if (_loading) {
                            return const Padding(
                              padding: EdgeInsets.all(16),
                              child: Center(child: CircularProgressIndicator()),
                            );
                          }
                          if (_items.length < _total) {
                            return TextButton(
                              onPressed: () => _load(),
                              child: Text(
                                  'Load more (${_items.length} of $_total)'),
                            );
                          }
                          return Padding(
                            padding: const EdgeInsets.all(12),
                            child: Center(
                              child: Text(
                                'Showing ${_items.length} of $_total',
                                style: TextStyle(color: cs.onSurfaceVariant),
                              ),
                            ),
                          );
                        }
                        final mo = _items[i];
                        return MoCard(
                          order: mo,
                          onTap: () async {
                            await Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) =>
                                    ManufacturingOrderDetailScreen(orderId: mo.id),
                              ),
                            );
                            if (mounted) _load(reset: true);
                          },
                        );
                      },
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Simple create MO form pushed as a full page.
class _CreateMoSheet extends ConsumerStatefulWidget {
  const _CreateMoSheet();

  @override
  ConsumerState<_CreateMoSheet> createState() => _CreateMoSheetState();
}

class _CreateMoSheetState extends ConsumerState<_CreateMoSheet> {
  final _product = TextEditingController();
  final _qty = TextEditingController(text: '1');
  final _notes = TextEditingController();
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _product.dispose();
    _qty.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_product.text.trim().isEmpty) {
      setState(() => _error = 'Enter a product ID');
      return;
    }
    final q = double.tryParse(_qty.text.replaceAll(',', '.'));
    if (q == null || q <= 0) {
      setState(() => _error = 'Enter a valid quantity');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await ref.read(manufacturingRepositoryProvider).createOrder({
        'product_id': _product.text.trim(),
        'quantity': q,
        if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
      });
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } on ManufacturingApiException catch (e) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = e.message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('New Manufacturing Order')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          TextField(
            controller: _product,
            decoration: const InputDecoration(
              labelText: 'Product ID',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _qty,
            keyboardType:
                const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(
              labelText: 'Quantity',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _notes,
            maxLines: 3,
            decoration: const InputDecoration(
              labelText: 'Notes (optional)',
              border: OutlineInputBorder(),
            ),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(_error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error)),
            ),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: _saving ? null : _save,
            child: Text(_saving ? 'Creating...' : 'Create'),
          ),
        ],
      ),
    );
  }
}
