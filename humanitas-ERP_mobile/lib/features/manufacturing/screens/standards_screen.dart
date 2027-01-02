import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';
import '../widgets/s38_list_tab.dart';

class StandardsScreen extends ConsumerStatefulWidget {
  const StandardsScreen({super.key});
  @override
  ConsumerState<StandardsScreen> createState() => _StandardsScreenState();
}

class _StandardsScreenState extends ConsumerState<StandardsScreen> with TickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 5, vsync: this);

  @override
  void dispose() { _tabs.dispose(); super.dispose(); }

  void _showCreate(int tabIndex) {
    final nameCtrl = TextEditingController();
    final title = ['Product Standard', 'ES Mark', 'Certificate', 'Metrology Record', 'Lab Result'][tabIndex];
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('New $title'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: nameCtrl, decoration: InputDecoration(labelText: tabIndex == 0 ? 'ES Number *' : 'Name *')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                final repo = ref.read(manufacturingRepositoryProvider);
                final data = {if (tabIndex == 0) 'es_number': nameCtrl.text.trim() else 'name': nameCtrl.text.trim()};
                switch (tabIndex) {
                  case 0: await repo.createProductStandard(data); break;
                  case 1: await repo.createEsMarkAuthorization(data); break;
                  case 2: await repo.createConformityCertificate(data); break;
                  case 3: await repo.createMetrologyRecord(data); break;
                  case 4: await repo.createAccreditedLabResult(data); break;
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
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_standards')) {
      return Scaffold(appBar: AppBar(title: const Text('Standards')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_standards');
    final repo = ref.read(manufacturingRepositoryProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Ethiopian Standards'),
        bottom: TabBar(controller: _tabs, isScrollable: true, tabs: const [
          Tab(text: 'Standards'),
          Tab(text: 'ES Marks'),
          Tab(text: 'Certificates'),
          Tab(text: 'Metrology'),
          Tab(text: 'Lab Results'),
        ]),
      ),
      floatingActionButton: canCreate
          ? FloatingActionButton(tooltip: 'New record', onPressed: () => _showCreate(_tabs.index), child: const Icon(Icons.add))
          : null,
      body: TabBarView(controller: _tabs, children: [
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listProductStandards(search: search, page: page),
          emptyIcon: 'badge', emptyLabel: 'No product standards yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.article_outlined),
            title: Text('ES ${item['es_number']?.toString() ?? ''}'),
            subtitle: Text(item['title']?.toString() ?? item['product_name']?.toString() ?? ''),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listEsMarkAuthorizations(search: search, page: page),
          emptyIcon: 'badge', emptyLabel: 'No ES mark authorizations yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.verified_outlined),
            title: Text(item['product_name']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text('Expires: ${item['expiry_date']?.toString().substring(0, 10) ?? '-'}'),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listConformityCertificates(search: search, page: page),
          emptyIcon: 'badge', emptyLabel: 'No certificates yet.',
          itemBuilder: (ctx, item) {
            final expiry = item['expiry_date']?.toString();
            final isExpired = expiry != null && DateTime.tryParse(expiry)?.isBefore(DateTime.now()) == true;
            return ListTile(
              leading: Icon(Icons.workspace_premium_outlined, color: isExpired ? Colors.red : null),
              title: Text(item['certificate_number']?.toString() ?? item['name']?.toString() ?? ''),
              subtitle: Text('ECAE · ${item['issuing_body']?.toString() ?? '-'}'),
              trailing: isExpired
                  ? const StatusBadge(status: 'expired')
                  : StatusBadge(status: item['status']?.toString()),
            );
          },
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listMetrologyRecords(search: search, page: page),
          emptyIcon: 'badge', emptyLabel: 'No metrology records yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.straighten_outlined),
            title: Text(item['instrument_name']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text('Traceable to: Ethiopian Metrology Institute'),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listAccreditedLabResults(search: search, page: page),
          emptyIcon: 'badge', emptyLabel: 'No accredited lab results yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.biotech_outlined),
            title: Text(item['test_name']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text('Lab: ${item['lab_name']?.toString() ?? '-'}'),
            trailing: StatusBadge(status: item['result']?.toString() ?? item['status']?.toString()),
          ),
        ),
      ]),
    );
  }
}
