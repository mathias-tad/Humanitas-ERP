import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

const _capaStates = <String, String>{
  'open': 'Open',
  'in_progress': 'In Progress',
  'implemented': 'Implemented',
  'verified': 'Verified',
  'closed': 'Closed',
};

const _capaTypes = <String, String>{
  'corrective': 'Corrective',
  'preventive': 'Preventive',
};

Color _stateColor(BuildContext context, String state) {
  final cs = Theme.of(context).colorScheme;
  return switch (state) {
    'open' => cs.outlineVariant,
    'in_progress' => cs.primary,
    'implemented' => Colors.orange,
    'verified' => Colors.green,
    'closed' => Colors.green.shade800,
    _ => cs.outlineVariant,
  };
}

class CapaScreen extends ConsumerStatefulWidget {
  const CapaScreen({super.key});

  @override
  ConsumerState<CapaScreen> createState() => _CapaScreenState();
}

class _CapaScreenState extends ConsumerState<CapaScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String? _stateFilter;
  String? _typeFilter;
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
      final page = await ref.read(manufacturingRepositoryProvider).listCapa(
        search: _search.text.trim(), state: _stateFilter, capaType: _typeFilter, page: reset ? 1 : _page + 1,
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
    String capaType = 'corrective';
    final title = TextEditingController();
    final desc = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
        title: const Text('New CAPA'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          DropdownButtonFormField<String>(
            value: capaType, decoration: const InputDecoration(labelText: 'Type'),
            items: _capaTypes.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(e.value))).toList(),
            onChanged: (v) => setDlg(() => capaType = v!),
          ),
          const SizedBox(height: 12),
          TextField(controller: title, decoration: const InputDecoration(labelText: 'Title *')),
          const SizedBox(height: 12),
          TextField(controller: desc, decoration: const InputDecoration(labelText: 'Description'), maxLines: 3),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createCapa({
                  'capa_type': capaType, 'title': title.text.trim(),
                  if (desc.text.trim().isNotEmpty) 'description': desc.text.trim(),
                });
                if (mounted) { showMfgSnack(context, 'CAPA created'); _load(reset: true); }
              } on ManufacturingApiException catch (e) {
                if (mounted) showMfgSnack(context, e.message, error: true);
              }
            },
            child: const Text('Create'),
          ),
        ],
      )),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_capa')) {
      return Scaffold(appBar: AppBar(title: const Text('CAPA')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_capa');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('CAPA')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(tooltip: 'New CAPA', onPressed: _showCreate, icon: const Icon(Icons.add), label: const Text('New CAPA'))
          : null,
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: TextField(
            controller: _search,
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search...', border: OutlineInputBorder(), isDense: true),
            onChanged: (_) { _debounce?.cancel(); _debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true)); },
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          child: Row(children: [
            Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: const Text('All'), selected: _stateFilter == null, onSelected: (_) { setState(() => _stateFilter = null); _load(reset: true); })),
            for (final e in _capaStates.entries)
              Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: Text(e.value), selected: _stateFilter == e.key, onSelected: (_) { setState(() => _stateFilter = _stateFilter == e.key ? null : e.key); _load(reset: true); })),
          ]),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 8),
          child: Row(children: [
            Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: const Text('All Types'), selected: _typeFilter == null, onSelected: (_) { setState(() => _typeFilter = null); _load(reset: true); })),
            for (final e in _capaTypes.entries)
              Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: Text(e.value), selected: _typeFilter == e.key, onSelected: (_) { setState(() => _typeFilter = _typeFilter == e.key ? null : e.key); _load(reset: true); })),
          ]),
        ),
        if (_error != null) Padding(padding: const EdgeInsets.all(12), child: Text(_error!, style: TextStyle(color: cs.error))),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => _load(reset: true),
            child: _items.isEmpty && !_loading
                ? ListView(children: const [SizedBox(height: 80), Center(child: Icon(Icons.verified_outlined, size: 48)), SizedBox(height: 12), Center(child: Text('No CAPAs yet.'))])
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
                      final c = _items[i];
                      final state = c['state']?.toString() ?? 'open';
                      final cType = c['capa_type']?.toString() ?? 'corrective';
                      final sColor = _stateColor(context, state);
                      return ListTile(
                        title: Text(c['name']?.toString() ?? ''),
                        subtitle: Text(c['title']?.toString() ?? '', maxLines: 1, overflow: TextOverflow.ellipsis),
                        trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            margin: const EdgeInsets.only(right: 6),
                            decoration: BoxDecoration(color: (cType == 'corrective' ? Colors.orange : Colors.blue).withValues(alpha: 0.15), borderRadius: BorderRadius.circular(4)),
                            child: Text(_capaTypes[cType] ?? cType, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: cType == 'corrective' ? Colors.orange : Colors.blue)),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(color: sColor.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(6), border: Border.all(color: sColor.withValues(alpha: 0.4))),
                            child: Text(_capaStates[state] ?? state, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: sColor)),
                          ),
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
