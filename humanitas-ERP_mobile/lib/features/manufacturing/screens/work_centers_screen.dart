import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/work_center.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';

/// Work centers list with search and paged loading.
class WorkCentersScreen extends ConsumerStatefulWidget {
  const WorkCentersScreen({super.key});

  @override
  ConsumerState<WorkCentersScreen> createState() => _WorkCentersScreenState();
}

class _WorkCentersScreenState extends ConsumerState<WorkCentersScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  final List<WorkCenter> _items = [];
  int _page = 1;
  int _total = 0;
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load(reset: true);
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  Future<void> _load({bool reset = false}) async {
    if (_loading) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final page = await ref.read(manufacturingRepositoryProvider).listWorkCenters(
            search: _search.text.trim(),
            page: reset ? 1 : _page + 1,
          );
      if (!mounted) return;
      setState(() {
        if (reset) _items.clear();
        _items.addAll(page.items);
        _page = page.page;
        _total = page.total;
      });
    } on ManufacturingApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openCreate() async {
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const _CreateWorkCenterSheet(),
    );
    if (created == true && mounted) _load(reset: true);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') ||
        !auth.hasPermission('view_work_centers')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Work Centers')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final canCreate = auth.hasPermission('create_work_centers');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Work Centers')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(
              onPressed: _openCreate,
              icon: const Icon(Icons.add),
              label: const Text('New'),
            )
          : null,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
            child: TextField(
              controller: _search,
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Search work centers...',
                border: OutlineInputBorder(),
                isDense: true,
              ),
              onChanged: (_) {
                _debounce?.cancel();
                _debounce = Timer(
                    const Duration(milliseconds: 350), () => _load(reset: true));
              },
            ),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.all(12),
              child: Text(_error!, style: TextStyle(color: cs.error)),
            ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () => _load(reset: true),
              child: _items.isEmpty && !_loading
                  ? ListView(
                      children: const [
                        SizedBox(height: 80),
                        Center(child: Icon(Icons.factory_outlined, size: 48)),
                        SizedBox(height: 12),
                        Center(child: Text('No work centers yet.')),
                      ],
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.only(bottom: 96),
                      itemCount: _items.length + 1,
                      separatorBuilder: (_, _) => const Divider(height: 1),
                      itemBuilder: (context, i) {
                        if (i == _items.length) {
                          if (_loading) {
                            return const Padding(
                              padding: EdgeInsets.all(16),
                              child: Center(child: CircularProgressIndicator()),
                            );
                          }
                          if (_items.length < _total) {
                            return TextButton(
                              onPressed: () => _load(),
                              child: Text(
                                  'Load more (${_items.length} of $_total)'),
                            );
                          }
                          return Padding(
                            padding: const EdgeInsets.all(12),
                            child: Center(
                              child: Text(
                                'Showing ${_items.length} of $_total',
                                style: TextStyle(color: cs.onSurfaceVariant),
                              ),
                            ),
                          );
                        }
                        final wc = _items[i];
                        return ListTile(
                          leading: CircleAvatar(
                            backgroundColor: cs.primaryContainer,
                            child: Icon(Icons.factory_outlined,
                                color: cs.onPrimaryContainer),
                          ),
                          title: Text(wc.name),
                          subtitle: Text([
                            if (wc.code != null) wc.code!,
                            'Capacity: ${wc.capacity.toStringAsFixed(0)}',
                            if (wc.costPerHour > 0)
                              '${wc.costPerHour.toStringAsFixed(2)}/hr',
                          ].join(' · ')),
                          trailing: wc.activeWorkOrders > 0
                              ? Chip(
                                  label: Text('${wc.activeWorkOrders} active'),
                                  visualDensity: VisualDensity.compact,
                                )
                              : null,
                        );
                      },
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

class _CreateWorkCenterSheet extends ConsumerStatefulWidget {
  const _CreateWorkCenterSheet();

  @override
  ConsumerState<_CreateWorkCenterSheet> createState() =>
      _CreateWorkCenterSheetState();
}

class _CreateWorkCenterSheetState
    extends ConsumerState<_CreateWorkCenterSheet> {
  final _name = TextEditingController();
  final _code = TextEditingController();
  final _capacity = TextEditingController(text: '1');
  final _cost = TextEditingController(text: '0');
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _code.dispose();
    _capacity.dispose();
    _cost.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_name.text.trim().isEmpty) {
      setState(() => _error = 'Enter a name');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await ref.read(manufacturingRepositoryProvider).createWorkCenter({
        'name': _name.text.trim(),
        if (_code.text.trim().isNotEmpty) 'code': _code.text.trim(),
        'capacity':
            double.tryParse(_capacity.text.replaceAll(',', '.')) ?? 1,
        'cost_per_hour':
            double.tryParse(_cost.text.replaceAll(',', '.')) ?? 0,
      });
      if (!mounted) return;
      Navigator.of(context).pop(true);
    } on ManufacturingApiException catch (e) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = e.message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(
          16, 16, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('New Work Center',
              style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 16),
          TextField(
            controller: _name,
            decoration: const InputDecoration(
              labelText: 'Name',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _code,
            decoration: const InputDecoration(
              labelText: 'Code (optional)',
              border: OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _capacity,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(
                    labelText: 'Capacity',
                    border: OutlineInputBorder(),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: TextField(
                  controller: _cost,
                  keyboardType:
                      const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(
                    labelText: 'Cost/hr',
                    border: OutlineInputBorder(),
                  ),
                ),
              ),
            ],
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(_error!,
                  style:
                      TextStyle(color: Theme.of(context).colorScheme.error)),
            ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: _saving ? null : _save,
            child: Text(_saving ? 'Creating...' : 'Create'),
          ),
        ],
      ),
    );
  }
}
