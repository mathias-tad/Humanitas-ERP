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
            ],
          ),
        ),
      ),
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
