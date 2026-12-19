import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/pos_models.dart';
import '../providers/pos_providers.dart';

/// POS Sessions screen - view and manage register sessions.
class PosSessionsScreen extends ConsumerStatefulWidget {
  const PosSessionsScreen({super.key});

  @override
  ConsumerState<PosSessionsScreen> createState() => _PosSessionsScreenState();
}

class _PosSessionsScreenState extends ConsumerState<PosSessionsScreen> {
  String? _filterState;

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('pos') || !auth.hasPermission('view_pos_sessions')) {
      return Scaffold(
        appBar: AppBar(title: const Text('POS Sessions')),
        body: const Center(child: Text('Access denied')),
      );
    }

    final query = (state: _filterState, configId: null, fromDate: null, toDate: null);
    final pager = ref.watch(posSessionsProvider(query));

    return Scaffold(
      appBar: AppBar(
        title: const Text('POS Sessions'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.invalidate(posSessionsProvider),
            tooltip: 'Refresh',
          ),
        ],
      ),
      body: Column(
        children: [
          _buildFilterChips(),
          Expanded(
            child: pager.when(
              data: (page) => _buildSessionsList(page),
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (err, _) => Center(child: Text('Error: $err')),
            ),
          ),
        ],
      ),
      floatingActionButton: auth.hasPermission('create_pos_session')
          ? FloatingActionButton.extended(
              onPressed: _showOpenSessionDialog,
              icon: const Icon(Icons.login),
              label: const Text('Open Session'),
              tooltip: 'Open a new POS session',
            )
          : null,
    );
  }

  Widget _buildFilterChips() {
    return SizedBox(
      height: 56,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        children: [
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: const Text('All'),
              selected: _filterState == null,
              onSelected: (_) => setState(() => _filterState = null),
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: const Text('Opened'),
              selected: _filterState == 'opened',
              onSelected: (_) => setState(() => _filterState = 'opened'),
            ),
          ),
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: const Text('Closed'),
              selected: _filterState == 'closed',
              onSelected: (_) => setState(() => _filterState = 'closed'),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildSessionsList(PosSessionPage page) {
    if (page.items.isEmpty) {
      return const Center(child: Text('No sessions found'));
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16),
      itemCount: page.items.length,
      itemBuilder: (context, i) => _SessionCard(
        session: page.items[i],
        onTap: () => _showSessionDetail(page.items[i]),
      ),
    );
  }

  void _showOpenSessionDialog() {
    // TODO: Implement open session dialog with config picker and opening balance
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Open session dialog - to be implemented')),
    );
  }

  void _showSessionDetail(PosSession session) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (context) => _SessionDetailSheet(session: session),
    );
  }
}

// ── Session Card ─────────────────────────────────────────────────────────────

class _SessionCard extends StatelessWidget {
  final PosSession session;
  final VoidCallback onTap;

