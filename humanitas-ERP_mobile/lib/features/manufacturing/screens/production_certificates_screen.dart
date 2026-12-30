import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

const _statuses = <String, String>{
  'draft': 'Draft',
  'issued': 'Issued',
  'revoked': 'Revoked',
};

Color _statusColor(BuildContext context, String status) {
  final cs = Theme.of(context).colorScheme;
  return switch (status) {
    'draft' => cs.outlineVariant,
    'issued' => Colors.green,
    'revoked' => cs.error,
    _ => cs.outlineVariant,
  };
}

class ProductionCertificatesScreen extends ConsumerStatefulWidget {
  const ProductionCertificatesScreen({super.key});

  @override
  ConsumerState<ProductionCertificatesScreen> createState() => _ProductionCertificatesScreenState();
}

class _ProductionCertificatesScreenState extends ConsumerState<ProductionCertificatesScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String? _statusFilter;
  final List<Map<String, dynamic>> _items = [];
  int _page = 1;
  int _total = 0;
  bool _loading = false;
  String? _error;

  @override
  void initState() { super.initState(); _load(reset: true); }

  @override
  void dispose() { _debounce?.cancel(); _search.dispose(); super.dispose(); }

  Future<void> _load({bool reset = false}) async {
    if (_loading) return;
    setState(() { _loading = true; _error = null; });
    try {
      final page = await ref.read(manufacturingRepositoryProvider).listProductionCertificates(
        search: _search.text.trim(), status: _statusFilter, page: reset ? 1 : _page + 1,
      );
      if (!mounted) return;
      setState(() { if (reset) _items.clear(); _items.addAll(page.items); _page = page.page; _total = page.total; });
    } on ManufacturingApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _showCreate() {
    final moId = TextEditingController();
    final batch = TextEditingController();
    final inspector = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('New Certificate'),
        content: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: moId, decoration: const InputDecoration(labelText: 'Manufacturing Order ID *')),
          const SizedBox(height: 12),
          TextField(controller: batch, decoration: const InputDecoration(labelText: 'Batch Number *')),
          const SizedBox(height: 12),
          TextField(controller: inspector, decoration: const InputDecoration(labelText: 'Inspector')),
        ])),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              Navigator.pop(ctx);
              try {
                await ref.read(manufacturingRepositoryProvider).createProductionCertificate({
                  'mo_id': moId.text.trim(), 'batch_number': batch.text.trim(),
                  if (inspector.text.trim().isNotEmpty) 'inspector': inspector.text.trim(),
                });
                if (mounted) { showMfgSnack(context, 'Certificate created'); _load(reset: true); }
              } on ManufacturingApiException catch (e) {
                if (mounted) showMfgSnack(context, e.message, error: true);
              }
            },
            child: const Text('Create'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') || !auth.hasPermission('view_production_certificates')) {
      return Scaffold(appBar: AppBar(title: const Text('Certificates')), body: const Center(child: Text('Access denied')));
    }
    final canCreate = auth.hasPermission('create_production_certificates');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Production Certificates')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(tooltip: 'New certificate', onPressed: _showCreate, icon: const Icon(Icons.add), label: const Text('New'))
          : null,
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: TextField(
            controller: _search,
            decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search certificates...', border: OutlineInputBorder(), isDense: true),
            onChanged: (_) { _debounce?.cancel(); _debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true)); },
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          child: Row(children: [
            Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: const Text('All'), selected: _statusFilter == null, onSelected: (_) { setState(() => _statusFilter = null); _load(reset: true); })),
            for (final e in _statuses.entries)
              Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: ChoiceChip(label: Text(e.value), selected: _statusFilter == e.key, onSelected: (_) { setState(() => _statusFilter = _statusFilter == e.key ? null : e.key); _load(reset: true); })),
          ]),
        ),
        if (_error != null) Padding(padding: const EdgeInsets.all(12), child: Text(_error!, style: TextStyle(color: cs.error))),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => _load(reset: true),
            child: _items.isEmpty && !_loading
                ? ListView(children: const [SizedBox(height: 80), Center(child: Icon(Icons.verified_outlined, size: 48)), SizedBox(height: 12), Center(child: Text('No production certificates yet.'))])
                : ListView.separated(
                    padding: const EdgeInsets.only(bottom: 80),
                    itemCount: _items.length + 1,
                    separatorBuilder: (_, __) => const Divider(height: 1),
                    itemBuilder: (context, i) {
                      if (i == _items.length) {
                        if (_loading) return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()));
                        if (_items.length < _total) return TextButton(onPressed: () => _load(), child: Text('Load more (${_items.length} of $_total)'));
                        return Padding(padding: const EdgeInsets.all(12), child: Center(child: Text('Showing ${_items.length} of $_total', style: TextStyle(color: cs.onSurfaceVariant))));
                      }
                      final c = _items[i];
                      final status = c['status']?.toString() ?? 'draft';
                      final color = _statusColor(context, status);
                      return ListTile(
                        leading: Icon(Icons.card_membership_outlined, color: cs.onSurfaceVariant),
                        title: Text(c['cert_no']?.toString() ?? ''),
                        subtitle: Text([c['batch_number']?.toString(), c['inspector']?.toString()].whereType<String>().where((s) => s.isNotEmpty).join(' · ')),
                        trailing: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                          decoration: BoxDecoration(color: color.withValues(alpha: 0.15), borderRadius: BorderRadius.circular(6), border: Border.all(color: color.withValues(alpha: 0.4))),
                          child: Text(_statuses[status] ?? status, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color)),
                        ),
                      );
                    },
                  ),
          ),
        ),
      ]),
    );
  }
}
