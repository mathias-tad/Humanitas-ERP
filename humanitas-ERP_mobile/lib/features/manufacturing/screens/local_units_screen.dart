import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

class LocalUnitsScreen extends ConsumerStatefulWidget {
  const LocalUnitsScreen({super.key});

  @override
  ConsumerState<LocalUnitsScreen> createState() => _LocalUnitsScreenState();
}

class _LocalUnitsScreenState extends ConsumerState<LocalUnitsScreen> {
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
      final page = await ref.read(manufacturingRepositoryProvider).listLocalUnits(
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
    final localName = TextEditingController();
    final localNameAm = TextEditingController();
    final intlUnit = TextEditingController();
    final factor = TextEditingController(text: '1');
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Local Unit'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: localName, decoration: const InputDecoration(labelText: 'Local Name (English) *')),
          const SizedBox(height: 12),
          TextField(controller: localNameAm, decoration: const InputDecoration(labelText: 'Local Name (Amharic)')),
          const SizedBox(height: 12),
          TextField(controller: intlUnit, decoration: const InputDecoration(labelText: 'International Unit *')),
          const SizedBox(height: 12),
          TextField(controller: factor, decoration: const InputDecoration(labelText: 'Conversion Factor *'), keyboardType: TextInputType.number),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createLocalUnit({
                  'local_name': localName.text.trim(),
                  if (localNameAm.text.trim().isNotEmpty) 'local_name_am': localNameAm.text.trim(),
                  'international_unit': intlUnit.text.trim(),
                  'conversion_factor': double.tryParse(factor.text) ?? 1,
                });
                if (mounted) { showMfgSnack(context, 'Unit created'); _load(reset: true); }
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
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_local_units')) {
      return Scaffold(appBar: AppBar(title: const Text('Local Units')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_local_units');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Local Units')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(tooltip: 'New unit', onPressed: _showCreate, icon: const Icon(Icons.add), label: const Text('New'))
          : null,
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: TextField(
            controller: _search,
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search units...', border: OutlineInputBorder(), isDense: true),
            onChanged: (_) { _debounce?.cancel(); _debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true)); },
          ),
        ),
        if (_error != null) Padding(padding: const EdgeInsets.all(12), child: Text(_error!, style: TextStyle(color: cs.error))),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => _load(reset: true),
            child: _items.isEmpty && !_loading
                ? ListView(children: const [SizedBox(height: 80), Center(child: Icon(Icons.straighten_outlined, size: 48)), SizedBox(height: 12), Center(child: Text('No local units yet.'))])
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
                      final u = _items[i];
                      final factor = u['conversion_factor']?.toString() ?? '1';
                      return ListTile(
                        leading: Icon(Icons.straighten_outlined, color: cs.onSurfaceVariant),
                        title: Text(u['local_name']?.toString() ?? ''),
                        subtitle: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (u['local_name_am'] != null && u['local_name_am'].toString().isNotEmpty)
                              Text(u['local_name_am'].toString(), style: const TextStyle(fontStyle: FontStyle.italic)),
                            Text('1 ${u['local_name'] ?? ''} = $factor ${u['international_unit'] ?? ''}', style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant)),
                          ],
                        ),
                        isThreeLine: u['local_name_am'] != null && u['local_name_am'].toString().isNotEmpty,
                      );
                    },
                  ),
          ),
        ),
      ]),
    );
  }
}