  const _SessionCard({required this.session, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final fmt = NumberFormat.currency(symbol: 'Birr ');
    final dateFmt = DateFormat('MMM dd, yyyy HH:mm');

    Color stateColor;
    IconData stateIcon;
    switch (session.state) {
      case 'opened':
        stateColor = Colors.green;
        stateIcon = Icons.check_circle;
        break;
      case 'closed':
        stateColor = Colors.grey;
        stateIcon = Icons.lock;
        break;
      case 'opening':
      case 'closing':
        stateColor = Colors.orange;
        stateIcon = Icons.sync;
        break;
      default:
        stateColor = Colors.grey;
        stateIcon = Icons.help;
    }

    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(stateIcon, color: stateColor, size: 20),
                  const SizedBox(width: 8),
                  Text(
                    session.stateLabel,
                    style: TextStyle(
                      color: stateColor,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  const Spacer(),
                  Text(
                    dateFmt.format(DateTime.parse(session.openedAt)),
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text(
                session.configName,
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 4),
              Text(
                'Cashier: ${session.userName}',
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Orders', style: Theme.of(context).textTheme.bodySmall),
                        Text(
                          '${session.orderCount}',
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ],
                    ),
                  ),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Revenue', style: Theme.of(context).textTheme.bodySmall),
                        Text(
                          fmt.format(double.tryParse(session.totalRevenue) ?? 0),
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ── Session Detail Sheet ─────────────────────────────────────────────────────

class _SessionDetailSheet extends ConsumerWidget {
  final PosSession session;

  const _SessionDetailSheet({required this.session});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final sessionAsync = ref.watch(posSessionProvider(session.id));

    return DraggableScrollableSheet(
      initialChildSize: 0.8,
      minChildSize: 0.5,
      maxChildSize: 0.95,
      expand: false,
      builder: (context, scrollController) {
        return Container(
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
          ),
          child: sessionAsync.when(
            data: (fullSession) => _buildDetailContent(context, fullSession, scrollController),
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (err, _) => Center(child: Text('Error: $err')),
          ),
        );
      },
    );
  }

  Widget _buildDetailContent(
      BuildContext context, PosSession session, ScrollController scrollController) {
    final fmt = NumberFormat.currency(symbol: 'Birr ');
    final dateFmt = DateFormat('MMM dd, yyyy HH:mm');

    return Column(
      children: [
        Container(
          margin: const EdgeInsets.symmetric(vertical: 12),
          width: 40,
          height: 4,
          decoration: BoxDecoration(
            color: Colors.grey[300],
            borderRadius: BorderRadius.circular(2),
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(16),
          child: Text('Session Detail', style: Theme.of(context).textTheme.titleLarge),
        ),
        const Divider(height: 1),
        Expanded(
          child: ListView(
            controller: scrollController,
            padding: const EdgeInsets.all(16),
            children: [
              _InfoRow('Config', session.configName),
              _InfoRow('Cashier', session.userName),
              _InfoRow('Status', session.stateLabel),
              _InfoRow('Opened At', dateFmt.format(DateTime.parse(session.openedAt))),
              if (session.closedAt != null)
                _InfoRow('Closed At', dateFmt.format(DateTime.parse(session.closedAt!))),
              const SizedBox(height: 16),
              const Divider(),
              const SizedBox(height: 16),
              _InfoRow('Opening Balance',
                  fmt.format(double.tryParse(session.openingBalance) ?? 0)),
              if (session.closingBalance != null)
                _InfoRow('Closing Balance',
                    fmt.format(double.tryParse(session.closingBalance!) ?? 0)),
              if (session.expectedBalance != null)
                _InfoRow('Expected Balance',
                    fmt.format(double.tryParse(session.expectedBalance!) ?? 0)),
              if (session.difference != null)
                _InfoRow('Difference',
                    fmt.format(double.tryParse(session.difference!) ?? 0)),
              const SizedBox(height: 16),
              const Divider(),
              const SizedBox(height: 16),
              _InfoRow('Orders', '${session.orderCount}'),
              _InfoRow('Total Revenue',
                  fmt.format(double.tryParse(session.totalRevenue) ?? 0)),
              if (session.cashMoves != null && session.cashMoves!.isNotEmpty) ...[
                const SizedBox(height: 16),
                const Divider(),
                const SizedBox(height: 16),
                Text('Cash Moves',
                    style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 8),
                ...session.cashMoves!.map((move) => ListTile(
                      leading: Icon(
                        move.type == 'in' ? Icons.arrow_downward : Icons.arrow_upward,
                        color: move.type == 'in' ? Colors.green : Colors.red,
                      ),
                      title: Text(move.typeLabel),
                      subtitle: Text(move.reason ?? ''),
                      trailing: Text(
                        fmt.format(double.tryParse(move.amount) ?? 0),
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          color: move.type == 'in' ? Colors.green : Colors.red,
                        ),
                      ),
                    )),
              ],
            ],
          ),
        ),
      ],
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
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 140,
            child: Text(
              '$label:',
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: Colors.grey[600],
                  ),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w500,
                  ),
            ),
          ),
        ],
      ),
    );
  }
}
