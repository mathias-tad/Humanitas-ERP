import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';
import '../widgets/manufacturing_common.dart';

const _sectorIcons = <String, IconData>{
  'flour_feed': Icons.grain_outlined,
  'edible_oil': Icons.water_drop_outlined,
  'beverages': Icons.local_drink_outlined,
  'dairy': Icons.icecream_outlined,
  'coffee_tea': Icons.coffee_outlined,
  'pharma': Icons.medication_outlined,
  'textile': Icons.checkroom_outlined,
  'tannery': Icons.shopping_bag_outlined,
  'cement': Icons.apartment_outlined,
  'plastics': Icons.recycling_outlined,
  'furniture': Icons.chair_outlined,
};

class SectorTemplatesScreen extends ConsumerStatefulWidget {
  const SectorTemplatesScreen({super.key});
  @override
  ConsumerState<SectorTemplatesScreen> createState() => _SectorTemplatesScreenState();
}

class _SectorTemplatesScreenState extends ConsumerState<SectorTemplatesScreen> {
  final List<Map<String, dynamic>> _items = [];
  bool _loading = false;
  String? _error;

  @override
  void initState() { super.initState(); _load(); }

  Future<void> _load() async {
    if (_loading) return;
    setState(() { _loading = true; _error = null; });
    try {
      final page = await ref.read(manufacturingRepositoryProvider).listSectorTemplates();
      if (!mounted) return;
      setState(() { _items.clear(); _items.addAll(page.items); });
    } on ManufacturingApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _showDetail(Map<String, dynamic> tpl) {
    final key = tpl['sector_key']?.toString() ?? '';
    showModalBottomSheet(
      context: context,
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Icon(_sectorIcons[key] ?? Icons.factory_outlined, size: 32),
              const SizedBox(width: 12),
              Expanded(child: Text(tpl['name']?.toString() ?? '', style: Theme.of(ctx).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700))),
            ]),
            const SizedBox(height: 12),
            Text(tpl['description']?.toString() ?? 'No description.', style: TextStyle(color: Theme.of(ctx).colorScheme.onSurfaceVariant)),
            const SizedBox(height: 16),
            if (tpl['features'] is List)
              ...((tpl['features'] as List).map((f) => Padding(
                    padding: const EdgeInsets.only(bottom: 4),
                    child: Row(children: [
                      const Icon(Icons.check_circle_outlined, size: 16, color: Colors.green),
                      const SizedBox(width: 8),
                      Expanded(child: Text(f.toString(), style: const TextStyle(fontSize: 13))),
                    ]),
                  ))),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Close'),
              ),
            ),
          ]),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('manufacturing')) {
      return Scaffold(appBar: AppBar(title: const Text('Sector Templates')), body: const Center(child: Text('Access denied')));
    }
    final cs = Theme.of(context).colorScheme;

    return Scaffold(
      appBar: AppBar(title: const Text('Sector Templates')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Text(_error!, style: TextStyle(color: cs.error)),
                  const SizedBox(height: 8),
                  OutlinedButton(onPressed: _load, child: const Text('Retry')),
                ]))
              : _items.isEmpty
                  ? const Center(child: Text('No sector templates available.'))
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: GridView.builder(
                        padding: const EdgeInsets.all(12),
                        gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                          crossAxisCount: 2,
                          childAspectRatio: 1.3,
                          crossAxisSpacing: 12,
                          mainAxisSpacing: 12,
                        ),
                        itemCount: _items.length,
                        itemBuilder: (ctx, i) {
                          final tpl = _items[i];
                          final key = tpl['sector_key']?.toString() ?? '';
                          return Card(
                            child: InkWell(
                              borderRadius: BorderRadius.circular(12),
                              onTap: () => _showDetail(tpl),
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    Icon(_sectorIcons[key] ?? Icons.factory_outlined, size: 36, color: cs.primary),
                                    const SizedBox(height: 8),
                                    Text(
                                      tpl['name']?.toString() ?? '',
                                      textAlign: TextAlign.center,
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          );
                        },
                      ),
                    ),
    );
  }
}
