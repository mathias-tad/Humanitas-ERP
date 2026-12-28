import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/quality_check.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

/// Quality checks list with result filter chips, search, and paged loading.
class QualityChecksScreen extends ConsumerStatefulWidget {
  const QualityChecksScreen({super.key});

  @override
  ConsumerState<QualityChecksScreen> createState() =>
      _QualityChecksScreenState();
}

class _QualityChecksScreenState extends ConsumerState<QualityChecksScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String? _resultFilter;
  final List<QualityCheck> _items = [];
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
      final page =
          await ref.read(manufacturingRepositoryProvider).listQualityChecks(
                search: _search.text.trim(),
                result: _resultFilter,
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
        !auth.hasPermission('view_quality_checks')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Quality Checks')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Quality Checks')),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
            child: TextField(
              controller: _search,
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Search quality checks...',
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
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            child: Row(
              children: [
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ChoiceChip(
                    label: const Text('All'),
                    selected: _resultFilter == null,
                    onSelected: (_) {
                      setState(() => _resultFilter = null);
                      _load(reset: true);
                    },
                  ),
                ),
                for (final entry in qualityCheckStates.entries)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: ChoiceChip(
                      label: Text(entry.value),
                      selected: _resultFilter == entry.key,
                      onSelected: (_) {
                        setState(() => _resultFilter =
                            _resultFilter == entry.key ? null : entry.key);
                        _load(reset: true);
                      },
                    ),
                  ),
              ],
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
                            child: Icon(Icons.verified_outlined, size: 48)),
                        SizedBox(height: 12),
                        Center(child: Text('No quality checks yet.')),
                      ],
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.only(bottom: 32),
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
                        final qc = _items[i];
                        return ListTile(
                          title: Text(qc.controlPointName),
                          subtitle: Text([
                            qc.typeLabel,
                            if (qc.moReference != null) qc.moReference!,
                            if (qc.productName != null) qc.productName!,
                            if (qc.checkedByName != null) qc.checkedByName!,
                          ].join(' · ')),
                          trailing: QcResultBadge(result: qc.result),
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
