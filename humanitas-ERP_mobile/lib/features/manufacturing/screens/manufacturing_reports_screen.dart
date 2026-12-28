import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../widgets/manufacturing_common.dart';

/// Manufacturing reports screen with KPI cards and production statistics.
class ManufacturingReportsScreen extends ConsumerStatefulWidget {
  const ManufacturingReportsScreen({super.key});

  @override
  ConsumerState<ManufacturingReportsScreen> createState() =>
      _ManufacturingReportsScreenState();
}

class _ManufacturingReportsScreenState
    extends ConsumerState<ManufacturingReportsScreen> {
  String? _period;

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') ||
        !auth.hasPermission('view_manufacturing_reports')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Manufacturing Reports')),
        body: const Center(child: Text('Access denied')),
      );
    }

    final reportsAsync = ref.watch(manufacturingReportsProvider(_period));
    return Scaffold(
      appBar: AppBar(title: const Text('Manufacturing Reports')),
      body: Column(
        children: [
          // Period filter
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
            child: Row(
              children: [
                for (final p in const [
                  (null, 'All time'),
                  ('today', 'Today'),
                  ('week', 'This week'),
                  ('month', 'This month'),
                  ('quarter', 'This quarter'),
                ])
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: ChoiceChip(
                      label: Text(p.$2),
                      selected: _period == p.$1,
                      onSelected: (_) => setState(() => _period = p.$1),
                    ),
                  ),
              ],
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async =>
                  ref.invalidate(manufacturingReportsProvider(_period)),
              child: reportsAsync.when(
                loading: () =>
                    const Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(
                  children: [
                    ManufacturingErrorView(
                      error: e,
                      onRetry: () => ref
                          .invalidate(manufacturingReportsProvider(_period)),
                    ),
                  ],
                ),
                data: (data) => _ReportsContent(data: data),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ReportsContent extends StatelessWidget {
  final Map<String, dynamic> data;

  const _ReportsContent({required this.data});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;

    // Extract KPIs from the report data, with safe fallbacks.
    final totalOrders = _int(data['total_orders']);
    final completedOrders = _int(data['completed_orders']);
    final inProgress = _int(data['in_progress_orders']);
    final totalProduced = _num(data['total_produced']);
    final avgCycleTime = _num(data['avg_cycle_time_hours']);
    final qualityPassRate = _num(data['quality_pass_rate']);
    final scrapCount = _int(data['scrap_count']);
    final utilizationRate = _num(data['utilization_rate']);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        // ── KPI Grid ──────────────────────────────────────────
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          childAspectRatio: 1.6,
          children: [
            _KpiCard(
              label: 'Total Orders',
              value: '$totalOrders',
              icon: Icons.receipt_long_outlined,
              color: cs.primary,
            ),
            _KpiCard(
              label: 'Completed',
              value: '$completedOrders',
              icon: Icons.done_all,
              color: Colors.green,
            ),
            _KpiCard(
              label: 'In Progress',
              value: '$inProgress',
              icon: Icons.autorenew,
              color: cs.secondary,
            ),
            _KpiCard(
              label: 'Total Produced',
              value: totalProduced.toStringAsFixed(0),
              icon: Icons.inventory_2_outlined,
              color: cs.tertiary,
            ),
          ],
        ),

        const SizedBox(height: 20),

        // ── Performance Metrics ───────────────────────────────
        const MfgSectionTitle('Performance Metrics',
            icon: Icons.speed_outlined),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              children: [
                _MetricRow(
                  label: 'Average Cycle Time',
                  value: '${avgCycleTime.toStringAsFixed(1)} hours',
                  icon: Icons.timer_outlined,
                ),
                const Divider(),
                _MetricRow(
                  label: 'Quality Pass Rate',
                  value: '${qualityPassRate.toStringAsFixed(1)}%',
                  icon: Icons.verified_outlined,
                  color: qualityPassRate >= 95
                      ? Colors.green
                      : qualityPassRate >= 80
                          ? Colors.orange
                          : cs.error,
                ),
                const Divider(),
                _MetricRow(
                  label: 'Scrap Count',
                  value: '$scrapCount',
                  icon: Icons.delete_sweep_outlined,
                  color: scrapCount > 0 ? Colors.orange : Colors.green,
                ),
                const Divider(),
                _MetricRow(
                  label: 'Work Center Utilization',
                  value: '${utilizationRate.toStringAsFixed(1)}%',
                  icon: Icons.factory_outlined,
                ),
              ],
            ),
          ),
        ),

        const SizedBox(height: 20),

        // ── Production Progress ───────────────────────────────
        if (totalOrders > 0) ...[
          const MfgSectionTitle('Production Progress',
              icon: Icons.pie_chart_outline),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                children: [
                  _ProgressBar(
                    label: 'Completion Rate',
                    value: totalOrders > 0
                        ? completedOrders / totalOrders
                        : 0,
                    color: Colors.green,
                  ),
                  const SizedBox(height: 12),
                  _ProgressBar(
                    label: 'Quality Rate',
                    value: qualityPassRate / 100,
                    color: cs.primary,
                  ),
                  const SizedBox(height: 12),
                  _ProgressBar(
                    label: 'Utilization',
                    value: utilizationRate / 100,
                    color: cs.tertiary,
                  ),
                ],
              ),
            ),
          ),
        ],

        const SizedBox(height: 32),
      ],
    );
  }
}

class _KpiCard extends StatelessWidget {
  final String label;
  final String value;
  final IconData icon;
  final Color color;

  const _KpiCard({
    required this.label,
    required this.value,
    required this.icon,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, color: color, size: 22),
            const SizedBox(height: 8),
            Text(
              value,
              style: TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w700,
                color: color,
              ),
            ),
            Text(
              label,
              style: TextStyle(
                fontSize: 12,
                color: Theme.of(context).colorScheme.onSurfaceVariant,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MetricRow extends StatelessWidget {
  final String label;
  final String value;
  final IconData icon;
  final Color? color;

  const _MetricRow({
    required this.label,
    required this.value,
    required this.icon,
    this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          Icon(icon, size: 20, color: color ?? Theme.of(context).colorScheme.primary),
          const SizedBox(width: 12),
          Expanded(
            child: Text(label,
                style: TextStyle(
                    color: Theme.of(context).colorScheme.onSurfaceVariant)),
          ),
          Text(
            value,
            style: TextStyle(
              fontWeight: FontWeight.w600,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}

class _ProgressBar extends StatelessWidget {
  final String label;
  final double value;
  final Color color;

  const _ProgressBar({
    required this.label,
    required this.value,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(label,
                style: TextStyle(
                    fontSize: 13,
                    color: Theme.of(context).colorScheme.onSurfaceVariant)),
            Text(
              '${(value.clamp(0, 1) * 100).toStringAsFixed(0)}%',
              style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
            ),
          ],
        ),
        const SizedBox(height: 4),
        ClipRRect(
          borderRadius: BorderRadius.circular(4),
          child: LinearProgressIndicator(
            value: value.clamp(0, 1).toDouble(),
            minHeight: 8,
            backgroundColor:
                Theme.of(context).colorScheme.outlineVariant.withValues(alpha: 0.3),
            valueColor: AlwaysStoppedAnimation(color),
          ),
        ),
      ],
    );
  }
}

int _int(dynamic v) =>
    v == null ? 0 : (v is int ? v : int.tryParse(v.toString()) ?? 0);
double _num(dynamic v) =>
    v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
