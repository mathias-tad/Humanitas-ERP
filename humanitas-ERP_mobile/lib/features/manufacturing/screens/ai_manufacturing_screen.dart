import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';
import '../widgets/s38_list_tab.dart';

class AiManufacturingScreen extends ConsumerStatefulWidget {
  const AiManufacturingScreen({super.key});
  @override
  ConsumerState<AiManufacturingScreen> createState() => _AiManufacturingScreenState();
}

class _AiManufacturingScreenState extends ConsumerState<AiManufacturingScreen> with TickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 2, vsync: this);

  @override
  void dispose() { _tabs.dispose(); super.dispose(); }

  void _requestPlanningRun() {
    final horizonCtrl = TextEditingController(text: '7');
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Request AI Planning Run'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: horizonCtrl, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Horizon (days)', border: OutlineInputBorder(), isDense: true)),
          const SizedBox(height: 8),
          Text('The AI planner will analyze demand, capacity, material ETAs and power-outage history to suggest a production schedule.', style: TextStyle(fontSize: 13, color: Theme.of(ctx).colorScheme.onSurfaceVariant)),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).requestAiPlanningRun({
                  'horizon_days': int.tryParse(horizonCtrl.text.trim()) ?? 7,
                });
                if (mounted) { showMfgSnack(context, 'Planning run requested'); setState(() {}); }
              } on ManufacturingApiException catch (e) {
                if (mounted) showMfgSnack(context, e.message, error: true);
              }
            },
            child: const Text('Run'),
          ),
        ],
      ),
    );
  }

  void _requestQualityAnalysis() {
    final descCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Request AI Quality Analysis'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: descCtrl, maxLines: 3, decoration: const InputDecoration(labelText: 'Describe the analysis needed', border: OutlineInputBorder())),
          const SizedBox(height: 8),
          Text('The AI quality assistant can detect anomalies in measurements, draft CAPAs and answer SOP questions.', style: TextStyle(fontSize: 13, color: Theme.of(ctx).colorScheme.onSurfaceVariant)),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).requestAiQualityAnalysis({
                  'description': descCtrl.text.trim(),
                });
                if (mounted) { showMfgSnack(context, 'Analysis requested'); setState(() {}); }
              } on ManufacturingApiException catch (e) {
                if (mounted) showMfgSnack(context, e.message, error: true);
              }
            },
            child: const Text('Analyze'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final canPlanner = auth.hasPermission('use_ai_production_planner');
    final canQuality = auth.hasPermission('use_ai_quality_assistant');
    if (!auth.isModuleSubscribed('manufacturing') || (!canPlanner && !canQuality)) {
      return Scaffold(appBar: AppBar(title: const Text('AI Manufacturing')), body: const Center(child: Text('Access denied')));
    }
    final repo = ref.read(manufacturingRepositoryProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('AI Manufacturing'),
        bottom: TabBar(controller: _tabs, tabs: const [
          Tab(text: 'Planner'),
          Tab(text: 'Quality'),
        ]),
      ),
      floatingActionButton: FloatingActionButton(
        tooltip: _tabs.index == 0 ? 'New planning run' : 'New quality analysis',
        onPressed: () => _tabs.index == 0 ? _requestPlanningRun() : _requestQualityAnalysis(),
        child: const Icon(Icons.smart_toy_outlined),
      ),
      body: TabBarView(controller: _tabs, children: [
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listAiPlanningRuns(page: page),
          emptyIcon: 'smart_toy', emptyLabel: 'No planning runs yet.',
          hasSearch: false,
          itemBuilder: (ctx, item) {
            final status = item['status']?.toString() ?? 'pending';
            return ListTile(
              leading: Icon(Icons.event_note_outlined, color: status == 'completed' ? Colors.green : null),
              title: Text('Run ${item['id']?.toString().substring(0, 8) ?? ''}'),
              subtitle: Text('Horizon: ${item['horizon_days']?.toString() ?? '-'} days · ${item['created_at']?.toString().substring(0, 10) ?? ''}'),
              trailing: StatusBadge(status: status),
            );
          },
        ),
        S38ListTab(
          fetcher: ({String? search, int page = 1}) => repo.listAiQualityAnalyses(page: page),
          emptyIcon: 'smart_toy', emptyLabel: 'No quality analyses yet.',
          hasSearch: false,
          itemBuilder: (ctx, item) {
            final status = item['status']?.toString() ?? 'pending';
            return ListTile(
              leading: Icon(Icons.analytics_outlined, color: status == 'completed' ? Colors.green : null),
              title: Text(item['description']?.toString().substring(0, (item['description']?.toString().length ?? 0).clamp(0, 50)) ?? 'Analysis'),
              subtitle: Text(item['created_at']?.toString().substring(0, 10) ?? ''),
              trailing: StatusBadge(status: status),
            );
          },
        ),
      ]),
    );
  }
}
