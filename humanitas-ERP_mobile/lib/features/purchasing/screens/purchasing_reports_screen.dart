import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/printing/print_format.dart' show money;
import '../../../core/providers/auth_provider.dart';
import '../models/purchasing_round4_models.dart';
import '../providers/purchasing_providers.dart';

class PurchasingReportsScreen extends ConsumerStatefulWidget {
  const PurchasingReportsScreen({super.key});

  @override
  ConsumerState<PurchasingReportsScreen> createState() => _PurchasingReportsScreenState();
}

class _PurchasingReportsScreenState extends ConsumerState<PurchasingReportsScreen> {
  String? _from;
  String? _to;

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('purchasing') || !auth.hasPermission('view_purchase_reports')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Purchasing Reports')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final dashboard = ref.watch(purchaseReportsDashboardProvider((from: _from, to: _to)));
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Purchasing Reports')),
      body: dashboard.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Error: $e')),
        data: (d) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(purchaseReportsDashboardProvider((from: _from, to: _to))),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              _SummaryCards(data: d, theme: theme),
              const SizedBox(height: 16),
              if (d.topVendors.isNotEmpty) ...[
                Text('Top Vendors', style: theme.textTheme.titleSmall),
                const SizedBox(height: 8),
                for (final v in d.topVendors.take(10))
                  Card(
                    child: ListTile(
                      dense: true,
                      title: Text(v['name']?.toString() ?? '—'),
                      subtitle: Text('${v['order_count']} orders'),
                      trailing: Text(money(double.tryParse(v['total_spent']?.toString() ?? '0') ?? 0)),
                    ),
                  ),
              ],
              const SizedBox(height: 16),
              if (d.topProducts.isNotEmpty) ...[
                Text('Top Products', style: theme.textTheme.titleSmall),
                const SizedBox(height: 8),
                for (final p in d.topProducts.take(10))
                  Card(
                    child: ListTile(
                      dense: true,
                      title: Text(p['name']?.toString() ?? '—'),
                      subtitle: Text('Qty: ${p['total_qty']}'),
                      trailing: Text(money(double.tryParse(p['total_value']?.toString() ?? '0') ?? 0)),
                    ),
                  ),
              ],
              const SizedBox(height: 16),
              if (d.monthlySpend.isNotEmpty) ...[
                Text('Monthly Spend', style: theme.textTheme.titleSmall),
                const SizedBox(height: 8),
                _MonthlySpendBars(data: d.monthlySpend, theme: theme),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _SummaryCards extends StatelessWidget {
  final PurchaseReportDashboard data;
  final ThemeData theme;
  const _SummaryCards({required this.data, required this.theme});

  @override
  Widget build(BuildContext context) {
    final o = data.orders;
    final r = data.requisitions;
    final a = data.agreements;
    final ret = data.returns;

    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        _KpiTile(label: 'Total Orders', value: '${o['total_orders'] ?? 0}', theme: theme),
        _KpiTile(label: 'Total Spent', value: money(double.tryParse(o['total_spent']?.toString() ?? '0') ?? 0), theme: theme),
        _KpiTile(label: 'Avg Order', value: money(double.tryParse(o['avg_order_value']?.toString() ?? '0') ?? 0), theme: theme),
        _KpiTile(label: 'Active Vendors', value: '${o['active_vendors'] ?? 0}', theme: theme),
        _KpiTile(label: 'Confirmed', value: '${o['confirmed_orders'] ?? 0}', theme: theme),
        _KpiTile(label: 'Requisitions', value: '${r['total_requisitions'] ?? 0}', theme: theme),
        _KpiTile(label: 'Agreements', value: '${a['total_agreements'] ?? 0}', theme: theme),
        _KpiTile(label: 'Returns', value: '${ret['total_returns'] ?? 0}', theme: theme),
      ],
    );
  }
}

class _KpiTile extends StatelessWidget {
  final String label;
  final String value;
  final ThemeData theme;
  const _KpiTile({required this.label, required this.value, required this.theme});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: (MediaQuery.of(context).size.width - 48) / 2,
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
              const SizedBox(height: 4),
              Text(value, style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
            ],
          ),
        ),
      ),
    );
  }
}

class _MonthlySpendBars extends StatelessWidget {
  final List<Map<String, dynamic>> data;
  final ThemeData theme;
  const _MonthlySpendBars({required this.data, required this.theme});

  @override
  Widget build(BuildContext context) {
    final sorted = List<Map<String, dynamic>>.from(data)..sort((a, b) => (a['month']?.toString() ?? '').compareTo(b['month']?.toString() ?? ''));
    final maxSpend = sorted.fold<double>(0, (m, e) => m > (double.tryParse(e['total_spent']?.toString() ?? '0') ?? 0) ? m : (double.tryParse(e['total_spent']?.toString() ?? '0') ?? 0));
    if (maxSpend == 0) return const SizedBox.shrink();

    return Column(
      children: [
        for (final m in sorted)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Row(children: [
              SizedBox(width: 60, child: Text(m['month']?.toString() ?? '', style: theme.textTheme.bodySmall)),
              Expanded(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: LinearProgressIndicator(
                    value: ((double.tryParse(m['total_spent']?.toString() ?? '0') ?? 0) / maxSpend).clamp(0, 1),
                    color: theme.colorScheme.primary,
                    backgroundColor: theme.colorScheme.primary.withValues(alpha: 0.1),
                    minHeight: 16,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              SizedBox(
                width: 80,
                child: Text(
                  money(double.tryParse(m['total_spent']?.toString() ?? '0') ?? 0),
                  style: theme.textTheme.bodySmall,
                  textAlign: TextAlign.right,
                ),
              ),
            ]),
          ),
      ],
    );
  }
}
