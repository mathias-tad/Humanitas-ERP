import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';
import '../widgets/s38_list_tab.dart';

class IndustrialParksScreen extends ConsumerStatefulWidget {
  const IndustrialParksScreen({super.key});
  @override
  ConsumerState<IndustrialParksScreen> createState() => _IndustrialParksScreenState();
}

class _IndustrialParksScreenState extends ConsumerState<IndustrialParksScreen> with TickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 3, vsync: this);

  @override
  void dispose() { _tabs.dispose(); super.dispose(); }

  void _showCreate(int tabIndex) {
    final nameCtrl = TextEditingController();
    final title = ['Park Registration', 'Park Report', 'Effluent Log'][tabIndex];
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('New $title'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: nameCtrl, decoration: InputDecoration(labelText: tabIndex == 0 ? 'Park Name *' : 'Title *')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                final repo = ref.read(manufacturingRepositoryProvider);
                final data = {if (tabIndex == 0) 'park_name': nameCtrl.text.trim() else 'title': nameCtrl.text.trim()};
                switch (tabIndex) {
                  case 0: await repo.createParkRegistration(data); break;
                  case 1: await repo.createParkReport(data); break;
                  case 2: await repo.createEffluentLog(data); break;
                }
                if (mounted) { showMfgSnack(context, '$title created'); setState(() {}); }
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
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_park_operations')) {
      return Scaffold(appBar: AppBar(title: const Text('Industrial Parks')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_park_operations');
    final repo = ref.read(manufacturingRepositoryProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Industrial Parks'),
        bottom: TabBar(controller: _tabs, tabs: const [
          Tab(text: 'Registrations'),
          Tab(text: 'Reports'),
          Tab(text: 'Effluent'),
        ]),
      ),
      floatingActionButton: canCreate
          ? FloatingActionButton(tooltip: 'New record', onPressed: () => _showCreate(_tabs.index), child: const Icon(Icons.add))
          : null,
      body: TabBarView(controller: _tabs, children: [
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listParkRegistrations(search: search, page: page),
          emptyIcon: 'factory', emptyLabel: 'No park registrations yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.factory_outlined),
            title: Text(item['park_name']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text(item['park_location']?.toString() ?? ''),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listParkReports(search: search, page: page),
          emptyIcon: 'factory', emptyLabel: 'No park reports yet.',
          itemBuilder: (ctx, item) {
            final status = item['status']?.toString() ?? 'draft';
            return ListTile(
              leading: const Icon(Icons.summarize_outlined),
              title: Text(item['title']?.toString() ?? item['name']?.toString() ?? ''),
              subtitle: Text(item['period']?.toString() ?? ''),
              trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                StatusBadge(status: status),
                if (status == 'draft')
                  IconButton(
                    tooltip: 'Submit report',
                    icon: const Icon(Icons.send_outlined, size: 20),
                    onPressed: () async {
                      try {
                        await repo.submitParkReport(item['id']?.toString() ?? '');
                        if (mounted) { showMfgSnack(context, 'Report submitted'); setState(() {}); }
                      } on ManufacturingApiException catch (e) {
                        if (mounted) showMfgSnack(context, e.message, error: true);
                      }
                    },
                  ),
              ]),
            );
          },
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listEffluentLogs(page: page),
          emptyIcon: 'factory', emptyLabel: 'No effluent logs yet.',
          hasSearch: false,
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.water_outlined),
            title: Text(item['parameter']?.toString() ?? item['title']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text('Value: ${item['value']?.toString() ?? '-'} ${item['unit']?.toString() ?? ''}'),
            trailing: Text(item['date']?.toString().substring(0, 10) ?? '', style: TextStyle(fontSize: 12, color: Theme.of(ctx).colorScheme.onSurfaceVariant)),
          ),
        ),
      ]),
    );
  }
}
