import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../../sales/screens/sales_orders_screen.dart' show SalesOrderDetailScreen;
import '../models/crm_models.dart';
import '../providers/crm_providers.dart';
import '../widgets/crm_common.dart';
import 'crm_screen.dart' show CrmPerm;
import 'deal_form_screen.dart';
import 'lead_detail_screen.dart';

/// One deal: stage (move it along), revenue and chance, won / lost / reopen, follow-ups and activities.
class DealDetailScreen extends ConsumerWidget {
  final String dealId;

  const DealDetailScreen({super.key, required this.dealId});

  Future<void> _run(BuildContext context, WidgetRef ref, Future<void> Function() action, String done) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await action();
      invalidateCrm(ref);
      messenger.showSnackBar(SnackBar(content: Text(done)));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    final async = ref.watch(dealDetailProvider(dealId));
    final d = async.asData?.value;
    final canEdit = d != null && d.isActive && auth.hasPermission(CrmPerm.editDeals);
    final hasSales = auth.isModuleSubscribed('sales') && auth.hasPermission('view_sales_orders');
    final tabs = <Tab>[
      const Tab(text: 'Details'),
      const Tab(text: 'Follow-ups'),
      if (hasSales) const Tab(text: 'Quotations'),
      if (hasSales && d != null && d.contactId != null) const Tab(text: 'Purchases'),
    ];
    return DefaultTabController(
      length: tabs.length,
      child: Scaffold(
        appBar: AppBar(
          title: Text(d?.code ?? 'Deal'),
          actions: [
            if (d != null && canEdit && d.isOpen)
              IconButton(
                tooltip: 'Edit',
                icon: const Icon(Icons.edit_outlined),
                onPressed: () async {
                  final saved = await Navigator.of(context).push<Deal>(MaterialPageRoute(builder: (_) => DealFormScreen(deal: d)));
                  if (saved != null) invalidateCrm(ref);
                },
              ),
          ],
          bottom: TabBar(tabs: tabs),
        ),
        floatingActionButton: canEdit
            ? FloatingActionButton.extended(
                heroTag: 'deal-follow-up',
                onPressed: () => showModalBottomSheet<void>(
                  context: context,
                  isScrollControlled: true,
                  builder: (_) => FollowUpSheet(target: 'opportunity', id: d.id, title: d.name),
                ),
                icon: const Icon(Icons.add_comment_outlined),
                label: const Text('Log follow-up'),
              )
            : null,
        body: async.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => CrmErrorView(error: e, onRetry: () => ref.invalidate(dealDetailProvider(dealId))),
          data: (d) => TabBarView(children: [
            _Details(deal: d, canEdit: canEdit, run: (action, done) => _run(context, ref, action, done)),
            FollowUpsView(target: 'opportunity', id: d.id, canEdit: canEdit && auth.hasPermission(CrmPerm.editActivities)),
            if (hasSales) _QuotationsTab(dealId: d.id, canEdit: canEdit),
            if (hasSales && d.contactId != null) _PurchasesTab(customerId: d.contactId!),
          ]),
        ),
      ),
    );
  }
}

class _Details extends ConsumerWidget {
  final Deal deal;
  final bool canEdit;
  final Future<void> Function(Future<void> Function() action, String done) run;

