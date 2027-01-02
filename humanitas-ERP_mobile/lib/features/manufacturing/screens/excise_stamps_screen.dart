import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';
import '../widgets/s38_list_tab.dart';

const _stampStatuses = <String, String>{
  'available': 'Available',
  'applied': 'Applied',
  'void': 'Void',
};

class ExciseStampsScreen extends ConsumerStatefulWidget {
  const ExciseStampsScreen({super.key});
  @override
  ConsumerState<ExciseStampsScreen> createState() => _ExciseStampsScreenState();
}

class _ExciseStampsScreenState extends ConsumerState<ExciseStampsScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String? _statusFilter;
  final List<Map<String, dynamic>> _items = [];
  int _page = 1;
  int _total = 0;
  bool _loading = false;
  String? _error;

  @override
  void initState() { super.initState(); _load(reset: true); }

  @override
  void dispose() { _debounce?.cancel(); _search.dispose(); super.dispose(); }

  Future<void> _load({bool reset = false}) async {
    if (_loading) return;
    setState(() { _loading = true; _error = null; });
    try {
      final page = await ref.read(manufacturingRepositoryProvider).listExciseStamps(
        status: _statusFilter, page: reset ? 1 : _page + 1,
      );
      if (!mounted) return;
      setState(() { if (reset) _items.clear(); _items.addAll(page.items); _page = page.page; _total = page.total; });
    } on ManufacturingApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _showCreate() {
    final serialCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Excise Stamp'),
        content: TextField(controller: serialCtrl, decoration: const InputDecoration(labelText: 'Serial Number *')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createExciseStamp({
                  'serial_number': serialCtrl.text.trim(),
                });
                if (mounted) { showMfgSnack(context, 'Stamp created'); _load(reset: true); }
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

  void _showActions(Map<String, dynamic> stamp) {
    final status = stamp['status']?.toString() ?? '';
    final id = stamp['id']?.toString() ?? '';
    showModalBottomSheet(
      context: context,
      builder: (ctx) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (status == 'available')
            ListTile(
              leading: const Icon(Icons.check_circle_outlined),
              title: const Text('Apply Stamp'),
              onTap: () async {
                Navigator.pop(ctx);
                try {
                  await ref.read(manufacturingRepositoryProvider).applyExciseStamp(id, {});
                  if (mounted) { showMfgSnack(context, 'Stamp applied'); _load(reset: true); }
                } on ManufacturingApiException catch (e) {
                  if (mounted) showMfgSnack(context, e.message, error: true);
                }
              },
            ),
          if (status != 'void')
            ListTile(
              leading: const Icon(Icons.cancel_outlined, color: Colors.red),
              title: const Text('Void Stamp'),
              onTap: () {
                Navigator.pop(ctx);
                final reasonCtrl = TextEditingController();
                showDialog(
                  context: context,
                  builder: (ctx2) => AlertDialog(
                    title: const Text('Void Stamp'),
                    content: TextField(controller: reasonCtrl, decoration: const InputDecoration(labelText: 'Reason *')),
                    actions: [
                      TextButton(onPressed: () => Navigator.pop(ctx2), child: const Text('Cancel')),
                      FilledButton(
                        onPressed: () async {
                          Navigator.pop(ctx2);
                          try {
                            await ref.read(manufacturingRepositoryProvider).voidExciseStamp(id, reasonCtrl.text.trim());
                            if (mounted) { showMfgSnack(context, 'Stamp voided'); _load(reset: true); }
                          } on ManufacturingApiException catch (e) {
                            if (mounted) showMfgSnack(context, e.message, error: true);
                          }
                        },
                        child: const Text('Void'),
                      ),
                    ],
                  ),
                );
              },
            ),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_excise_stamps')) {
      return Scaffold(appBar: AppBar(title: const Text('Excise Stamps')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_excise_stamps');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Excise Stamps')),
      floatingActionButton: canCreate
          ? FloatingActionButton(tooltip: 'New stamp', onPressed: _showCreate, child: const Icon(Icons.add))
          : null,
      body: Column(children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
          child: Row(children: [
            Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: const Text('All'), selected: _statusFilter == null, onSelected: (_) { setState(() => _statusFilter = null); _load(reset: true); })),
            for (final e in _stampStatuses.entries)
              Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: Text(e.value), selected: _statusFilter == e.key, onSelected: (_) { setState(() => _statusFilter = _statusFilter == e.key ? null : e.key); _load(reset: true); })),
          ]),
        ),
        if (_error != null) Padding(padding: const EdgeInsets.all(12), child: Text(_error!, style: TextStyle(color: cs.error))),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => _load(reset: true),
            child: _items.isEmpty && !_loading
                ? ListView(children: const [SizedBox(height: 80), Center(child: Icon(Icons.qr_code_outlined, size: 48)), SizedBox(height: 12), Center(child: Text('No excise stamps yet.'))])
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
                      final stamp = _items[i];
                      return ListTile(
                        leading: const Icon(Icons.qr_code_outlined),
                        title: Text(stamp['serial_number']?.toString() ?? ''),
                        subtitle: Text(stamp['product_name']?.toString() ?? ''),
                        trailing: StatusBadge(status: stamp['status']?.toString()),
                        onTap: () => _showActions(stamp),
                      );
                    },
                  ),
          ),
        ),
      ]),
    );
  }
}
