import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/bom.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';
import 'bom_detail_screen.dart';

/// Bills of Materials list with search, paged loading, and FAB to create.
class BomsScreen extends ConsumerStatefulWidget {
  const BomsScreen({super.key});

  @override
  ConsumerState<BomsScreen> createState() => _BomsScreenState();
}

class _BomsScreenState extends ConsumerState<BomsScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  final List<Bom> _items = [];
  int _page = 1;
  int _total = 0;
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load(reset: true);
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  Future<void> _load({bool reset = false}) async {
    if (_loading) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final page = await ref.read(manufacturingRepositoryProvider).listBoms(
            search: _search.text.trim(),
            page: reset ? 1 : _page + 1,
          );
      if (!mounted) return;
      setState(() {
        if (reset) _items.clear();
        _items.addAll(page.items);
        _page = page.page;
        _total = page.total;
      });
    } on ManufacturingApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing') ||
        !auth.hasPermission('view_boms')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Bills of Materials')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final canCreate = auth.hasPermission('create_boms');
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Bills of Materials')),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(
              onPressed: () {
                // TODO: open create BoM form
                showMfgSnack(context, 'Create BoM form coming soon');
              },
              icon: const Icon(Icons.add),
              label: const Text('New BoM'),
            )
          : null,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
            child: TextField(
              controller: _search,
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Search by reference or product...',
                border: OutlineInputBorder(),
                isDense: true,
              ),
              onChanged: (_) {
                _debounce?.cancel();
                _debounce = Timer(
                    const Duration(milliseconds: 350), () => _load(reset: true));
              },
            ),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.all(12),
              child: Text(_error!, style: TextStyle(color: cs.error)),
            ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () => _load(reset: true),
              child: _items.isEmpty && !_loading
                  ? ListView(
                      children: const [
                        SizedBox(height: 80),
                        Center(
                            child: Icon(Icons.account_tree_outlined, size: 48)),
                        SizedBox(height: 12),
                        Center(child: Text('No bills of materials yet.')),
                      ],
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.only(bottom: 96),
                      itemCount: _items.length + 1,
                      separatorBuilder: (_, _) => const Divider(height: 1),
                      itemBuilder: (context, i) {
                        if (i == _items.length) {
                          if (_loading) {
                            return const Padding(
                              padding: EdgeInsets.all(16),
                              child: Center(child: CircularProgressIndicator()),
                            );
                          }
                          if (_items.length < _total) {
                            return TextButton(
                              onPressed: () => _load(),
                              child: Text(
                                  'Load more (${_items.length} of $_total)'),
                            );
                          }
                          return Padding(
                            padding: const EdgeInsets.all(12),
                            child: Center(
                              child: Text(
                                'Showing ${_items.length} of $_total',
                                style: TextStyle(color: cs.onSurfaceVariant),
                              ),
                            ),
                          );
                        }
                        final bom = _items[i];
                        return ListTile(
                          title: Text(bom.reference),
                          subtitle: Text([
                            bom.productName,
                            'Qty: ${_qty(bom.quantity)} ${bom.unitLabel ?? ''}',
                            '${bom.lines.length} component${bom.lines.length == 1 ? '' : 's'}',
                          ].join(' · ')),
                          trailing: bom.isActive
                              ? null
                              : Text('Archived',
                                  style: TextStyle(
                                      fontSize: 11,
                                      color: cs.onSurfaceVariant)),
                          onTap: () async {
                            await Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) =>
                                    BomDetailScreen(bomId: bom.id),
                              ),
                            );
                            if (mounted) _load(reset: true);
                          },
                        );
                      },
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

String _qty(double v) =>
    v == v.roundToDouble()
        ? v.toStringAsFixed(0)
        : v.toStringAsFixed(2).replaceFirst(RegExp(r'0+$'), '');