  const _Details({required this.deal, required this.canEdit, required this.run});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final d = deal;
    final repo = ref.read(crmRepositoryProvider);
    final health = dealHealth(d);
    final pipeline = (ref.watch(pipelinesProvider).asData?.value ?? const <Pipeline>[]).where((p) => p.id == d.pipelineId).firstOrNull;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
      children: [
        if (!d.isActive) Text('This deal is archived: hidden from lists.', style: TextStyle(color: AppColors.warning)),
        Text(d.name, style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 6),
        Wrap(spacing: 6, runSpacing: 6, children: [
          CrmTag(dealHealthLabel[health] ?? '', color: dealHealthColor(context, health)),
          if (d.stageName != null) CrmTag(d.stageName!, color: Theme.of(context).colorScheme.primary),
          if (d.isStuck && d.isOpen) CrmTag('${d.daysInStage} days in this stage', color: AppColors.warning),
        ]),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Row(children: [
              Expanded(child: _Figure('Expected', crmMoney(d.expectedRevenue, d.currency))),
              Expanded(child: _Figure('Chance', '${d.effectiveProbability.toStringAsFixed(0)}%')),
              Expanded(child: _Figure('Weighted', crmMoney(d.weightedRevenue, d.currency))),
            ]),
          ),
        ),
        if (canEdit && d.isOpen && pipeline != null) ...[
          const CrmSectionTitle('Move to stage'),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final s in pipeline.movableStages.where((s) => !s.isWon))
              ChoiceChip(
                label: Text(s.name),
                selected: s.id == d.stageId,
                onSelected: s.id == d.stageId ? null : (_) => run(() => repo.moveStage(d.id, s.id), 'Moved to ${s.name}'),
              ),
          ]),
        ],
        if (canEdit) ...[
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (d.isOpen)
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: AppColors.success),
                onPressed: () => run(() => repo.markWon(d.id), 'Deal won'),
                icon: const Icon(Icons.emoji_events_outlined),
                label: const Text('Won'),
              ),
            if (d.isOpen)
              OutlinedButton(
                style: OutlinedButton.styleFrom(foregroundColor: Theme.of(context).colorScheme.error),
                onPressed: () => showModalBottomSheet<void>(
                  context: context,
                  isScrollControlled: true,
                  builder: (_) => LoseSheet(
                    title: 'Lost: ${d.name}',
                    onLose: (reason, note) async {
                      await repo.loseDeal(d.id, reasonId: reason, note: note);
                      invalidateCrm(ref);
                    },
                  ),
                ),
                child: const Text('Lost'),
              ),
            if (!d.isOpen) OutlinedButton.icon(onPressed: () => run(() => repo.reopenDeal(d.id), 'Deal reopened'), icon: const Icon(Icons.undo), label: const Text('Reopen')),
          ]),
        ],
        if (d.status == 'lost') CrmRow('Lost because', [d.lostReasonName, d.lostNote].whereType<String>().join(' — ')),
        const CrmSectionTitle('Details'),
        CrmRow('Customer', d.customer.isEmpty ? '—' : d.customer),
        CrmRow('Pipeline', d.pipelineName ?? '—'),
        CrmRow('Close date', d.expectedCloseDate ?? '—'),
        CrmRow('Owner', d.ownerName ?? '—'),
        if (d.sourceName != null) CrmRow('Source', d.sourceName!),
        CrmRow('Last contact', lastContactText(d.lastContactAt, d.lastContactChannel)),
        if (d.nextActivityAt != null) CrmRow('Next step', crmWhen.format(d.nextActivityAt!)),
        if (d.leadId != null)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.flag_outlined),
            title: Text('From lead ${d.leadCode ?? ''}'),
            onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => LeadDetailScreen(leadId: d.leadId!))),
          ),
        _LinkedOrderSection(deal: d, canEdit: canEdit, run: run),
        if (d.notes != null) ...[const CrmSectionTitle('Notes'), Text(d.notes!)],
      ],
    );
  }
}

class _Figure extends StatelessWidget {
  final String label;
  final String value;

  const _Figure(this.label, this.value);

  @override
  Widget build(BuildContext context) => Column(children: [
        Text(label, style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
        const SizedBox(height: 4),
        Text(value, textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w700)),
      ]);
}

class _LinkedOrderSection extends ConsumerWidget {
  final Deal deal;
  final bool canEdit;
  final Future<void> Function(Future<void> Function() action, String done) run;

  const _LinkedOrderSection({required this.deal, required this.canEdit, required this.run});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    final hasSales = auth.isModuleSubscribed('sales');
    final linked = ref.watch(linkedOrderProvider(deal.id));
    final order = linked.asData?.value;
    // A cancelled quotation lets the deal get a new one.
    if (order != null && order.state != 'cancel') {
      return ListTile(
        contentPadding: EdgeInsets.zero,
        leading: const Icon(Icons.description_outlined),
        title: Text('Quotation ${order.orderCode}'),
        subtitle: Text('${order.state} · ${crmMoney(order.total, order.currency)}'),
        trailing: hasSales && auth.hasPermission('view_sales_orders') ? const Icon(Icons.chevron_right) : null,
        onTap: hasSales && auth.hasPermission('view_sales_orders')
            ? () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => SalesOrderDetailScreen(id: order.orderId)))
            : null,
      );
    }
    if (!hasSales || !canEdit || !deal.isOpen || !auth.hasPermission('create_sales_orders')) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: OutlinedButton.icon(
        icon: const Icon(Icons.description_outlined),
        label: const Text('Create quotation'),
        onPressed: () => run(
          () async {
            final repo = ref.read(crmRepositoryProvider);
            await repo.createQuotation(deal.id);
            ref.invalidate(linkedOrderProvider);
          },
          'Quotation created',
        ),
      ),
    );
  }
}

