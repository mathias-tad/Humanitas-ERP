import 'dart:async';

import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/printing/print_format.dart' show money;
import '../../../core/providers/auth_provider.dart';
import '../providers/purchasing_providers.dart';

final _dateFmt = DateFormat('d MMM y');

Color _agreementStateColor(String state) => switch (state) {
      'confirmed' => AppColors.success,
      'closed' => AppColors.primaryDark,
      'cancel' => AppColors.error,
      _ => AppColors.textSecondaryLight,
    };

class PurchaseAgreementsScreen extends ConsumerStatefulWidget {
  const PurchaseAgreementsScreen({super.key});

  @override
  ConsumerState<PurchaseAgreementsScreen> createState() => _PurchaseAgreementsScreenState();
}

class _PurchaseAgreementsScreenState extends ConsumerState<PurchaseAgreementsScreen> {
  final _searchCtrl = TextEditingController();
  Timer? _debounce;
  String _state = '';
  String _type = '';

  @override
  void dispose() {
    _debounce?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      ref.read(agreementsPagerProvider.notifier).search(value.trim());
    });
  }

  void _onStateChanged(String s) {
    if (s == _state) return;
    setState(() => _state = s);
    ref.read(agreementsPagerProvider.notifier).filterState(s);
  }

  void _onTypeChanged(String t) {
    if (t == _type) return;
    setState(() => _type = t);
    ref.read(agreementsPagerProvider.notifier).filterType(t);
  }

  Future<void> _open(String id) async {
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => PurchaseAgreementDetailScreen(id: id)),
    );
    if (mounted) ref.invalidate(agreementsPagerProvider);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('purchasing') || !auth.hasPermission('view_purchase_agreements')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Purchase Agreements')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final page = ref.watch(agreementsPagerProvider);
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Purchase Agreements')),
      floatingActionButton: auth.hasPermission('create_purchase_agreements')
          ? FloatingActionButton(
              tooltip: 'New agreement',
              child: const Icon(Icons.add),
              onPressed: () {},
            )
          : null,
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: Row(children: [
              for (final entry in const [('', 'All'), ('blanket', 'Blanket'), ('tender', 'Tender')])
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ChoiceChip(
                    label: Text(entry.$2),
                    selected: _type == entry.$1,
                    onSelected: (_) => _onTypeChanged(entry.$1),
                  ),
                ),
              const SizedBox(width: 8),
              for (final entry in const [('', 'All'), ('draft', 'Draft'), ('confirmed', 'Confirmed'), ('done', 'Done'), ('cancel', 'Cancelled')])
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ChoiceChip(
                    label: Text(entry.$2),
                    selected: _state == entry.$1,
                    onSelected: (_) => _onStateChanged(entry.$1),
                  ),
                ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            child: TextField(
              controller: _searchCtrl,
              onChanged: _onSearchChanged,
              decoration: InputDecoration(
                hintText: 'Search agreements…',
                prefixIcon: const Icon(Icons.search),
                isDense: true,
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(8)),
              ),
            ),
          ),
          Expanded(
            child: page.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => Center(child: Text('Error: $e')),
              data: (p) {
                if (p.data.isEmpty) return const Center(child: Text('No agreements'));
                return NotificationListener<ScrollNotification>(
                  onNotification: (n) {
                    if (n is ScrollEndNotification && n.metrics.extentAfter < 300) {
                      ref.read(agreementsPagerProvider.notifier).loadMore();
                    }
                    return false;
                  },
                  child: RefreshIndicator(
                    onRefresh: () async => ref.read(agreementsPagerProvider.notifier).refresh(),
                    child: ListView.separated(
                      padding: const EdgeInsets.all(12),
                      itemCount: p.data.length + (p.hasMore ? 1 : 0),
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (_, i) {
                        if (i >= p.data.length) {
                          return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()));
                        }
                        final a = p.data[i];
                        return Card(
                          child: ListTile(
                            onTap: () => _open(a.id),
                            title: Row(children: [
                              Expanded(child: Text(a.name ?? a.id, style: theme.textTheme.titleSmall)),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                decoration: BoxDecoration(
                                  color: _agreementStateColor(a.state).withValues(alpha: 0.15),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: Text(a.stateLabel, style: theme.textTheme.labelSmall?.copyWith(color: _agreementStateColor(a.state))),
                              ),
                            ]),
                            subtitle: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const SizedBox(height: 4),
                                Row(children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                                    decoration: BoxDecoration(
                                      color: theme.colorScheme.primaryContainer,
                                      borderRadius: BorderRadius.circular(4),
                                    ),
                                    child: Text(a.typeLabel, style: theme.textTheme.labelSmall),
                                  ),
                                  const SizedBox(width: 8),
                                  if (a.vendorName != null) Expanded(child: Text(a.vendorName!, overflow: TextOverflow.ellipsis)),
                                ]),
                                const SizedBox(height: 2),
                                Text(
                                  'Limit: ${money(a.amountLimit)}  •  Ordered: ${money(a.amountOrdered)}',
                                  style: theme.textTheme.bodySmall,
                                ),
                                if (a.startDate != null || a.endDate != null)
                                  Text(
                                    '${a.startDate != null ? _dateFmt.format(a.startDate!) : '—'} → ${a.endDate != null ? _dateFmt.format(a.endDate!) : '—'}',
                                    style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                                  ),
                              ],
                            ),
                          ),
                        );
                      },
                    ),
                  ),
                );
              },
            ),
          ),
          page.maybeWhen(
            data: (p) => Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text('Showing ${p.data.length} of ${p.total}', style: theme.textTheme.bodySmall),
            ),
            orElse: () => const SizedBox.shrink(),
          ),
        ],
      ),
    );
  }
}

