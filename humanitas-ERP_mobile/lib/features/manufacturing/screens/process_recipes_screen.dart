import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

class ProcessRecipesScreen extends ConsumerStatefulWidget {
  const ProcessRecipesScreen({super.key});

  @override
  ConsumerState<ProcessRecipesScreen> createState() => _ProcessRecipesScreenState();
}

class _ProcessRecipesScreenState extends ConsumerState<ProcessRecipesScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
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
      final page = await ref.read(manufacturingRepositoryProvider).listProcessRecipes(
        search: _search.text.trim(), page: reset ? 1 : _page + 1,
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
    final name = TextEditingController();
    final bomId = TextEditingController();
    final wcId = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Process Recipe'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: name, decoration: const InputDecoration(labelText: 'Name *')),
          const SizedBox(height: 12),
          TextField(controller: bomId, decoration: const InputDecoration(labelText: 'BoM ID *')),
          const SizedBox(height: 12),
          TextField(controller: wcId, decoration: const InputDecoration(labelText: 'Work Center ID *')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createProcessRecipe({
                  'name': name.text.trim(), 'bom_id': bomId.text.trim(), 'work_center_id': wcId.text.trim(),
                });
                if (mounted) { showMfgSnack(context, 'Recipe created'); _load(reset: true); }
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
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_process_recipes')) {
      return Scaffold(appBar: AppBar(title: const Text('Process Recipes')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_process_recipes');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Process Recipes')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(tooltip: 'New recipe', onPressed: _showCreate, icon: const Icon(Icons.add), label: const Text('New'))
          : null,
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: TextField(
            controller: _search,
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search recipes...', border: OutlineInputBorder(), isDense: true),
            onChanged: (_) { _debounce?.cancel(); _debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true)); },
          ),
        ),
        if (_error != null) Padding(padding: const EdgeInsets.all(12), child: Text(_error!, style: TextStyle(color: cs.error))),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => _load(reset: true),
            child: _items.isEmpty && !_loading
                ? ListView(children: const [SizedBox(height: 80), Center(child: Icon(Icons.receipt_long_outlined, size: 48)), SizedBox(height: 12), Center(child: Text('No process recipes yet.'))])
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
                      final r = _items[i];
                      return ListTile(
                        leading: Icon(Icons.receipt_long_outlined, color: cs.onSurfaceVariant),
                        title: Text(r['name']?.toString() ?? ''),
                        subtitle: Text([r['bom_name']?.toString(), r['work_center_name']?.toString()].whereType<String>().where((s) => s.isNotEmpty).join(' · ')),
                        trailing: Icon(Icons.chevron_right, color: cs.onSurfaceVariant),
                      );
                    },
                  ),
          ),
        ),
      ]),
    );
  }
}
