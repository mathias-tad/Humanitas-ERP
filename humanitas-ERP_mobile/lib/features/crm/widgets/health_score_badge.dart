import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/crm_models.dart';
import '../providers/crm_providers.dart';

Color riskColor(BuildContext context, String risk) => switch (risk) {
      'high' => Theme.of(context).colorScheme.error,
      'medium' => AppColors.warning,
      'low' => AppColors.success,
      _ => Theme.of(context).colorScheme.onSurfaceVariant,
    };

String riskLabel(String risk) => switch (risk) {
      'high' => 'High risk',
      'medium' => 'Medium risk',
      'low' => 'Healthy',
      _ => risk,
    };

class HealthScoreBadge extends ConsumerWidget {
  final String contactId;

  const HealthScoreBadge({super.key, required this.contactId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(healthScoreProvider(contactId));
    return async.when(
      loading: () => const SizedBox.shrink(),
      error: (_, __) => const SizedBox.shrink(),
      data: (score) {
        if (score == null) return const SizedBox.shrink();
        final color = riskColor(context, score.riskLevel);
        return InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: () => _showDetail(context, score),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.monitor_heart_outlined, size: 16, color: color),
                const SizedBox(width: 4),
                Text('${score.overallScore}', style: TextStyle(color: color, fontWeight: FontWeight.w700, fontSize: 13)),
                if (score.scoreTrend != null) ...[
                  const SizedBox(width: 2),
                  Icon(
                    score.scoreTrend == 'up' ? Icons.trending_up : score.scoreTrend == 'down' ? Icons.trending_down : Icons.trending_flat,
                    size: 14,
                    color: color,
                  ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }

  void _showDetail(BuildContext context, HealthScore score) {
    showModalBottomSheet<void>(
      context: context,
      builder: (_) => Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [
              Text('Health Score: ${score.overallScore}/100',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
              const SizedBox(width: 8),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: riskColor(context, score.riskLevel).withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text(riskLabel(score.riskLevel),
                    style: TextStyle(color: riskColor(context, score.riskLevel), fontSize: 12, fontWeight: FontWeight.w600)),
              ),
            ]),
            if (score.previousScore != null) ...[
              const SizedBox(height: 4),
              Text('Previous: ${score.previousScore}',
                  style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant, fontSize: 12)),
            ],
            const SizedBox(height: 12),
            for (final f in score.factors) ...[
              _FactorRow(factor: f),
              const SizedBox(height: 6),
            ],
          ],
        ),
      ),
    );
  }
}

class _FactorRow extends StatelessWidget {
  final HealthFactor factor;

  const _FactorRow({required this.factor});

  @override
  Widget build(BuildContext context) {
    final progress = factor.score / 100;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(children: [
          Expanded(child: Text(factor.name, style: const TextStyle(fontWeight: FontWeight.w500, fontSize: 13))),
          Text('${factor.score}/100 (${factor.weight}%)',
              style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
        ]),
        const SizedBox(height: 2),
        ClipRRect(
          borderRadius: BorderRadius.circular(4),
          child: LinearProgressIndicator(value: progress.clamp(0.0, 1.0), minHeight: 6),
        ),
        Text(factor.explanation, style: TextStyle(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
      ],
    );
  }
}
