import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/barcode_capture_screen.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/stocktake_models.dart';
import '../providers/stocktake_providers.dart';

/// Counting one stocktake: scan a location, then scan the products in it (each scan counts one;
/// a lot or serial number counts that lot), or type a quantity. Scanning keeps the camera open
/// until you go back. On a blind count the expected quantities stay hidden. Approvers review the
/// differences here too: approve (or give the first of two approvals), send it back with lines to
/// count again, or give the second approval.
class CountScreen extends ConsumerStatefulWidget {
  final String countId;

  const CountScreen({super.key, required this.countId});

  @override
  ConsumerState<CountScreen> createState() => _CountScreenState();
}

class _CountScreenState extends ConsumerState<CountScreen> {
  String? _locationId;
  String? _locationCode;
  String? _filter;
  bool _busy = false;

  CountLinesQuery get _query => CountLinesQuery(widget.countId, locationId: _locationId, filter: _filter);

  void _refresh() {
    ref.invalidate(countLinesProvider(_query));
    ref.invalidate(stocktakeProvider(widget.countId));
  }

  void _snack(BuildContext context, String message, {bool error = false}) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message), backgroundColor: error ? Theme.of(context).colorScheme.error : null));
  }

  /// Opens the camera again after every scan, until the person goes back.
  Future<void> _scanLoop() async {
    for (;;) {
      if (!mounted) return;
      final code = await Navigator.of(context).push<String>(
        MaterialPageRoute(builder: (_) => BarcodeCaptureScreen(title: _locationCode == null ? 'Scan the location' : 'Scan products in $_locationCode')),
      );
      if (code == null || !mounted) return;
      final ok = await _count(code);
      if (!ok) return;
    }
  }

  Future<bool> _count(String code) async {
    setState(() => _busy = true);
    try {
      final r = await ref.read(stocktakeRepositoryProvider).scan(widget.countId, code, locationId: _locationId);
      if (!mounted) return false;
      if (r.isLocation) {
        setState(() {
          _locationId = r.locationId;
          _locationCode = r.locationCode;
        });
        _snack(context, 'Counting in ${r.locationCode}');
      } else if (r.line != null) {
        final l = r.line!;
        _snack(context, '${l.productName}${l.lotName != null ? ' · ${l.lotName}' : ''}: ${qtyText(l.counted)}');
      }
      _refresh();
      return true;
    } catch (e) {
      if (mounted) _snack(context, e.toString(), error: true);
      return false;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _typeCode() async {
    final controller = TextEditingController();
    final code = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Enter a code'),
        content: TextField(
          controller: controller,
          autofocus: true,
          decoration: const InputDecoration(hintText: 'Location, barcode, SKU or serial'),
          onSubmitted: (v) => Navigator.pop(ctx, v),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, controller.text), child: const Text('Count')),
        ],
      ),
    );
    controller.dispose();
    if (!mounted || code == null || code.trim().isEmpty) return;
    await _count(code.trim());
  }

  Future<void> _edit(CountLine line) async {
    final controller = TextEditingController(text: line.counted == null ? '' : qtyText(line.counted));
    final value = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(line.productName),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text([line.locationCode, line.lotName].whereType<String>().join(' · ')),
            if (line.expected != null) Text('Expected: ${qtyText(line.expected)}', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant)),
            const SizedBox(height: 12),
            TextField(
              controller: controller,
              autofocus: true,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: const InputDecoration(labelText: 'Counted', hintText: 'Empty = not counted', border: OutlineInputBorder()),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, controller.text), child: const Text('Save')),
        ],
      ),
    );
    controller.dispose();
    if (value == null || !mounted) return;
    final text = value.trim();
    final qty = text.isEmpty ? null : double.tryParse(text.replaceAll(',', ''));
    if (text.isNotEmpty && (qty == null || qty < 0)) {
      _snack(context, 'A count is a number of 0 or more', error: true);
      return;
    }
    try {
      await ref.read(stocktakeRepositoryProvider).setCounted(widget.countId, line.id, qty);
      _refresh();
    } catch (e) {
      if (mounted) _snack(context, e.toString(), error: true);
    }
  }

  Future<void> _submit() async {
    try {
      await ref.read(stocktakeRepositoryProvider).submit(widget.countId);
      _refresh();
      ref.invalidate(openStocktakesProvider);
      if (mounted) _snack(context, 'Sent for review');
    } catch (e) {
      if (mounted) _snack(context, e.toString(), error: true);
    }
  }

  Future<bool> _confirm(String title, String message, String action) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: Text(message),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Back')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(action)),
        ],
      ),
    );
    return ok == true;
  }

  Future<void> _approve(Stocktake count) async {
    final firstOfTwo = count.approvalIsFirstOfTwo;
    final ok = await _confirm(
      firstOfTwo ? 'Approve ${count.name}?' : 'Post ${count.name}?',
      firstOfTwo
          ? 'This is the first of two approvals: nothing changes in stock yet, and a second, different approver must post it.'
          : 'Every counted line with a difference becomes a stock adjustment against what is on hand now. This cannot be undone.',
      firstOfTwo ? 'Approve' : 'Post',
    );
    if (!ok || !mounted) return;
    setState(() => _busy = true);
    try {
      final after = await ref.read(stocktakeRepositoryProvider).approve(widget.countId);
      _refresh();
      ref.invalidate(openStocktakesProvider);
      if (mounted) _snack(context, after.state == 'posted' ? 'Differences posted to stock' : 'First approval given; a second approver must post it');
    } catch (e) {
      if (mounted) _snack(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _approveFinal(Stocktake count) async {
    final ok = await _confirm('Give the second approval?', 'This posts the differences of ${count.name} to stock. It cannot be undone.', 'Approve and post');
    if (!ok || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(stocktakeRepositoryProvider).approveFinal(widget.countId);
      _refresh();
      ref.invalidate(openStocktakesProvider);
      if (mounted) _snack(context, 'Second approval given; differences posted to stock');
    } catch (e) {
      if (mounted) _snack(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// Send back: a reason, and the lines with a difference to count again.
  Future<void> _sendBack(Stocktake count) async {
    List<CountLine> diffs = const [];
    try {
      diffs = (await ref.read(stocktakeRepositoryProvider).lines(widget.countId, filter: 'variance')).items;
    } catch (_) {
      // The reason alone is enough to send it back.
    }
    if (!mounted) return;
    final result = await showDialog<(String, List<String>)>(
      context: context,
      builder: (ctx) => _SendBackDialog(countName: count.name, lines: diffs),
    );
    if (result == null || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(stocktakeRepositoryProvider).sendBack(widget.countId, result.$1, recountLineIds: result.$2);
      _refresh();
      ref.invalidate(openStocktakesProvider);
      if (mounted) _snack(context, result.$2.isEmpty ? 'Sent back for counting' : 'Sent back: ${result.$2.length} line${result.$2.length == 1 ? '' : 's'} to count again');
    } catch (e) {
      if (mounted) _snack(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget? _approvalBar(Stocktake? count, bool canApprove, bool canFinal) {
    if (count == null) return null;
    final sendBack = canApprove && (count.state == 'review' || count.state == 'approval');
    final approve = canApprove && count.inReview;
    if (!sendBack && !approve && !canFinal) return null;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
        child: Row(children: [
          if (sendBack)
            Expanded(
              child: OutlinedButton.icon(
                onPressed: _busy ? null : () => _sendBack(count),
                icon: const Icon(Icons.undo),
                label: const Text('Send back'),
              ),
            ),
          if (sendBack && (approve || canFinal)) const SizedBox(width: 8),
          if (approve)
            Expanded(
              child: FilledButton.icon(
                onPressed: _busy ? null : () => _approve(count),
                icon: const Icon(Icons.check_circle_outline),
                label: Text(count.approvalIsFirstOfTwo ? 'Approve (1 of 2)' : 'Approve & post'),
              ),
            ),
          if (canFinal)
            Expanded(
              child: FilledButton.icon(
                onPressed: _busy ? null : () => _approveFinal(count),
                icon: const Icon(Icons.verified_user_outlined),
                label: const Text('Second approval'),
              ),
            ),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final countAsync = ref.watch(stocktakeProvider(widget.countId));
    final count = countAsync.asData?.value;
    final canCount = count != null && count.isOpenForCounting && auth.hasPermission('count_stocktakes');
    final lines = ref.watch(countLinesProvider(_query));
    final canApprove = auth.hasPermission('approve_stocktakes');
    final canFinal = count != null && count.canApproveFinal(auth.user?.id, auth.hasPermission);
    return Scaffold(
      bottomNavigationBar: _approvalBar(count, canApprove, canFinal),
      appBar: AppBar(
        title: Text(count?.name ?? 'Stocktake'),
        actions: [
          if (canCount) IconButton(tooltip: 'Type a code', icon: const Icon(Icons.keyboard_outlined), onPressed: _busy ? null : _typeCode),
          if (count != null && count.state == 'counting' && auth.hasPermission('count_stocktakes'))
            TextButton(onPressed: _submit, child: const Text('Done')),
        ],
      ),
      floatingActionButton: canCount
          ? FloatingActionButton.extended(
              onPressed: _busy ? null : _scanLoop,
              icon: const Icon(Icons.qr_code_scanner),
              label: Text(_locationCode == null ? 'Scan location' : 'Scan in $_locationCode'),
            )
          : null,
      body: Column(
        children: [
          if (count != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text([count.where, count.stateLabel, if (count.expectedHidden) 'blind'].where((s) => s.isNotEmpty).join(' · ')),
                  const SizedBox(height: 6),
                  LinearProgressIndicator(value: count.progress, minHeight: 6),
                  SizedBox(height: 4),
                  Text(count.progressLabel, style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant)),
                  if (count.state == 'approval')
                    _Note(
                      color: AppColors.warning,
                      text: 'First approval by ${count.firstApprovedByName ?? 'an approver'}. A second, different approver must post it.'
                          '${canFinal ? '' : ' You cannot give the second approval.'}',
                    ),
                  if (count.inReview && count.approvalIsFirstOfTwo && canApprove)
                    const _Note(text: 'The differences reach the limit for a second approval: your approval sends it to a second approver.'),
                  if (count.state == 'counting' && count.rejectionReason != null)
                    _Note(color: Theme.of(context).colorScheme.error, text: 'Sent back${count.rejectedByName != null ? ' by ${count.rejectedByName}' : ''}: ${count.rejectionReason}'),
                ],
              ),
            ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(children: [
              if (_locationCode != null)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: InputChip(
                    avatar: const Icon(Icons.place_outlined, size: 18),
                    label: Text(_locationCode!),
                    onDeleted: () => setState(() {
                      _locationId = null;
                      _locationCode = null;
                    }),
                  ),
                ),
              for (final f in [
                (null, 'All'),
                ('uncounted', 'Not counted'),
                if (count?.expectedHidden == false) ('variance', 'Differences'),
                ('recount', 'Count again'),
              ])
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ChoiceChip(label: Text(f.$2), selected: _filter == f.$1, onSelected: (_) => setState(() => _filter = f.$1)),
                ),
            ]),
          ),
          if (_busy) const LinearProgressIndicator(minHeight: 2),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async => _refresh(),
              child: lines.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(children: [ProductsErrorView(error: e, onRetry: _refresh)]),
                data: (page) {
                  if (page.items.isEmpty) {
                    return ListView(children: [
                      const SizedBox(height: 60),
                      Center(child: Text(_locationCode == null ? 'Scan a location to start counting.' : 'Nothing here yet: scan the products.')),
                    ]);
                  }
                  return ListView.separated(
                    padding: const EdgeInsets.only(bottom: 96),
                    itemCount: page.items.length + (page.hasMore ? 1 : 0),
                    separatorBuilder: (_, _) => const Divider(height: 1),
                    itemBuilder: (context, i) {
                      if (i == page.items.length) {
                        return Padding(
                          padding: const EdgeInsets.all(12),
                          child: Center(child: Text('Showing ${page.items.length} of ${page.total}; narrow it with a location or a filter')),
                        );
                      }
                      final l = page.items[i];
                      final diff = varianceText(l.variance);
                      return ListTile(
                        leading: Icon(l.isCounted ? Icons.check_circle : Icons.radio_button_unchecked, color: l.isCounted ? AppColors.success : Theme.of(context).colorScheme.onSurfaceVariant),
                        title: Text(l.productName, overflow: TextOverflow.ellipsis),
                        subtitle: Text([
                          if (l.locationCode != null) l.locationCode!,
                          if (l.lotName != null) l.lotName!,
                          if (l.sku != null) l.sku!,
                          if (l.expected != null) 'expected ${qtyText(l.expected)}',
                          if (l.isUnexpected) 'found here',
                          if (l.recountRequested) 'count again',
                        ].join(' · ')),
                        trailing: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(qtyText(l.counted), style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                            if (diff.isNotEmpty && diff != '0')
                              Text(diff, style: TextStyle(color: (l.variance ?? 0) < 0 ? Theme.of(context).colorScheme.error : AppColors.success, fontSize: 12)),
                          ],
                        ),
                        onTap: canCount ? () => _edit(l) : null,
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

class _Note extends StatelessWidget {
  final String text;
  final Color? color;

  const _Note({required this.text, this.color});

  @override
  Widget build(BuildContext context) {
    final c = color ?? Theme.of(context).colorScheme.onSurfaceVariant;
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: c.withValues(alpha: 0.08),
        border: Border.all(color: c.withValues(alpha: 0.4)),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(text, style: const TextStyle(fontSize: 13)),
    );
  }
}

/// The reason for sending a count back and the lines with a difference to count again.
class _SendBackDialog extends StatefulWidget {
  final String countName;
  final List<CountLine> lines;

  const _SendBackDialog({required this.countName, required this.lines});

  @override
  State<_SendBackDialog> createState() => _SendBackDialogState();
}

class _SendBackDialogState extends State<_SendBackDialog> {
  final _reason = TextEditingController();
  final Set<String> _recount = {};

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text('Send ${widget.countName} back'),
      content: SizedBox(
        width: double.maxFinite,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            TextField(
              controller: _reason,
              autofocus: true,
              maxLength: 500,
              maxLines: 2,
              decoration: const InputDecoration(labelText: 'Why', border: OutlineInputBorder()),
              onChanged: (_) => setState(() {}),
            ),
            if (widget.lines.isNotEmpty) ...[
              const Text('Count again:', style: TextStyle(fontWeight: FontWeight.w600)),
              Flexible(
                child: ListView(
                  shrinkWrap: true,
                  children: [
                    for (final l in widget.lines)
                      CheckboxListTile(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        value: _recount.contains(l.id),
                        onChanged: (v) => setState(() => v == true ? _recount.add(l.id) : _recount.remove(l.id)),
                        title: Text(l.productName, overflow: TextOverflow.ellipsis),
                        subtitle: Text([if (l.locationCode != null) l.locationCode!, if (l.lotName != null) l.lotName!, varianceText(l.variance)].join(' · ')),
                      ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Back')),
        FilledButton(
          onPressed: _reason.text.trim().isEmpty ? null : () => Navigator.pop(context, (_reason.text.trim(), _recount.toList())),
          child: const Text('Send back'),
        ),
      ],
    );
  }
}
