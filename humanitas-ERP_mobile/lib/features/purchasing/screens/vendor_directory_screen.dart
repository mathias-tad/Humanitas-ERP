import 'dart:async';

import 'package:flutter/material.dart';
import '../../../core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/purchasing_providers.dart';

final _dateFmt = DateFormat('d MMM y');

class VendorDirectoryScreen extends ConsumerStatefulWidget {
  const VendorDirectoryScreen({super.key});

  @override
  ConsumerState<VendorDirectoryScreen> createState() => _VendorDirectoryScreenState();
}

class _VendorDirectoryScreenState extends ConsumerState<VendorDirectoryScreen> {
  final _searchCtrl = TextEditingController();
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      ref.read(vendorDirectoryPagerProvider.notifier).search(value.trim());
    });
  }

  Future<void> _open(String id) async {
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => VendorScorecardDetailScreen(id: id)),
    );
    if (mounted) ref.invalidate(vendorDirectoryPagerProvider);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('purchasing') || !auth.hasPermission('view_vendor_scorecards')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Vendor Directory')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final page = ref.watch(vendorDirectoryPagerProvider);
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Vendor Directory')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
            child: TextField(
              controller: _searchCtrl,
              onChanged: _onSearchChanged,
              decoration: InputDecoration(
                hintText: 'Search vendors…',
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
                if (p.data.isEmpty) return const Center(child: Text('No vendors found'));
                return NotificationListener<ScrollNotification>(
                  onNotification: (n) {
                    if (n is ScrollEndNotification && n.metrics.extentAfter < 300) {
                      ref.read(vendorDirectoryPagerProvider.notifier).loadMore();
                    }
                    return false;
                  },
                  child: RefreshIndicator(
                    onRefresh: () async => ref.read(vendorDirectoryPagerProvider.notifier).refresh(),
                    child: ListView.separated(
                      padding: const EdgeInsets.all(12),
                      itemCount: p.data.length + (p.hasMore ? 1 : 0),
                      separatorBuilder: (_, __) => const SizedBox(height: 8),
                      itemBuilder: (_, i) {
                        if (i >= p.data.length) {
                          return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()));
                        }
                        final v = p.data[i];
                        return Card(
                          child: ListTile(
                            onTap: () => _open(v.id),
                            leading: CircleAvatar(
                              backgroundColor: theme.colorScheme.primaryContainer,
                              child: Text(
                                (v.vendorName ?? '?')[0].toUpperCase(),
                                style: TextStyle(color: theme.colorScheme.onPrimaryContainer),
                              ),
                            ),
                            title: Text(v.vendorName ?? v.id, style: theme.textTheme.titleSmall),
                            subtitle: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                if (v.tin != null) Text('TIN: ${v.tin}', style: theme.textTheme.bodySmall),
                                Row(children: [
                                  Text('Orders: ${v.totalOrders}', style: theme.textTheme.bodySmall),
                                  const SizedBox(width: 12),
                                  Text('Returns: ${v.totalReturns}', style: theme.textTheme.bodySmall),
                                ]),
                                if (v.lastOrderDate != null)
                                  Text('Last order: ${_dateFmt.format(v.lastOrderDate!)}', style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
                              ],
                            ),
                            trailing: _ScoreBadge(score: v.overallScore),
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

class _ScoreBadge extends StatelessWidget {
  final double score;
  const _ScoreBadge({required this.score});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = score >= 80
        ? AppColors.success
        : score >= 60
            ? AppColors.warning
            : AppColors.error;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        score > 0 ? score.toStringAsFixed(0) : '—',
        style: theme.textTheme.titleMedium?.copyWith(color: color, fontWeight: FontWeight.bold),
      ),
    );
  }
}

class VendorScorecardDetailScreen extends ConsumerWidget {
  final String id;
  const VendorScorecardDetailScreen({super.key, required this.id});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detail = ref.watch(vendorScorecardDetailProvider(id));
    final auth = ref.watch(authProvider);
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Vendor Scorecard')),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('Error: $e')),
        data: (d) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(vendorScorecardDetailProvider(id)),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Text(d.vendorName ?? d.id, style: theme.textTheme.headlineSmall),
              if (d.tin != null) Text('TIN: ${d.tin}', style: theme.textTheme.bodyMedium),
              const SizedBox(height: 16),
              _ScoreBadge(score: d.overallScore),
              const SizedBox(height: 16),
              Text('Score Breakdown', style: theme.textTheme.titleSmall),
              const SizedBox(height: 8),
              _ScoreBar(label: 'On-time Delivery', score: d.onTimeScore),
              _ScoreBar(label: 'Price Competitiveness', score: d.priceScore),
              _ScoreBar(label: 'Quality', score: d.qualityScore),
              _ScoreBar(label: 'Responsiveness', score: d.responsivenessScore),
              const Divider(height: 24),
              Row(children: [
                Text('Orders: ${d.totalOrders}', style: theme.textTheme.bodyMedium),
                const SizedBox(width: 24),
                Text('Returns: ${d.totalReturns}', style: theme.textTheme.bodyMedium),
              ]),
              if (auth.hasPermission('calculate_vendor_scorecards')) ...[
                const SizedBox(height: 16),
                FilledButton.tonal(
                  onPressed: () => _calculate(context, ref),
                  child: const Text('Recalculate Scorecard'),
                ),
              ],
              if (d.orderHistory.isNotEmpty) ...[
                const Divider(height: 24),
                Text('Recent Orders', style: theme.textTheme.titleSmall),
                const SizedBox(height: 8),
                for (final o in d.orderHistory.take(10))
                  ListTile(
                    dense: true,
                    title: Text(o['name']?.toString() ?? ''),
                    subtitle: Text(o['order_date']?.toString().substring(0, 10) ?? ''),
                    trailing: Text(o['amount_total']?.toString() ?? ''),
                  ),
              ],
              if (d.returnHistory.isNotEmpty) ...[
                const Divider(height: 24),
                Text('Recent Returns', style: theme.textTheme.titleSmall),
                const SizedBox(height: 8),
                for (final r in d.returnHistory.take(10))
                  ListTile(
                    dense: true,
                    title: Text(r['name']?.toString() ?? ''),
                    subtitle: Text(r['created_at']?.toString().substring(0, 10) ?? ''),
                    trailing: Text(r['amount_total']?.toString() ?? ''),
                  ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _calculate(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    final now = DateTime.now();
    final q = (now.month - 1) ~/ 3 + 1;
    final period = '${now.year}-Q$q';
    try {
      await ref.read(purchasingRepositoryProvider).calculateScorecard(id, period);
      ref.invalidate(vendorScorecardDetailProvider(id));
      messenger.showSnackBar(const SnackBar(content: Text('Scorecard recalculated')));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e')));
    }
  }
}

class _ScoreBar extends StatelessWidget {
  final String label;
  final double score;
  const _ScoreBar({required this.label, required this.score});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = score >= 80
        ? AppColors.success
        : score >= 60
            ? AppColors.warning
            : AppColors.error;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Expanded(child: Text(label, style: theme.textTheme.bodySmall)),
            Text(score > 0 ? score.toStringAsFixed(0) : '—', style: theme.textTheme.bodySmall?.copyWith(fontWeight: FontWeight.bold)),
          ]),
          const SizedBox(height: 4),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: (score / 100).clamp(0, 1),
              color: color,
              backgroundColor: color.withValues(alpha: 0.15),
              minHeight: 8,
            ),
          ),
        ],
      ),
    );
  }
}
