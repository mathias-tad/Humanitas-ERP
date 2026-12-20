import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../../core/scanner/scanner_settings.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../providers/transit_providers.dart';
import '../services/transfer_scan_lookup.dart';
import 'operations_screen.dart';

/// In transit (Home -> Quick Actions -> In transit, featureslist §2): goods on the road between
/// warehouses. Tap a shipment to receive it (change any quantity that did not arrive, then
/// Validate); below, what each Transit location holds and what no receipt expects any more.
class InTransitScreen extends ConsumerStatefulWidget {
  const InTransitScreen({super.key});

  @override
  ConsumerState<InTransitScreen> createState() => _InTransitScreenState();
}

class _InTransitScreenState extends ConsumerState<InTransitScreen> {
  final TextEditingController _scanCtrl = TextEditingController();
  final FocusNode _scanFocus = FocusNode();

  @override
  void dispose() {
    _scanCtrl.dispose();
    _scanFocus.dispose();
    super.dispose();
  }

  Future<void> _openByCode(String code) async {
    final opened = await openTransferFromScanCode(
      context: context,
      ref: ref,
      rawCode: code,
      buildDetail: (id) => OperationDetailScreen(id: id),
    );
    if (opened && mounted) ref.invalidate(transitListProvider);
  }

  Future<void> _scanTransferQr() async {
    final opened = await scanTransferQrWithCamera(
      context: context,
      ref: ref,
      buildDetail: (id) => OperationDetailScreen(id: id),
    );
    if (opened && mounted) ref.invalidate(transitListProvider);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_transfers')) {
      return Scaffold(appBar: AppBar(title: const Text('In transit')), body: const Center(child: Text('Access denied')));
    }
    final list = ref.watch(transitListProvider);
    final scannerSettings = ref.watch(scannerSettingsProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('In transit'),
        actions: [
          IconButton(
            tooltip: 'Scan transfer QR',
            icon: const Icon(Icons.qr_code_scanner),
            onPressed: _scanTransferQr,
          ),
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.invalidate(transitListProvider),
          ),
        ],
      ),
      body: Column(
        children: [
          if (scannerSettings.hardwareScannerMode)
            TransferScanField(
              controller: _scanCtrl,
              focusNode: _scanFocus,
              onSubmitted: _openByCode,
            ),
          Expanded(
            child: list.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(transitListProvider)),
              data: (t) => RefreshIndicator(
                onRefresh: () async => ref.invalidate(transitListProvider),
                child: ListView(
            padding: const EdgeInsets.all(12),
            children: [
              Row(children: [
                _Tile(label: 'To receive', value: '${t.shipments.length}'),
                const SizedBox(width: 8),
                _Tile(label: 'Over ${t.alertDays} days', value: '${t.overdue}', warn: t.overdue > 0),
                const SizedBox(width: 8),
                _Tile(label: 'Not expected', value: t.unclaimed == 0 ? '0' : t.unclaimed.toStringAsFixed(t.unclaimed == t.unclaimed.roundToDouble() ? 0 : 2), warn: t.unclaimed > 0),
              ]),
              const SizedBox(height: 16),
              Text('Shipments to receive', style: Theme.of(context).textTheme.titleSmall),
              const SizedBox(height: 4),
              if (t.shipments.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 24),
                  child: Center(child: Text('Nothing is on the road between warehouses.')),
                ),
              for (final s in t.shipments)
                Card(
                  child: ListTile(
                    leading: Icon(Icons.local_shipping_outlined, color: s.overdue ? AppColors.error : Theme.of(context).colorScheme.primary),
                    title: Text(s.name),
                    subtitle: Text('${s.route}\n${s.summary}${s.origin != null ? ' · shipped by ${s.origin}' : ''}'),
                    isThreeLine: true,
                    trailing: s.overdue
                        ? const Chip(label: Text('Late'), visualDensity: VisualDensity.compact)
                        : const Icon(Icons.chevron_right),
                    onTap: () async {
                      await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => OperationDetailScreen(id: s.id)));
                      ref.invalidate(transitListProvider);
                    },
                  ),
                ),
              const SizedBox(height: 16),
              Text('Held in transit', style: Theme.of(context).textTheme.titleSmall),
              const SizedBox(height: 4),
              if (t.stock.isEmpty)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 24),
                  child: Center(child: Text('The Transit locations are empty.')),
                ),
              for (final r in t.stock)
                ListTile(
                  dense: true,
                  title: Text(r.productName),
                  subtitle: Text('${r.warehouse ?? r.locationCode}${r.lotName != null ? ' · ${r.lotName}' : ''}'),
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(r.quantityText, style: const TextStyle(fontWeight: FontWeight.w600)),
                      if (r.unclaimed > 0) Text('${r.unclaimedText} not expected', style: const TextStyle(fontSize: 11, color: AppColors.error)),
                    ],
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

class _Tile extends StatelessWidget {
  final String label;
  final String value;
  final bool warn;
  const _Tile({required this.label, required this.value, this.warn = false});

  @override
  Widget build(BuildContext context) => Expanded(
        child: Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: warn ? AppColors.error : Theme.of(context).dividerColor),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label, style: TextStyle(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
              const SizedBox(height: 2),
              Text(value, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
            ],
          ),
        ),
      );
}
