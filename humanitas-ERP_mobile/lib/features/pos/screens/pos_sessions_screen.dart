import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/printing/print_format.dart';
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
              onPressed: () => _showOpenSessionDialog(context),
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
        onTap: () => _showSessionDetail(context, page.items[i]),
      ),
    );
  }

  void _showOpenSessionDialog(BuildContext context) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _OpenSessionSheet(
        onOpened: () {
          Navigator.pop(ctx);
          ref.invalidate(posSessionsProvider);
        },
      ),
    );
  }

  void _showSessionDetail(BuildContext context, PosSession session) {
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
    final colorScheme = Theme.of(context).colorScheme;

    Color stateColor;
    IconData stateIcon;
    switch (session.state) {
      case 'opened':
        stateColor = colorScheme.primary;
        stateIcon = Icons.check_circle;
        break;
      case 'closed':
        stateColor = colorScheme.outline;
        stateIcon = Icons.lock;
        break;
      case 'opening':
      case 'closing':
        stateColor = colorScheme.tertiary;
        stateIcon = Icons.sync;
        break;
      default:
        stateColor = colorScheme.outline;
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
              SizedBox(height: 4),
              Text(
                'Cashier: ${session.userName}',
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              SizedBox(height: 12),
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
          decoration: BoxDecoration(
            color: Theme.of(context).colorScheme.surface,
            borderRadius: const BorderRadius.vertical(top: Radius.circular(16)),
          ),
          child: sessionAsync.when(
            data: (fullSession) => _buildDetailContent(context, ref, fullSession, scrollController),
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (err, _) => Center(child: Text('Error: $err')),
          ),
        );
      },
    );
  }

  Widget _buildDetailContent(
      BuildContext context, WidgetRef ref, PosSession session, ScrollController scrollController) {
    final fmt = NumberFormat.currency(symbol: 'Birr ');
    final dateFmt = DateFormat('MMM dd, yyyy HH:mm');
    final colorScheme = Theme.of(context).colorScheme;

    return Column(
      children: [
        Container(
          margin: const EdgeInsets.symmetric(vertical: 12),
          width: 40,
          height: 4,
          decoration: BoxDecoration(
            color: colorScheme.outlineVariant,
            borderRadius: BorderRadius.circular(2),
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: Row(
            children: [
              Text('Session Detail', style: Theme.of(context).textTheme.titleLarge),
              const Spacer(),
              if (session.state == 'opened')
                ElevatedButton.icon(
                  icon: const Icon(Icons.logout),
                  label: const Text('Close'),
                  onPressed: () {
                    Navigator.pop(context);
                    showModalBottomSheet(
                      context: context,
                      isScrollControlled: true,
                      builder: (ctx) => _CloseSessionSheet(
                        session: session,
                        onClosed: () {
                          Navigator.pop(ctx);
                          ref.invalidate(posSessionsProvider);
                        },
                      ),
                    );
                  },
                ),
            ],
          ),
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
                SizedBox(height: 16),
                Text('Cash Moves',
                    style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 8),
                ...session.cashMoves!.map((move) => ListTile(
                      leading: Icon(
                        move.type == 'in' ? Icons.arrow_downward : Icons.arrow_upward,
                        color: move.type == 'in' ? colorScheme.primary : colorScheme.error,
                      ),
                      title: Text(move.typeLabel),
                      subtitle: Text(move.reason ?? ''),
                      trailing: Text(
                        fmt.format(double.tryParse(move.amount) ?? 0),
                        style: TextStyle(
                          fontWeight: FontWeight.bold,
                          color: move.type == 'in' ? colorScheme.primary : colorScheme.error,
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
                    color: Theme.of(context).colorScheme.onSurfaceVariant,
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

// ── Open Session Sheet ──────────────────────────────────────────────────────

class _OpenSessionSheet extends ConsumerStatefulWidget {
  final VoidCallback onOpened;
  const _OpenSessionSheet({required this.onOpened});

  @override
  ConsumerState<_OpenSessionSheet> createState() => _OpenSessionSheetState();
}

class _OpenSessionSheetState extends ConsumerState<_OpenSessionSheet> {
  String? _selectedConfigId;
  final _balanceCtrl = TextEditingController(text: '0');
  final _notesCtrl = TextEditingController();
  List<_DenomEntry> _denoms = [];
  bool _busy = false;

  @override
  void dispose() {
    _balanceCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  void _loadDenominations() {
    final denomsAsync = ref.read(posDenominationsProvider('ETB'));
    denomsAsync.whenData((denoms) {
      if (mounted) {
        setState(() {
          _denoms = denoms.map((d) => _DenomEntry(label: d.label, value: d.value)).toList();
        });
      }
    });
  }

  void _recalcBalance() {
    final total = _denoms.fold(0.0, (sum, d) => sum + d.value * d.count);
    _balanceCtrl.text = total.toStringAsFixed(2);
  }

  Future<void> _open() async {
    if (_selectedConfigId == null) return;
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final data = <String, dynamic>{
        'config_id': _selectedConfigId,
        'opening_balance': double.tryParse(_balanceCtrl.text) ?? 0,
        'opening_notes': _notesCtrl.text.trim().isEmpty ? null : _notesCtrl.text.trim(),
      };
      if (_denoms.any((d) => d.count > 0)) {
        data['opening_denominations'] = _denoms
            .where((d) => d.count > 0)
            .map((d) => {'label': d.label, 'value': d.value, 'count': d.count})
            .toList();
      }
      await ref.read(posRepositoryProvider).openSession(data);
      widget.onOpened();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final configsAsync = ref.watch(posConfigsProvider);

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Open Register', style: Theme.of(context).textTheme.headlineSmall),
            const SizedBox(height: 16),
            configsAsync.when(
              data: (configs) {
                final active = configs.where((c) => c.isActive).toList();
                return DropdownButtonFormField<String>(
                  initialValue: _selectedConfigId,
                  decoration: const InputDecoration(labelText: 'Terminal'),
                  items: active.map((c) => DropdownMenuItem(value: c.id, child: Text(c.name))).toList(),
                  onChanged: (v) {
                    setState(() => _selectedConfigId = v);
                    _loadDenominations();
                  },
                );
              },
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (err, _) => Text('Error: $err'),
            ),
            const SizedBox(height: 16),
            if (_denoms.isNotEmpty) ...[
              _DenomCounter(denoms: _denoms, onChanged: _recalcBalance),
              const SizedBox(height: 8),
            ],
            TextField(
              controller: _balanceCtrl,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Opening Balance'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _notesCtrl,
              maxLines: 2,
              decoration: const InputDecoration(labelText: 'Notes (optional)'),
            ),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: _selectedConfigId == null || _busy ? null : _open,
              child: _busy
                  ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Text('Open Session'),
            ),
          ],
        ),
      ),
    );
  }
}

// ── Close Session Sheet ─────────────────────────────────────────────────────

class _CloseSessionSheet extends ConsumerStatefulWidget {
  final PosSession session;
  final VoidCallback onClosed;
  const _CloseSessionSheet({required this.session, required this.onClosed});

  @override
  ConsumerState<_CloseSessionSheet> createState() => _CloseSessionSheetState();
}

class _CloseSessionSheetState extends ConsumerState<_CloseSessionSheet> {
  final _balanceCtrl = TextEditingController(text: '0');
  final _notesCtrl = TextEditingController();
  List<_DenomEntry> _denoms = [];
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _loadDenominations();
  }

  @override
  void dispose() {
    _balanceCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  void _loadDenominations() {
    final denomsAsync = ref.read(posDenominationsProvider('ETB'));
    denomsAsync.whenData((denoms) {
      if (mounted) {
        setState(() {
          _denoms = denoms.map((d) => _DenomEntry(label: d.label, value: d.value)).toList();
        });
      }
    });
  }

  void _recalcBalance() {
    final total = _denoms.fold(0.0, (sum, d) => sum + d.value * d.count);
    _balanceCtrl.text = total.toStringAsFixed(2);
  }

  Future<void> _close() async {
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final data = <String, dynamic>{
        'closing_balance': double.tryParse(_balanceCtrl.text) ?? 0,
        'closing_notes': _notesCtrl.text.trim().isEmpty ? null : _notesCtrl.text.trim(),
      };
      if (_denoms.any((d) => d.count > 0)) {
        data['closing_denominations'] = _denoms
            .where((d) => d.count > 0)
            .map((d) => {'label': d.label, 'value': d.value, 'count': d.count})
            .toList();
      }
      await ref.read(posRepositoryProvider).closeSession(widget.session.id, data);
      widget.onClosed();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e')));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final configAsync = ref.watch(posConfigProvider(widget.session.configId));
    final isBlind = configAsync.asData?.value.blindClose ?? false;
    final canSeeExpected = auth.hasPermission('view_pos_reports') && !isBlind;
    final expected = widget.session.expectedBalance;
    final fmt = NumberFormat.currency(symbol: 'Birr ');

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Close Register', style: Theme.of(context).textTheme.headlineSmall),
            SizedBox(height: 8),
            Text('${widget.session.configName} — ${widget.session.userName}',
                style: Theme.of(context).textTheme.bodyMedium),
            SizedBox(height: 16),
            if (canSeeExpected && expected != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Text(
                  'Expected: ${fmt.format(double.tryParse(expected) ?? 0)}',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
              ),
            if (_denoms.isNotEmpty) ...[
              _DenomCounter(denoms: _denoms, onChanged: _recalcBalance),
              const SizedBox(height: 8),
            ],
            TextField(
              controller: _balanceCtrl,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Closing Balance'),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _notesCtrl,
              maxLines: 2,
              decoration: const InputDecoration(labelText: 'Closing Notes (optional)'),
            ),
            const SizedBox(height: 16),
            ElevatedButton(
              onPressed: _busy ? null : _close,
              child: _busy
                  ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Text('Close Session'),
            ),
          ],
        ),
      ),
    );
  }
}

// ── Denomination Counter (shared widget) ────────────────────────────────────

class _DenomEntry {
  final String label;
  final double value;
  int count = 0;
  _DenomEntry({required this.label, required this.value});
  double get subtotal => value * count;
}

class _DenomCounter extends StatefulWidget {
  final List<_DenomEntry> denoms;
  final VoidCallback onChanged;
  const _DenomCounter({required this.denoms, required this.onChanged});

  @override
  State<_DenomCounter> createState() => _DenomCounterState();
}

class _DenomCounterState extends State<_DenomCounter> {
  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Cash count', style: Theme.of(context).textTheme.titleSmall),
        const SizedBox(height: 8),
        ConstrainedBox(
          constraints: const BoxConstraints(maxHeight: 250),
          child: ListView.builder(
            shrinkWrap: true,
            itemCount: widget.denoms.length,
            itemBuilder: (_, i) {
              final d = widget.denoms[i];
              return Padding(
                padding: const EdgeInsets.symmetric(vertical: 2),
                child: Row(children: [
                  SizedBox(width: 80, child: Text(d.label)),
                  Expanded(
                    child: TextField(
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(isDense: true, hintText: '0'),
                      onChanged: (v) {
                        d.count = int.tryParse(v) ?? 0;
                        widget.onChanged();
                        setState(() {});
                      },
                    ),
                  ),
                  SizedBox(
                    width: 90,
                    child: Text(money(d.subtotal), textAlign: TextAlign.right),
                  ),
                ]),
              );
            },
          ),
        ),
        Padding(
          padding: const EdgeInsets.only(top: 4),
          child: Text(
            'Total: ${money(widget.denoms.fold(0.0, (s, d) => s + d.subtotal))}',
            style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.bold),
          ),
        ),
      ],
    );
  }
}
