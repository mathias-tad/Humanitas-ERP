import 'dart:async';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/barcode_capture_screen.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/lot_models.dart';
import '../providers/lot_providers.dart';
import 'lot_detail_screen.dart';

/// Lots & serial numbers (Home -> Quick Actions -> Lots): find a lot by typing or scanning, see what
/// is expiring or on hold, and open one for its stock and traceability.
class LotsScreen extends ConsumerStatefulWidget {
  const LotsScreen({super.key});

  @override
  ConsumerState<LotsScreen> createState() => _LotsScreenState();
}

class _LotsScreenState extends ConsumerState<LotsScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _term = '';
  String? _status;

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
      MaterialPageRoute(builder: (_) => const BarcodeCaptureScreen(title: 'Scan a lot or serial number')),
    );
    if (code == null || !mounted) return;
    _search.text = code;
    setState(() => _term = code.trim());
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_inventory_lots')) {
      return Scaffold(appBar: AppBar(title: const Text('Lots & serials')), body: const Center(child: Text('Access denied')));
    }
    final query = LotQuery(status: _status, search: _term);
    final page = ref.watch(lotListProvider(query));
    final counts = page.asData?.value.counts ?? const <String, int>{};
    return Scaffold(
      appBar: AppBar(
        title: const Text('Lots & serials'),
        actions: [IconButton(tooltip: 'Scan', icon: const Icon(Icons.qr_code_scanner), onPressed: _scan)],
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
                hintText: 'Lot, serial, product or supplier',
                isDense: true,
                border: OutlineInputBorder(),
              ),
            ),
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Row(
              children: [
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ChoiceChip(label: const Text('All'), selected: _status == null, onSelected: (_) => setState(() => _status = null)),
                ),
                for (final f in lotFilters.entries)
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: ChoiceChip(
                      label: Text((counts[f.key] ?? 0) > 0 ? '${f.value} ${counts[f.key]}' : f.value),
                      selected: _status == f.key,
                      onSelected: (_) => setState(() => _status = _status == f.key ? null : f.key),
                    ),
                  ),
              ],
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async => ref.invalidate(lotListProvider(query)),
              child: page.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(children: [ProductsErrorView(error: e, onRetry: () => ref.invalidate(lotListProvider(query)))]),
                data: (p) {
                  if (p.lots.isEmpty) {
                    return ListView(children: const [
                      SizedBox(height: 80),
                      Padding(
                        padding: EdgeInsets.symmetric(horizontal: 32),
                        child: Text('No lots here. Products tracked by lot or serial number get them when they are received.', textAlign: TextAlign.center),
                      ),
                    ]);
                  }
                  return ListView.separated(
                    padding: const EdgeInsets.only(bottom: 32),
                    itemCount: p.lots.length,
                    separatorBuilder: (_, _) => const Divider(height: 1),
                    itemBuilder: (context, i) => _LotTile(lot: p.lots[i]),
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

class _LotTile extends StatelessWidget {
  final Lot lot;

  const _LotTile({required this.lot});

  @override
  Widget build(BuildContext context) {
    final color = lot.isBlocked ? Theme.of(context).colorScheme.error : (lot.needsAttention ? AppColors.warning : Theme.of(context).colorScheme.onSurfaceVariant);
    return ListTile(
      leading: Icon(lot.isSerial ? Icons.tag : Icons.inventory_2_outlined),
      title: Text(lot.name),
      subtitle: Text(lot.subtitle),
      trailing: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          Text(lot.onHandLabel, style: const TextStyle(fontWeight: FontWeight.w600)),
          Text(lot.statusLabel, style: TextStyle(color: color, fontSize: 12)),
        ],
      ),
      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => LotDetailScreen(lotId: lot.id, title: lot.name))),
    );
  }
}
