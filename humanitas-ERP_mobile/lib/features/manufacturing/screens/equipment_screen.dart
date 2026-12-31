import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

const _statuses = <String, String>{
  'active': 'Active',
  'inactive': 'Inactive',
  'under_maintenance': 'Maintenance',
  'broken': 'Broken',
};

const _reportDownPriorities = <String, String>{
  'low': 'Low',
  'medium': 'Medium',
  'high': 'High',
  'critical': 'Critical',
};

Color _statusColor(BuildContext context, String status) {
  final cs = Theme.of(context).colorScheme;
  return switch (status) {
    'active' => Colors.green,
    'inactive' => cs.outlineVariant,
    'under_maintenance' => Colors.orange,
    'broken' => cs.error,
    _ => cs.outlineVariant,
  };
}

class EquipmentScreen extends ConsumerStatefulWidget {
  const EquipmentScreen({super.key});

  @override
  ConsumerState<EquipmentScreen> createState() => _EquipmentScreenState();
}

class _EquipmentScreenState extends ConsumerState<EquipmentScreen> {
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
      final page = await ref.read(manufacturingRepositoryProvider).listEquipment(
        search: _search.text.trim(), status: _statusFilter, page: reset ? 1 : _page + 1,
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
    final code = TextEditingController();
    final location = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Equipment'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: name, decoration: const InputDecoration(labelText: 'Name *')),
          const SizedBox(height: 12),
          TextField(controller: code, decoration: const InputDecoration(labelText: 'Code')),
          const SizedBox(height: 12),
          TextField(controller: location, decoration: const InputDecoration(labelText: 'Location')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createEquipment({
                  'name': name.text.trim(),
                  if (code.text.trim().isNotEmpty) 'code': code.text.trim(),
                  if (location.text.trim().isNotEmpty) 'location': location.text.trim(),
                });
                if (mounted) { showMfgSnack(context, 'Equipment created'); _load(reset: true); }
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

  void _showReportDown(Map<String, dynamic> eq) {
    final eqId = eq['id']?.toString() ?? '';
    final eqName = eq['name']?.toString() ?? '';
    final descCtrl = TextEditingController();
    String priority = 'high';

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          return Padding(
            padding: EdgeInsets.fromLTRB(
              16,
              24,
              16,
              MediaQuery.of(ctx).viewInsets.bottom + 16,
            ),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Report Machine Down',
                  style: Theme.of(ctx).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                ),
                const SizedBox(height: 16),
                TextField(
                  readOnly: true,
                  decoration: InputDecoration(
                    labelText: 'Equipment',
                    border: const OutlineInputBorder(),
                    isDense: true,
                    hintText: eqName,
                  ),
                  controller: TextEditingController(text: eqName),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: descCtrl,
                  maxLength: 1000,
                  maxLines: 3,
                  decoration: const InputDecoration(
                    labelText: 'Description *',
                    hintText: 'What happened?',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  value: priority,
                  decoration: const InputDecoration(
                    labelText: 'Priority',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                  items: _reportDownPriorities.entries
                      .map((e) => DropdownMenuItem(
                            value: e.key,
                            child: Text(e.value),
                          ))
                      .toList(),
                  onChanged: (v) {
                    if (v != null) setSheetState(() => priority = v);
                  },
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton.icon(
                    icon: const Icon(Icons.warning_amber_rounded),
                    label: const Text('Submit Report'),
                    onPressed: () async {
                      final desc = descCtrl.text.trim();
                      if (desc.isEmpty) {
                        showMfgSnack(ctx, 'Description is required', error: true);
                        return;
                      }
                      Navigator.pop(ctx);
                      try {
                        await ref
                            .read(manufacturingRepositoryProvider)
                            .reportEquipmentDown(
                              eqId,
                              desc,
                              priority: priority,
                            );
                        if (mounted) {
                          showMfgSnack(context, 'Machine down reported');
                          _load(reset: true);
                        }
                      } on ManufacturingApiException catch (e) {
                        if (mounted) showMfgSnack(context, e.message, error: true);
                      }
                    },
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_equipment')) {
      return Scaffold(appBar: AppBar(title: const Text('Equipment')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_equipment');
    final canReportDown = auth.hasPermission('report_equipment_down');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Equipment')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(tooltip: 'New equipment', onPressed: _showCreate, icon: const Icon(Icons.add), label: const Text('New'))
          : null,
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: TextField(
            controller: _search,
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search equipment...', border: OutlineInputBorder(), isDense: true),
            onChanged: (_) { _debounce?.cancel(); _debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true)); },
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          child: Row(children: [
            Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: const Text('All'), selected: _statusFilter == null, onSelected: (_) { setState(() => _statusFilter = null); _load(reset: true); })),
            for (final e in _statuses.entries)
              Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: Text(e.value), selected: _statusFilter == e.key, onSelected: (_) { setState(() => _statusFilter = _statusFilter == e.key ? null : e.key); _load(reset: true); })),
          ]),
        ),
        if (_error != null) Padding(padding: const EdgeInsets.all(12), child: Text(_error!, style: TextStyle(color: cs.error))),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => _load(reset: true),
            child: _items.isEmpty && !_loading
                ? ListView(children: const [SizedBox(height: 80), Center(child: Icon(Icons.precision_manufacturing_outlined, size: 48)), SizedBox(height: 12), Center(child: Text('No equipment yet.'))])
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
                      final eq = _items[i];
                      final status = eq['status']?.toString() ?? 'active';
                      final color = _statusColor(context, status);
                      final isDownDisabled = status == 'broken' || status == 'under_maintenance';
                      return ListTile(
                        leading: Icon(Icons.settings_outlined, color: cs.onSurfaceVariant),
                        title: Text(eq['name']?.toString() ?? ''),
                        subtitle: Text([eq['code']?.toString(), eq['location']?.toString()].whereType<String>().where((s) => s.isNotEmpty).join(' · ')),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (canReportDown)
                              IconButton(
                                tooltip: 'Report machine down',
                                icon: Icon(
                                  Icons.warning_amber_rounded,
                                  color: isDownDisabled
                                      ? cs.outlineVariant
                                      : cs.error,
                                ),
                                onPressed: isDownDisabled
                                    ? null
                                    : () => _showReportDown(eq),
                              ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                              decoration: BoxDecoration(color: color.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(6), border: Border.all(color: color.withValues(alpha: 0.4))),
                              child: Text(_statuses[status] ?? status, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color)),
                            ),
                          ],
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
