import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/barcode_capture_screen.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/accounting_models.dart' show formatEtb;
import '../models/fixed_asset_models.dart';
import '../providers/accounting_providers.dart';

String _today() => DateTime.now().toIso8601String().substring(0, 10);

/// Accounting -> Assets tab: the register with its totals, search, and asset tags scanned with the camera.
/// Assets are added, sold and scrapped on the web; here they are found, checked, moved and depreciated.
class AssetsTab extends ConsumerStatefulWidget {
  const AssetsTab({super.key});

  @override
  ConsumerState<AssetsTab> createState() => _AssetsTabState();
}

class _AssetsTabState extends ConsumerState<AssetsTab> {
  final _search = TextEditingController();
  String _q = '';

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _scan() async {
    final code = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => const BarcodeCaptureScreen(title: 'Scan an asset tag')),
    );
    if (code == null || !mounted) return;
    try {
      final d = await ref.read(fixedAssetsRepositoryProvider).lookup(code);
      if (!mounted) return;
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => FixedAssetScreen(assetId: d.asset.id)));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error));
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = ref.watch(fixedAssetsProvider(_q));
    return RefreshIndicator(
      onRefresh: () async => ref.invalidate(fixedAssetsProvider(_q)),
      child: ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _search,
                  textInputAction: TextInputAction.search,
                  decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Code, name, serial, location'),
                  onSubmitted: (v) => setState(() => _q = v.trim()),
                ),
              ),
              const SizedBox(width: 8),
              IconButton.filledTonal(tooltip: 'Scan an asset tag', icon: const Icon(Icons.qr_code_scanner), onPressed: _scan),
            ],
          ),
          const SizedBox(height: 12),
          list.when(
            loading: () => const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator())),
            error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(fixedAssetsProvider(_q))),
            data: (l) => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Book value ${formatEtb(l.bookValue)}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                        Text('Cost ${formatEtb(l.cost)} · depreciated ${formatEtb(l.accumulated)}'),
                        if (l.dueLines > 0)
                          Padding(
                            padding: const EdgeInsets.only(top: 4),
                            child: Text('${l.dueLines} month(s) of depreciation to post', style: const TextStyle(color: AppColors.warning, fontWeight: FontWeight.w600)),
                          ),
                      ],
                    ),
                  ),
                ),
                if (l.assets.isEmpty)
                  const Padding(padding: EdgeInsets.all(16), child: Text('No assets found. Assets are added on the web (Accounting -> Fixed Assets).')),
                for (final a in l.assets)
                  Card(
                    child: ListTile(
                      title: Text(a.name, style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text([a.code, a.categoryName, if (a.location != null) a.location!].join(' · ')),
                      trailing: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          Text(formatEtb(a.bookValue), style: const TextStyle(fontWeight: FontWeight.w700)),
                          Text(a.stateLabel, style: const TextStyle(fontSize: 11)),
                        ],
                      ),
                      onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => FixedAssetScreen(assetId: a.id))),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// One asset: value, where it is and who has it (editable), its depreciation schedule, post what is due.
class FixedAssetScreen extends ConsumerStatefulWidget {
  const FixedAssetScreen({super.key, required this.assetId});

  final String assetId;

  @override
  ConsumerState<FixedAssetScreen> createState() => _FixedAssetScreenState();
}

class _FixedAssetScreenState extends ConsumerState<FixedAssetScreen> {
  bool _busy = false;

  Future<void> _run(Future<void> Function() fn, String done) async {
    setState(() => _busy = true);
    try {
      await fn();
      ref.invalidate(fixedAssetProvider(widget.assetId));
      ref.invalidate(fixedAssetsProvider);
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(done)));
    } catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _move(FixedAsset a) async {
    final location = TextEditingController(text: a.location ?? '');
    final custodian = TextEditingController(text: a.custodian ?? '');
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Where is it?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: location, decoration: const InputDecoration(labelText: 'Location')),
            TextField(controller: custodian, decoration: const InputDecoration(labelText: 'Custodian')),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Save')),
        ],
      ),
    );
    if (ok != true) return;
    await _run(
      () => ref.read(fixedAssetsRepositoryProvider).update(a.id, {
        'location': location.text.trim(),
        'custodian_name': custodian.text.trim(),
      }),
      'Saved',
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final canManage = auth.hasPermission('manage_fixed_assets');
    final canPost = auth.hasPermission('post_asset_depreciation');
    final detail = ref.watch(fixedAssetProvider(widget.assetId));
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(title: Text(detail.valueOrNull?.asset.code ?? 'Asset')),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(fixedAssetProvider(widget.assetId))),
        data: (d) {
          final a = d.asset;
          final due = d.dueCount(_today());
          final editable = canManage && !['disposed', 'cancelled'].contains(a.state);
          return ListView(
            padding: const EdgeInsets.all(12),
            children: [
              Text(a.name, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
              Text('${a.categoryName} · ${a.stateLabel} · ${a.methodLabel}'),
              if (d.needsReview)
                const Padding(
                  padding: EdgeInsets.only(top: 6),
                  child: Text('A depreciation entry was reversed in the journal: check it on the web.', style: TextStyle(color: AppColors.error)),
                ),
              const SizedBox(height: 8),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Book value ${formatEtb(a.bookValue)}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
                      Text('Cost ${formatEtb(a.cost)} · depreciated ${formatEtb(a.accumulated)}'),
                      Text('Acquired ${a.acquisitionDate}${a.billName != null ? ' on ${a.billName}' : ''}'),
                      if (a.disposalDate != null)
                        Text('${a.disposalType == 'sale' ? 'Sold for ${formatEtb(a.saleAmount ?? 0)}' : 'Scrapped'} on ${a.disposalDate}'),
                    ],
                  ),
                ),
              ),
              Card(
                child: ListTile(
                  leading: Icon(Icons.place_outlined, color: scheme.primary),
                  title: Text(a.location ?? 'No location'),
                  subtitle: Text([if (a.custodian != null) 'With ${a.custodian}', if (a.serialNumber != null) 'S/N ${a.serialNumber}'].join(' · ')),
                  trailing: editable ? const Icon(Icons.edit_outlined) : null,
                  onTap: editable && !_busy ? () => _move(a) : null,
                ),
              ),
              if (canPost && due > 0)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: FilledButton.icon(
                    onPressed: _busy
                        ? null
                        : () => _run(() async {
                              await ref.read(fixedAssetsRepositoryProvider).postDepreciation(assetIds: [a.id]);
                            }, '$due month(s) posted'),
                    icon: const Icon(Icons.event_available),
                    label: Text('Post $due month(s) of depreciation'),
                  ),
                ),
              const SizedBox(height: 8),
              const Text('Depreciation schedule', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              if (d.lines.isEmpty) const Padding(padding: EdgeInsets.all(12), child: Text('No schedule yet (confirm the asset on the web).')),
              for (final l in d.lines)
                ListTile(
                  dense: true,
                  title: Text('${l.sequence}. ${l.date}'),
                  subtitle: Text(l.posted ? 'Posted ${l.entryName ?? ''}' : (l.date.compareTo(_today()) <= 0 && a.state == 'running' ? 'Due' : 'Planned')),
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(formatEtb(l.amount), style: TextStyle(fontWeight: l.posted ? FontWeight.w600 : FontWeight.normal)),
                      Text('left ${formatEtb(l.bookValue)}', style: const TextStyle(fontSize: 11)),
                    ],
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}
