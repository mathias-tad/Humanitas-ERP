import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/lot_models.dart';
import '../providers/lot_providers.dart';
import 'scrap_screen.dart';

/// One lot or serial number: its dates, where it is, where it came from and which customers got
/// it; quarantine, release, reject and recall for people allowed to.
class LotDetailScreen extends ConsumerStatefulWidget {
  final String lotId;
  final String title;

  const LotDetailScreen({super.key, required this.lotId, required this.title});

  @override
  ConsumerState<LotDetailScreen> createState() => _LotDetailScreenState();
}

class _LotDetailScreenState extends ConsumerState<LotDetailScreen> {
  bool _busy = false;

  static const _actionText = <String, String>{
    'quarantine': 'Quarantine',
    'release': 'Release',
    'reject': 'Reject',
    'recall': 'Recall',
    'end-recall': 'End recall',
  };

  Future<void> _act(String action) async {
    final needsReason = action == 'quarantine' || action == 'reject' || action == 'recall';
    final note = await showDialog<String>(
      context: context,
      builder: (_) => _ReasonDialog(title: _actionText[action] ?? action, required: needsReason),
    );
    if (note == null || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(lotRepositoryProvider).setQuality(widget.lotId, action, note: note.isEmpty ? null : note);
      if (!mounted) return;
      ref.invalidate(lotTraceProvider(widget.lotId));
      ref.invalidate(lotListProvider);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${_actionText[action]} done')));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  List<String> _actions(LotDetail d, bool canQuality, bool canRecall) {
    final q = d.lot.qualityState;
    return [
      if (canQuality && q == 'available') 'quarantine',
      if (canQuality && (q == 'quarantined' || q == 'rejected' || q == 'expired')) 'release',
      if (canQuality && q != 'rejected' && q != 'recalled') 'reject',
      if (canRecall && q != 'recalled') 'recall',
      if (canRecall && q == 'recalled') 'end-recall',
    ];
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final detail = ref.watch(lotTraceProvider(widget.lotId));
    final d = detail.asData?.value;
    final actions = d == null
        ? const <String>[]
        : _actions(d, auth.hasPermission('quarantine_inventory_lots'), auth.hasPermission('recall_inventory_lots'));
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.title),
        actions: [
          if (actions.isNotEmpty)
            PopupMenuButton<String>(
              enabled: !_busy,
              onSelected: _act,
              itemBuilder: (_) => [for (final a in actions) PopupMenuItem(value: a, child: Text(_actionText[a] ?? a))],
            ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(lotTraceProvider(widget.lotId)),
        child: detail.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => ListView(children: [ProductsErrorView(error: e, onRetry: () => ref.invalidate(lotTraceProvider(widget.lotId)))]),
          data: (loaded) => _LotBody(
            detail: loaded,
            canScrap: auth.hasPermission('create_scrap'),
            onScrapped: () => ref.invalidate(lotTraceProvider(widget.lotId)),
          ),
        ),
      ),
    );
  }
}

class _LotBody extends StatelessWidget {
  final LotDetail detail;
  final bool canScrap;
  final VoidCallback onScrapped;

  const _LotBody({required this.detail, required this.canScrap, required this.onScrapped});

  Future<void> _scrap(BuildContext context, LotStock s) async {
    final done = await showDialog<bool>(
      context: context,
      builder: (_) => ScrapStockDialog(
        productId: detail.lot.productId,
        locationId: s.locationId,
        lotId: detail.lot.id,
        title: s.locationCode,
        available: s.quantity,
        serial: detail.lot.isSerial,
      ),
    );
    if (done == true) {
      onScrapped();
      if (context.mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Scrapped')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = detail.lot;
    final statusColor = l.isBlocked ? Theme.of(context).colorScheme.error : (l.needsAttention ? AppColors.warning : AppColors.success);
    Widget row(String label, String? value) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 3),
          child: Row(children: [
            SizedBox(width: 110, child: Text(label, style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))),
            Expanded(child: Text(value ?? '—')),
          ]),
        );
    Widget header(String text) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
          child: Text(text, style: const TextStyle(fontWeight: FontWeight.w600)),
        );
    return ListView(
      padding: const EdgeInsets.only(bottom: 32),
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
          child: Row(children: [
            Expanded(child: Text('${l.isSerial ? 'Serial number' : 'Lot'} of ${l.productName ?? ''}', style: const TextStyle(fontSize: 15))),
            Chip(label: Text(l.statusLabel), labelStyle: TextStyle(color: statusColor), side: BorderSide(color: statusColor)),
          ]),
        ),
        if (l.qualityNote != null && l.qualityState != 'available')
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Text(l.qualityNote!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
          ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: Column(children: [
            row('On hand', l.onHandLabel),
            row('Expiry', [l.expiryDate ?? '—', ?expiryText(l.daysToExpiry)].join(' · ')),
            row('Best before', l.bestBeforeDate),
            row('Removal', l.removalDate),
            row('Alert', l.alertDate),
            row('Made on', l.manufactureDate),
            row('Reference', l.ref),
            row('Supplier', l.supplierName),
            if (l.notes != null) row('Notes', l.notes),
          ]),
        ),
        header('Where it is'),
        if (detail.stock.isEmpty)
          const Padding(padding: EdgeInsets.symmetric(horizontal: 16), child: Text('Nothing of it is in stock.'))
        else
          for (final s in detail.stock)
            ListTile(
              dense: true,
              title: Text(s.locationCode),
              subtitle: Text(s.warehouseName ?? ''),
              trailing: Text(s.quantityLabel),
              onTap: canScrap && s.quantity > 0 ? () => _scrap(context, s) : null,
            ),
        header('Came from'),
        if (detail.suppliers.isEmpty)
          const Padding(padding: EdgeInsets.symmetric(horizontal: 16), child: Text('No receipt recorded.'))
        else
          for (final p in detail.suppliers)
            ListTile(dense: true, title: Text(p.name), subtitle: Text(p.transfers.join(', ')), trailing: Text(p.quantityLabel)),
        header('Went to'),
        if (detail.customers.isEmpty)
          const Padding(padding: EdgeInsets.symmetric(horizontal: 16), child: Text('Not delivered to anyone yet.'))
        else
          for (final p in detail.customers)
            ListTile(dense: true, title: Text(p.name), subtitle: Text(p.transfers.join(', ')), trailing: Text(p.quantityLabel)),
        header('History'),
        for (final m in detail.moves)
          ListTile(
            dense: true,
            title: Text([m.document, ?m.partnerName].join(' · ')),
            subtitle: Text([?m.date, m.route].join(' · ')),
            trailing: Text(m.quantityLabel),
          ),
      ],
    );
  }
}

class _ReasonDialog extends StatefulWidget {
  final String title;
  final bool required;

  const _ReasonDialog({required this.title, required this.required});

  @override
  State<_ReasonDialog> createState() => _ReasonDialogState();
}

class _ReasonDialogState extends State<_ReasonDialog> {
  final _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.title),
      content: TextField(
        controller: _note,
        autofocus: true,
        maxLines: 3,
        maxLength: 1000,
        onChanged: (_) => setState(() {}),
        decoration: InputDecoration(labelText: widget.required ? 'Reason' : 'Note (optional)'),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Back')),
        FilledButton(
          onPressed: widget.required && _note.text.trim().isEmpty ? null : () => Navigator.of(context).pop(_note.text.trim()),
          child: Text(widget.title),
        ),
      ],
    );
  }
}
