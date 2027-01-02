import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../models/crm_models.dart';
import '../providers/crm_providers.dart';

final _money = NumberFormat('#,##0.00', 'en_US');

/// CRM Reports (executive analytics): Revenue Forecast Matrix, Rotting Deals, Cohort.
class CrmReportsScreen extends ConsumerStatefulWidget {
  const CrmReportsScreen({super.key});

  @override
  ConsumerState<CrmReportsScreen> createState() => _CrmReportsScreenState();
}

class _CrmReportsScreenState extends ConsumerState<CrmReportsScreen> {
  int _rottingDays = 14;
  String _cohortGran = 'month';

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('CRM Reports'),
          bottom: const TabBar(
            tabs: [
              Tab(text: 'Forecast'),
              Tab(text: 'Rotting Deals'),
              Tab(text: 'Cohort'),
            ],
          ),
        ),
        body: TabBarView(
          children: [
            _ForecastTab(),
            _RottingTab(days: _rottingDays, onDaysChanged: (d) => setState(() => _rottingDays = d)),
            _CohortTab(granularity: _cohortGran, onGranChanged: (g) => setState(() => _cohortGran = g)),
          ],
        ),
      ),
    );
  }
}

// ── Forecast Matrix ─────────────────────────────────────────────────────

class _ForecastTab extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(revenueForecastProvider);
    return async.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Text(e.toString())),
      data: (data) => RefreshIndicator(
        onRefresh: () async => ref.invalidate(revenueForecastProvider),
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            _BucketCard(label: 'Pipeline (0-30%)', bucket: data.pipeline),
            _BucketCard(label: 'Best Case (31-60%)', bucket: data.bestCase),
            _BucketCard(label: 'Committed (61-90%)', bucket: data.committed),
            _BucketCard(label: 'Closed (91-100%)', bucket: data.closed),
            const SizedBox(height: 12),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Won share (12 months)', style: Theme.of(context).textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                    Text('${data.historicalAccuracy}%', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold)),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _BucketCard extends StatelessWidget {
  final String label;
  final ForecastBucket bucket;
  const _BucketCard({required this.label, required this.bucket});

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(label, style: Theme.of(context).textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant)),
                  const SizedBox(height: 4),
                  Text(_money.format(bucket.totalRevenue), style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
                ],
              ),
            ),
            Column(
              children: [
                Text('${bucket.totalDeals}', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold)),
                Text('deals', style: Theme.of(context).textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant)),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

// ── Rotting Deals ───────────────────────────────────────────────────────

class _RottingTab extends ConsumerWidget {
  final int days;
  final ValueChanged<int> onDaysChanged;
  const _RottingTab({required this.days, required this.onDaysChanged});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(rottingDealsProvider(days));
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: Row(
            children: [
              Text('Threshold:', style: Theme.of(context).textTheme.bodySmall),
              const SizedBox(width: 8),
              SizedBox(
                width: 60,
                child: TextFormField(
                  initialValue: '$days',
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(isDense: true, suffixText: 'd'),
                  onFieldSubmitted: (v) {
                    final d = int.tryParse(v) ?? 14;
                    onDaysChanged(d < 1 ? 1 : d);
                  },
                ),
              ),
            ],
          ),
        ),
        Expanded(
          child: async.when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (e, _) => Center(child: Text(e.toString())),
            data: (deals) {
              if (deals.isEmpty) return const Center(child: Text('No rotting deals found.'));
              return RefreshIndicator(
                onRefresh: () async => ref.invalidate(rottingDealsProvider(days)),
                child: ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: deals.length,
                  itemBuilder: (_, i) {
                    final d = deals[i];
                    return Card(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: ListTile(
                        title: Text(d.name, maxLines: 1, overflow: TextOverflow.ellipsis),
                        subtitle: Text('${d.stageName} · ${d.ownerName ?? "Unassigned"}'),
                        trailing: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text('${d.daysInStage}d', style: TextStyle(fontWeight: FontWeight.bold, color: Theme.of(context).colorScheme.error)),
                            Text(_money.format(d.expectedRevenue), style: Theme.of(context).textTheme.bodySmall),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}

// ── Cohort ───────────────────────────────────────────────────────────────

class _CohortTab extends ConsumerWidget {
  final String granularity;
  final ValueChanged<String> onGranChanged;
  const _CohortTab({required this.granularity, required this.onGranChanged});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(cohortReportProvider(granularity));
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'month', label: Text('Monthly')),
              ButtonSegment(value: 'quarter', label: Text('Quarterly')),
            ],
            selected: {granularity},
            onSelectionChanged: (s) => onGranChanged(s.first),
          ),
        ),
        Expanded(
          child: async.when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (e, _) => Center(child: Text(e.toString())),
            data: (data) {
              if (data.cohorts.isEmpty) return const Center(child: Text('No cohort data available.'));
              final grouped = <String, List<CohortRow>>{};
              for (final r in data.cohorts) {
                (grouped[r.cohort] ??= []).add(r);
              }
              final keys = grouped.keys.toList()..sort();
              return RefreshIndicator(
                onRefresh: () async => ref.invalidate(cohortReportProvider(granularity)),
                child: ListView.builder(
                  padding: const EdgeInsets.all(16),
                  itemCount: keys.length,
                  itemBuilder: (_, i) {
                    final cohort = keys[i];
                    final rows = grouped[cohort]!;
                    final size = rows.isNotEmpty ? rows.first.cohortSize : 0;
                    return Card(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(cohort, style: const TextStyle(fontWeight: FontWeight.w600)),
                                Text('$size customers', style: Theme.of(context).textTheme.bodySmall),
                              ],
                            ),
                            const SizedBox(height: 8),
                            ...rows.where((r) => r.orderPeriod != null).map((r) {
                              final pct = size > 0 ? (r.activeCustomers * 100 ~/ size) : 0;
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 4),
                                child: Row(
                                  children: [
                                    SizedBox(width: 80, child: Text(r.orderPeriod!, style: Theme.of(context).textTheme.bodySmall)),
                                    Expanded(
                                      child: LinearProgressIndicator(value: pct / 100, minHeight: 6, borderRadius: BorderRadius.circular(3)),
                                    ),
                                    const SizedBox(width: 8),
                                    Text('${r.activeCustomers} ($pct%)', style: Theme.of(context).textTheme.bodySmall),
                                  ],
                                ),
                              );
                            }),
                          ],
                        ),
                      ),
                    );
                  },
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}
