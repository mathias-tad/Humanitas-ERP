import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

class PreventiveSchedulesScreen extends ConsumerStatefulWidget {
  const PreventiveSchedulesScreen({super.key});

  @override
  ConsumerState<PreventiveSchedulesScreen> createState() => _PreventiveSchedulesScreenState();
}

class _PreventiveSchedulesScreenState extends ConsumerState<PreventiveSchedulesScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  bool _dueOnly = false;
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
      final repo = ref.read(manufacturingRepositoryProvider);
      final page = _dueOnly
          ? await repo.listDueSchedules()
          : await repo.listPreventiveSchedules(search: _search.text.trim(), page: reset ? 1 : _page + 1);
      if (!mounted) return;
      setState(() { if (reset) _items.clear(); _items.addAll(page.items); _page = page.page; _total = page.total; });
    } on ManufacturingApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _showCreate() {
    final equipId = TextEditingController();
    final taskName = TextEditingController();
    final interval = TextEditingController();
    String intervalUnit = 'days';
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setDlg) => AlertDialog(
        title: const Text('New Preventive Schedule'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: equipId, decoration: const InputDecoration(labelText: 'Equipment ID *')),
          const SizedBox(height: 12),
          TextField(controller: taskName, decoration: const InputDecoration(labelText: 'Task Name *')),
          const SizedBox(height: 12),
          Row(children: [
            Expanded(child: TextField(controller: interval, decoration: const InputDecoration(labelText: 'Interval *'), keyboardType: TextInputType.number)),
            const SizedBox(width: 12),
            DropdownButton<String>(
              value: intervalUnit,
              items: const [
                DropdownMenuItem(value: 'days', child: Text('Days')),
                DropdownMenuItem(value: 'weeks', child: Text('Weeks')),
                DropdownMenuItem(value: 'months', child: Text('Months')),
              ],
              onChanged: (v) => setDlg(() => intervalUnit = v!),
            ),
          ]),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createPreventiveSchedule({
                  'equipment_id': equipId.text.trim(),
                  'task_name': taskName.text.trim(),
                  'interval_value': int.tryParse(interval.text) ?? 0,
                  'interval_unit': intervalUnit,
                });
                if (mounted) { showMfgSnack(context, 'Schedule created'); _load(reset: true); }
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
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_preventive_schedules')) {
      return Scaffold(appBar: AppBar(title: const Text('Preventive Schedules')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_preventive_schedules');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Preventive Schedules')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(tooltip: 'New schedule', onPressed: _showCreate, icon: const Icon(Icons.add), label: const Text('New'))
          : null,
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: TextField(
            controller: _search,
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search schedules...', border: OutlineInputBorder(), isDense: true),
            onChanged: (_) { _debounce?.cancel(); _debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true)); },
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          child: Row(children: [
            Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: const Text('All'), selected: !_dueOnly, onSelected: (_) { setState(() => _dueOnly = false); _load(reset: true); })),
            Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: const Text('Due Now'), selected: _dueOnly, onSelected: (_) { setState(() => _dueOnly = true); _load(reset: true); })),
          ]),
        ),
        if (_error != null) Padding(padding: const EdgeInsets.all(12), child: Text(_error!, style: TextStyle(color: cs.error))),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => _load(reset: true),
            child: _items.isEmpty && !_loading
                ? ListView(children: const [SizedBox(height: 80), Center(child: Icon(Icons.schedule_outlined, size: 48)), SizedBox(height: 12), Center(child: Text('No preventive schedules yet.'))])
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
                      final s = _items[i];
                      final nextDue = s['next_due']?.toString() ?? '';
                      final isOverdue = nextDue.isNotEmpty && DateTime.tryParse(nextDue)?.isBefore(DateTime.now()) == true;
                      return ListTile(
                        leading: Icon(isOverdue ? Icons.warning_amber : Icons.event_repeat, color: isOverdue ? Colors.orange : cs.onSurfaceVariant),
                        title: Text(s['task_name']?.toString() ?? ''),
                        subtitle: Text([s['equipment_name']?.toString(), 'Every ${s['interval_value']} ${s['interval_unit']}'].whereType<String>().where((v) => v.isNotEmpty).join(' · ')),
                        trailing: nextDue.isNotEmpty
                            ? Text(nextDue.substring(0, 10), style: TextStyle(fontSize: 12, color: isOverdue ? Colors.orange : cs.onSurfaceVariant))
                            : null,
                      );
                    },
                  ),
          ),
        ),
      ]),
    );
  }
}
