import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

const _types = <String, String>{
  'product': 'Product',
  'batch': 'Batch',
  'shipping': 'Shipping',
  'warning': 'Warning',
};

Color _typeColor(String t) => switch (t) {
  'product' => Colors.blue,
  'batch' => Colors.teal,
  'shipping' => Colors.orange,
  'warning' => Colors.red,
  _ => Colors.grey,
};

class LabelTemplatesScreen extends ConsumerStatefulWidget {
  const LabelTemplatesScreen({super.key});

  @override
  ConsumerState<LabelTemplatesScreen> createState() => _LabelTemplatesScreenState();
}

class _LabelTemplatesScreenState extends ConsumerState<LabelTemplatesScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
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
      final page = await ref.read(manufacturingRepositoryProvider).listLabelTemplates(
        search: _search.text.trim(), labelType: _typeFilter, page: reset ? 1 : _page + 1,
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
    String labelType = 'product';
    final nameEn = TextEditingController();
    final nameAm = TextEditingController();
    final contentEn = TextEditingController();
    final contentAm = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
        title: const Text('New Label Template'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          DropdownButtonFormField<String>(
            value: labelType, decoration: const InputDecoration(labelText: 'Type'),
            items: _types.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(e.value))).toList(),
            onChanged: (v) => setDlg(() => labelType = v!),
          ),
          const SizedBox(height: 12),
          TextField(controller: nameEn, decoration: const InputDecoration(labelText: 'Name (English) *')),
          const SizedBox(height: 12),
          TextField(controller: nameAm, decoration: const InputDecoration(labelText: 'Name (Amharic)')),
          const SizedBox(height: 12),
          TextField(controller: contentEn, decoration: const InputDecoration(labelText: 'Content (English)'), maxLines: 3),
          const SizedBox(height: 12),
          TextField(controller: contentAm, decoration: const InputDecoration(labelText: 'Content (Amharic)'), maxLines: 3),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createLabelTemplate({
                  'type': labelType, 'name_en': nameEn.text.trim(),
                  if (nameAm.text.trim().isNotEmpty) 'name_am': nameAm.text.trim(),
                  if (contentEn.text.trim().isNotEmpty) 'content_en': contentEn.text.trim(),
                  if (contentAm.text.trim().isNotEmpty) 'content_am': contentAm.text.trim(),
                });
                if (mounted) { showMfgSnack(context, 'Template created'); _load(reset: true); }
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
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_mfg_label_templates')) {
      return Scaffold(appBar: AppBar(title: const Text('Label Templates')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_mfg_label_templates');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Label Templates')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(tooltip: 'New template', onPressed: _showCreate, icon: const Icon(Icons.add), label: const Text('New'))
          : null,
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: TextField(
            controller: _search,
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search templates...', border: OutlineInputBorder(), isDense: true),
            onChanged: (_) { _debounce?.cancel(); _debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true)); },
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          child: Row(children: [
            Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: const Text('All'), selected: _typeFilter == null, onSelected: (_) { setState(() => _typeFilter = null); _load(reset: true); })),
            for (final e in _types.entries)
              Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: Text(e.value), selected: _typeFilter == e.key, onSelected: (_) { setState(() => _typeFilter = _typeFilter == e.key ? null : e.key); _load(reset: true); })),
          ]),
        ),
        if (_error != null) Padding(padding: const EdgeInsets.all(12), child: Text(_error!, style: TextStyle(color: cs.error))),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => _load(reset: true),
            child: _items.isEmpty && !_loading
                ? ListView(children: const [SizedBox(height: 80), Center(child: Icon(Icons.label_outline, size: 48)), SizedBox(height: 12), Center(child: Text('No label templates yet.'))])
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
                      final t = _items[i];
                      final labelType = t['type']?.toString() ?? 'product';
                      final tColor = _typeColor(labelType);
                      return ListTile(
                        leading: Icon(Icons.label_outline, color: tColor),
                        title: Text(t['name_en']?.toString() ?? ''),
                        subtitle: t['name_am'] != null ? Text(t['name_am'].toString(), style: const TextStyle(fontStyle: FontStyle.italic)) : null,
                        trailing: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(color: tColor.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(6)),
                          child: Text(_types[labelType] ?? labelType, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: tColor)),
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