class PurchaseAgreementDetailScreen extends ConsumerWidget {
  final String id;
  const PurchaseAgreementDetailScreen({super.key, required this.id});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detail = ref.watch(agreementDetailProvider(id));
    final auth = ref.watch(authProvider);
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Agreement')),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Error: $e')),
        data: (d) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(agreementDetailProvider(id)),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Row(children: [
                Expanded(child: Text(d.name ?? d.id, style: theme.textTheme.headlineSmall)),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: _agreementStateColor(d.state).withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(d.stateLabel, style: theme.textTheme.labelMedium?.copyWith(color: _agreementStateColor(d.state))),
                ),
              ]),
              const SizedBox(height: 4),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                decoration: BoxDecoration(color: theme.colorScheme.primaryContainer, borderRadius: BorderRadius.circular(4)),
                child: Text(d.typeLabel, style: theme.textTheme.labelSmall),
              ),
              const Divider(height: 24),
              _field('Vendor', d.vendorName),
              _field('Buyer', d.buyerName),
              _field('Start Date', d.startDate != null ? _dateFmt.format(d.startDate!) : null),
              _field('End Date', d.endDate != null ? _dateFmt.format(d.endDate!) : null),
              _field('Amount Limit', money(d.amountLimit)),
              _field('Amount Ordered', money(d.amountOrdered)),
              if (d.notes != null && d.notes!.isNotEmpty) ...[
                const Divider(height: 24),
                Text('Notes', style: theme.textTheme.titleSmall),
                const SizedBox(height: 4),
                Text(d.notes!),
              ],
              const Divider(height: 24),
              Text('Lines (${d.lines.length})', style: theme.textTheme.titleSmall),
              const SizedBox(height: 8),
              for (final l in d.lines)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(l.productName ?? l.name ?? '—', style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                      const SizedBox(height: 4),
                      Row(children: [
                        Text('Qty: ${l.quantity}', style: theme.textTheme.bodySmall),
                        const SizedBox(width: 12),
                        Text('Ordered: ${l.orderedQty}', style: theme.textTheme.bodySmall),
                        const Spacer(),
                        Text(money(l.unitPrice), style: theme.textTheme.bodySmall),
                      ]),
                    ]),
                  ),
                ),
              const SizedBox(height: 16),
              if (d.actions.isNotEmpty) ...[
                Wrap(spacing: 8, runSpacing: 8, children: [
                  if (d.actions.contains('confirm') && auth.hasPermission('confirm_purchase_agreements'))
                    FilledButton(
                      onPressed: () => _act(context, ref, 'confirm'),
                      child: const Text('Confirm'),
                    ),
                  if (d.actions.contains('close') && auth.hasPermission('edit_purchase_agreements'))
                    OutlinedButton(
                      onPressed: () => _act(context, ref, 'close'),
                      child: const Text('Close'),
                    ),
                  if (d.actions.contains('cancel') && auth.hasPermission('cancel_purchase_agreements'))
                    OutlinedButton(
                      onPressed: () => _act(context, ref, 'cancel'),
                      child: const Text('Cancel'),
                    ),
                  if (d.actions.contains('draft') && auth.hasPermission('edit_purchase_agreements'))
                    OutlinedButton(
                      onPressed: () => _act(context, ref, 'draft'),
                      child: const Text('Set Draft'),
                    ),
                  if (d.actions.contains('new-order') && auth.hasPermission('confirm_purchase_agreements'))
                    FilledButton.tonal(
                      onPressed: () => _act(context, ref, 'new-order'),
                      child: const Text('Create Order'),
                    ),
                ]),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _field(String label, String? value) {
    if (value == null || value.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(children: [
        SizedBox(width: 120, child: Text(label, style: const TextStyle(fontWeight: FontWeight.w500))),
        Expanded(child: Text(value)),
      ]),
    );
  }

  Future<void> _act(BuildContext context, WidgetRef ref, String action) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(purchasingRepositoryProvider).agreementAction(id, action);
      ref.invalidate(agreementDetailProvider(id));
      messenger.showSnackBar(SnackBar(content: Text('Agreement ${action}ed')));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e')));
    }
  }
}
