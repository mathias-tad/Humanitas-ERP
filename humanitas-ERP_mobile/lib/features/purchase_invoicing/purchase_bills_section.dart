import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/printing/print_format.dart' show money;
import '../../core/providers/auth_provider.dart';
import '../invoicing/models/vendor_bill_models.dart';
import '../invoicing/providers/vendor_bills_providers.dart';
import '../invoicing/screens/vendor_bills_screen.dart';

/// Bills of a confirmed purchase order (Purchasing <-> Invoicing bridge): billing status, what is
/// billed and still to pay, the bills, and Create bill. Shown only with Invoicing.
class PurchaseBillsSection extends ConsumerStatefulWidget {
  final String orderId;
  const PurchaseBillsSection({super.key, required this.orderId});

  @override
  ConsumerState<PurchaseBillsSection> createState() => _PurchaseBillsSectionState();
}

class _PurchaseBillsSectionState extends ConsumerState<PurchaseBillsSection> {
  bool _busy = false;

  Future<void> _openBill(String id) async {
    await Navigator.of(context).push(MaterialPageRoute(builder: (_) => VendorBillDetailScreen(id: id)));
    if (mounted) ref.invalidate(orderBillsProvider(widget.orderId));
  }

  Future<void> _create() async {
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    try {
      final id = await ref.read(vendorBillsRepositoryProvider).createOrderBill(widget.orderId);
      messenger.showSnackBar(SnackBar(content: Text('Draft bill created')));
      ref.invalidate(orderBillsProvider(widget.orderId));
      if (mounted) await _openBill(id);
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e'), backgroundColor: errorColor));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('invoicing') || !auth.hasPermission('view_vendor_bills')) return const SizedBox.shrink();
    final data = ref.watch(orderBillsProvider(widget.orderId));
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const SizedBox(height: 16),
      Row(children: [
        Expanded(child: Text('Bills', style: Theme.of(context).textTheme.titleMedium)),
        if (data.hasValue) Chip(label: Text(data.value!.billingLabel)),
      ]),
      data.when(
        loading: () => LinearProgressIndicator(),
        error: (e, _) => Text('$e', style: TextStyle(color: Theme.of(context).colorScheme.error)),
        data: (d) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Billed ${money(d.amountBilled)} · still to pay ${money(d.amountToPay)}'),
          for (final b in d.bills)
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.receipt_long_outlined),
              title: Text(b.title),
              subtitle: Text([
                b.state == 'posted' ? (billPaymentLabels[b.paymentState] ?? '') : (billStateLabels[b.state] ?? b.state),
                if (b.matchState == 'exception') 'differences accepted',
              ].join(' · ')),
              trailing: Text(money(b.amountTotal)),
              onTap: () => _openBill(b.id),
            ),
          if (d.canCreate && auth.hasPermission('create_vendor_bills'))
            OutlinedButton.icon(onPressed: _busy ? null : _create, icon: const Icon(Icons.note_add_outlined), label: const Text('Create bill')),
        ]),
      ),
    ]);
  }
}
