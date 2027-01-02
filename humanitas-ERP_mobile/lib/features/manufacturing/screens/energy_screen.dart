import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';
import '../widgets/s38_list_tab.dart';

const _meterTypes = <String, IconData>{
  'electricity': Icons.bolt_outlined,
  'water': Icons.water_drop_outlined,
  'steam': Icons.cloud_outlined,
  'gas': Icons.local_fire_department_outlined,
  'fuel': Icons.local_gas_station_outlined,
};

class EnergyScreen extends ConsumerStatefulWidget {
  const EnergyScreen({super.key});
  @override
  ConsumerState<EnergyScreen> createState() => _EnergyScreenState();
}

class _EnergyScreenState extends ConsumerState<EnergyScreen> with TickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 4, vsync: this);

  @override
  void initState() {
    super.initState();
    _tabs.addListener(() { if (mounted) setState(() {}); });
  }

  @override
  void dispose() { _tabs.dispose(); super.dispose(); }

  void _showCreateMeter() {
    final nameCtrl = TextEditingController();
    String meterType = 'electricity';
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(builder: (ctx, ss) => AlertDialog(
        title: const Text('New Meter'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Meter Name *')),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: meterType,
            decoration: const InputDecoration(labelText: 'Type', border: OutlineInputBorder(), isDense: true),
            items: _meterTypes.keys.map((k) => DropdownMenuItem(value: k, child: Text(k[0].toUpperCase() + k.substring(1)))).toList(),
            onChanged: (v) { if (v != null) ss(() => meterType = v); },
          ),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createEnergyMeter({
                  'name': nameCtrl.text.trim(), 'meter_type': meterType,
                });
                if (mounted) { showMfgSnack(context, 'Meter created'); setState(() {}); }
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

  void _showAddAllocation() {
    final wcCtrl = TextEditingController();
    final meterCtrl = TextEditingController();
    final pctCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Energy Allocation'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: wcCtrl, decoration: const InputDecoration(labelText: 'Work Center Name *')),
          const SizedBox(height: 12),
          TextField(controller: meterCtrl, decoration: const InputDecoration(labelText: 'Meter Name *')),
          const SizedBox(height: 12),
          TextField(controller: pctCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Percentage (%)')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createEnergyAllocation({
                  'work_center_name': wcCtrl.text.trim(),
                  'meter_name': meterCtrl.text.trim(),
                  if (pctCtrl.text.trim().isNotEmpty) 'percentage': double.tryParse(pctCtrl.text.trim()),
                });
                if (mounted) { showMfgSnack(context, 'Allocation created'); setState(() {}); }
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

  void _showAddGeneratorLog() {
    final genCtrl = TextEditingController();
    final fuelCtrl = TextEditingController();
    final hoursCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Generator Log'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: genCtrl, decoration: const InputDecoration(labelText: 'Generator Name *')),
          const SizedBox(height: 12),
          TextField(controller: fuelCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Fuel (litres)')),
          const SizedBox(height: 12),
          TextField(controller: hoursCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Runtime (hours)')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).addGeneratorLog({
                  'generator_name': genCtrl.text.trim(),
                  if (fuelCtrl.text.trim().isNotEmpty) 'fuel_litres': double.tryParse(fuelCtrl.text.trim()),
                  if (hoursCtrl.text.trim().isNotEmpty) 'runtime_hours': double.tryParse(hoursCtrl.text.trim()),
                });
                if (mounted) { showMfgSnack(context, 'Log recorded'); setState(() {}); }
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
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_energy_data')) {
      return Scaffold(appBar: AppBar(title: const Text('Energy')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_energy_data');
    final repo = ref.read(manufacturingRepositoryProvider);
    final tabIndex = _tabs.index;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Energy & Utilities'),
        bottom: TabBar(controller: _tabs, isScrollable: true, tabs: const [
          Tab(text: 'Meters'),
          Tab(text: 'Readings'),
          Tab(text: 'Allocations'),
          Tab(text: 'Generator Logs'),
        ]),
      ),
      floatingActionButton: canCreate && tabIndex != 1
          ? FloatingActionButton(
              tooltip: [
                'New meter',
                '',
                'New allocation',
                'New log',
              ][tabIndex],
              onPressed: () {
                switch (tabIndex) {
                  case 0: _showCreateMeter(); break;
                  case 2: _showAddAllocation(); break;
                  case 3: _showAddGeneratorLog(); break;
                }
              },
              child: const Icon(Icons.add),
            )
          : null,
      body: TabBarView(controller: _tabs, children: [
        // ── Meters ──────────────────────────────────────────────
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listEnergyMeters(search: search, page: page),
          emptyIcon: 'bolt', emptyLabel: 'No meters yet.',
          itemBuilder: (ctx, item) {
            final mt = item['meter_type']?.toString() ?? '';
            return ListTile(
              leading: Icon(_meterTypes[mt] ?? Icons.speed_outlined),
              title: Text(item['name']?.toString() ?? ''),
              subtitle: Text([mt, item['work_center_name']?.toString()].whereType<String>().where((s) => s.isNotEmpty).join(' · ')),
              trailing: Text(item['cost_per_unit']?.toString() ?? '', style: const TextStyle(fontWeight: FontWeight.w600)),
            );
          },
        ),
        // ── Readings ────────────────────────────────────────────
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listEnergyReadings(page: page),
          emptyIcon: 'bolt', emptyLabel: 'No readings yet.',
          hasSearch: false,
          itemBuilder: (ctx, item) {
            final value = item['value']?.toString() ?? '0';
            final unit = item['unit']?.toString() ?? '';
            final date = item['reading_date']?.toString() ?? item['created_at']?.toString() ?? '';
            return ListTile(
              leading: const Icon(Icons.show_chart_outlined),
              title: Text('${item['meter_name']?.toString() ?? 'Meter'}: $value $unit'),
              subtitle: Text(date.length >= 10 ? date.substring(0, 10) : date),
            );
          },
        ),
        // ── Allocations ─────────────────────────────────────────
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listEnergyAllocations(search: search, page: page),
          emptyIcon: 'bolt', emptyLabel: 'No allocations yet.',
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.pie_chart_outlined),
            title: Text(item['work_center_name']?.toString() ?? ''),
            subtitle: Text(item['meter_name']?.toString() ?? ''),
            trailing: Text('${item['percentage']?.toString() ?? '0'}%', style: const TextStyle(fontWeight: FontWeight.w600)),
          ),
        ),
        // ── Generator Logs ──────────────────────────────────────
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listGeneratorLogs(page: page),
          emptyIcon: 'bolt', emptyLabel: 'No generator logs yet.',
          hasSearch: false,
          itemBuilder: (ctx, item) => ListTile(
            leading: const Icon(Icons.local_gas_station_outlined),
            title: Text(item['generator_name']?.toString() ?? ''),
            subtitle: Text('${item['fuel_litres']?.toString() ?? '0'} L · ${item['runtime_hours']?.toString() ?? '0'} hrs'),
            trailing: Text(item['date']?.toString().substring(0, 10) ?? '', style: TextStyle(fontSize: 12, color: Theme.of(ctx).colorScheme.onSurfaceVariant)),
          ),
        ),
      ]),
    );
  }
}
