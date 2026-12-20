import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../../../core/widgets/dual_date_picker.dart';
import '../models/pos_models.dart';
import '../providers/pos_providers.dart';

/// POS Reports screen - sales analytics, Z-Reports, and top products.
class PosReportsScreen extends ConsumerStatefulWidget {
  const PosReportsScreen({super.key});

  @override
  ConsumerState<PosReportsScreen> createState() => _PosReportsScreenState();
}

class _PosReportsScreenState extends ConsumerState<PosReportsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  DateTime _fromDate = DateTime.now().subtract(const Duration(days: 7));
  DateTime _toDate = DateTime.now();

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('pos') ||
        !auth.hasPermission('view_pos_reports')) {
      return Scaffold(
        appBar: AppBar(title: const Text('POS Reports')),
        body: const Center(child: Text('Access denied')),
      );
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('POS Reports'),
        bottom: TabBar(
          controller: _tabController,
          tabs: const [
            Tab(text: 'Summary'),
            Tab(text: 'Z-Reports'),
            Tab(text: 'Top Products'),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.date_range),
            onPressed: _pickDateRange,
            tooltip: 'Date Range',
          ),
        ],
      ),
      body: Column(
        children: [
          _buildDateRangeBanner(),
          Expanded(
            child: TabBarView(
              controller: _tabController,
              children: [
                _SummaryTab(fromDate: _fromDate, toDate: _toDate),
                _ZReportsTab(fromDate: _fromDate, toDate: _toDate),
                _TopProductsTab(fromDate: _fromDate, toDate: _toDate),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDateRangeBanner() {
    final dateFmt = DateFormat('MMM dd, yyyy');
    final colorScheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      color: colorScheme.primaryContainer,
      child: Row(
        children: [
          Icon(Icons.calendar_today, size: 16, color: colorScheme.primary),
          const SizedBox(width: 8),
          Text(
            '${dateFmt.format(_fromDate)} - ${dateFmt.format(_toDate)}',
            style: const TextStyle(fontWeight: FontWeight.w500),
          ),
          const Spacer(),
          TextButton(
            onPressed: _pickDateRange,
            child: const Text('Change'),
          ),
        ],
      ),
    );
  }

  Future<void> _pickDateRange() async {
    final from = await showAppDatePicker(
      context: context,
      initialDate: _fromDate,
      firstDate: DateTime(2020),
      lastDate: DateTime.now(),
      helpText: 'Start date',
    );
    if (from == null || !mounted) return;

    final to = await showAppDatePicker(
      context: context,
      initialDate: _toDate,
      firstDate: from,
      lastDate: DateTime.now(),
      helpText: 'End date',
    );
    if (to == null || !mounted) return;

    setState(() {
      _fromDate = from;
      _toDate = to;
    });
  }
}

// ── Summary Tab ──────────────────────────────────────────────────────────────

class _SummaryTab extends ConsumerWidget {
  final DateTime fromDate;
  final DateTime toDate;

  const _SummaryTab({required this.fromDate, required this.toDate});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final dateFmt = DateFormat('yyyy-MM-dd');
    final params = (
      fromDate: dateFmt.format(fromDate),
      toDate: dateFmt.format(toDate),
      configId: null,
    );
    final summaryAsync = ref.watch(posSalesSummaryProvider(params));

    return summaryAsync.when(
      data: (summary) => _buildSummaryContent(context, summary),
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (err, _) => Center(child: Text('Error: $err')),
    );
  }

  Widget _buildSummaryContent(BuildContext context, SalesSummary summary) {
    final fmt = NumberFormat.currency(symbol: 'Birr ');
    final colorScheme = Theme.of(context).colorScheme;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        _KpiCard(
          title: 'Total Revenue',
          value: fmt.format(double.tryParse(summary.totalRevenue) ?? 0),
          icon: Icons.attach_money,
          color: colorScheme.primary,
        ),
        const SizedBox(height: 12),
        _KpiCard(
          title: 'Total Orders',
          value: '${summary.totalOrders}',
          icon: Icons.shopping_cart,
          color: colorScheme.secondary,
        ),
        const SizedBox(height: 12),
        _KpiCard(
          title: 'Average Order Value',
          value: fmt.format(double.tryParse(summary.averageOrderValue) ?? 0),
          icon: Icons.trending_up,
          color: colorScheme.tertiary,
        ),
        const SizedBox(height: 12),
        _KpiCard(
          title: 'Total Tax',
          value: fmt.format(double.tryParse(summary.totalTax) ?? 0),
          icon: Icons.account_balance,
          color: colorScheme.secondary,
        ),
        const SizedBox(height: 12),
        _KpiCard(
          title: 'Total Discount',
          value: fmt.format(double.tryParse(summary.totalDiscount) ?? 0),
          icon: Icons.local_offer,
          color: colorScheme.tertiary,
        ),
        const SizedBox(height: 12),
        _KpiCard(
          title: 'Total Refunds',
          value: '${summary.totalRefunds}',
          subtitle: fmt.format(double.tryParse(summary.refundAmount) ?? 0),
          icon: Icons.undo,
          color: colorScheme.error,
        ),
      ],
    );
  }
}

