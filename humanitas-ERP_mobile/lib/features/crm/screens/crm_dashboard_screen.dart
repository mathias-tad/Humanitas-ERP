import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../providers/crm_providers.dart';

final _money = NumberFormat('#,##0.00', 'en_US');

/// CRM Dashboard (CRM 1.10): KPI cards for leads and deals.
class CrmDashboardScreen extends ConsumerWidget {
  const CrmDashboardScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final dashboard = ref.watch(crmDashboardProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('CRM Dashboard')),
      body: dashboard.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (error, _) => Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.cloud_off_rounded, size: 40, color: Theme.of(context).colorScheme.error),
                const SizedBox(height: 12),
                Text(error.toString(), textAlign: TextAlign.center),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: () => ref.invalidate(crmDashboardProvider),
                  icon: const Icon(Icons.refresh),
                  label: const Text('Try again'),
                ),
              ],
            ),
          ),
        ),
        data: (data) => RefreshIndicator(
          onRefresh: () async => ref.refresh(crmDashboardProvider),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              // ── Lead Stats ────────────────────────────────────
              Text(
                'Lead Stats',
                style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 12),
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 12,
                crossAxisSpacing: 12,
                childAspectRatio: 1.6,
                children: [
                  _KpiCard(
                    label: 'Total Leads',
                    value: data.leads.totalLeads.toString(),
                  ),
                  _KpiCard(
                    label: 'Open Leads',
                    value: data.leads.openLeads.toString(),
                  ),
                  _KpiCard(
                    label: 'Leads This Month',
                    value: data.leads.leadsThisMonth.toString(),
                  ),
                  _KpiCard(
                    label: 'Conversion Rate',
                    value: '${data.leads.conversionRate}%',
                    subtitle: '${data.leads.convertedLeads} converted',
                  ),
                ],
              ),

              const SizedBox(height: 24),

              // ── Deal Stats ────────────────────────────────────
              Text(
                'Deal Stats',
                style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 12),
              GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: 12,
                crossAxisSpacing: 12,
                childAspectRatio: 1.6,
                children: [
                  _KpiCard(
                    label: 'Pipeline Value',
                    value: _money.format(data.deals.pipelineValue),
                  ),
                  _KpiCard(
                    label: 'Won This Month',
                    value: data.deals.wonThisMonth.toString(),
                    subtitle: _money.format(data.deals.wonRevenueThisMonth),
                  ),
                  _KpiCard(
                    label: 'Win Rate',
                    value: '${data.deals.winRate}%',
                  ),
                  _KpiCard(
                    label: 'Avg Cycle Days',
                    value: data.deals.avgCycleDays.toStringAsFixed(0),
                  ),
                  _KpiCard(
                    label: 'Open Deals',
                    value: data.deals.openDeals.toString(),
                  ),
                  _KpiCard(
                    label: 'Won Deals',
                    value: data.deals.wonDeals.toString(),
                  ),
                  _KpiCard(
                    label: 'Lost Deals',
                    value: data.deals.lostDeals.toString(),
                  ),
                ],
              ),
              const SizedBox(height: 24),

              // ── Team Performance (CRM §1.10) ────────────────
              _TeamPerformanceSection(),

              const SizedBox(height: 24),

              // ── Customer Activity (CRM §1.10) ───────────────
              _CustomerActivitySection(),
            ],
          ),
        ),
      ),
    );
  }
}

class _TeamPerformanceSection extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(teamPerformanceProvider);
    return async.when(
      loading: () => const SizedBox.shrink(),
      error: (_, __) => const SizedBox.shrink(),
      data: (data) {
        if (data.teams.isEmpty) return const SizedBox.shrink();
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Team Performance', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600)),
            const SizedBox(height: 12),
            ...data.teams.map((t) => Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(children: [
                          Expanded(child: Text(t.teamName, style: const TextStyle(fontWeight: FontWeight.w600))),
                          Text('${t.memberCount} members', style: Theme.of(context).textTheme.bodySmall),
                        ]),
                        const SizedBox(height: 8),
                        Row(children: [
                          _TeamStat('Won', '${t.dealsWon}'),
                          _TeamStat('Revenue', _money.format(t.wonRevenue)),
                          _TeamStat('Open', '${t.openDeals}'),
                          _TeamStat('Activities', '${t.activitiesDone}'),
                        ]),
                      ],
                    ),
                  ),
                )),
          ],
        );
      },
    );
  }
}

class _TeamStat extends StatelessWidget {
  final String label;
  final String value;

  const _TeamStat(this.label, this.value);

  @override
  Widget build(BuildContext context) => Expanded(
        child: Column(children: [
          Text(value, style: const TextStyle(fontWeight: FontWeight.w700)),
          Text(label, style: TextStyle(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
        ]),
      );
}

class _CustomerActivitySection extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(customerActivityProvider);
    return async.when(
      loading: () => const SizedBox.shrink(),
      error: (_, __) => const SizedBox.shrink(),
      data: (data) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Customer Activity', style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600)),
            const SizedBox(height: 12),
            if (data.overdueCount > 0)
              Card(
                color: Theme.of(context).colorScheme.errorContainer,
                margin: const EdgeInsets.only(bottom: 8),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Row(children: [
                    Icon(Icons.warning_amber_rounded, color: Theme.of(context).colorScheme.error),
                    const SizedBox(width: 8),
                    Text('${data.overdueCount} overdue activities', style: TextStyle(fontWeight: FontWeight.w600, color: Theme.of(context).colorScheme.error)),
                  ]),
                ),
              ),
            if (data.byType.isNotEmpty)
              Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Activity by Type', style: Theme.of(context).textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                      const SizedBox(height: 8),
                      ...data.byType.map((a) => Padding(
                            padding: const EdgeInsets.only(bottom: 4),
                            child: Row(children: [
                              Expanded(child: Text(a.type, style: Theme.of(context).textTheme.bodySmall)),
                              Text('${a.total}', style: const TextStyle(fontWeight: FontWeight.w600)),
                            ]),
                          )),
                    ],
                  ),
                ),
              ),
            if (data.topReps.isNotEmpty)
              Card(
                margin: const EdgeInsets.only(bottom: 8),
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Top Reps', style: Theme.of(context).textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                      const SizedBox(height: 8),
                      ...data.topReps.take(5).map((r) => Padding(
                            padding: const EdgeInsets.only(bottom: 4),
                            child: Row(children: [
                              Expanded(child: Text(r.rep, style: Theme.of(context).textTheme.bodySmall)),
                              Text('${r.totalActivities} activities', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 12)),
                            ]),
                          )),
                    ],
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}

/// A single KPI card: label, large value, optional subtitle.
class _KpiCard extends StatelessWidget {
  final String label;
  final String value;
  final String? subtitle;

  const _KpiCard({required this.label, required this.value, this.subtitle});

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Card(
      elevation: 0,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: colors.outlineVariant),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              label,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            const SizedBox(height: 6),
            Text(
              value,
              style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            if (subtitle != null) ...[
              const SizedBox(height: 2),
              Text(
                subtitle!,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ],
        ),
      ),
    );
  }
}
