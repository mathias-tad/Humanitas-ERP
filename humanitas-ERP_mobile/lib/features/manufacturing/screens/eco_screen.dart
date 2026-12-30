import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

const _ecoStates = <String, String>{
  'draft': 'Draft',
  'in_review': 'In Review',
  'approved': 'Approved',
  'in_progress': 'In Progress',
  'done': 'Done',
  'cancelled': 'Cancelled',
};

Color _stateColor(BuildContext context, String state) {
  final cs = Theme.of(context).colorScheme;
  return switch (state) {
    'draft' => cs.outlineVariant,
    'in_review' => cs.primary,
    'approved' => Colors.teal,
    'in_progress' => Colors.orange,
    'done' => Colors.green,
    'cancelled' => cs.error,
    _ => cs.outlineVariant,
  };
}

class EcoScreen extends ConsumerStatefulWidget {
  const EcoScreen({super.key});

  @override
  ConsumerState<EcoScreen> createState() => _EcoScreenState();
}

class _EcoScreenState extends ConsumerState<EcoScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String? _stateFilter;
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
      final page = await ref.read(manufacturingRepositoryProvider).listEcos(
        search: _search.text.trim(), state: _stateFilter, page: reset ? 1 : _page + 1,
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
    final title = TextEditingController();
    final bomId = TextEditingController();
    final desc = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New ECO'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: title, decoration: const InputDecoration(labelText: 'Title *')),
          const SizedBox(height: 12),
          TextField(controller: bomId, decoration: const InputDecoration(labelText: 'BoM ID')),
          const SizedBox(height: 12),
          TextField(controller: desc, decoration: const InputDecoration(labelText: 'Description'), maxLines: 3),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createEco({
                  'title': title.text.trim(),
                  if (bomId.text.trim().isNotEmpty) 'bom_id': bomId.text.trim(),
                  if (desc.text.trim().isNotEmpty) 'description': desc.text.trim(),
                });
                if (mounted) { showMfgSnack(context, 'ECO created'); _load(reset: true); }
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
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_ecos')) {
      return Scaffold(appBar: AppBar(title: const Text('ECOs')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_ecos');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Engineering Change Orders')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(tooltip: 'New ECO', onPressed: _showCreate, icon: const Icon(Icons.add), label: const Text('New ECO'))
          : null,
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: TextField(
            controller: _search,
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search ECOs...', border: OutlineInputBorder(), isDense: true),
            onChanged: (_) { _debounce?.cancel(); _debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true)); },
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          child: Row(children: [
            Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: const Text('All'), selected: _stateFilter == null, onSelected: (_) { setState(() => _stateFilter = null); _load(reset: true); })),
            for (final e in _ecoStates.entries)
              Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: Text(e.value), selected: _stateFilter == e.key, onSelected: (_) { setState(() => _stateFilter = _stateFilter == e.key ? null : e.key); _load(reset: true); })),
          ]),
        ),
        if (_error != null) Padding(padding: const EdgeInsets.all(12), child: Text(_error!, style: TextStyle(color: cs.error))),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => _load(reset: true),
            child: _items.isEmpty && !_loading
                ? ListView(children: const [SizedBox(height: 80), Center(child: Icon(Icons.engineering_outlined, size: 48)), SizedBox(height: 12), Center(child: Text('No ECOs yet.'))])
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
                      final eco = _items[i];
                      final state = eco['state']?.toString() ?? 'draft';
                      final color = _stateColor(context, state);
                      return ListTile(
                        title: Text(eco['name']?.toString() ?? ''),
                        subtitle: Text(eco['title']?.toString() ?? '', maxLines: 1, overflow: TextOverflow.ellipsis),
                        trailing: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(color: color.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(6), border: Border.all(color: color.withValues(alpha: 0.4))),
                          child: Text(_ecoStates[state] ?? state, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color)),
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