class _KpiCard extends StatelessWidget {
  final String title;
  final String value;
  final String? subtitle;
  final IconData icon;
  final Color color;

  const _KpiCard({
    required this.title,
    required this.value,
    this.subtitle,
    required this.icon,
    required this.color,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Row(
          children: [
            Container(
              width: 56,
              height: 56,
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.1),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(icon, color: color, size: 28),
            ),
            SizedBox(width: 16),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          color: Theme.of(context).colorScheme.onSurfaceVariant,
                        ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    value,
                    style: const TextStyle(
                      fontSize: 24,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  if (subtitle != null) ...[
                    SizedBox(height: 2),
                    Text(
                      subtitle!,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ── Z-Reports Tab ────────────────────────────────────────────────────────────

class _ZReportsTab extends ConsumerWidget {
  final DateTime fromDate;
  final DateTime toDate;

  const _ZReportsTab({required this.fromDate, required this.toDate});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final dateFmt = DateFormat('yyyy-MM-dd');
    final params = (
      fromDate: dateFmt.format(fromDate),
      toDate: dateFmt.format(toDate),
      configId: null,
    );
    final pager = ref.watch(posZReportsProvider(params));

    return pager.when(
      data: (page) => _buildZReportsList(context, page),
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (err, _) => Center(child: Text('Error: $err')),
    );
  }

  Widget _buildZReportsList(BuildContext context, ZReportPage page) {
    if (page.items.isEmpty) {
      return const Center(child: Text('No Z-Reports found for this period'));
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: page.items.length,
      itemBuilder: (context, i) => _ZReportCard(report: page.items[i]),
    );
  }
}

class _ZReportCard extends StatelessWidget {
  final ZReport report;

  const _ZReportCard({required this.report});

  @override
  Widget build(BuildContext context) {
    final fmt = NumberFormat.currency(symbol: 'Birr ');
    final dateFmt = DateFormat('MMM dd, yyyy HH:mm');

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              report.configName,
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
            ),
            SizedBox(height: 4),
            Text('Cashier: ${report.userName}',
                style: Theme.of(context).textTheme.bodyMedium),
            SizedBox(height: 8),
            Text(
              '${dateFmt.format(DateTime.parse(report.openedAt))} - ${dateFmt.format(DateTime.parse(report.closedAt))}',
              style: Theme.of(context).textTheme.bodySmall,
            ),
            const Divider(height: 24),
            _InfoRow('Opening Balance',
                fmt.format(double.tryParse(report.openingBalance) ?? 0)),
            _InfoRow('Closing Balance',
                fmt.format(double.tryParse(report.closingBalance) ?? 0)),
            _InfoRow('Expected Balance',
                fmt.format(double.tryParse(report.expectedBalance) ?? 0)),
            _InfoRow('Difference',
                fmt.format(double.tryParse(report.difference) ?? 0)),
            const Divider(height: 24),
            _InfoRow('Orders', '${report.orderCount}'),
            _InfoRow('Total Revenue',
                fmt.format(double.tryParse(report.totalRevenue) ?? 0)),
            _InfoRow('Cash Sales',
                fmt.format(double.tryParse(report.cashSales) ?? 0)),
            _InfoRow('Card Sales',
                fmt.format(double.tryParse(report.cardSales) ?? 0)),
          ],
        ),
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  final String label;
  final String value;

  const _InfoRow(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 2),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: Theme.of(context).textTheme.bodyMedium),
          Text(value,
              style: const TextStyle(fontWeight: FontWeight.w500)),
        ],
      ),
    );
  }
}

// ── Top Products Tab ─────────────────────────────────────────────────────────

class _TopProductsTab extends ConsumerWidget {
  final DateTime fromDate;
  final DateTime toDate;

  const _TopProductsTab({required this.fromDate, required this.toDate});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final dateFmt = DateFormat('yyyy-MM-dd');
    final params = (
      fromDate: dateFmt.format(fromDate),
      toDate: dateFmt.format(toDate),
      configId: null,
    );
    final productsAsync = ref.watch(posTopProductsProvider(params));

    return productsAsync.when(
      data: (products) => _buildProductsList(context, products),
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (err, _) => Center(child: Text('Error: $err')),
    );
  }

  Widget _buildProductsList(BuildContext context, List<TopProduct> products) {
    if (products.isEmpty) {
      return const Center(child: Text('No products sold in this period'));
    }

    final fmt = NumberFormat.currency(symbol: 'Birr ');

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: products.length,
      itemBuilder: (context, i) {
        final product = products[i];
        return Card(
          margin: const EdgeInsets.only(bottom: 8),
          child: ListTile(
            leading: CircleAvatar(
              backgroundColor: Theme.of(context).colorScheme.primaryContainer,
              child: Text('${i + 1}',
                  style: const TextStyle(fontWeight: FontWeight.bold)),
            ),
            title: Text(product.productName),
            subtitle: Text('Sold: ${product.quantitySold}'),
            trailing: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(
                  fmt.format(double.tryParse(product.revenue) ?? 0),
                  style: const TextStyle(
                    fontWeight: FontWeight.bold,
                    fontSize: 16,
                  ),
                ),
                Text('Revenue',
                    style: Theme.of(context).textTheme.bodySmall),
              ],
            ),
          ),
        );
      },
    );
  }
}
