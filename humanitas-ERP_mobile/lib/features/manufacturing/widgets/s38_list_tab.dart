import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import 'manufacturing_common.dart';

typedef PageFetcher = Future<GenericPage> Function({String? search, int page});
typedef CreateHandler = void Function(BuildContext context, WidgetRef ref, VoidCallback reload);

Color statusColor(BuildContext context, String? status) {
  final cs = Theme.of(context).colorScheme;
  return switch (status) {
    'active' || 'approved' || 'pass' || 'applied' || 'done' || 'submitted' => Colors.green,
    'draft' || 'pending' || 'available' || 'new' => cs.primary,
    'inactive' || 'void' || 'cancelled' || 'expired' || 'rejected' => cs.error,
    'warning' || 'critical' || 'high' => Colors.orange,
    'in_progress' || 'running' || 'processing' => cs.secondary,
    _ => cs.outlineVariant,
  };
}

class StatusBadge extends StatelessWidget {
  final String? status;
  final String? label;
  const StatusBadge({super.key, this.status, this.label});

  @override
  Widget build(BuildContext context) {
    final s = status ?? '';
    final color = statusColor(context, s);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Text(
        label ?? s.replaceAll('_', ' '),
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color),
      ),
    );
  }
}

class S38ListTab extends ConsumerStatefulWidget {
  final PageFetcher fetcher;
  final Widget Function(BuildContext, Map<String, dynamic>) itemBuilder;
  final CreateHandler? onCreate;
  final String emptyIcon;
  final String emptyLabel;
  final String? createPermission;
  final String? createTooltip;
  final bool hasSearch;

  const S38ListTab({
    super.key,
    required this.fetcher,
    required this.itemBuilder,
    this.onCreate,
    this.emptyIcon = 'science',
    this.emptyLabel = 'No records yet.',
    this.createPermission,
    this.createTooltip,
    this.hasSearch = true,
  });

  @override
  ConsumerState<S38ListTab> createState() => _S38ListTabState();
}

class _S38ListTabState extends ConsumerState<S38ListTab> {
  final _search = TextEditingController();
  Timer? _debounce;
  final List<Map<String, dynamic>> _items = [];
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
    setState(() { _loading = true; _error = null; });
    try {
      final page = await widget.fetcher(
        search: _search.text.trim().isEmpty ? null : _search.text.trim(),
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

  IconData _icon() {
    return switch (widget.emptyIcon) {
      'science' => Icons.science_outlined,
      'devices' => Icons.devices_outlined,
      'bolt' => Icons.bolt_outlined,
      'verified' => Icons.verified_outlined,
      'badge' => Icons.badge_outlined,
      'local_shipping' => Icons.local_shipping_outlined,
      'factory' => Icons.factory_outlined,
      'smart_toy' => Icons.smart_toy_outlined,
      'qr_code' => Icons.qr_code_outlined,
      'category' => Icons.category_outlined,
      _ => Icons.list_alt_outlined,
    };
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;

    return Column(children: [
      if (widget.hasSearch)
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: TextField(
            controller: _search,
            decoration: const InputDecoration(
              prefixIcon: Icon(Icons.search),
              hintText: 'Search...',
              border: OutlineInputBorder(),
              isDense: true,
            ),
            onChanged: (_) {
              _debounce?.cancel();
              _debounce = Timer(const Duration(milliseconds: 350), () => _load(reset: true));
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
              ? ListView(children: [
                  const SizedBox(height: 80),
                  Center(child: Icon(_icon(), size: 48, color: cs.outlineVariant)),
                  const SizedBox(height: 12),
                  Center(child: Text(widget.emptyLabel, style: TextStyle(color: cs.onSurfaceVariant))),
                ])
              : ListView.separated(
                  padding: const EdgeInsets.only(bottom: 80),
                  itemCount: _items.length + 1,
                  separatorBuilder: (_, __) => const Divider(height: 1),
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
                          child: Text('Load more (${_items.length} of $_total)'),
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
                    return widget.itemBuilder(context, _items[i]);
                  },
                ),
        ),
      ),
    ]);
  }
}
