import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';
import '../widgets/s38_list_tab.dart';

const _protocols = <String, String>{
  'mqtt': 'MQTT',
  'opcua': 'OPC UA',
  'modbus': 'Modbus',
  'http': 'HTTP',
  'other': 'Other',
};

const _alertSeverities = <String, Color>{
  'info': Colors.blue,
  'warning': Colors.orange,
  'critical': Colors.red,
};

class IotDevicesScreen extends ConsumerStatefulWidget {
  const IotDevicesScreen({super.key});
  @override
  ConsumerState<IotDevicesScreen> createState() => _IotDevicesScreenState();
}

class _IotDevicesScreenState extends ConsumerState<IotDevicesScreen> with TickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 4, vsync: this);

  @override
  void initState() {
    super.initState();
    _tabs.addListener(() { if (mounted) setState(() {}); });
  }

  @override
  void dispose() { _tabs.dispose(); super.dispose(); }

  void _showCreateDevice() {
    final nameCtrl = TextEditingController();
    final addrCtrl = TextEditingController();
    String protocol = 'mqtt';
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setDialogState) => AlertDialog(
        title: const Text('New IoT Device'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Device Name *')),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: protocol,
            decoration: const InputDecoration(labelText: 'Protocol', border: OutlineInputBorder(), isDense: true),
            items: _protocols.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(e.value))).toList(),
            onChanged: (v) { if (v != null) setDialogState(() => protocol = v); },
          ),
          const SizedBox(height: 12),
          TextField(controller: addrCtrl, decoration: const InputDecoration(labelText: 'Address / Topic')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createIotDevice({
                  'device_name': nameCtrl.text.trim(),
                  'protocol': protocol,
                  if (addrCtrl.text.trim().isNotEmpty) 'address': addrCtrl.text.trim(),
                });
                if (mounted) { showMfgSnack(context, 'Device created'); setState(() {}); }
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

  void _showCreateAlertRule() {
    final nameCtrl = TextEditingController();
    final metricCtrl = TextEditingController();
    final thresholdCtrl = TextEditingController();
    String condition = 'gt';
    String severity = 'warning';
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, setDialogState) => AlertDialog(
        title: const Text('New Alert Rule'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Rule Name *')),
          const SizedBox(height: 12),
          TextField(controller: metricCtrl, decoration: const InputDecoration(labelText: 'Metric *')),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: condition,
            decoration: const InputDecoration(labelText: 'Condition', border: OutlineInputBorder(), isDense: true),
            items: const [
              DropdownMenuItem(value: 'gt', child: Text('Greater than')),
              DropdownMenuItem(value: 'lt', child: Text('Less than')),
              DropdownMenuItem(value: 'eq', child: Text('Equal to')),
              DropdownMenuItem(value: 'gte', child: Text('Greater or equal')),
              DropdownMenuItem(value: 'lte', child: Text('Less or equal')),
            ],
            onChanged: (v) { if (v != null) setDialogState(() => condition = v); },
          ),
          const SizedBox(height: 12),
          TextField(controller: thresholdCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Threshold *')),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: severity,
            decoration: const InputDecoration(labelText: 'Severity', border: OutlineInputBorder(), isDense: true),
            items: _alertSeverities.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(e.key[0].toUpperCase() + e.key.substring(1)))).toList(),
            onChanged: (v) { if (v != null) setDialogState(() => severity = v); },
          ),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createIotAlertRule({
                  'rule_name': nameCtrl.text.trim(),
                  'metric': metricCtrl.text.trim(),
                  'condition': condition,
                  'threshold': double.tryParse(thresholdCtrl.text.trim()),
                  'severity': severity,
                });
                if (mounted) { showMfgSnack(context, 'Alert rule created'); setState(() {}); }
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
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_iot_devices')) {
      return Scaffold(appBar: AppBar(title: const Text('IoT Devices')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_iot_devices');
    final repo = ref.read(manufacturingRepositoryProvider);

    final showFab = canCreate && (_tabs.index == 0 || _tabs.index == 3);

    return Scaffold(
      appBar: AppBar(
        title: const Text('IoT / PLC Devices'),
        bottom: TabBar(controller: _tabs, isScrollable: true, tabs: const [
          Tab(text: 'Devices'),
          Tab(text: 'Readings'),
          Tab(text: 'Alerts'),
          Tab(text: 'Alert Rules'),
        ]),
      ),
      floatingActionButton: showFab
          ? FloatingActionButton(
              tooltip: _tabs.index == 0 ? 'New device' : 'New alert rule',
              onPressed: () => _tabs.index == 0 ? _showCreateDevice() : _showCreateAlertRule(),
              child: const Icon(Icons.add),
            )
          : null,
      body: TabBarView(controller: _tabs, children: [
        // ── Devices ──
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listIotDevices(search: search, page: page),
          emptyIcon: 'devices', emptyLabel: 'No IoT devices yet.',
          itemBuilder: (ctx, item) {
            final proto = item['protocol']?.toString() ?? '';
            final active = item['active'] == true || item['status']?.toString() == 'active';
            return ListTile(
              leading: Icon(Icons.sensors_outlined, color: active ? Colors.green : Theme.of(ctx).colorScheme.outlineVariant),
              title: Text(item['device_name']?.toString() ?? item['name']?.toString() ?? ''),
              subtitle: Text([_protocols[proto] ?? proto, item['work_center_name']?.toString()].whereType<String>().where((s) => s.isNotEmpty).join(' · ')),
              trailing: StatusBadge(status: active ? 'active' : 'inactive'),
            );
          },
        ),
        // ── Readings ──
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listAllIotReadings(page: page),
          emptyIcon: 'devices', emptyLabel: 'No readings yet.',
          hasSearch: false,
          itemBuilder: (ctx, item) {
            final value = item['value']?.toString() ?? '-';
            final unit = item['unit']?.toString() ?? '';
            final ts = item['timestamp']?.toString() ?? item['created_at']?.toString() ?? '';
            final short = ts.length >= 16 ? ts.substring(0, 16).replaceFirst('T', ' ') : ts;
            return ListTile(
              leading: const Icon(Icons.show_chart_outlined),
              title: Text('${item['metric']?.toString() ?? item['device_name']?.toString() ?? ''}: $value $unit'),
              subtitle: Text(item['device_name']?.toString() ?? ''),
              trailing: Text(short, style: TextStyle(fontSize: 11, color: Theme.of(ctx).colorScheme.onSurfaceVariant)),
            );
          },
        ),
        // ── Alerts ──
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listIotAlerts(page: page),
          emptyIcon: 'devices', emptyLabel: 'No alerts.',
          hasSearch: false,
          itemBuilder: (ctx, item) {
            final severity = item['severity']?.toString() ?? 'info';
            final color = _alertSeverities[severity] ?? Colors.blue;
            return ListTile(
              leading: Icon(Icons.warning_amber_rounded, color: color),
              title: Text(item['message']?.toString() ?? item['rule_name']?.toString() ?? ''),
              subtitle: Text(item['device_name']?.toString() ?? ''),
              trailing: StatusBadge(status: item['status']?.toString()),
            );
          },
        ),
        // ── Alert Rules ──
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listIotAlertRules(page: page),
          emptyIcon: 'devices', emptyLabel: 'No alert rules yet.',
          hasSearch: false,
          itemBuilder: (ctx, item) {
            final condition = item['condition']?.toString() ?? '';
            final threshold = item['threshold']?.toString() ?? '';
            final severity = item['severity']?.toString() ?? 'info';
            final color = _alertSeverities[severity] ?? Colors.blue;
            return ListTile(
              leading: Icon(Icons.rule_outlined, color: color),
              title: Text(item['rule_name']?.toString() ?? item['name']?.toString() ?? ''),
              subtitle: Text('${item['metric']?.toString() ?? ''} $condition $threshold'),
              trailing: StatusBadge(status: severity),
            );
          },
        ),
      ]),
    );
  }
}
