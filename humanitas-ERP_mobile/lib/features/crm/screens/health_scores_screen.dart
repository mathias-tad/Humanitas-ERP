import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/crm_models.dart';
import '../providers/crm_providers.dart';
import '../widgets/crm_common.dart';
import '../widgets/health_score_badge.dart';

class HealthScoresScreen extends ConsumerStatefulWidget {
  const HealthScoresScreen({super.key});

  @override
  ConsumerState<HealthScoresScreen> createState() => _HealthScoresScreenState();
}

class _HealthScoresScreenState extends ConsumerState<HealthScoresScreen> {
  String? _riskLevel;

  @override
  Widget build(BuildContext context) {
    final list = ref.watch(healthScorePagesProvider(_riskLevel));
    return Scaffold(
      appBar: AppBar(title: const Text('Health Scores')),
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
            child: Row(children: [
              for (final r in [(null, 'All'), ('high', 'High Risk'), ('medium', 'Medium'), ('low', 'Healthy')])
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ChoiceChip(
                    label: Text(r.$2),
                    selected: _riskLevel == r.$1,
                    selectedColor: r.$1 == 'high' ? Theme.of(context).colorScheme.error.withValues(alpha: 0.2) : null,
                    onSelected: (_) => setState(() => _riskLevel = r.$1),
                  ),
                ),
            ]),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () => ref.read(healthScorePagesProvider(_riskLevel).notifier).refresh(),
              child: list.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(children: [CrmErrorView(error: e, onRetry: () => ref.invalidate(healthScorePagesProvider(_riskLevel)))]),
                data: (page) {
                  if (page.items.isEmpty) return ListView(children: const [SizedBox(height: 80), Center(child: Text('No health scores yet.'))]);
                  return ListView.separated(
                    padding: const EdgeInsets.only(bottom: 96),
                    itemCount: page.items.length + 1,
                    separatorBuilder: (_, __) => const Divider(height: 1),
                    itemBuilder: (context, i) {
                      if (i == page.items.length) {
                        return CrmListFooter(
                          hasMore: page.hasMore,
                          shown: page.items.length,
                          total: page.total,
                          noun: 'score',
                          onLoadMore: () => ref.read(healthScorePagesProvider(_riskLevel).notifier).loadMore(),
                        );
                      }
                      final s = page.items[i];
                      return _ScoreTile(score: s);
                    },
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

class _ScoreTile extends StatelessWidget {
  final HealthScore score;

  const _ScoreTile({required this.score});

  @override
  Widget build(BuildContext context) {
    final color = riskColor(context, score.riskLevel);
    return ListTile(
      leading: Container(
        width: 42,
        height: 42,
        decoration: BoxDecoration(color: color.withValues(alpha: 0.12), shape: BoxShape.circle),
        alignment: Alignment.center,
        child: Text('${score.overallScore}', style: TextStyle(color: color, fontWeight: FontWeight.w700)),
      ),
      title: Text(score.contactName ?? score.contactId, overflow: TextOverflow.ellipsis),
      subtitle: Text([
        riskLabel(score.riskLevel),
        if (score.scoreTrend != null) 'Trend: ${score.scoreTrend}',
        if (score.contactCode != null) score.contactCode!,
      ].join(' · ')),
      trailing: score.scoreTrend != null
          ? Icon(
              score.scoreTrend == 'up' ? Icons.trending_up : score.scoreTrend == 'down' ? Icons.trending_down : Icons.trending_flat,
              color: color,
              size: 20,
            )
          : null,
    );
  }
}
