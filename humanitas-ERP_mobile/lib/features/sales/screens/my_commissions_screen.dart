import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/providers/auth_provider.dart';
import '../models/sales_commission_models.dart';
import '../providers/sales_providers.dart';

class MyCommissionsScreen extends ConsumerStatefulWidget {
  const MyCommissionsScreen({super.key});

  @override
  ConsumerState<MyCommissionsScreen> createState() => _MyCommissionsScreenState();
}

class _MyCommissionsScreenState extends ConsumerState<MyCommissionsScreen> {
  String _periodType = 'monthly';

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final allowed = auth.isModuleSubscribed('sales') && auth.hasPermission('view_commissions');
    if (!allowed) {
      return Scaffold(
        appBar: AppBar(title: const Text('My Commissions')),
        body: const Center(child: Text('Access denied')),
      );
    }

    final query = (periodKey: null, periodType: _periodType);
    final lbAsync = ref.watch(salesCommissionLeaderboardProvider(query));
    final currentUserId = auth.user?.id;

    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('My Commissions'),
          actions: [
            IconButton(
              icon: const Icon(Icons.refresh),
              tooltip: 'Refresh',
              onPressed: () => ref.invalidate(salesCommissionLeaderboardProvider(query)),
            ),
          ],
          bottom: const TabBar(
            tabs: [
              Tab(text: 'My Summary'),
              Tab(text: 'Leaderboard'),
            ],
          ),
        ),
        body: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 4),
              child: SegmentedButton<String>(
                segments: const [
                  ButtonSegment(value: 'monthly', label: Text('Monthly')),
                  ButtonSegment(value: 'quarterly', label: Text('Quarterly')),
                ],
                selected: {_periodType},
                onSelectionChanged: (s) => setState(() => _periodType = s.first),
              ),
            ),
            Expanded(
              child: lbAsync.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (e, _) => Center(child: Text(e.toString())),
                data: (data) => TabBarView(
                  children: [
                    _MySummaryTab(data: data, currentUserId: currentUserId),
                    _LeaderboardTab(data: data),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MySummaryTab extends StatelessWidget {
  final CommissionLeaderboardResponse data;
  final String? currentUserId;

  const _MySummaryTab({required this.data, required this.currentUserId});

  @override
  Widget build(BuildContext context) {
    final mine = data.entries.where((e) => e.userId == currentUserId).firstOrNull ?? data.entries.firstOrNull;
    if (mine == null) {
      return Center(child: Text('No commission summary for ${data.periodKey} yet.'));
    }
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Period ${data.periodKey}', style: Theme.of(context).textTheme.labelMedium),
                const SizedBox(height: 6),
                Text(mine.commissionEarned.toStringAsFixed(2), style: Theme.of(context).textTheme.headlineMedium),
                const SizedBox(height: 4),
                Text('Status: ${mine.payoutStatus == 'paid' ? 'Paid' : 'To pay'} · Rank #${mine.rank}'),
              ],
            ),
          ),
        ),
        const SizedBox(height: 8),
        Card(
          child: ListTile(
            title: const Text('Quota Attainment'),
            subtitle: Text('Revenue ${mine.revenue.toStringAsFixed(2)} / Quota ${mine.quotaAmount.toStringAsFixed(2)}'),
            trailing: Text('${mine.quotaAttainmentPercent.toStringAsFixed(1)}%', style: Theme.of(context).textTheme.titleMedium),
          ),
        ),
      ],
    );
  }
}

class _LeaderboardTab extends StatelessWidget {
  final CommissionLeaderboardResponse data;
  const _LeaderboardTab({required this.data});

  @override
  Widget build(BuildContext context) {
    if (data.entries.isEmpty) {
      return Center(child: Text('No leaderboard entries for ${data.periodKey}.'));
    }
    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: data.entries.length,
      separatorBuilder: (_, _) => const SizedBox(height: 8),
      itemBuilder: (_, i) {
        final e = data.entries[i];
        return Card(
          child: ListTile(
            leading: CircleAvatar(child: Text('#${e.rank}')),
            title: Text(e.userName),
            subtitle: Text('Rev ${e.revenue.toStringAsFixed(2)} · Quota ${e.quotaAttainmentPercent.toStringAsFixed(1)}%'),
            trailing: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [
                Text(e.commissionEarned.toStringAsFixed(2), style: const TextStyle(fontWeight: FontWeight.bold)),
                Text(e.payoutStatus == 'paid' ? 'Paid' : 'To pay', style: Theme.of(context).textTheme.bodySmall),
              ],
            ),
          ),
        );
      },
    );
  }
}
