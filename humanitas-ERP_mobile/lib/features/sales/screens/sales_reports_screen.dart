import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/printing/print_format.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../providers/sales_providers.dart';

/// Sales Intelligence & Executive Reports (Home -> Quick Actions -> Sales reports, featureslist §4).
class SalesReportsScreen extends ConsumerStatefulWidget {
  const SalesReportsScreen({super.key});

  @override
  ConsumerState<SalesReportsScreen> createState() => _SalesReportsScreenState();
}

class _SalesReportsScreenState extends ConsumerState<SalesReportsScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 4, vsync: this);
  String _granularity = 'month';

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  void _refresh() {
    ref.invalidate(salesTrendsProvider(_granularity));
    ref.invalidate(salesFunnelProvider);
    ref.invalidate(salesAgedReceivablesProvider);
    ref.invalidate(salesTopProvider);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('sales') || !auth.hasPermission('view_sales_reports')) {
      return Scaffold(appBar: AppBar(title: const Text('Sales reports')), body: const Center(child: Text('Access denied')));
    }
    return Scaffold(
      appBar: AppBar(
        title: const Text('Sales reports'),
        actions: [
          IconButton(tooltip: 'Refresh', icon: const Icon(Icons.refresh), onPressed: _refresh),
        ],
        bottom: TabBar(
          controller: _tabs,
          isScrollable: true,
          tabs: const [
            Tab(text: 'Trends'),
            Tab(text: 'Funnel'),
            Tab(text: 'Aged'),
            Tab(text: 'Top'),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabs,
        children: [
          _TrendsTab(
            granularity: _granularity,
            onGranularityChanged: (g) => setState(() => _granularity = g),
          ),
          const _FunnelTab(),
          const _AgedTab(),
          const _TopTab(),
        ],
      ),
    );
  }
}

class _TrendsTab extends ConsumerWidget {
  final String granularity;
  final ValueChanged<String> onGranularityChanged;
  const _TrendsTab({required this.granularity, required this.onGranularityChanged});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final q = ref.watch(salesTrendsProvider(granularity));
    return q.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(salesTrendsProvider(granularity))),
      data: (d) => ListView(
        padding: const EdgeInsets.all(12),
        children: [
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'day', label: Text('Daily')),
              ButtonSegment(value: 'week', label: Text('Weekly')),
              ButtonSegment(value: 'month', label: Text('Monthly')),
            ],
            selected: {granularity},
            onSelectionChanged: (s) => onGranularityChanged(s.first),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              _StatCard(label: 'Current', value: money(d.currentRevenue)),
              const SizedBox(width: 8),
              _StatCard(label: 'Previous', value: money(d.previousRevenue)),
              SizedBox(width: 8),
              _StatCard(
                label: 'Growth',
                value: '${d.growthPercent > 0 ? '+' : ''}${d.growthPercent}%',
                color: d.growthPercent < 0 ? Theme.of(context).colorScheme.error : AppColors.success,
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (d.rows.isEmpty)
            const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('No sales data in this period.')))
          else
            for (final r in d.rows)
              Card(
                child: ListTile(
                  title: Text(r.period, style: const TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: Text('Prev: ${money(r.previousRevenue)} · Orders ${r.orderCount} · Invoices ${r.invoiceCount}'),
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(money(r.revenue), style: TextStyle(fontWeight: FontWeight.w600)),
                      Text(
                        '${r.growthPercent > 0 ? '+' : ''}${r.growthPercent}%',
                        style: TextStyle(fontSize: 11, color: r.growthPercent < 0 ? Theme.of(context).colorScheme.error : AppColors.success),
                      ),
                    ],
                  ),
                ),
              ),
        ],
      ),
    );
  }
}

class _FunnelTab extends ConsumerWidget {
  const _FunnelTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final q = ref.watch(salesFunnelProvider);
    return q.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(salesFunnelProvider)),
      data: (d) => ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Card(
            child: ListTile(
              title: const Text('Overall conversion'),
              trailing: Text('${d.overallConversionPercent}%', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
            ),
          ),
          for (final s in d.stages)
            Card(
              child: ListTile(
                title: Text('${s.label} (${s.count})'),
                subtitle: Text('Value ${money(s.value)} · Drop-off ${s.dropOffPercent}%${s.medianDays != null ? ' · Median ${s.medianDays} d' : ''}'),
                trailing: Text('${s.conversionPercent}%', style: const TextStyle(fontWeight: FontWeight.w600)),
              ),
            ),
        ],
      ),
    );
  }
}

class _AgedTab extends ConsumerWidget {
  const _AgedTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final q = ref.watch(salesAgedReceivablesProvider);
    return q.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(salesAgedReceivablesProvider)),
      data: (d) => ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Row(
            children: [
              _StatCard(label: 'Total due', value: money(d.total)),
              SizedBox(width: 8),
              _StatCard(label: '90+ days', value: money(d.d90PlusTotal), color: d.d90PlusTotal > 0 ? Theme.of(context).colorScheme.error : null),
            ],
          ),
          const SizedBox(height: 12),
          if (d.rows.isEmpty)
            const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('No unpaid customer invoices.')))
          else
            for (final r in d.rows)
              Card(
                child: ListTile(
                  title: Text(r.customerName, style: const TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: Text(
                    'Cur ${money(r.current)} · 1-30 ${money(r.d1_30)} · 31-60 ${money(r.d31_60)} · 61-90 ${money(r.d61_90)} · 90+ ${money(r.d90Plus)}',
                  ),
                  isThreeLine: true,
                  trailing: Text(money(r.total), style: const TextStyle(fontWeight: FontWeight.w600)),
                ),
              ),
        ],
      ),
    );
  }
}

class _TopTab extends ConsumerWidget {
  const _TopTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final q = ref.watch(salesTopProvider);
    return q.when(
      loading: () => Center(child: CircularProgressIndicator()),
      error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(salesTopProvider)),
      data: (d) => ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Text('Top customers', style: Theme.of(context).textTheme.titleSmall),
          for (final c in d.customers)
            ListTile(
              dense: true,
              title: Text(c.customerName),
              subtitle: Text('${c.orderCount} orders'),
              trailing: Text(money(c.revenue), style: const TextStyle(fontWeight: FontWeight.w600)),
            ),
          SizedBox(height: 12),
          Text('Top products', style: Theme.of(context).textTheme.titleSmall),
          for (final p in d.products)
            ListTile(
              dense: true,
              title: Text(p.productName),
              subtitle: Text('Qty ${p.quantity}${p.marginPercent != null ? ' · Margin ${p.marginPercent}%' : ''}'),
              trailing: Text(money(p.revenue), style: const TextStyle(fontWeight: FontWeight.w600)),
            ),
          SizedBox(height: 12),
          Text('By region / city', style: Theme.of(context).textTheme.titleSmall),
          for (final g in d.regions)
            ListTile(
              dense: true,
              title: Text('${g.region} — ${g.city}'),
              subtitle: Text('${g.orderCount} orders'),
              trailing: Text(money(g.revenue), style: const TextStyle(fontWeight: FontWeight.w600)),
            ),
        ],
      ),
    );
  }
}

class _StatCard extends StatelessWidget {
  final String label;
  final String value;
  final Color? color;
  const _StatCard({required this.label, required this.value, this.color});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: Theme.of(context).dividerColor),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: TextStyle(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
            const SizedBox(height: 2),
            Text(value, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: color)),
          ],
        ),
      ),
    );
  }
}
