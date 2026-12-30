import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

const _states = <String, String>{
  'open': 'Open',
  'in_progress': 'In Progress',
  'done': 'Done',
  'cancelled': 'Cancelled',
};

const _types = <String, String>{
  'corrective': 'Corrective',
  'preventive': 'Preventive',
  'predictive': 'Predictive',
};

const _priorities = <String, String>{
  'urgent': 'Urgent',
  'high': 'High',
  'normal': 'Normal',
  'low': 'Low',
};

Color _stateColor(BuildContext context, String state) {
  final cs = Theme.of(context).colorScheme;
  return switch (state) {
    'open' => cs.outlineVariant,
    'in_progress' => cs.primary,
    'done' => Colors.green,
    'cancelled' => cs.error,
    _ => cs.outlineVariant,
  };
}

Color _prioColor(String p) => switch (p) {
  'urgent' => Colors.red,
  'high' => Colors.orange,
  'normal' => Colors.blue,
  _ => Colors.grey,
};

class MaintenanceRequestsScreen extends ConsumerStatefulWidget {
  const MaintenanceRequestsScreen({super.key});

  @override
  ConsumerState<MaintenanceRequestsScreen> createState() => _MaintenanceRequestsScreenState();
}

class _MaintenanceRequestsScreenState extends ConsumerState<MaintenanceRequestsScreen> {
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
      final page = await ref.read(manufacturingRepositoryProvider).listMaintenanceRequests(
        search: _search.text.trim(), state: _stateFilter, requestType: _typeFilter, page: reset ? 1 : _page + 1,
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
    String reqType = 'corrective';
    String priority = 'normal';
    final equipId = TextEditingController();
    final desc = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
        title: const Text('New Maintenance Request'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: equipId, decoration: const InputDecoration(labelText: 'Equipment ID *')),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: reqType, decoration: const InputDecoration(labelText: 'Type'),
            items: _types.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(e.value))).toList(),
            onChanged: (v) => setDlg(() => reqType = v!),
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: priority, decoration: const InputDecoration(labelText: 'Priority'),
            items: _priorities.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(e.value))).toList(),
            onChanged: (v) => setDlg(() => priority = v!),
          ),
          const SizedBox(height: 12),
          TextField(controller: desc, decoration: const InputDecoration(labelText: 'Description'), maxLines: 3),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createMaintenanceRequest({
                  'equipment_id': equipId.text.trim(), 'request_type': reqType, 'priority': priority,
                  if (desc.text.trim().isNotEmpty) 'description': desc.text.trim(),
                });
                if (mounted) { showMfgSnack(context, 'Request created'); _load(reset: true); }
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
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_maintenance_requests')) {
      return Scaffold(appBar: AppBar(title: const Text('Maintenance Requests')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_maintenance_requests');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Maintenance Requests')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(tooltip: 'New request', onPressed: _showCreate, icon: const Icon(Icons.add), label: const Text('New Request'))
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
            for (final e in _states.entries)
              Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: Text(e.value), selected: _stateFilter == e.key, onSelected: (_) { setState(() => _stateFilter = _stateFilter == e.key ? null : e.key); _load(reset: true); })),
          ]),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 8),
          child: Row(children: [
            Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: const Text('All Types'), selected: _typeFilter == null, onSelected: (_) { setState(() => _typeFilter = null); _load(reset: true); })),
            for (final e in _types.entries)
              Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: Text(e.value), selected: _typeFilter == e.key, onSelected: (_) { setState(() => _typeFilter = _typeFilter == e.key ? null : e.key); _load(reset: true); })),
          ]),
        ),
        if (_error != null) Padding(padding: const EdgeInsets.all(12), child: Text(_error!, style: TextStyle(color: cs.error))),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => _load(reset: true),
            child: _items.isEmpty && !_loading
                ? ListView(children: const [SizedBox(height: 80), Center(child: Icon(Icons.build_outlined, size: 48)), SizedBox(height: 12), Center(child: Text('No maintenance requests yet.'))])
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
                      final state = r['state']?.toString() ?? 'open';
                      final prio = r['priority']?.toString() ?? 'normal';
                      final sColor = _stateColor(context, state);
                      return ListTile(
                        title: Text(r['name']?.toString() ?? ''),
                        subtitle: Text([_types[r['request_type']?.toString()], r['equipment_name']?.toString()].whereType<String>().where((s) => s.isNotEmpty).join(' · ')),
                        trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            margin: const EdgeInsets.only(right: 6),
                            decoration: BoxDecoration(color: _prioColor(prio).withValues(alpha: 0.15), borderRadius: BorderRadius.circular(4)),
                            child: Text(_priorities[prio] ?? prio, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: _prioColor(prio))),
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(color: sColor.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(6), border: Border.all(color: sColor.withValues(alpha: 0.4))),
                            child: Text(_states[state] ?? state, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: sColor)),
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
