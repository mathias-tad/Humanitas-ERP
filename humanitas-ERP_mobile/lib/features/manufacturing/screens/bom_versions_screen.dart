import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

const _states = <String, String>{
  'draft': 'Draft',
  'active': 'Active',
  'archived': 'Archived',
};

Color _stateColor(BuildContext context, String state) {
  final cs = Theme.of(context).colorScheme;
  return switch (state) {
    'draft' => cs.outlineVariant,
    'active' => Colors.green,
    'archived' => Colors.grey,
    _ => cs.outlineVariant,
  };
}

class BomVersionsScreen extends ConsumerStatefulWidget {
  const BomVersionsScreen({super.key});

  @override
  ConsumerState<BomVersionsScreen> createState() => _BomVersionsScreenState();
}

class _BomVersionsScreenState extends ConsumerState<BomVersionsScreen> {
  String? _stateFilter;
  final List<Map<String, dynamic>> _items = [];
  int _page = 1;
  int _total = 0;
  bool _loading = false;
  String? _error;

  @override
  void initState() { super.initState(); _load(reset: true); }

  Future<void> _load({bool reset = false}) async {
    if (_loading) return;
    setState(() { _loading = true; _error = null; });
    try {
      final page = await ref.read(manufacturingRepositoryProvider).listBomVersions(
        state: _stateFilter, page: reset ? 1 : _page + 1,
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
    final bomId = TextEditingController();
    final notes = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Snapshot BoM Version'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: bomId, decoration: const InputDecoration(labelText: 'BoM ID *')),
          const SizedBox(height: 12),
          TextField(controller: notes, decoration: const InputDecoration(labelText: 'Notes'), maxLines: 2),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createBomVersion({
                  'bom_id': bomId.text.trim(),
                  if (notes.text.trim().isNotEmpty) 'notes': notes.text.trim(),
                });
                if (mounted) { showMfgSnack(context, 'Version created'); _load(reset: true); }
              } on ManufacturingApiException catch (e) {
                if (mounted) showMfgSnack(context, e.message, error: true);
              }
            },
            child: const Text('Snapshot'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_bom_versions')) {
      return Scaffold(appBar: AppBar(title: const Text('BoM Versions')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_bom_versions');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('BoM Versions')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(tooltip: 'Snapshot version', onPressed: _showCreate, icon: const Icon(Icons.add), label: const Text('Snapshot'))
          : null,
      body: Column(children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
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
                ? ListView(children: const [SizedBox(height: 80), Center(child: Icon(Icons.history_outlined, size: 48)), SizedBox(height: 12), Center(child: Text('No BoM versions yet.'))])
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
                      final v = _items[i];
                      final state = v['state']?.toString() ?? 'draft';
                      final color = _stateColor(context, state);
                      final ver = v['version']?.toString() ?? '?';
                      return ListTile(
                        leading: CircleAvatar(child: Text('v$ver')),
                        title: Text(v['bom_name']?.toString() ?? 'BoM Version $ver'),
                        subtitle: Text(v['created_at']?.toString().substring(0, 10) ?? ''),
                        trailing: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(color: color.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(6), border: Border.all(color: color.withValues(alpha: 0.4))),
                          child: Text(_states[state] ?? state, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color)),
                        ),
                      );
                    },
                  ),
          ),
        ),
      ]),
    );
  }
}
