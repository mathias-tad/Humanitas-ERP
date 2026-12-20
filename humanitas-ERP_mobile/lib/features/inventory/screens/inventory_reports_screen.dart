import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/report_models.dart';
import '../providers/report_providers.dart';

String _money(double v) => v.toStringAsFixed(2);

/// Inventory reports (Home -> Quick Actions -> Stock reports): valuation, aging, slow movers,
/// expiring lots, stocktake variance and cost variances (standard costing). Values show only with
/// view_stock_valuation; Cost variances is all money, so its tab shows only with it.
class InventoryReportsScreen extends ConsumerWidget {
  const InventoryReportsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_inventory_reports')) {
      return Scaffold(appBar: AppBar(title: const Text('Stock reports')), body: const Center(child: Text('Access denied')));
    }
    final tabs = visibleReportTabs(auth.hasPermission('view_stock_valuation'));
    const pages = <String, Widget>{
      'valuation': _ValuationTab(),
      'aging': _AgingTab(),
      'slow-movers': _SlowTab(),
      'expiring': _ExpiringTab(),
      'stocktake-variance': _VarianceTab(),
      'cost-variances': _CostVariancesTab(),
    };
    return DefaultTabController(
      length: tabs.length,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Stock reports'),
          bottom: TabBar(isScrollable: true, tabs: [for (final t in tabs) Tab(text: reportTabs[t])]),
        ),
        body: TabBarView(children: [for (final t in tabs) pages[t]!]),
      ),
    );
  }
}

/// A pull-to-refresh list over one report, with loading and error states.
class _ReportList<T> extends ConsumerWidget {
  final ProviderListenable<AsyncValue<T>> provider;
  final void Function(WidgetRef ref) refresh;
  final List<Widget> Function(T report) items;

  const _ReportList({required this.provider, required this.refresh, required this.items});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final report = ref.watch(provider);
    return RefreshIndicator(
      onRefresh: () async => refresh(ref),
      child: report.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ListView(children: [ProductsErrorView(error: e, onRetry: () => refresh(ref))]),
        data: (r) {
          final children = items(r);
          return ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 32), children: children);
        },
      ),
    );
  }
}

class _Figure extends StatelessWidget {
  final String label;
  final String value;
  final Color? color;

  const _Figure(this.label, this.value, {this.color});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
              const SizedBox(height: 4),
              Text(value, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: color)),
            ],
          ),
        ),
      ),
    );
  }
}

class _Empty extends StatelessWidget {
  final String text;
  const _Empty(this.text);

  @override
  Widget build(BuildContext context) =>
      Padding(padding: EdgeInsets.all(32), child: Center(child: Text(text, style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))));
}

// ── Valuation ──────────────────────────────────────────────────────────────────────────
class _ValuationTab extends ConsumerStatefulWidget {
  const _ValuationTab();

  @override
  ConsumerState<_ValuationTab> createState() => _ValuationTabState();
}

class _ValuationTabState extends ConsumerState<_ValuationTab> {
  String _group = 'product';

  @override
  Widget build(BuildContext context) {
    return _ReportList<ValuationReport>(
      provider: valuationReportProvider(_group),
      refresh: (ref) => ref.invalidate(valuationReportProvider(_group)),
      items: (r) => [
        Row(children: [
          if (r.value != null) _Figure('Stock value', _money(r.value!)),
          _Figure('Products', '${r.products}'),
          _Figure('Units', qtyText(r.quantity)),
        ]),
        if (r.mismatches > 0)
          Card(
            child: ListTile(
              leading: const Icon(Icons.warning_amber_rounded, color: AppColors.warning),
              title: Text('${r.mismatches} product${r.mismatches == 1 ? '' : 's'} out of step'),
              subtitle: const Text('Their valuation layers do not hold the stock on hand; the valuation engine catches up on its next run.'),
            ),
          ),
        const SizedBox(height: 8),
        SegmentedButton<String>(
          segments: const [
            ButtonSegment(value: 'product', label: Text('Product')),
            ButtonSegment(value: 'category', label: Text('Category')),
            ButtonSegment(value: 'warehouse', label: Text('Warehouse')),
          ],
          selected: {_group},
          onSelectionChanged: (s) => setState(() => _group = s.first),
        ),
        const SizedBox(height: 8),
        for (final g in r.groups)
          Card(
            child: ListTile(
              title: Text(g.label),
              subtitle: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${qtyText(g.quantity)} units${g.value == null ? '' : ' · ${g.share.toStringAsFixed(1)}%'}'),
                  if (g.value != null) ...[
                    const SizedBox(height: 4),
                    LinearProgressIndicator(value: (g.share / 100).clamp(0, 1).toDouble(), minHeight: 3),
                  ],
                ],
              ),
              trailing: g.value == null ? null : Text(_money(g.value!), style: const TextStyle(fontWeight: FontWeight.w600)),
            ),
          ),
        if (r.groups.isEmpty) const _Empty('No stock here.'),
      ],
    );
  }
}

