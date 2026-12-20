import 'dart:async';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/barcode_capture_screen.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/package_models.dart';
import '../providers/package_providers.dart';

/// Packages & pallets (Home -> Quick Actions -> Packages): find a package by typing or scanning
/// its label, see what it holds and where, and move it whole or unpack it.
class PackagesScreen extends ConsumerStatefulWidget {
  const PackagesScreen({super.key});

  @override
  ConsumerState<PackagesScreen> createState() => _PackagesScreenState();
}

class _PackagesScreenState extends ConsumerState<PackagesScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _term = '';

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _onSearch(String v) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      if (mounted) setState(() => _term = v.trim());
    });
  }

  Future<void> _scan() async {
    final code = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => const BarcodeCaptureScreen(title: 'Scan a package label')),
    );
    if (code == null || !mounted) return;
    try {
      final p = await ref.read(packageRepositoryProvider).lookup(code.trim());
      if (!mounted) return;
      await Navigator.of(context).push(MaterialPageRoute(builder: (_) => PackageDetailScreen(id: p.row.id)));
      if (!mounted) return;
      ref.invalidate(packageListProvider(_term));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_packages')) {
      return Scaffold(appBar: AppBar(title: const Text('Packages')), body: const Center(child: Text('Access denied')));
    }
    final list = ref.watch(packageListProvider(_term));
    return Scaffold(
      appBar: AppBar(
        title: const Text('Packages'),
        actions: [IconButton(tooltip: 'Scan a package label', icon: const Icon(Icons.qr_code_scanner), onPressed: _scan)],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: TextField(
              controller: _search,
              onChanged: _onSearch,
              textInputAction: TextInputAction.search,
              decoration: const InputDecoration(
                prefixIcon: Icon(Icons.search),
                hintText: 'Package number or product',
                isDense: true,
                border: OutlineInputBorder(),
              ),
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async => ref.invalidate(packageListProvider(_term)),
              child: list.when(
                loading: () => Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(children: [ProductsErrorView(error: e, onRetry: () => ref.invalidate(packageListProvider(_term)))]),
                data: (rows) => rows.isEmpty
                    ? ListView(children: [
                        Padding(
                          padding: EdgeInsets.all(32),
                          child: Center(child: Text('No packages found.', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))),
                        ),
                      ])
                    : ListView.separated(
                        itemCount: rows.length,
                        separatorBuilder: (_, _) => Divider(height: 1),
                        itemBuilder: (_, i) {
                          final p = rows[i];
                          return ListTile(
                            leading: Icon(p.packageType == 'pallet' ? Icons.view_module_outlined : Icons.inventory_2_outlined,
                                color: p.empty ? Theme.of(context).colorScheme.onSurfaceVariant : Theme.of(context).colorScheme.primary),
                            title: Text(p.name),
                            subtitle: Text(p.summary),
                            trailing: const Icon(Icons.chevron_right),
                            onTap: () async {
                              await Navigator.of(context).push(MaterialPageRoute(builder: (_) => PackageDetailScreen(id: p.id)));
                              if (!mounted) return;
                              ref.invalidate(packageListProvider(_term));
                            },
                          );
                        },
                      ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// One package: what it holds, where it is, and Move or Unpack.
class PackageDetailScreen extends ConsumerStatefulWidget {
  final String id;
  const PackageDetailScreen({super.key, required this.id});

  @override
  ConsumerState<PackageDetailScreen> createState() => _PackageDetailScreenState();
}

class _PackageDetailScreenState extends ConsumerState<PackageDetailScreen> {
  bool _busy = false;

  Future<void> _run(Future<void> Function() action, String done) async {
    setState(() => _busy = true);
    try {
      await action();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(done)));
      ref.invalidate(packageDetailProvider(widget.id));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _move(PackageDetail d) async {
    final locations = await ref.read(storageLocationsProvider.future);
    if (!mounted) return;
    final target = await showModalBottomSheet<StorageLocation>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => ListView(
        children: [
          const ListTile(title: Text('Move the whole package to', style: TextStyle(fontWeight: FontWeight.w600))),
          for (final l in locations.where((l) => l.id != d.row.locationId))
            ListTile(title: Text(l.code), subtitle: l.warehouseName == null ? null : Text(l.warehouseName!), onTap: () => Navigator.of(ctx).pop(l)),
        ],
      ),
    );
    if (target == null || !mounted) return;
    await _run(() => ref.read(packageRepositoryProvider).move(d.row.id, target.id), '${d.row.name} moved to ${target.code}');
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final detail = ref.watch(packageDetailProvider(widget.id));
    final canEdit = auth.hasPermission('edit_packages');
    return Scaffold(
      appBar: AppBar(title: Text(detail.asData?.value.row.name ?? 'Package')),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(packageDetailProvider(widget.id))),
        data: (d) => RefreshIndicator(
          onRefresh: () async => ref.invalidate(packageDetailProvider(widget.id)),
          child: ListView(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 96),
            children: [
              Text(d.row.summary, style: TextStyle(fontWeight: FontWeight.w600)),
              if (d.row.warehouseName != null) Text(d.row.warehouseName!, style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant)),
              if (d.split)
                const Card(
                  child: ListTile(
                    leading: Icon(Icons.warning_amber_rounded, color: AppColors.warning),
                    title: Text('Split over several locations'),
                    subtitle: Text('Move it to put it back together.'),
                  ),
                ),
              const SizedBox(height: 8),
              for (final c in d.contents)
                Card(
                  child: ListTile(
                    title: Text(c.productName),
                    subtitle: Text([if (c.lotName != null) c.lotName!, c.locationCode].join(' · ')),
                    trailing: Text(c.quantityText, style: const TextStyle(fontWeight: FontWeight.w600)),
                  ),
                ),
              if (d.contents.isEmpty) const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('Empty. Pack stock into it on the web.'))),
            ],
          ),
        ),
      ),
      bottomNavigationBar: detail.asData?.value == null || !canEdit || detail.asData!.value.contents.isEmpty
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: _busy
                            ? null
                            : () => _run(() => ref.read(packageRepositoryProvider).unpack(widget.id), 'Unpacked'),
                        icon: const Icon(Icons.unarchive_outlined),
                        label: const Text('Unpack'),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: _busy ? null : () => _move(detail.asData!.value),
                        icon: const Icon(Icons.move_down),
                        label: const Text('Move'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
    );
  }
}
