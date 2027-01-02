import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/printing/print_format.dart';
import '../models/pos_models.dart';
import '../providers/pos_providers.dart';
import 'pos_receipt_pdf.dart';

/// Sales of a session whose final receipt waits for MoR.
final posMorPendingProvider =
    FutureProvider.autoDispose.family<PosMorPending, String>((ref, sessionId) async {
  return ref.watch(posRepositoryProvider).getMorPending(sessionId);
});

/// Shares (or prints) the final receipt of a sale. Only once MoR has registered it: the latest state
/// is read first, the print is recorded, and a reprint is marked as a copy. Returns false when the
/// sale still waits for MoR (the cashier is told why).
Future<bool> shareFinalPosReceipt(BuildContext context, WidgetRef ref, String orderId, String configId) async {
  final messenger = ScaffoldMessenger.of(context);
  final repo = ref.read(posRepositoryProvider);
  try {
    final order = await repo.getOrder(orderId);
    if (!order.receiptReady) {
      messenger.showSnackBar(SnackBar(
        content: Text('The receipt is printed once MoR registers the sale: ${order.morLabel ?? 'waiting for MoR'}'),
      ));
      return false;
    }
    final copy = await repo.markReceiptPrinted(orderId);
    PosConfig? config;
    try { config = await ref.read(posConfigProvider(configId).future); } catch (_) {}
    await shareReceiptPdf(PosReceiptData(
      companyName: config?.receiptHeader ?? config?.name ?? 'Company',
      order: order,
      change: double.tryParse(order.amountReturn) ?? 0,
      paperSize: config?.receiptPaperSize ?? '80mm',
      copy: copy,
    ));
    return true;
  } catch (e) {
    messenger.showSnackBar(SnackBar(content: Text('$e')));
    return false;
  }
}

/// App-bar button with the number of sales waiting for MoR; hidden when there are none.
class PosMorPendingButton extends ConsumerStatefulWidget {
  final String sessionId;
  final String configId;
  const PosMorPendingButton({super.key, required this.sessionId, required this.configId});

  @override
  ConsumerState<PosMorPendingButton> createState() => _PosMorPendingButtonState();
}

class _PosMorPendingButtonState extends ConsumerState<PosMorPendingButton> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 15), (_) {
      if (mounted) ref.invalidate(posMorPendingProvider(widget.sessionId));
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final count = ref.watch(posMorPendingProvider(widget.sessionId)).valueOrNull?.count ?? 0;
    if (count == 0) return const SizedBox.shrink();
    return IconButton(
      tooltip: 'Receipts waiting for MoR',
      icon: Badge(label: Text('$count'), child: const Icon(Icons.receipt_long)),
      onPressed: () => showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        builder: (_) => PosMorPendingSheet(sessionId: widget.sessionId, configId: widget.configId),
      ),
    );
  }
}

/// What still waits for MoR, and registered sales whose receipt is still to print.
class PosMorPendingSheet extends ConsumerWidget {
  final String sessionId;
  final String configId;
  const PosMorPendingSheet({super.key, required this.sessionId, required this.configId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final pending = ref.watch(posMorPendingProvider(sessionId));
    return DraggableScrollableSheet(
      initialChildSize: 0.7,
      minChildSize: 0.4,
      maxChildSize: 0.95,
      expand: false,
      builder: (context, scroll) => Padding(
        padding: const EdgeInsets.all(16),
        child: pending.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (e, _) => Center(child: Text('$e')),
          data: (p) => ListView(
            controller: scroll,
            children: [
              Text('Receipts waiting for MoR', style: theme.textTheme.titleLarge),
              const SizedBox(height: 4),
              Text(
                'Sales go on while MoR does not answer. A final receipt is printed only once MoR has registered the sale.',
                style: theme.textTheme.bodySmall,
              ),
              const SizedBox(height: 12),
              Text('Registered, receipt not printed yet (${p.ready.length})', style: theme.textTheme.titleSmall),
              if (p.ready.isEmpty) const ListTile(title: Text('Nothing to print')),
              ...p.ready.map((o) => ListTile(
                    title: Text(o.name),
                    subtitle: Text('IRN ${o.irn}', maxLines: 1, overflow: TextOverflow.ellipsis),
                    trailing: TextButton.icon(
                      icon: const Icon(Icons.print),
                      label: const Text('Receipt'),
                      onPressed: () async {
                        await shareFinalPosReceipt(context, ref, o.id, configId);
                        ref.invalidate(posMorPendingProvider(sessionId));
                      },
                    ),
                  )),
              const Divider(),
              Text('Waiting for MoR (${p.waiting.length})', style: theme.textTheme.titleSmall),
              if (p.waiting.isEmpty) const ListTile(title: Text('Every sale of this session is registered with MoR')),
              ...p.waiting.map((o) => ListTile(
                    title: Text('${o.name} · ${money(double.tryParse(o.amountTotal) ?? 0)} ETB'),
                    subtitle: Text(
                      o.morLabel ?? 'Waiting for MoR',
                      style: TextStyle(color: o.morProblem ? theme.colorScheme.error : AppColors.warning),
                    ),
                  )),
            ],
          ),
        ),
      ),
    );
  }
}