final _money = NumberFormat('#,##0.00', 'en_US');

class _QuotationsTab extends ConsumerWidget {
  final String dealId;
  final bool canEdit;

  const _QuotationsTab({required this.dealId, required this.canEdit});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(opportunityQuotationsProvider(dealId));
    return async.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => CrmErrorView(error: e, onRetry: () => ref.invalidate(opportunityQuotationsProvider(dealId))),
      data: (quotations) {
        if (quotations.isEmpty) {
          return Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.description_outlined, size: 48, color: Theme.of(context).colorScheme.onSurfaceVariant.withValues(alpha: 0.5)),
                const SizedBox(height: 12),
                Text('No quotations yet', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant)),
              ],
            ),
          );
        }
        return RefreshIndicator(
          onRefresh: () async => ref.refresh(opportunityQuotationsProvider(dealId)),
          child: ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: quotations.length,
            separatorBuilder: (_, __) => const Divider(height: 1),
            itemBuilder: (context, i) {
              final q = quotations[i];
              return ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.receipt_long_outlined),
                title: Text(q.orderCode),
                subtitle: Text('${q.state} · ${_money.format(q.total)} ${q.currency}'),
                trailing: _stateBadge(context, q.state),
              );
            },
          ),
        );
      },
    );
  }

  Widget _stateBadge(BuildContext context, String state) {
    final color = switch (state) {
      'sale' || 'done' => AppColors.success,
      'cancel' => Theme.of(context).colorScheme.error,
      _ => Theme.of(context).colorScheme.primary,
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(4)),
      child: Text(state, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: color)),
    );
  }
}

class _PurchasesTab extends ConsumerWidget {
  final String customerId;

  const _PurchasesTab({required this.customerId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(customerPurchaseHistoryProvider((customerId: customerId, page: 1)));
    return async.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => CrmErrorView(error: e, onRetry: () => ref.invalidate(customerPurchaseHistoryProvider)),
      data: (data) {
        if (data.orders.isEmpty && data.invoices.isEmpty) {
          return Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.shopping_bag_outlined, size: 48, color: Theme.of(context).colorScheme.onSurfaceVariant.withValues(alpha: 0.5)),
                const SizedBox(height: 12),
                Text('No purchase history', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant)),
              ],
            ),
          );
        }
        final t = data.totals;
        return ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Row(children: [
                  Expanded(child: _PurchaseFigure('Orders', '${t.orderCount}', _money.format(t.totalRevenue))),
                  if (t.lastOrderDate != null) Expanded(child: _PurchaseFigure('Last Order', '', t.lastOrderDate!)),
                ]),
              ),
            ),
            if (data.orders.isNotEmpty) ...[
              const SizedBox(height: 16),
              const CrmSectionTitle('Orders'),
              ...data.orders.map((o) => ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(o.orderCode),
                    subtitle: Text('${o.state} · ${_money.format(o.total)} ${o.currency}'),
                    leading: const Icon(Icons.receipt_outlined),
                  )),
            ],
            if (data.invoices.isNotEmpty) ...[
              const SizedBox(height: 16),
              const CrmSectionTitle('Invoices'),
              ...data.invoices.map((inv) => ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(inv.invoiceCode),
                    subtitle: Text('${inv.state} · ${_money.format(inv.total)} ${inv.currency}${inv.dueDate != null ? ' · ${inv.dueDate}' : ''}'),
                    leading: const Icon(Icons.request_page_outlined),
                  )),
            ],
          ],
        );
      },
    );
  }
}

class _PurchaseFigure extends StatelessWidget {
  final String label;
  final String value;
  final String subtitle;

  const _PurchaseFigure(this.label, this.value, this.subtitle);

  @override
  Widget build(BuildContext context) => Column(children: [
        Text(label, style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
        if (value.isNotEmpty) ...[const SizedBox(height: 2), Text(value, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 18))],
        const SizedBox(height: 2),
        Text(subtitle, textAlign: TextAlign.center, style: TextStyle(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
      ]);
}
