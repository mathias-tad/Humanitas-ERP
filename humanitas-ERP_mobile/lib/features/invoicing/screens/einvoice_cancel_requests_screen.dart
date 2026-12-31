import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/printing/print_format.dart' show money;
import '../../../core/providers/auth_provider.dart';
import '../models/cancel_request_models.dart';
import '../providers/invoicing_providers.dart';

/// Cancellations at MoR that wait for a second person (featureslist §39): the approver approves
/// (the documents are cancelled at MoR now) or rejects; the person who asked can withdraw.
class EinvoiceCancelRequestsScreen extends ConsumerStatefulWidget {
  const EinvoiceCancelRequestsScreen({super.key});

  @override
  ConsumerState<EinvoiceCancelRequestsScreen> createState() => _EinvoiceCancelRequestsScreenState();
}

class _EinvoiceCancelRequestsScreenState extends ConsumerState<EinvoiceCancelRequestsScreen> {
  bool _all = false;
  bool _busy = false;

  Future<void> _decide(CancelRequest r, String action) async {
    String? note;
    if (action != 'withdraw') {
      // The dialog owns its text box, so it lives until the dialog has finished closing.
      final answer = await showDialog<String>(context: context, builder: (_) => _DecisionDialog(request: r, approve: action == 'approve'));
      if (answer == null) return;
      note = answer;
    }
    if (!mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _busy = true);
    try {
      final res = await ref.read(invoicingRepositoryProvider).decideCancelRequest(r.id, action, note: (note ?? '').isEmpty ? null : note);
      final failed = (res['failed'] as List?) ?? const [];
      messenger.showSnackBar(SnackBar(
        content: Text(action == 'approve'
            ? (failed.isEmpty ? 'Cancelled at MoR' : 'Not all cancelled: ${failed.map((f) => (f as Map)['message']).join('; ')}')
            : action == 'reject'
                ? '${r.number} rejected'
                : '${r.number} withdrawn'),
      ));
      ref.invalidate(cancelRequestsProvider);
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('$e'), backgroundColor: AppColors.error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final me = auth.user?.id;
    final canApprove = auth.hasPermission('approve_einvoice_cancellations');
    final q = ref.watch(cancelRequestsProvider(_all ? null : 'pending'));
    return Scaffold(
      appBar: AppBar(title: const Text('E-invoice cancellations')),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
          child: SegmentedButton<bool>(
            segments: const [
              ButtonSegment(value: false, label: Text('Waiting')),
              ButtonSegment(value: true, label: Text('All')),
            ],
            selected: {_all},
            onSelectionChanged: (s) => setState(() => _all = s.first),
          ),
        ),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () async => ref.invalidate(cancelRequestsProvider),
            child: q.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ListView(children: [Padding(padding: const EdgeInsets.all(24), child: Text('$e'))]),
              data: (rows) => rows.isEmpty
                  ? ListView(children: [
                      Padding(
                        padding: const EdgeInsets.all(24),
                        child: Text(_all ? 'No cancellation requests yet.' : 'Nothing is waiting for approval.', textAlign: TextAlign.center),
                      ),
                    ])
                  : ListView.separated(
                      padding: const EdgeInsets.all(12),
                      itemCount: rows.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 8),
                      itemBuilder: (_, i) {
                        final r = rows[i];
                        final mine = r.requestedBy != null && r.requestedBy == me;
                        return Card(
                          child: Padding(
                            padding: const EdgeInsets.all(12),
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Row(children: [
                                Expanded(child: Text(r.number, style: Theme.of(context).textTheme.titleSmall)),
                                Text(r.stateLabel, style: Theme.of(context).textTheme.bodySmall),
                              ]),
                              const SizedBox(height: 4),
                              Text('Reason ${r.reasonCode}: ${r.reasonLabel ?? ''}${(r.remark ?? '').isNotEmpty ? ' — ${r.remark}' : ''}',
                                  style: Theme.of(context).textTheme.bodySmall),
                              Text('Asked by ${r.requestedByName ?? '—'}', style: Theme.of(context).textTheme.bodySmall),
                              const SizedBox(height: 4),
                              for (final d in r.documents)
                                Text('${d.name} · ${d.customerName ?? '—'} · ${money(d.amountTotal)} ${d.currency}'),
                              if (r.decidedByName != null)
                                Text('${r.decidedByName}${(r.decisionNote ?? '').isNotEmpty ? ': ${r.decisionNote}' : ''}',
                                    style: Theme.of(context).textTheme.bodySmall),
                              if (r.pending) ...[
                                const SizedBox(height: 8),
                                Wrap(spacing: 8, children: [
                                  if (canApprove && !mine) ...[
                                    FilledButton(
                                      style: FilledButton.styleFrom(minimumSize: const Size(0, 40)),
                                      onPressed: _busy ? null : () => _decide(r, 'approve'),
                                      child: const Text('Approve'),
                                    ),
                                    OutlinedButton(
                                      style: OutlinedButton.styleFrom(minimumSize: const Size(0, 40)),
                                      onPressed: _busy ? null : () => _decide(r, 'reject'),
                                      child: const Text('Reject'),
                                    ),
                                  ],
                                  if (mine)
                                    OutlinedButton(
                                      style: OutlinedButton.styleFrom(minimumSize: const Size(0, 40)),
                                      onPressed: _busy ? null : () => _decide(r, 'withdraw'),
                                      child: const Text('Withdraw'),
                                    ),
                                ]),
                              ],
                            ]),
                          ),
                        );
                      },
                    ),
            ),
          ),
        ),
      ]),
    );
  }
}

class _DecisionDialog extends StatefulWidget {
  final CancelRequest request;
  final bool approve;
  const _DecisionDialog({required this.request, required this.approve});

  @override
  State<_DecisionDialog> createState() => _DecisionDialogState();
}

class _DecisionDialogState extends State<_DecisionDialog> {
  final _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final r = widget.request;
    return AlertDialog(
      title: Text(widget.approve ? 'Cancel ${r.documents.length} document(s) at MoR?' : 'Reject ${r.number}?'),
      content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (widget.approve) Text('MoR cancels them now with reason ${r.reasonCode} (${r.reasonLabel ?? ''}). This cannot be undone.'),
        TextField(key: const Key('cxr-note'), controller: _note, maxLength: 500, decoration: const InputDecoration(labelText: 'Note (optional)')),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Back')),
        FilledButton(onPressed: () => Navigator.of(context).pop(_note.text.trim()), child: Text(widget.approve ? 'Approve' : 'Reject')),
      ],
    );
  }
}
