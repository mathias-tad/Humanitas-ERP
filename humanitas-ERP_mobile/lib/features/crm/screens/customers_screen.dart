import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/crm_models.dart';
import '../providers/crm_providers.dart';
import '../widgets/call_sms_buttons.dart';
import '../widgets/contact_hierarchy_card.dart';
import '../widgets/crm_common.dart';
import '../widgets/duplicate_detection_card.dart';
import '../widgets/health_score_badge.dart';
import 'crm_screen.dart';
import 'deal_detail_screen.dart';

final _dateFmt = DateFormat('d MMM y');

class CustomersScreen extends ConsumerStatefulWidget {
  const CustomersScreen({super.key});

  @override
  ConsumerState<CustomersScreen> createState() => _CustomersScreenState();
}

class _CustomersScreenState extends ConsumerState<CustomersScreen> {
  CustomerQuery _query = const CustomerQuery();
  Timer? _debounce;
  bool _searching = false;
  final _searchCtl = TextEditingController();

  @override
  void dispose() {
    _debounce?.cancel();
    _searchCtl.dispose();
    super.dispose();
  }

  void _onSearch(String text) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      if (mounted) setState(() => _query = _query.copyWith(q: text));
    });
  }

  @override
  Widget build(BuildContext context) {
    final list = ref.watch(customerPagesProvider(_query));

    return Scaffold(
      appBar: AppBar(
        title: _searching
            ? TextField(
                controller: _searchCtl,
                autofocus: true,
                decoration: const InputDecoration(hintText: 'Search customers...', border: InputBorder.none),
                onChanged: _onSearch,
              )
            : const Text('Customers'),
        actions: [
          IconButton(
            tooltip: _searching ? 'Close search' : 'Search',
            icon: Icon(_searching ? Icons.close : Icons.search),
            onPressed: () {
              setState(() {
                if (_searching) {
                  _searchCtl.clear();
                  _query = _query.copyWith(q: '');
                }
                _searching = !_searching;
              });
            },
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.read(customerPagesProvider(_query).notifier).refresh(),
        child: list.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => ListView(children: [CrmErrorView(error: e, onRetry: () => ref.invalidate(customerPagesProvider(_query)))]),
          data: (page) {
            if (page.items.isEmpty) {
              return ListView(children: const [SizedBox(height: 80), Center(child: Text('No customers found.'))]);
            }
            return ListView.separated(
              padding: const EdgeInsets.only(bottom: 96),
              itemCount: page.items.length + 1,
              separatorBuilder: (_, _) => const Divider(height: 1),
              itemBuilder: (context, i) {
                if (i == page.items.length) {
                  return CrmListFooter(
                    hasMore: page.hasMore,
                    shown: page.items.length,
                    total: page.total,
                    noun: 'customer',
                    onLoadMore: () => ref.read(customerPagesProvider(_query).notifier).loadMore(),
                  );
                }
                final c = page.items[i];
                return _CustomerTile(customer: c);
              },
            );
          },
        ),
      ),
    );
  }
}

class _CustomerTile extends StatelessWidget {
  final CrmCustomer customer;

  const _CustomerTile({required this.customer});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final subtitle = <String>[
      if (customer.contactType != null) customer.contactType == 'company' ? 'Company' : 'Person',
      if (customer.email != null) customer.email!,
      if (customer.accountManagerName != null) 'AM: ${customer.accountManagerName}',
      if (customer.openDeals > 0) '${customer.openDeals} open deal${customer.openDeals == 1 ? '' : 's'}',
    ];
    return ListTile(
      leading: CircleAvatar(
        backgroundColor: theme.colorScheme.primaryContainer,
        child: Text(
          customer.name.isNotEmpty ? customer.name[0].toUpperCase() : '?',
          style: TextStyle(color: theme.colorScheme.onPrimaryContainer),
        ),
      ),
      title: Text(customer.name, overflow: TextOverflow.ellipsis),
      subtitle: Text(subtitle.join(' · '), overflow: TextOverflow.ellipsis),
      trailing: customer.pipelineValue > 0
          ? Text(crmMoney(customer.pipelineValue), style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 12))
          : null,
      onTap: () => Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => _CustomerDetailPage(customerId: customer.id, customerName: customer.name)),
      ),
    );
  }
}

class _CustomerDetailPage extends ConsumerWidget {
  final String customerId;
  final String customerName;

  const _CustomerDetailPage({required this.customerId, required this.customerName});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detail = ref.watch(customerDetailProvider(customerId));
    final auth = ref.watch(authProvider);

