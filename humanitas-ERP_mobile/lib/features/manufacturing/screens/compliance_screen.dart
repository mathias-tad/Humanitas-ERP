import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';
import '../widgets/s38_list_tab.dart';

class ComplianceScreen extends ConsumerStatefulWidget {
  const ComplianceScreen({super.key});
  @override
  ConsumerState<ComplianceScreen> createState() => _ComplianceScreenState();
}

class _ComplianceScreenState extends ConsumerState<ComplianceScreen> with TickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 6, vsync: this);

  @override
  void dispose() { _tabs.dispose(); super.dispose(); }

  void _showCreate(int tabIndex) {
    if (tabIndex == 2) {
      _showCreateEnvironmental();
      return;
    }
    final nameCtrl = TextEditingController();
    final descCtrl = TextEditingController();
    final title = ['Batch Record', 'Cleaning Log', '', 'Calibration Record', 'Product Registration', 'Deviation Log'][tabIndex];
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('New $title'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(
            controller: nameCtrl,
            decoration: InputDecoration(
              labelText: switch (tabIndex) {
                0 => 'Batch Number *',
                4 => 'Product Name *',
                5 => 'Title *',
                _ => 'Name *',
              },
            ),
          ),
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
                final nameField = switch (tabIndex) {
                  0 => 'batch_number',
                  4 => 'product_name',
                  5 => 'title',
                  _ => 'name',
                };
                final data = {
                  nameField: nameCtrl.text.trim(),
                  if (descCtrl.text.trim().isNotEmpty) 'description': descCtrl.text.trim(),
                };
                switch (tabIndex) {
                  case 0: await repo.createBatchRecord(data); break;
                  case 1: await repo.createCleaningLog(data); break;
                  case 3: await repo.createCalibrationRecord(data); break;
                  case 4: await repo.createProductRegistration(data); break;
                  case 5: await repo.createDeviationLog(data); break;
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

  void _showCreateEnvironmental() {
    final locCtrl = TextEditingController();
    final paramCtrl = TextEditingController();
    final valueCtrl = TextEditingController();
    final unitCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Environmental Reading'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: locCtrl, decoration: const InputDecoration(labelText: 'Location *')),
          const SizedBox(height: 12),
          TextField(controller: paramCtrl, decoration: const InputDecoration(labelText: 'Parameter *')),
          const SizedBox(height: 12),
          TextField(controller: valueCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Value *')),
          const SizedBox(height: 12),
          TextField(controller: unitCtrl, decoration: const InputDecoration(labelText: 'Unit')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).addEnvironmentalReading({
                  'location': locCtrl.text.trim(),
                  'parameter': paramCtrl.text.trim(),
                  'value': double.tryParse(valueCtrl.text.trim()),
                  if (unitCtrl.text.trim().isNotEmpty) 'unit': unitCtrl.text.trim(),
                });
                if (mounted) { showMfgSnack(context, 'Reading recorded'); setState(() {}); }
              } on ManufacturingApiException catch (e) {
                if (mounted) showMfgSnack(context, e.message, error: true);
              }
            },
            child: const Text('Save'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_compliance_records')) {
      return Scaffold(appBar: AppBar(title: const Text('EFDA Compliance')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_compliance_records');
    final repo = ref.read(manufacturingRepositoryProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('EFDA Compliance'),
        bottom: TabBar(controller: _tabs, isScrollable: true, tabs: const [
          Tab(text: 'Batch Records'),
          Tab(text: 'Cleaning'),
          Tab(text: 'Env Monitor'),
          Tab(text: 'Calibration'),
          Tab(text: 'Registrations'),
          Tab(text: 'Deviations'),
        ]),
      ),
      floatingActionButton: canCreate
          ? FloatingActionButton(
              tooltip: 'New record',
              onPressed: () => _showCreate(_tabs.index),
              child: const Icon(Icons.add),
            )
          : null,
      body: TabBarView(controller: _tabs, children: [
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listBatchRecords(search: search, page: page),
          emptyIcon: 'verified', emptyLabel: 'No batch records yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.assignment_outlined),
            title: Text(item['batch_number']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text(item['product_name']?.toString() ?? ''),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listCleaningLogs(search: search, page: page),
          emptyIcon: 'verified', emptyLabel: 'No cleaning logs yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.cleaning_services_outlined),
            title: Text(item['name']?.toString() ?? item['area']?.toString() ?? ''),
            subtitle: Text('Cleaned by: ${item['cleaned_by_name']?.toString() ?? '-'}'),
            trailing: item['verified_at'] != null
                ? const Icon(Icons.verified, color: Colors.green, size: 20)
                : Icon(Icons.pending_outlined, color: Theme.of(ctx).colorScheme.outlineVariant, size: 20),
          ),
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listEnvironmentalMonitoring(page: page),
          emptyIcon: 'verified', emptyLabel: 'No environmental readings yet.',
          hasSearch: false,
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.thermostat_outlined),
            title: Text(item['parameter']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text('Location: ${item['location']?.toString() ?? '-'}'),
            trailing: Text('${item['value']?.toString() ?? '-'} ${item['unit']?.toString() ?? ''}',
                style: const TextStyle(fontWeight: FontWeight.w600)),
          ),
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listCalibrationRecords(search: search, page: page),
          emptyIcon: 'verified', emptyLabel: 'No calibration records yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.straighten_outlined),
            title: Text(item['equipment_name']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text('Next due: ${item['next_calibration_date']?.toString().substring(0, 10) ?? '-'}'),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listProductRegistrations(search: search, page: page),
          emptyIcon: 'verified', emptyLabel: 'No product registrations yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.app_registration_outlined),
            title: Text(item['product_name']?.toString() ?? item['name']?.toString() ?? ''),
            subtitle: Text('Reg #: ${item['registration_number']?.toString() ?? '-'}'),
            trailing: StatusBadge(status: item['status']?.toString()),
          ),
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listDeviationLogs(search: search, page: page),
          emptyIcon: 'verified', emptyLabel: 'No deviations.',
          itemBuilder: (ctx, item) {
            final severity = item['severity']?.toString() ?? 'minor';
            return ListTile(
              leading: Icon(Icons.report_outlined, color: severity == 'critical' ? Colors.red : severity == 'major' ? Colors.orange : null),
              title: Text(item['title']?.toString() ?? item['name']?.toString() ?? ''),
              subtitle: Text(severity[0].toUpperCase() + severity.substring(1)),
              trailing: StatusBadge(status: item['status']?.toString()),
            );
          },
        ),
      ]),
    );
  }
}
