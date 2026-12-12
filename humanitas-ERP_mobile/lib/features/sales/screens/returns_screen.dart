import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/sales_return_models.dart';
import '../providers/sales_providers.dart';

class ReturnsScreen extends ConsumerStatefulWidget {
  const ReturnsScreen({super.key});

  @override
  ConsumerState<ReturnsScreen> createState() => _ReturnsScreenState();
}

class _ReturnsScreenState extends ConsumerState<ReturnsScreen> {
  String? _stateFilter;

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final allowed = auth.isModuleSubscribed('sales') && auth.hasPermission('view_returns');
    if (!allowed) {
      return Scaffold(
        appBar: AppBar(title: const Text('Customer Returns')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final listAsync = ref.watch(salesReturnsProvider(_stateFilter));

    return Scaffold(
      appBar: AppBar(
        title: const Text('Customer Returns'),
        actions: [
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: 'Refresh',
            onPressed: () => ref.invalidate(salesReturnsProvider(_stateFilter)),
          ),
        ],
      ),
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            child: Row(
              children: [
                for (final s in <String?>[null, 'draft', 'approved', 'received', 'inspected', 'done'])
                  Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(
                      label: Text(s ?? 'All'),
                      selected: _stateFilter == s,
                      onSelected: (_) => setState(() => _stateFilter = s),
                    ),
                  ),
              ],
            ),
          ),
          Expanded(
            child: listAsync.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => Center(child: Text(e.toString())),
              data: (rows) {
                if (rows.isEmpty) {
                  return const Center(child: Text('No customer returns found.'));
                }
                return ListView.separated(
                  padding: const EdgeInsets.all(12),
                  itemCount: rows.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 8),
                  itemBuilder: (_, i) {
                    final r = rows[i];
                    return Card(
                      child: ListTile(
                        title: Text(r.name, style: const TextStyle(fontWeight: FontWeight.bold)),
                        subtitle: Text('${r.customerName} · ${r.reason}${r.orderName != null ? ' · ${r.orderName}' : ''}'),
                        trailing: Chip(label: Text(r.state)),
                        onTap: () => Navigator.of(context).push(
                          MaterialPageRoute(builder: (_) => ReturnDetailScreen(id: r.id)),
                        ),
                      ),
                    );
                  },
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class ReturnDetailScreen extends ConsumerStatefulWidget {
  final String id;
  const ReturnDetailScreen({super.key, required this.id});

  @override
  ConsumerState<ReturnDetailScreen> createState() => _ReturnDetailScreenState();
}

class _ReturnDetailScreenState extends ConsumerState<ReturnDetailScreen> {
  final Map<String, ({TextEditingController restock, TextEditingController scrap, TextEditingController replace})> _ctrls = {};
  bool _busy = false;

  @override
  void dispose() {
    for (final c in _ctrls.values) {
      c.restock.dispose();
      c.scrap.dispose();
      c.replace.dispose();
    }
    super.dispose();
  }

  void _ensureControllers(SalesReturnRow rma) {
    for (final l in rma.lines) {
      _ctrls.putIfAbsent(
        l.id,
        () => (
          restock: TextEditingController(text: (l.restockQty > 0 ? l.restockQty : l.receivedQty > 0 ? l.receivedQty : l.quantity).toString()),
          scrap: TextEditingController(text: l.scrapQty.toString()),
          replace: TextEditingController(text: l.replaceQty.toString()),
        ),
      );
    }
  }

  Future<void> _run(Future<void> Function() fn, String ok) async {
    setState(() => _busy = true);
    try {
      await fn();
      ref.invalidate(salesReturnDetailProvider(widget.id));
      ref.invalidate(salesReturnsProvider(null));
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(ok)));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final canApprove = auth.hasPermission('approve_returns');
    final canInspect = auth.hasPermission('inspect_returns');
    final detailAsync = ref.watch(salesReturnDetailProvider(widget.id));

    return Scaffold(
      appBar: AppBar(title: const Text('Return Details')),
      body: detailAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text(e.toString())),
        data: (rma) {
          _ensureControllers(rma);
          final repo = ref.read(salesRepositoryProvider);
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Card(
                child: ListTile(
                  title: Text(rma.name, style: const TextStyle(fontWeight: FontWeight.bold)),
                  subtitle: Text('${rma.customerName} · ${rma.reason} · ${rma.state}'),
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  if (rma.state == 'draft' && canApprove)
                    Expanded(
                      child: FilledButton(
                        onPressed: _busy ? null : () => _run(() => repo.approveReturn(rma.id), 'Approved'),
                        child: const Text('Approve'),
                      ),
                    ),
                  if (rma.state == 'approved' && canInspect)
                    Expanded(
                      child: FilledButton(
                        onPressed: _busy ? null : () => _run(() => repo.receiveReturn(rma.id), 'Marked received'),
                        child: const Text('Mark Received'),
                      ),
                    ),
                  if (rma.state == 'received' && canInspect)
                    Expanded(
                      child: FilledButton(
                        onPressed: _busy
                            ? null
                            : () => _run(() {
                                  final payload = rma.lines.map((l) {
                                    final c = _ctrls[l.id]!;
                                    return {
                                      'id': l.id,
                                      'received_qty': l.receivedQty > 0 ? l.receivedQty : l.quantity,
                                      'restock_qty': double.tryParse(c.restock.text) ?? 0,
                                      'scrap_qty': double.tryParse(c.scrap.text) ?? 0,
                                      'replace_qty': double.tryParse(c.replace.text) ?? 0,
                                    };
                                  }).toList();
                                  return repo.inspectReturn(rma.id, payload);
                                }, 'Inspection recorded'),
                        child: const Text('Record Inspection'),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              for (final l in rma.lines)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(l.productName, style: const TextStyle(fontWeight: FontWeight.w600)),
                        Text('Qty: ${l.quantity} · Received: ${l.receivedQty}'),
                        if (rma.state == 'received' && canInspect) ...[
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Expanded(child: TextField(controller: _ctrls[l.id]!.restock, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Restock'))),
                              const SizedBox(width: 8),
                              Expanded(child: TextField(controller: _ctrls[l.id]!.scrap, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Scrap'))),
                              const SizedBox(width: 8),
                              Expanded(child: TextField(controller: _ctrls[l.id]!.replace, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Replace'))),
                            ],
                          ),
                        ] else
                          Text('Restock: ${l.restockQty} · Scrap: ${l.scrapQty} · Replace: ${l.replaceQty}'),
                      ],
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}