// ── Aging ──────────────────────────────────────────────────────────────────────────────
class _AgingTab extends StatelessWidget {
  const _AgingTab();

  @override
  Widget build(BuildContext context) {
    return _ReportList<AgingReport>(
      provider: agingReportProvider,
      refresh: (ref) => ref.invalidate(agingReportProvider),
      items: (r) => [
        for (final b in r.buckets)
          Card(
            child: ListTile(
              title: Text(b.label),
              subtitle: Padding(
                padding: const EdgeInsets.only(top: 4),
                child: LinearProgressIndicator(
                  value: r.share(b),
                  minHeight: 4,
                  color: b.old ? AppColors.warning : Theme.of(context).colorScheme.primary,
                ),
              ),
              trailing: Text(
                b.value == null ? qtyText(b.quantity) : _money(b.value!),
                style: TextStyle(fontWeight: FontWeight.w600, color: b.old && b.quantity > 0 ? AppColors.warning : null),
              ),
            ),
          ),
        const Padding(padding: EdgeInsets.fromLTRB(4, 12, 4, 4), child: Text('Oldest first', style: TextStyle(fontWeight: FontWeight.w600))),
        for (final l in r.lines.take(100))
          ListTile(
            dense: true,
            title: Text(l.productName),
            subtitle: Text([if (l.warehouseName != null) l.warehouseName!, '${qtyText(l.quantity)} on hand'].join(' · ')),
            trailing: Text(l.averageAgeDays == null ? '—' : '${l.averageAgeDays} d'),
          ),
        if (r.lines.isEmpty) const _Empty('No stock here.'),
      ],
    );
  }
}

// ── Slow movers ────────────────────────────────────────────────────────────────────────
class _SlowTab extends StatelessWidget {
  const _SlowTab();

  @override
  Widget build(BuildContext context) {
    return _ReportList<SlowMoversReport>(
      provider: slowMoversReportProvider,
      refresh: (ref) => ref.invalidate(slowMoversReportProvider),
      items: (r) => [
        Row(children: [
          _Figure('Dead stock', '${r.counts['dead'] ?? 0}', color: (r.counts['dead'] ?? 0) > 0 ? Theme.of(context).colorScheme.error : null),
          _Figure('Slow', '${r.counts['slow'] ?? 0}', color: (r.counts['slow'] ?? 0) > 0 ? AppColors.warning : null),
          _Figure('Moving', '${r.counts['moving'] ?? 0}'),
        ]),
        Padding(
          padding: const EdgeInsets.all(4),
          child: Text('Dead: nothing went out in ${r.windowDays} days.', style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
        ),
        for (final l in r.lines.where((l) => l.status != 'moving'))
          Card(
            child: ListTile(
              leading: Icon(l.status == 'dead' ? Icons.block : Icons.hourglass_bottom, color: l.status == 'dead' ? Theme.of(context).colorScheme.error : AppColors.warning),
              title: Text(l.productName),
              subtitle: Text('${qtyText(l.quantity)} on hand · ${l.details}'),
              trailing: l.value == null ? Text(l.statusLabel) : Text(_money(l.value!), style: const TextStyle(fontWeight: FontWeight.w600)),
            ),
          ),
        if (!r.lines.any((l) => l.status != 'moving')) const _Empty('Everything in stock is moving.'),
      ],
    );
  }
}

// ── Expiring lots ──────────────────────────────────────────────────────────────────────
class _ExpiringTab extends StatelessWidget {
  const _ExpiringTab();

  @override
  Widget build(BuildContext context) {
    return _ReportList<ExpiringReport>(
      provider: expiringReportProvider,
      refresh: (ref) => ref.invalidate(expiringReportProvider),
      items: (r) => [
        Row(children: [
          _Figure('Expired', '${r.counts['expired'] ?? 0}', color: (r.counts['expired'] ?? 0) > 0 ? Theme.of(context).colorScheme.error : null),
          _Figure('7 days', '${r.counts['week'] ?? 0}'),
          _Figure('30 days', '${r.counts['month'] ?? 0}'),
        ]),
        for (final l in r.lots)
          Card(
            child: ListTile(
              leading: Icon(Icons.hourglass_bottom, color: l.daysLeft < 0 ? Theme.of(context).colorScheme.error : (l.daysLeft <= 7 ? AppColors.warning : null)),
              title: Text('${l.lotName} · ${l.productName}'),
              subtitle: Text([l.when, '${qtyText(l.quantity)} in stock', if (l.locations != null) l.locations!].join(' · ')),
              trailing: l.value == null ? null : Text(_money(l.value!)),
            ),
          ),
        if (r.lots.isEmpty) _Empty('No lot in stock expires within ${r.within} days.'),
      ],
    );
  }
}

// ── Stocktake variance ─────────────────────────────────────────────────────────────────
class _VarianceTab extends StatelessWidget {
  const _VarianceTab();

