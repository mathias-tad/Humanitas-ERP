import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/scrap_models.dart';
import '../providers/scrap_providers.dart';
import 'lots_screen.dart';

/// Scrap (Home -> Quick Actions -> Scrap): recent scraps with their reason, who and what they cost.
/// To scrap, open a lot (or a product's stock on the web) and tap the location it is in.
class ScrapScreen extends ConsumerStatefulWidget {
  const ScrapScreen({super.key});

  @override
  ConsumerState<ScrapScreen> createState() => _ScrapScreenState();
}

class _ScrapScreenState extends ConsumerState<ScrapScreen> {
  String? _reason;

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('inventory') || !auth.hasPermission('view_scrap')) {
      return Scaffold(appBar: AppBar(title: const Text('Scrap')), body: const Center(child: Text('Access denied')));
    }
    final page = ref.watch(scrapListProvider(_reason));
    return Scaffold(
      appBar: AppBar(
        title: const Text('Scrap'),
        actions: [
          if (auth.hasPermission('view_inventory_lots'))
            IconButton(
              tooltip: 'Scrap from a lot',
              icon: const Icon(Icons.qr_code_2_outlined),
              onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const LotsScreen())),
            ),
        ],
      ),
      body: Column(
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(8, 8, 8, 4),
            child: Row(children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: ChoiceChip(label: const Text('All'), selected: _reason == null, onSelected: (_) => setState(() => _reason = null)),
              ),
              for (final r in scrapReasons.entries)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ChoiceChip(label: Text(r.value), selected: _reason == r.key, onSelected: (_) => setState(() => _reason = _reason == r.key ? null : r.key)),
                ),
            ]),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async => ref.invalidate(scrapListProvider(_reason)),
              child: page.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(children: [ProductsErrorView(error: e, onRetry: () => ref.invalidate(scrapListProvider(_reason)))]),
                data: (p) {
                  if (p.entries.isEmpty) {
                    return ListView(children: const [
                      SizedBox(height: 80),
                      Padding(padding: EdgeInsets.symmetric(horizontal: 32), child: Text('Nothing scrapped here.', textAlign: TextAlign.center)),
                    ]);
                  }
                  return ListView.separated(
                    padding: const EdgeInsets.only(bottom: 32),
                    itemCount: p.entries.length + 1,
                    separatorBuilder: (_, _) => const Divider(height: 1),
                    itemBuilder: (context, i) {
                      if (i == 0) {
                        return ListTile(
                          title: Text('${p.total} scrap${p.total == 1 ? '' : 's'}'),
                          trailing: p.value == null ? null : Text('Value ${p.value!.toStringAsFixed(2)}', style: const TextStyle(fontWeight: FontWeight.w600)),
                        );
                      }
                      final s = p.entries[i - 1];
                      return ListTile(
                        title: Text(s.reversed ? '${s.reference} (undone)' : s.reference),
                        subtitle: Text(s.subtitle),
                        isThreeLine: true,
                        trailing: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(s.quantityLabel, style: const TextStyle(fontWeight: FontWeight.w600)),
                            if (s.value != null) Text(s.value!.toStringAsFixed(2), style: const TextStyle(color: AppColors.textSecondaryLight, fontSize: 12)),
                          ],
                        ),
                      );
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

/// Scrap one stock line (a lot at a location): how many and why. Pops true when done.
class ScrapStockDialog extends ConsumerStatefulWidget {
  final String productId;
  final String locationId;
  final String? lotId;
  final String title;
  final double available;
  final bool serial;

  const ScrapStockDialog({
    super.key,
    required this.productId,
    required this.locationId,
    required this.title,
    required this.available,
    this.lotId,
    this.serial = false,
  });

  @override
  ConsumerState<ScrapStockDialog> createState() => _ScrapStockDialogState();
}

class _ScrapStockDialogState extends ConsumerState<ScrapStockDialog> {
  late final TextEditingController _qty = TextEditingController(text: widget.serial ? '1' : '');
  final _note = TextEditingController();
  String? _reason;
  String? _error;
  bool _busy = false;

  @override
  void dispose() {
    _qty.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final problem = scrapInputProblem(quantity: _qty.text, available: widget.available, reason: _reason, note: _note.text);
    if (problem != null) {
      setState(() => _error = problem);
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final note = _note.text.trim();
      await ref.read(scrapRepositoryProvider).scrap(
            productId: widget.productId,
            locationId: widget.locationId,
            lotId: widget.lotId,
            quantity: double.parse(_qty.text.replaceAll(',', '.')),
            reason: _reason!,
            notes: note.isEmpty ? null : note,
          );
      if (!mounted) return;
      ref.invalidate(scrapListProvider);
      Navigator.of(context).pop(true);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _error = e.toString();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text('Scrap from ${widget.title}'),
      content: SingleChildScrollView(
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          TextField(
            controller: _qty,
            enabled: !widget.serial,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]'))],
            decoration: InputDecoration(labelText: 'Quantity (up to ${widget.available == widget.available.roundToDouble() ? widget.available.toStringAsFixed(0) : widget.available})'),
          ),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            initialValue: _reason,
            decoration: const InputDecoration(labelText: 'Reason'),
            items: [for (final r in scrapReasons.entries) DropdownMenuItem(value: r.key, child: Text(r.value))],
            onChanged: (v) => setState(() => _reason = v),
          ),
          TextField(controller: _note, maxLines: 2, maxLength: 2000, decoration: const InputDecoration(labelText: 'Note')),
          if (_error != null) Text(_error!, style: const TextStyle(color: AppColors.error)),
        ]),
      ),
      actions: [
        TextButton(onPressed: _busy ? null : () => Navigator.of(context).pop(false), child: const Text('Cancel')),
        FilledButton(
          style: FilledButton.styleFrom(backgroundColor: AppColors.error),
          onPressed: _busy ? null : _save,
          child: const Text('Scrap'),
        ),
      ],
    );
  }
}
