import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';
import '../widgets/s38_list_tab.dart';

class AiPlanningScreen extends ConsumerStatefulWidget {
  const AiPlanningScreen({super.key});
  @override
  ConsumerState<AiPlanningScreen> createState() => _AiPlanningScreenState();
}

class _AiPlanningScreenState extends ConsumerState<AiPlanningScreen> {
  /// Key used to force-rebuild the S38ListTab after a new run is requested.
  int _refreshKey = 0;

  void _requestPlanningRun() {
    final horizonCtrl = TextEditingController(text: '7');
    final descCtrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Request AI Planning Run'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(
              controller: horizonCtrl,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'Horizon (days)',
                border: OutlineInputBorder(),
                isDense: true,
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: descCtrl,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Description (optional)',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'The AI planner will analyze demand, capacity, material ETAs '
              'and power-outage history to suggest a production schedule.',
              style: TextStyle(
                fontSize: 13,
                color: Theme.of(ctx).colorScheme.onSurfaceVariant,
              ),
            ),
          ]),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).requestAiPlanningRun({
                  'horizon_days': int.tryParse(horizonCtrl.text.trim()) ?? 7,
                  if (descCtrl.text.trim().isNotEmpty) 'description': descCtrl.text.trim(),
                });
                if (mounted) {
                  showMfgSnack(context, 'Planning run requested');
                  setState(() => _refreshKey++);
                }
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

  void _showRunDetail(Map<String, dynamic> run) {
    final status = run['status']?.toString() ?? 'pending';
    final recommendations = run['recommendations']?.toString();
    final summary = run['summary']?.toString();
    final cs = Theme.of(context).colorScheme;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.5,
        minChildSize: 0.3,
        maxChildSize: 0.85,
        builder: (ctx, scrollCtrl) => SafeArea(
          child: ListView(
            controller: scrollCtrl,
            padding: const EdgeInsets.all(20),
            children: [
              Row(children: [
                Icon(
                  Icons.event_note_outlined,
                  size: 28,
                  color: status == 'completed' ? Colors.green : cs.primary,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'Run ${run['id']?.toString().substring(0, 8) ?? ''}',
                    style: Theme.of(ctx).textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                  ),
                ),
                StatusBadge(status: status),
              ]),
              const SizedBox(height: 16),
              _DetailRow(
                label: 'Horizon',
                value: '${run['horizon_days']?.toString() ?? '-'} days',
              ),
              _DetailRow(
                label: 'Created',
                value: run['created_at']?.toString().substring(0, 10) ?? '-',
              ),
              if (run['description']?.toString().isNotEmpty == true)
                _DetailRow(
                  label: 'Description',
                  value: run['description'].toString(),
                ),
              if (summary != null && summary.isNotEmpty) ...[
                const SizedBox(height: 16),
                Text(
                  'Summary',
                  style: TextStyle(
                    fontWeight: FontWeight.w600,
                    color: cs.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 4),
                Text(summary),
              ],
              if (recommendations != null && recommendations.isNotEmpty) ...[
                const SizedBox(height: 16),
                Text(
                  'Recommendations',
                  style: TextStyle(
                    fontWeight: FontWeight.w600,
                    color: cs.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 4),
                Text(recommendations),
              ],
              if (status == 'pending' || status == 'running') ...[
                const SizedBox(height: 20),
                Center(
                  child: Text(
                    'Analysis in progress...',
                    style: TextStyle(
                      fontStyle: FontStyle.italic,
                      color: cs.onSurfaceVariant,
                    ),
                  ),
                ),
              ],
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton(
                  onPressed: () => Navigator.pop(ctx),
                  child: const Text('Close'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') ||
        !auth.hasPermission('use_ai_production_planner')) {
      return Scaffold(
        appBar: AppBar(title: const Text('AI Production Planner')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final repo = ref.read(manufacturingRepositoryProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('AI Production Planner')),
      floatingActionButton: FloatingActionButton(
        tooltip: 'New planning run',
        onPressed: _requestPlanningRun,
        child: const Icon(Icons.smart_toy_outlined),
      ),
      body: S38ListTab(
        key: ValueKey(_refreshKey),
        fetcher: ({String? search, int page = 1}) =>
            repo.listAiPlanningRuns(page: page),
        emptyIcon: 'smart_toy',
        emptyLabel: 'No planning runs yet.',
        hasSearch: false,
        itemBuilder: (ctx, item) {
          final status = item['status']?.toString() ?? 'pending';
          return ListTile(
            leading: Icon(
              Icons.event_note_outlined,
              color: status == 'completed' ? Colors.green : null,
            ),
            title: Text(
              'Run ${item['id']?.toString().substring(0, 8) ?? ''}',
            ),
            subtitle: Text(
              'Horizon: ${item['horizon_days']?.toString() ?? '-'} days'
              ' \u00b7 ${item['created_at']?.toString().substring(0, 10) ?? ''}',
            ),
            trailing: StatusBadge(status: status),
            onTap: () => _showRunDetail(item),
          );
        },
      ),
    );
  }
}

class _DetailRow extends StatelessWidget {
  final String label;
  final String value;
  const _DetailRow({required this.label, required this.value});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 90,
            child: Text(
              label,
              style: TextStyle(
                fontWeight: FontWeight.w600,
                color: cs.onSurfaceVariant,
                fontSize: 13,
              ),
            ),
          ),
          Expanded(child: Text(value, style: const TextStyle(fontSize: 13))),
        ],
      ),
    );
  }
}
