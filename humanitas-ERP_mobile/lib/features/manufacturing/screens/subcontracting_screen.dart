import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

const _states = <String, String>{
  'draft': 'Draft',
  'sent': 'Sent',
  'partial': 'Partial',
  'done': 'Done',
  'cancelled': 'Cancelled',
};

Color _stateColor(BuildContext context, String state) {
  final cs = Theme.of(context).colorScheme;
  return switch (state) {
    'draft' => cs.outlineVariant,
    'sent' => cs.primary,
    'partial' => Colors.orange,
    'done' => Colors.green,
    'cancelled' => cs.error,
    _ => cs.outlineVariant,
  };
}

class SubcontractingScreen extends ConsumerStatefulWidget {
  const SubcontractingScreen({super.key});

  @override
  ConsumerState<SubcontractingScreen> createState() => _SubcontractingScreenState();
}

class _SubcontractingScreenState extends ConsumerState<SubcontractingScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String? _stateFilter;
  final List<Map<String, dynamic>> _items = [];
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
    setState(() { _loading = true; _error = null; });
    try {
      final page = await ref.read(manufacturingRepositoryProvider).listSubcontractingOrders(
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

  Future<void> _send(String id) async {
    try {
      await ref.read(manufacturingRepositoryProvider).sendSubcontractingOrder(id);
      if (mounted) { showMfgSnack(context, 'Order sent'); _load(reset: true); }
    } on ManufacturingApiException catch (e) {
      if (mounted) showMfgSnack(context, e.message, error: true);
    }
  }

  Future<void> _cancel(String id) async {
    try {
      await ref.read(manufacturingRepositoryProvider).cancelSubcontractingOrder(id);
      if (mounted) { showMfgSnack(context, 'Order cancelled'); _load(reset: true); }
    } on ManufacturingApiException catch (e) {
      if (mounted) showMfgSnack(context, e.message, error: true);
    }
  }

  void _showCreate() {
    final partner = TextEditingController();
    final productId = TextEditingController();
    final bomId = TextEditingController();
    final qty = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Subcontracting Order'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(controller: partner, decoration: const InputDecoration(labelText: 'Partner *')),
            const SizedBox(height: 12),
            TextField(controller: productId, decoration: const InputDecoration(labelText: 'Product ID *')),
            const SizedBox(height: 12),
            TextField(controller: bomId, decoration: const InputDecoration(labelText: 'BoM ID')),
            const SizedBox(height: 12),
            TextField(controller: qty, decoration: const InputDecoration(labelText: 'Quantity *'), keyboardType: TextInputType.number),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createSubcontractingOrder({
                  'partner': partner.text.trim(),
                  'product_id': productId.text.trim(),
                  if (bomId.text.trim().isNotEmpty) 'bom_id': bomId.text.trim(),
                  'quantity': double.tryParse(qty.text) ?? 0,
                });
                if (mounted) { showMfgSnack(context, 'Order created'); _load(reset: true); }
              } on ManufacturingApiException catch (e) {
                if (mounted) showMfgSnack(context, e.message, error: true);
              }
            },
            child: const Text('Create'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_subcontracting_orders')) {
      return Scaffold(appBar: AppBar(title: const Text('Subcontracting')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_subcontracting_orders');
    final canSend = auth.hasPermission('edit_subcontracting_orders');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Subcontracting')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(
              tooltip: 'New subcontracting order',
              onPressed: _showCreate,
              icon: const Icon(Icons.add),
              label: const Text('New Order'),
            )
          : null,
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: TextField(
            controller: _search,
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search orders...', border: OutlineInputBorder(), isDense: true),
            onChanged: (_) { _debounce?.cancel(); _debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true)); },
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          child: Row(children: [
            Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: const Text('All'), selected: _stateFilter == null, onSelected: (_) { setState(() => _stateFilter = null); _load(reset: true); })),
            for (final e in _states.entries)
              Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: Text(e.value), selected: _stateFilter == e.key, onSelected: (_) { setState(() => _stateFilter = _stateFilter == e.key ? null : e.key); _load(reset: true); })),
          ]),
        ),
        if (_error != null) Padding(padding: const EdgeInsets.all(12), child: Text(_error!, style: TextStyle(color: cs.error))),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => _load(reset: true),
            child: _items.isEmpty && !_loading
                ? ListView(children: const [SizedBox(height: 80), Center(child: Icon(Icons.precision_manufacturing_outlined, size: 48)), SizedBox(height: 12), Center(child: Text('No subcontracting orders yet.'))])
                : ListView.separated(
                    padding: const EdgeInsets.only(bottom: 80),
                    itemCount: _items.length + 1,
                    separatorBuilder: (_, __) => const Divider(height: 1),
                    itemBuilder: (context, i) {
                      if (i == _items.length) {
                        if (_loading) return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()));
                        if (_items.length < _total) return TextButton(onPressed: () => _load(), child: Text('Load more (${_items.length} of $_total)'));
                        return Padding(padding: const EdgeInsets.all(12), child: Center(child: Text('Showing ${_items.length} of $_total', style: TextStyle(color: cs.onSurfaceVariant))));
                      }
                      final o = _items[i];
                      final state = o['state']?.toString() ?? 'draft';
                      final color = _stateColor(context, state);
                      return ListTile(
                        title: Text(o['name']?.toString() ?? ''),
                        subtitle: Text([o['partner']?.toString(), 'Qty: ${o['quantity']}'].whereType<String>().join(' · ')),
                        trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(color: color.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(6), border: Border.all(color: color.withValues(alpha: 0.4))),
                            child: Text(_states[state] ?? state, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color)),
                          ),
                          if (canSend && state == 'draft')
                            IconButton(tooltip: 'Send', icon: const Icon(Icons.send), onPressed: () => _send(o['id'].toString())),
                          if (canSend && (state == 'draft' || state == 'sent'))
                            IconButton(tooltip: 'Cancel', icon: const Icon(Icons.cancel_outlined), onPressed: () => _cancel(o['id'].toString())),
                        ]),
                      );
                    },
                  ),
          ),
        ),
      ]),
    );
  }
}
