import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';
import '../widgets/s38_list_tab.dart';

const _analysisTypes = <String, String>{
  'anomaly_detection': 'Anomaly Detection',
  'capa_draft': 'CAPA Draft',
  'sop_review': 'SOP Review',
  'trend_analysis': 'Trend Analysis',
};

class AiQualityScreen extends ConsumerStatefulWidget {
  const AiQualityScreen({super.key});
  @override
  ConsumerState<AiQualityScreen> createState() => _AiQualityScreenState();
}

class _AiQualityScreenState extends ConsumerState<AiQualityScreen> {
  int _refreshKey = 0;

  void _requestQualityAnalysis() {
    final descCtrl = TextEditingController();
    String analysisType = 'anomaly_detection';
    showDialog(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: const Text('Request AI Quality Analysis'),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              DropdownButtonFormField<String>(
                value: analysisType,
                decoration: const InputDecoration(
                  labelText: 'Analysis Type',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
                items: _analysisTypes.entries
                    .map((e) => DropdownMenuItem(
                          value: e.key,
                          child: Text(e.value),
                        ))
                    .toList(),
                onChanged: (v) {
                  if (v != null) setDialogState(() => analysisType = v);
                },
              ),
              const SizedBox(height: 12),
              TextField(
                controller: descCtrl,
                maxLines: 3,
                decoration: const InputDecoration(
                  labelText: 'Describe the analysis needed',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 8),
              Text(
                'The AI quality assistant can detect anomalies in '
                'measurements, draft CAPAs and answer SOP questions.',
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
                  await ref
                      .read(manufacturingRepositoryProvider)
                      .requestAiQualityAnalysis({
                    'description': descCtrl.text.trim(),
                    'analysis_type': analysisType,
                  });
                  if (mounted) {
                    showMfgSnack(context, 'Analysis requested');
                    setState(() => _refreshKey++);
                  }
                } on ManufacturingApiException catch (e) {
                  if (mounted) showMfgSnack(context, e.message, error: true);
                }
              },
              child: const Text('Analyze'),
            ),
          ],
        ),
      ),
    );
  }

  void _showAnalysisDetail(Map<String, dynamic> item) {
    final status = item['status']?.toString() ?? 'pending';
    final result = item['result']?.toString();
    final findings = item['findings']?.toString();
    final cs = Theme.of(context).colorScheme;
    final typeLabel =
        _analysisTypes[item['analysis_type']?.toString()] ?? item['analysis_type']?.toString() ?? '-';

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
                  Icons.analytics_outlined,
                  size: 28,
                  color: status == 'completed' ? Colors.green : cs.primary,
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'Quality Analysis',
                    style: Theme.of(ctx)
                        .textTheme
                        .titleMedium
                        ?.copyWith(fontWeight: FontWeight.w700),
                  ),
                ),
                StatusBadge(status: status),
              ]),
              const SizedBox(height: 16),
              _DetailRow(label: 'Type', value: typeLabel),
              _DetailRow(
                label: 'Created',
                value: item['created_at']?.toString().substring(0, 10) ?? '-',
              ),
              if (item['description']?.toString().isNotEmpty == true)
                _DetailRow(
                  label: 'Description',
                  value: item['description'].toString(),
                ),
              if (findings != null && findings.isNotEmpty) ...[
                const SizedBox(height: 16),
                Text(
                  'Findings',
                  style: TextStyle(
                    fontWeight: FontWeight.w600,
                    color: cs.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 4),
                Text(findings),
              ],
              if (result != null && result.isNotEmpty) ...[
                const SizedBox(height: 16),
                Text(
                  'Result',
                  style: TextStyle(
                    fontWeight: FontWeight.w600,
                    color: cs.onSurfaceVariant,
                  ),
                ),
                const SizedBox(height: 4),
                Text(result),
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
        !auth.hasPermission('use_ai_quality_assistant')) {
      return Scaffold(
        appBar: AppBar(title: const Text('AI Quality Assistant')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final repo = ref.read(manufacturingRepositoryProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('AI Quality Assistant')),
      floatingActionButton: FloatingActionButton(
        tooltip: 'New quality analysis',
        onPressed: _requestQualityAnalysis,
        child: const Icon(Icons.smart_toy_outlined),
      ),
      body: S38ListTab(
        key: ValueKey(_refreshKey),
        fetcher: ({String? search, int page = 1}) =>
            repo.listAiQualityAnalyses(page: page),
        emptyIcon: 'smart_toy',
        emptyLabel: 'No quality analyses yet.',
        hasSearch: false,
        itemBuilder: (ctx, item) {
          final status = item['status']?.toString() ?? 'pending';
          final desc = item['description']?.toString() ?? 'Analysis';
          final typeLabel =
              _analysisTypes[item['analysis_type']?.toString()] ??
                  item['analysis_type']?.toString() ??
                  '';
          return ListTile(
            leading: Icon(
              Icons.analytics_outlined,
              color: status == 'completed' ? Colors.green : null,
            ),
            title: Text(
              desc.length > 50 ? desc.substring(0, 50) : desc,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            subtitle: Text(
              '$typeLabel \u00b7 ${item['created_at']?.toString().substring(0, 10) ?? ''}',
            ),
            trailing: StatusBadge(status: status),
            onTap: () => _showAnalysisDetail(item),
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
