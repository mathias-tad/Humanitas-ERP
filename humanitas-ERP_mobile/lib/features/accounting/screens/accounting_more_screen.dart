import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../../core/widgets/erp_status_badge.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../providers/accounting_providers.dart';
import 'sub_ledger_bridges_screen.dart';

/// Accounting -> More tab: a list of tiles linking to secondary accounting features.
class MoreTab extends StatelessWidget {
  const MoreTab({super.key});

  @override
  Widget build(BuildContext context) {
    final tiles = <_Tile>[
      _Tile(icon: Icons.calendar_month_outlined, title: 'Fiscal Periods', subtitle: 'Open, close, and lock periods', builder: (_) => const FiscalPeriodsScreen()),
      _Tile(icon: Icons.repeat_outlined, title: 'Recurring Entries', subtitle: 'Automated journal entries on a schedule', builder: (_) => const RecurringEntriesScreen()),
      _Tile(icon: Icons.receipt_long_outlined, title: 'Payment Terms', subtitle: 'Due days and early-payment discounts', builder: (_) => const PaymentTermsScreen()),
      _Tile(icon: Icons.history_outlined, title: 'Audit Log', subtitle: 'Who changed what and when', builder: (_) => const AuditLogScreen()),
      _Tile(icon: Icons.analytics_outlined, title: 'Analytics & Budgets', subtitle: 'Analytic plans, accounts, and budgets', builder: null),
      _Tile(icon: Icons.assessment_outlined, title: 'IFRS Reporting', subtitle: 'International financial reporting standards', builder: null),
      _Tile(icon: Icons.document_scanner_outlined, title: 'AI OCR Scans', subtitle: 'Scan and extract invoice data', builder: null),
      _Tile(icon: Icons.currency_exchange_outlined, title: 'FX Revaluation', subtitle: 'Foreign exchange gains and losses', builder: null),
      _Tile(icon: Icons.link_outlined, title: 'Sub-Ledger Bridges', subtitle: 'Payroll & Fleet journal entry mappings', builder: (_) => const SubLedgerBridgesScreen()),
    ];

    return ListView.separated(
      padding: const EdgeInsets.symmetric(vertical: 8),
      itemCount: tiles.length,
      separatorBuilder: (_, __) => const Divider(height: 1),
      itemBuilder: (_, i) {
        final t = tiles[i];
        final comingSoon = t.builder == null;
        return ListTile(
          leading: Icon(t.icon, color: comingSoon ? Colors.grey : Theme.of(context).colorScheme.primary),
          title: Text(t.title),
          subtitle: Text(t.subtitle, style: const TextStyle(fontSize: 12)),
          trailing: comingSoon
              ? const ERPStatusBadge(status: 'coming_soon', label: 'Coming Soon', showDot: false)
              : const Icon(Icons.chevron_right),
          onTap: comingSoon
              ? null
              : () => Navigator.of(context).push(MaterialPageRoute(builder: t.builder!)),
        );
      },
    );
  }
}

class _Tile {
  final IconData icon;
  final String title;
  final String subtitle;
  final WidgetBuilder? builder;
  const _Tile({required this.icon, required this.title, required this.subtitle, required this.builder});
}

/// List of fiscal periods with state badges.
class FiscalPeriodsScreen extends ConsumerWidget {
  const FiscalPeriodsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.hasPermission('view_accounting')) {
      return Scaffold(appBar: AppBar(title: const Text('Fiscal Periods')), body: const Center(child: Text('Access denied')));
    }
    final data = ref.watch(fiscalPeriodsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Fiscal Periods')),
      body: data.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(fiscalPeriodsProvider)),
        data: (items) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(fiscalPeriodsProvider),
          child: items.isEmpty
              ? ListView(children: const [Padding(padding: EdgeInsets.all(32), child: Center(child: Text('No fiscal periods.', style: TextStyle(color: Colors.grey))))])
              : ListView.separated(
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (_, i) {
                    final p = items[i];
                    return ListTile(
                      title: Text(p.name),
                      subtitle: Text('${p.dateFrom} \u2013 ${p.dateTo}'),
                      trailing: ERPStatusBadge(status: p.state),
                    );
                  },
                ),
        ),
      ),
    );
  }
}

/// List of recurring journal entries with frequency and status.
class RecurringEntriesScreen extends ConsumerWidget {
  const RecurringEntriesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.hasPermission('view_accounting')) {
      return Scaffold(appBar: AppBar(title: const Text('Recurring Entries')), body: const Center(child: Text('Access denied')));
    }
    final data = ref.watch(recurringEntriesProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Recurring Entries')),
      body: data.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(recurringEntriesProvider)),
        data: (items) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(recurringEntriesProvider),
          child: items.isEmpty
              ? ListView(children: const [Padding(padding: EdgeInsets.all(32), child: Center(child: Text('No recurring entries.', style: TextStyle(color: Colors.grey))))])
              : ListView.separated(
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (_, i) {
                    final e = items[i];
                    return ListTile(
                      title: Text(e.name),
                      subtitle: Text([e.frequency, 'Next: ${e.nextDate}', if (e.journalCode != null) e.journalCode!].join(' \u00b7 ')),
                      trailing: ERPStatusBadge(status: e.isActive ? 'active' : 'inactive'),
                    );
                  },
                ),
        ),
      ),
    );
  }
}

/// List of payment terms.
class PaymentTermsScreen extends ConsumerWidget {
  const PaymentTermsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.hasPermission('view_accounting')) {
      return Scaffold(appBar: AppBar(title: const Text('Payment Terms')), body: const Center(child: Text('Access denied')));
    }
    final data = ref.watch(paymentTermsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Payment Terms')),
      body: data.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(paymentTermsProvider)),
        data: (items) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(paymentTermsProvider),
          child: items.isEmpty
              ? ListView(children: const [Padding(padding: EdgeInsets.all(32), child: Center(child: Text('No payment terms.', style: TextStyle(color: Colors.grey))))])
              : ListView.separated(
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (_, i) {
                    final t = items[i];
                    final sub = <String>['${t.dueDays} days'];
                    if (t.discountPercent != null && t.discountDays != null) {
                      sub.add('${t.discountPercent}% if paid in ${t.discountDays} days');
                    }
                    return ListTile(
                      title: Text(t.name),
                      subtitle: Text(sub.join(' \u00b7 ')),
                      trailing: ERPStatusBadge(status: t.isActive ? 'active' : 'inactive'),
                    );
                  },
                ),
        ),
      ),
    );
  }
}

/// List of accounting audit log events.
class AuditLogScreen extends ConsumerWidget {
  const AuditLogScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.hasPermission('view_accounting')) {
      return Scaffold(appBar: AppBar(title: const Text('Audit Log')), body: const Center(child: Text('Access denied')));
    }
    final data = ref.watch(auditLogProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Audit Log')),
      body: data.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(auditLogProvider)),
        data: (items) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(auditLogProvider),
          child: items.isEmpty
              ? ListView(children: const [Padding(padding: EdgeInsets.all(32), child: Center(child: Text('No audit events.', style: TextStyle(color: Colors.grey))))])
              : ListView.separated(
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (_, i) {
                    final a = items[i];
                    return ListTile(
                      leading: const Icon(Icons.history, size: 20),
                      title: Text('${a.action} \u00b7 ${a.entityType}'),
                      subtitle: Text([a.createdAt, if (a.userName != null) a.userName!].join(' \u00b7 ')),
                    );
                  },
                ),
        ),
      ),
    );
  }
}
