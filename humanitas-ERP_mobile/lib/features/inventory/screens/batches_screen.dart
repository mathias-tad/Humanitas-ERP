import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../providers/batch_providers.dart';
import 'operations_screen.dart';

/// Batches (Home -> Quick Actions -> Batches, featureslist §2): open batches and waves; open one to
/// pick from its pick list (by location) and mark every transfer in it done at once. Batches are
/// made on the web (New batch / Make a wave).
class BatchesScreen extends ConsumerStatefulWidget {
  const BatchesScreen({super.key});

  @override
  ConsumerState<BatchesScreen> createState() => _BatchesScreenState();
}

class _BatchesScreenState extends ConsumerState<BatchesScreen> {
  String _state = 'open';

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_batch_transfers')) {
      return Scaffold(appBar: AppBar(title: const Text('Batches')), body: const Center(child: Text('Access denied')));
    }
    final list = ref.watch(batchListProvider(_state));
    return Scaffold(
      appBar: AppBar(title: const Text('Batches')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'open', label: Text('Open')),
                ButtonSegment(value: 'done', label: Text('Done')),
              ],
              selected: {_state},
              showSelectedIcon: false,
              onSelectionChanged: (s) => setState(() => _state = s.first),
            ),
          ),
          Expanded(
            child: list.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(batchListProvider(_state))),
              data: (rows) => rows.isEmpty
                  ? const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('No batches. Make them on the web with New batch or Make a wave.')))
                  : RefreshIndicator(
                      onRefresh: () async => ref.invalidate(batchListProvider(_state)),
                      child: ListView(
                        padding: const EdgeInsets.all(12),
                        children: [
                          for (final b in rows)
                            Card(
                              child: ListTile(
                                leading: Icon(b.kind == 'wave' ? Icons.waves : Icons.layers_outlined, color: AppColors.primary),
                                title: Text(b.name),
                                subtitle: Text('${b.operation}\n${b.progress}${b.responsibleName != null ? ' · ${b.responsibleName}' : ''}'),
                                isThreeLine: true,
                                trailing: Chip(label: Text(b.stateLabel), visualDensity: VisualDensity.compact),
                                onTap: () async {
                                  await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => BatchDetailScreen(id: b.id)));
                                  ref.invalidate(batchListProvider(_state));
                                },
                              ),
                            ),
                        ],
                      ),
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

/// One batch: the pick list by location, its transfers, and Mark done.
class BatchDetailScreen extends ConsumerStatefulWidget {
  final String id;
  const BatchDetailScreen({super.key, required this.id});

  @override
  ConsumerState<BatchDetailScreen> createState() => _BatchDetailScreenState();
}

class _BatchDetailScreenState extends ConsumerState<BatchDetailScreen> {
  bool _busy = false;

  Future<void> _act(String action) async {
    setState(() => _busy = true);
    try {
      final r = await ref.read(batchRepositoryProvider).act(widget.id, action);
      if (!mounted) return;
      final text = action == 'validate' ? r.message : action == 'start' ? 'Started' : 'Batch cancelled; its transfers are free again';
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
        content: Text(text),
        backgroundColor: r.failed.isNotEmpty ? AppColors.warning : null,
        duration: Duration(seconds: r.failed.isNotEmpty ? 8 : 3),
      ));
      ref.invalidate(batchDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final detail = ref.watch(batchDetailProvider(widget.id));
    final b = detail.asData?.value;
    return Scaffold(
      appBar: AppBar(title: Text(b?.row.name ?? 'Batch')),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(batchDetailProvider(widget.id))),
        data: (d) => ListView(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 96),
          children: [
            Text('${d.row.operation} · ${d.row.progress}', style: const TextStyle(color: AppColors.textSecondaryLight)),
            const SizedBox(height: 12),
            Text('Pick list', style: Theme.of(context).textTheme.titleSmall),
            if (d.pickList.isEmpty) const Padding(padding: EdgeInsets.symmetric(vertical: 16), child: Text('Nothing left to pick.')),
            for (final p in d.pickList)
              Card(
                child: ListTile(
                  leading: Text(p.locationCode ?? '—', style: const TextStyle(fontFamily: 'monospace', fontSize: 12)),
                  title: Text(p.productName),
                  subtitle: Text([?p.lotName, p.transfers.join(', ')].join(' · ')),
                  trailing: Text(p.quantityText, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                ),
              ),
            const SizedBox(height: 12),
            Text('Transfers', style: Theme.of(context).textTheme.titleSmall),
            for (final t in d.transfers)
              ListTile(
                dense: true,
                title: Text(t.name),
                subtitle: Text('${t.partner ?? ''}${t.partner != null ? ' · ' : ''}${t.lines} line${t.lines == 1 ? '' : 's'}'),
                trailing: Text(batchStateLabelFor(t.state)),
                onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => OperationDetailScreen(id: t.id))),
              ),
          ],
        ),
      ),
      bottomNavigationBar: b != null && b.row.isOpen
          ? SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Row(children: [
                  if (b.row.state == 'draft' && auth.hasPermission('edit_batch_transfers'))
                    Expanded(child: OutlinedButton(onPressed: _busy ? null : () => _act('start'), child: const Text('Start'))),
                  if (b.row.state == 'draft' && auth.hasPermission('edit_batch_transfers')) const SizedBox(width: 8),
                  if (auth.hasPermission('validate_batch_transfers'))
                    Expanded(child: FilledButton(onPressed: _busy ? null : () => _act('validate'), child: const Text('Mark done'))),
                ]),
              ),
            )
          : null,
    );
  }
}

/// A transfer's state in words.
String batchStateLabelFor(String state) => const {
      'draft': 'Draft',
      'waiting': 'Waiting',
      'ready': 'Ready',
      'in_progress': 'In progress',
      'done': 'Done',
      'cancelled': 'Cancelled',
    }[state] ??
    state;
