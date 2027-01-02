import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';
import '../widgets/s38_list_tab.dart';

class LabTestsScreen extends ConsumerStatefulWidget {
  const LabTestsScreen({super.key});
  @override
  ConsumerState<LabTestsScreen> createState() => _LabTestsScreenState();
}

class _LabTestsScreenState extends ConsumerState<LabTestsScreen> with TickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 4, vsync: this);

  @override
  void dispose() { _tabs.dispose(); super.dispose(); }

  void _showCreateDialog(String type) {
    final nameCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('New ${_typeLabel(type)}'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Name *')),
          const SizedBox(height: 12),
          TextField(controller: descCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'Description')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                final repo = ref.read(manufacturingRepositoryProvider);
                final data = {'name': nameCtrl.text.trim(), if (descCtrl.text.trim().isNotEmpty) 'description': descCtrl.text.trim()};
                switch (type) {
                  case 'method': await repo.createLabTestMethod(data); break;
                  case 'spec': await repo.createLabSpecification(data); break;
                  case 'study': await repo.createStabilityStudy(data); break;
                  case 'sample': await repo.createRetainedSample(data); break;
                }
                if (mounted) { showMfgSnack(context, '${_typeLabel(type)} created'); setState(() {}); }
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

  String _typeLabel(String t) => switch (t) {
    'method' => 'Test Method',
    'spec' => 'Specification',
    'study' => 'Stability Study',
    'sample' => 'Retained Sample',
    _ => t,
  };

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_lab_tests')) {
      return Scaffold(appBar: AppBar(title: const Text('Lab Information')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_lab_tests');
    final repo = ref.read(manufacturingRepositoryProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Lab Information'),
        bottom: TabBar(controller: _tabs, isScrollable: true, tabs: const [
          Tab(text: 'Test Methods'),
          Tab(text: 'Specifications'),
          Tab(text: 'Stability Studies'),
          Tab(text: 'Retained Samples'),
        ]),
      ),
      floatingActionButton: canCreate
          ? FloatingActionButton(
              tooltip: 'New record',
              onPressed: () => _showCreateDialog(['method', 'spec', 'study', 'sample'][_tabs.index]),
              child: const Icon(Icons.add),
            )
          : null,
      body: TabBarView(controller: _tabs, children: [
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listLabTestMethods(search: search, page: page),
          emptyIcon: 'science', emptyLabel: 'No test methods yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.science_outlined),
            title: Text(item['name']?.toString() ?? item['method_name']?.toString() ?? ''),
            subtitle: Text(item['category']?.toString() ?? ''),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listLabSpecifications(search: search, page: page),
          emptyIcon: 'science', emptyLabel: 'No specifications yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.rule_outlined),
            title: Text(item['name']?.toString() ?? ''),
            subtitle: Text(item['product_name']?.toString() ?? ''),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listStabilityStudies(search: search, page: page),
          emptyIcon: 'science', emptyLabel: 'No stability studies yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.thermostat_outlined),
            title: Text(item['name']?.toString() ?? ''),
            subtitle: Text('Condition: ${item['condition']?.toString() ?? '-'}'),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listRetainedSamples(search: search, page: page),
          emptyIcon: 'science', emptyLabel: 'No retained samples yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.inventory_2_outlined),
            title: Text(item['sample_reference']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text('Location: ${item['storage_location']?.toString() ?? '-'}'),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
      ]),
    );
  }
}
