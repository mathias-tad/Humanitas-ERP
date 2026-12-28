import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/work_order.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

/// Work orders list / shop floor view: grouped by state, with search and paged loading.
class WorkOrdersScreen extends ConsumerStatefulWidget {
  const WorkOrdersScreen({super.key});

  @override
  ConsumerState<WorkOrdersScreen> createState() => _WorkOrdersScreenState();
}

class _WorkOrdersScreenState extends ConsumerState<WorkOrdersScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String? _stateFilter;
  final List<WorkOrder> _items = [];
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
      final page = await ref.read(manufacturingRepositoryProvider).listWorkOrders(
            search: _search.text.trim(),
            state: _stateFilter,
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

  Future<void> _startWo(WorkOrder wo) async {
    try {
      await ref.read(manufacturingRepositoryProvider).startWorkOrder(wo.id);
      if (mounted) {
        showMfgSnack(context, 'Work order started');
        _load(reset: true);
      }
    } on ManufacturingApiException catch (e) {
      if (mounted) showMfgSnack(context, e.message, error: true);
    }
  }

  Future<void> _pauseWo(WorkOrder wo) async {
    try {
      await ref.read(manufacturingRepositoryProvider).pauseWorkOrder(wo.id);
      if (mounted) {
        showMfgSnack(context, 'Work order paused');
        _load(reset: true);
      }
    } on ManufacturingApiException catch (e) {
      if (mounted) showMfgSnack(context, e.message, error: true);
    }
  }

  Future<void> _finishWo(WorkOrder wo) async {
    try {
      await ref.read(manufacturingRepositoryProvider).finishWorkOrder(wo.id);
      if (mounted) {
        showMfgSnack(context, 'Work order finished');
        _load(reset: true);
      }
    } on ManufacturingApiException catch (e) {
      if (mounted) showMfgSnack(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') ||
        !auth.hasPermission('view_work_orders')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Work Orders')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final canStart = auth.hasPermission('start_work_orders');
    final canPause = auth.hasPermission('pause_work_orders');
    final canFinish = auth.hasPermission('finish_work_orders');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Work Orders')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
            child: TextField(
              controller: _search,
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Search work orders...',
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
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            child: Row(
              children: [
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ChoiceChip(
                    label: const Text('All'),
                    selected: _stateFilter == null,
                    onSelected: (_) {
                      setState(() => _stateFilter = null);
                      _load(reset: true);
                    },
                  ),
                ),
                for (final entry in woStates.entries)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: ChoiceChip(
                      label: Text(entry.value),
                      selected: _stateFilter == entry.key,
                      onSelected: (_) {
                        setState(() => _stateFilter =
                            _stateFilter == entry.key ? null : entry.key);
                        _load(reset: true);
                      },
                    ),
                  ),
              ],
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
                        Center(child: Icon(Icons.build_outlined, size: 48)),
                        SizedBox(height: 12),
                        Center(child: Text('No work orders yet.')),
                      ],
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.only(bottom: 32),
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
                        final wo = _items[i];
                        return ListTile(
                          title: Text(wo.name),
                          subtitle: Text([
                            wo.workCenterName,
                            if (wo.moReference != null) wo.moReference!,
                            if (wo.assignedToName != null)
                              wo.assignedToName!,
                          ].join(' · ')),
                          trailing: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              WoStateBadge(state: wo.state),
                              if (canStart &&
                                  (wo.state == 'pending' ||
                                      wo.state == 'ready'))
                                IconButton(
                                  tooltip: 'Start',
                                  icon: const Icon(Icons.play_arrow),
                                  onPressed: () => _startWo(wo),
                                ),
                              if (canPause && wo.state == 'progress')
                                IconButton(
                                  tooltip: 'Pause',
                                  icon: const Icon(Icons.pause),
                                  onPressed: () => _pauseWo(wo),
                                ),
                              if (canFinish && wo.state == 'progress')
                                IconButton(
                                  tooltip: 'Finish',
                                  icon: const Icon(Icons.done),
                                  onPressed: () => _finishWo(wo),
                                ),
                            ],
                          ),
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
