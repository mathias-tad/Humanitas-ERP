import 'dart:async';

import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/printing/print_format.dart' show money;
import '../../../core/providers/auth_provider.dart';
import '../models/purchasing_round4_models.dart';
import '../providers/purchasing_providers.dart';

Color _returnStateColor(String state) => switch (state) {
      'approved' => AppColors.info,
      'received' => AppColors.warning,
      'inspected' => AppColors.teal,
      'done' => AppColors.success,
      'cancel' => AppColors.error,
      _ => AppColors.textSecondaryLight,
    };

class PurchaseReturnsScreen extends ConsumerStatefulWidget {
  const PurchaseReturnsScreen({super.key});

  @override
  ConsumerState<PurchaseReturnsScreen> createState() => _PurchaseReturnsScreenState();
}

class _PurchaseReturnsScreenState extends ConsumerState<PurchaseReturnsScreen> {
  final _searchCtrl = TextEditingController();
  Timer? _debounce;
  String _state = '';

  @override
  void dispose() {
    _debounce?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      ref.read(purchaseReturnsV2PagerProvider.notifier).search(value.trim());
    });
  }

  void _onStateChanged(String s) {
    if (s == _state) return;
    setState(() => _state = s);
    ref.read(purchaseReturnsV2PagerProvider.notifier).filterState(s);
  }

  Future<void> _open(String id) async {
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => PurchaseReturnDetailScreen(id: id)),
    );
    if (mounted) ref.invalidate(purchaseReturnsV2PagerProvider);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('purchasing') || !auth.hasPermission('view_purchase_returns')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Purchase Returns')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final page = ref.watch(purchaseReturnsV2PagerProvider);
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Purchase Returns')),
      floatingActionButton: auth.hasPermission('create_purchase_returns')
          ? FloatingActionButton(
              tooltip: 'New return',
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
              for (final entry in const [
                ('', 'All'),
                ('draft', 'Draft'),
                ('approved', 'Approved'),
                ('received', 'Sent to vendor'),
                ('inspected', 'Inspected'),
                ('done', 'Done'),
                ('cancel', 'Cancelled'),
              ])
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
                hintText: 'Search returns…',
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
                if (p.data.isEmpty) return const Center(child: Text('No returns'));
                return NotificationListener<ScrollNotification>(
                  onNotification: (n) {
                    if (n is ScrollEndNotification && n.metrics.extentAfter < 300) {
                      ref.read(purchaseReturnsV2PagerProvider.notifier).loadMore();
                    }
                    return false;
                  },
                  child: RefreshIndicator(
                    onRefresh: () async => ref.read(purchaseReturnsV2PagerProvider.notifier).refresh(),
                    child: ListView.separated(
                      padding: const EdgeInsets.all(12),
                      itemCount: p.data.length + (p.hasMore ? 1 : 0),
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (_, i) {
                        if (i >= p.data.length) {
                          return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()));
                        }
                        final r = p.data[i];
                        return Card(
                          child: ListTile(
                            onTap: () => _open(r.id),
                            title: Row(children: [
                              Expanded(child: Text(r.name ?? r.id, style: theme.textTheme.titleSmall)),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                decoration: BoxDecoration(
                                  color: _returnStateColor(r.state).withValues(alpha: 0.15),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: Text(r.stateLabel, style: theme.textTheme.labelSmall?.copyWith(color: _returnStateColor(r.state))),
                              ),
                            ]),
                            subtitle: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const SizedBox(height: 4),
                                if (r.vendorName != null) Text(r.vendorName!, style: theme.textTheme.bodySmall),
                                if (r.reasonName != null) Text('Reason: ${r.reasonName}', style: theme.textTheme.bodySmall),
                                Row(children: [
                                  Text(money(r.amountTotal), style: theme.textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w600)),
                                  const Spacer(),
                                  if (r.creditNoteName != null)
                                    Text('CN: ${r.creditNoteName}', style: theme.textTheme.bodySmall?.copyWith(color: AppColors.success)),
                                ]),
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

class PurchaseReturnDetailScreen extends ConsumerWidget {
  final String id;
  const PurchaseReturnDetailScreen({super.key, required this.id});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detail = ref.watch(purchaseReturnDetailProvider(id));
    final auth = ref.watch(authProvider);
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Purchase Return')),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Error: $e')),
        data: (d) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(purchaseReturnDetailProvider(id)),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Row(children: [
                Expanded(child: Text(d.name ?? d.id, style: theme.textTheme.headlineSmall)),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: _returnStateColor(d.state).withValues(alpha: 0.15),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: Text(d.stateLabel, style: theme.textTheme.labelMedium?.copyWith(color: _returnStateColor(d.state))),
                ),
              ]),
              const Divider(height: 24),
              _field('Vendor', d.vendorName),
              _field('Order', d.orderName),
              _field('Reason', d.reasonName),
              if (d.reasonNotes != null && d.reasonNotes!.isNotEmpty) _field('Reason Notes', d.reasonNotes),
              _field('Total', money(d.amountTotal)),
              if (d.creditNoteName != null) _field('Credit Note', d.creditNoteName),
              if (d.inspectionNotes != null && d.inspectionNotes!.isNotEmpty) ...[
                const Divider(height: 24),
                Text('Notes from the vendor', style: theme.textTheme.titleSmall),
                const SizedBox(height: 4),
                Text(d.inspectionNotes!),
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
                        Text(money(l.unitPrice), style: theme.textTheme.bodySmall),
                      ]),
                      if (l.receivedQty > 0 || l.restockQty > 0 || l.scrapQty > 0)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Row(children: [
                            Text('Sent back: ${l.receivedQty}', style: theme.textTheme.bodySmall?.copyWith(color: AppColors.info)),
                            const SizedBox(width: 8),
                            Text('Accepted: ${l.restockQty}', style: theme.textTheme.bodySmall?.copyWith(color: AppColors.success)),
                            const SizedBox(width: 8),
                            Text('Refused: ${l.scrapQty}', style: theme.textTheme.bodySmall?.copyWith(color: AppColors.error)),
                          ]),
                        ),
                    ]),
                  ),
                ),
              const SizedBox(height: 16),
              if (d.actions.isNotEmpty) ...[
                Wrap(spacing: 8, runSpacing: 8, children: [
                  if (d.actions.contains('approve') && auth.hasPermission('approve_purchase_returns'))
                    FilledButton(
                      onPressed: () => _act(context, ref, 'approve'),
                      child: const Text('Approve'),
                    ),
                  if (d.actions.contains('receive') && auth.hasPermission('approve_purchase_returns'))
                    FilledButton.tonal(
                      onPressed: () => _act(context, ref, 'receive'),
                      child: const Text('Send to vendor'),
                    ),
                  if (d.actions.contains('inspect') && auth.hasPermission('inspect_purchase_returns'))
                    FilledButton.tonal(
                      onPressed: () => _showInspectDialog(context, ref, d),
                      child: const Text('Vendor check'),
                    ),
                  if (d.actions.contains('complete') && auth.hasPermission('edit_purchase_returns'))
                    FilledButton(
                      onPressed: () => _act(context, ref, 'complete'),
                      child: const Text('Complete'),
                    ),
                  if (d.actions.contains('cancel') && auth.hasPermission('edit_purchase_returns'))
                    OutlinedButton(
                      onPressed: () => _act(context, ref, 'cancel'),
                      child: const Text('Cancel'),
                    ),
                  if (d.actions.contains('draft') && auth.hasPermission('edit_purchase_returns'))
                    OutlinedButton(
                      onPressed: () => _act(context, ref, 'draft'),
                      child: const Text('Set Draft'),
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

  Future<void> _act(BuildContext context, WidgetRef ref, String action, {Map<String, dynamic>? body}) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(purchasingRepositoryProvider).purchaseReturnAction(id, action, body: body);
      ref.invalidate(purchaseReturnDetailProvider(id));
      messenger.showSnackBar(SnackBar(content: Text('Return ${action}ed')));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  Future<void> _showInspectDialog(BuildContext context, WidgetRef ref, PurchaseReturnDetailV2 d) async {
    final lines = d.lines
        .map((l) => {
              'id': l.id,
              'received_qty': l.quantity,
              'restock_qty': l.quantity,
              'scrap_qty': 0.0,
            })
        .toList();

    final messenger = ScaffoldMessenger.of(context);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Vendor check'),
        content: const Text('Record that the vendor accepted everything sent back (all credited)?'),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Confirm')),
        ],
      ),
    );

    if (confirmed != true) return;

    try {
      await ref.read(purchasingRepositoryProvider).purchaseReturnAction(id, 'inspect', body: {'lines': lines});
      ref.invalidate(purchaseReturnDetailProvider(id));
      messenger.showSnackBar(const SnackBar(content: Text('Vendor check recorded')));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e')));
    }
  }
}