  @override
  Widget build(BuildContext context) {
    return _ReportList<VarianceReport>(
      provider: varianceReportProvider,
      refresh: (ref) => ref.invalidate(varianceReportProvider),
      items: (r) => [
        Row(children: [
          _Figure('Stocktakes', '${r.counts}'),
          _Figure('Accuracy', percentText(r.accuracy), color: (r.accuracy ?? 100) < 95 ? AppColors.warning : null),
          if (r.lost != null) _Figure('Lost', _money(r.lost!), color: (r.lost ?? 0) > 0 ? Theme.of(context).colorScheme.error : null),
        ]),
        if (r.repeatProducts > 0)
          Card(
            child: ListTile(
              leading: const Icon(Icons.repeat, color: AppColors.warning),
              title: Text('${r.repeatProducts} product${r.repeatProducts == 1 ? '' : 's'} off in more than one count'),
            ),
          ),
        if (r.counters.isNotEmpty) const Padding(padding: EdgeInsets.fromLTRB(4, 12, 4, 4), child: Text('Who counted', style: TextStyle(fontWeight: FontWeight.w600))),
        for (final c in r.counters)
          ListTile(dense: true, title: Text(c.name), subtitle: Text('${c.lines} lines · ${c.off} off'), trailing: Text(percentText(c.accuracy))),
        if (r.stocktakes.isNotEmpty) const Padding(padding: EdgeInsets.fromLTRB(4, 12, 4, 4), child: Text('Stocktakes', style: TextStyle(fontWeight: FontWeight.w600))),
        for (final s in r.stocktakes)
          Card(
            child: ListTile(
              title: Text(s.name),
              subtitle: Text([if (s.warehouseName != null) s.warehouseName!, if (s.postedAt != null) s.postedAt!, '${s.off} of ${s.lines} off'].join(' · ')),
              trailing: Text(percentText(s.accuracy), style: const TextStyle(fontWeight: FontWeight.w600)),
            ),
          ),
        if (r.stocktakes.isEmpty) const _Empty('No stocktake was posted in the last 90 days.'),
      ],
    );
  }
}

// ── Cost variances (standard costing) ──────────────────────────────────────────────────
class _CostVariancesTab extends StatelessWidget {
  const _CostVariancesTab();

  @override
  Widget build(BuildContext context) {
    Color? tone(double v) => v > 0 ? Theme.of(context).colorScheme.error : (v < 0 ? AppColors.success : null);
    return _ReportList<CostVarianceReport>(
      provider: costVarianceReportProvider,
      refresh: (ref) => ref.invalidate(costVarianceReportProvider),
      items: (r) => [
        Row(children: [
          _Figure('Price variance', signedMoney(r.purchasePriceVariance), color: tone(r.purchasePriceVariance)),
          _Figure('Above standard', _money(r.unfavourable)),
          _Figure('Revaluations', signedMoney(r.revaluation)),
        ]),
        Padding(
          padding: EdgeInsets.fromLTRB(4, 4, 4, 8),
          child: Text('Last 90 days. Standard-cost products enter stock at their standard; paying more is +, paying less is −.',
              style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
        ),
        if (r.products.isNotEmpty) const Padding(padding: EdgeInsets.fromLTRB(4, 8, 4, 4), child: Text('By product', style: TextStyle(fontWeight: FontWeight.w600))),
        for (final p in r.products)
          Card(
            child: ListTile(
              title: Text(p.productName),
              subtitle: Text([
                'standard ${_money(p.standardCost)}',
                'paid ${_money(p.averagePaid)}',
                if (p.gapPercent != null) '${p.gapPercent! > 0 ? '+' : ''}${p.gapPercent}%',
                if (p.suggestedStandard != null) 'suggest ${_money(p.suggestedStandard!)}',
              ].join(' · ')),
              trailing: Text(signedMoney(p.variance), style: TextStyle(fontWeight: FontWeight.w600, color: tone(p.variance))),
            ),
          ),
        if (r.vendors.isNotEmpty) const Padding(padding: EdgeInsets.fromLTRB(4, 12, 4, 4), child: Text('By vendor', style: TextStyle(fontWeight: FontWeight.w600))),
        for (final v in r.vendors)
          ListTile(
            dense: true,
            title: Text(v.vendor),
            subtitle: Text('${v.receipts} receipt${v.receipts == 1 ? '' : 's'}'),
            trailing: Text(signedMoney(v.variance), style: TextStyle(color: tone(v.variance))),
          ),
        if (r.revaluations.isNotEmpty) const Padding(padding: EdgeInsets.fromLTRB(4, 12, 4, 4), child: Text('Revaluations', style: TextStyle(fontWeight: FontWeight.w600))),
        for (final x in r.revaluations)
          ListTile(
            dense: true,
            title: Text(x.product),
            subtitle: Text([if (x.date != null) x.date!, if (x.warehouse != null) x.warehouse!, '${_money(x.oldCost)} → ${_money(x.newCost)}'].join(' · ')),
            trailing: Text(signedMoney(x.amount)),
          ),
        if (r.products.isEmpty && r.revaluations.isEmpty) const _Empty('No standard-cost variance in the last 90 days.'),
      ],
    );
  }
}