    return Scaffold(
      appBar: AppBar(title: Text(customerName)),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => CrmErrorView(error: e, onRetry: () => ref.invalidate(customerDetailProvider(customerId))),
        data: (c) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(customerDetailProvider(customerId)),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              // Header
              Row(children: [
                CircleAvatar(
                  radius: 28,
                  backgroundColor: Theme.of(context).colorScheme.primaryContainer,
                  child: Text(c.name.isNotEmpty ? c.name[0].toUpperCase() : '?',
                      style: TextStyle(fontSize: 24, color: Theme.of(context).colorScheme.onPrimaryContainer)),
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Flexible(child: Text(c.name, style: Theme.of(context).textTheme.titleLarge)),
                      const SizedBox(width: 8),
                      HealthScoreBadge(contactId: customerId),
                    ]),
                    if (c.contactType != null) Text(c.contactType == 'company' ? 'Company' : 'Person', style: Theme.of(context).textTheme.bodySmall),
                  ]),
                ),
                CallSmsButtons(phone: c.phone, mobile: c.mobile, contactId: customerId),
              ]),
              const Divider(height: 24),

              // Contact info
              if (c.email != null) CrmRow('Email', c.email!, selectable: true),
              if (c.phone != null) CrmRow('Phone', c.phone!, selectable: true),
              if (c.mobile != null) CrmRow('Mobile', c.mobile!, selectable: true),
              if (c.tin != null) CrmRow('TIN', c.tin!),
              if (c.vatNumber != null) CrmRow('VAT No.', c.vatNumber!),
              if (c.accountManagerName != null) CrmRow('Account Manager', c.accountManagerName!),
              if (c.categoryName != null) CrmRow('Category', c.categoryName!),
              if (c.industry != null) CrmRow('Industry', c.industry!),
              if (c.region != null) CrmRow('Region', c.region!),
              if (c.city != null || c.street != null || c.country != null)
                CrmRow('Address', [c.street, c.city, c.country].where((s) => s != null).join(', ')),
              if (c.notes != null && c.notes!.isNotEmpty) CrmRow('Notes', c.notes!),

              // Stats
              const CrmSectionTitle('CRM Stats'),
              _StatRow(label: 'Open deals', value: '${c.stats.openDeals}'),
              _StatRow(label: 'Won deals', value: '${c.stats.wonDeals}'),
              _StatRow(label: 'Pipeline value', value: crmMoney(c.stats.pipelineValue)),
              _StatRow(label: 'Won revenue', value: crmMoney(c.stats.wonRevenue)),
              _StatRow(label: 'Total activities', value: '${c.stats.totalActivities}'),
              if (c.stats.lastActivityAt != null) _StatRow(label: 'Last activity', value: _dateFmt.format(c.stats.lastActivityAt!)),

              // Deals
              if (c.deals.isNotEmpty) ...[
                const CrmSectionTitle('Deals'),
                for (final d in c.deals)
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: Text(d.name, overflow: TextOverflow.ellipsis),
                    subtitle: Text([d.code ?? '', d.stageName ?? '', d.pipelineName ?? ''].where((s) => s.isNotEmpty).join(' · ')),
                    trailing: Text(crmMoney(d.expectedRevenue, d.currency ?? 'ETB'), style: const TextStyle(fontSize: 12)),
                    onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => DealDetailScreen(dealId: d.id))),
                  ),
              ],

              // Duplicate detection
              DuplicateDetectionCard(contactId: customerId),

              // Company hierarchy
              if (c.contactType == 'company') ContactHierarchyCard(contactId: customerId),

              // Related companies
              if (c.related.isNotEmpty) ...[
                const CrmSectionTitle('Related Companies'),
                for (final r in c.related)
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    leading: const Icon(Icons.business, size: 20),
                    title: Text(r.relatedName),
                    subtitle: Text(r.relationship ?? ''),
                    trailing: auth.hasPermission(CrmPerm.mergeCustomers)
                        ? IconButton(
                            tooltip: 'Remove relationship',
                            icon: const Icon(Icons.link_off, size: 20),
                            onPressed: () => _removeRelated(context, ref, r.id),
                          )
                        : null,
                  ),
              ],

              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _removeRelated(BuildContext context, WidgetRef ref, String relatedId) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(crmRepositoryProvider).removeRelatedCompany(relatedId);
      ref.invalidate(customerDetailProvider(customerId));
      messenger.showSnackBar(const SnackBar(content: Text('Relationship removed')));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }
}

class _StatRow extends StatelessWidget {
  final String label;
  final String value;

  const _StatRow({required this.label, required this.value});

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(children: [
          Expanded(child: Text(label, style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))),
          Text(value, style: const TextStyle(fontWeight: FontWeight.w600)),
        ]),
      );
}
