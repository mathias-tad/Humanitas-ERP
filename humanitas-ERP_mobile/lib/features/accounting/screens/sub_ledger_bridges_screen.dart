import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/widgets/erp_status_badge.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../providers/accounting_providers.dart';

class SubLedgerBridgesScreen extends StatelessWidget {
  const SubLedgerBridgesScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Sub-Ledger Bridges'),
          bottom: const TabBar(
            isScrollable: true,
            tabs: [Tab(text: 'Payroll'), Tab(text: 'Fleet'), Tab(text: 'POS & Stock')],
          ),
        ),
        body: const TabBarView(
          children: [_PayrollBridgeTab(), _FleetBridgeTab(), _PosStockBridgeTab()],
        ),
      ),
    );
  }
}

class _PayrollBridgeTab extends ConsumerWidget {
  const _PayrollBridgeTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mappingsAsync = ref.watch(payrollMappingsProvider);
    return mappingsAsync.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, st) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(payrollMappingsProvider)),
      data: (mappings) {
        if (mappings.isEmpty) {
          return const Center(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Text('No payroll bridge mappings configured.\nSet up mappings in Accounting Settings on the web.',
                  textAlign: TextAlign.center, style: TextStyle(color: Colors.grey)),
            ),
          );
        }
        return ListView.separated(
          padding: const EdgeInsets.symmetric(vertical: 8),
          itemCount: mappings.length,
          separatorBuilder: (context, index) => const Divider(height: 1),
          itemBuilder: (_, i) {
            final m = mappings[i];
            return ListTile(
              title: Text(m.componentLabel),
              subtitle: Text(m.componentKey, style: const TextStyle(fontSize: 12, color: Colors.grey)),
              trailing: ERPStatusBadge(
                status: m.isActive ? 'active' : 'inactive',
                label: m.isActive ? 'Active' : 'Inactive',
                showDot: false,
              ),
            );
          },
        );
      },
    );
  }
}

class _FleetBridgeTab extends ConsumerWidget {
  const _FleetBridgeTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final mappingsAsync = ref.watch(fleetMappingsProvider);
    return mappingsAsync.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, st) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(fleetMappingsProvider)),
      data: (mappings) {
        if (mappings.isEmpty) {
          return const Center(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Text('No fleet bridge mappings configured.\nSet up mappings in Accounting Settings on the web.',
                  textAlign: TextAlign.center, style: TextStyle(color: Colors.grey)),
            ),
          );
        }
        return ListView.separated(
          padding: const EdgeInsets.symmetric(vertical: 8),
          itemCount: mappings.length,
          separatorBuilder: (context, index) => const Divider(height: 1),
          itemBuilder: (_, i) {
            final m = mappings[i];
            return ListTile(
              title: Text(m.costType[0].toUpperCase() + m.costType.substring(1)),
              subtitle: Text(
                m.debitAccountId != null ? 'Custom accounts' : 'Default accounts',
                style: const TextStyle(fontSize: 12, color: Colors.grey),
              ),
              trailing: ERPStatusBadge(
                status: m.isActive ? 'active' : 'inactive',
                label: m.isActive ? 'Active' : 'Inactive',
                showDot: false,
              ),
            );
          },
        );
      },
    );
  }
}

class _PosStockBridgeTab extends StatelessWidget {
  const _PosStockBridgeTab();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('POS Bridge', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                const Text(
                  'POS orders that are not invoiced are posted to the POS journal automatically. '
                  'A daily Z-report summary mode can aggregate all orders per day into one entry. '
                  'Configure the daily summary in Accounting Settings on the web.',
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Inventory Valuation', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                const Text(
                  'With perpetual inventory valuation on, stock moves, purchase price differences, '
                  'landed-cost variances and goods in transit are posted to the STJ journal. '
                  'Configure in Accounting Settings on the web.',
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Salary Bank Payments', style: theme.textTheme.titleMedium),
                const SizedBox(height: 8),
                const Text(
                  'When a payroll run\'s salary bank transfer is confirmed, the bridge posts '
                  'Dr Salaries Payable / Cr Bank. Confirm payments on the web in '
                  'Accounting \u2192 Settings \u2192 Payroll Bridge.',
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
