import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../../core/widgets/dual_date_picker.dart';
import '../models/eims_reports.dart';
import '../providers/invoicing_providers.dart';
import '../repositories/invoicing_repository.dart';

final _money = NumberFormat('#,##0.00');

/// Accounting -> E-invoice register: documents sent to MoR (IRN, status, counter) and the daily
/// X/Z summary per source system. Days are MoR's (Ethiopian time).
class EinvoiceRegisterScreen extends ConsumerWidget {
  const EinvoiceRegisterScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('einvoicing') || !auth.hasPermission('view_einvoice_reports')) {
      return Scaffold(
        appBar: AppBar(title: const Text('E-invoice register')),
        body: const Center(child: Padding(
          padding: EdgeInsets.all(24),
          child: Text('E-invoicing is not on for this company, or you may not see its reports.', textAlign: TextAlign.center),
        )),
      );
    }
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('E-invoice register'),
          bottom: const TabBar(tabs: [Tab(text: 'Register'), Tab(text: 'Daily X/Z')]),
        ),
        body: const TabBarView(children: [_RegisterTab(), _DailyTab()]),
      ),
    );
  }
}

class _RegisterTab extends ConsumerStatefulWidget {
  const _RegisterTab();

  @override
  ConsumerState<_RegisterTab> createState() => _RegisterTabState();
}

class _RegisterTabState extends ConsumerState<_RegisterTab> {
  final _items = <RegisterRow>[];
  final _scroll = ScrollController();
  String? _status;
  String _search = '';
  int _page = 1;
  int _total = 0;
  double _netTotal = 0;
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _scroll.addListener(() {
      if (_scroll.position.pixels > _scroll.position.maxScrollExtent - 300) _load();
    });
    _load(reset: true);
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load({bool reset = false}) async {
    if (_loading || (!reset && _items.length >= _total && _total > 0)) return;
    setState(() {
      _loading = true;
      _error = null;
      if (reset) {
        _items.clear();
        _page = 1;
      }
    });
    try {
      final page = await ref.read(invoicingRepositoryProvider).einvoiceRegister(status: _status, search: _search, page: _page);
      if (!mounted) return;
      setState(() {
        _items.addAll(page.items);
        _total = page.total;
        _netTotal = page.netTotal;
        _page++;
      });
    } on InvoicingApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Color _tone(BuildContext context, String status) => switch (status) {
        'registered' => AppColors.success,
        'refused' => Theme.of(context).colorScheme.error,
        'queued' || 'pending' => AppColors.warning,
        _ => Theme.of(context).colorScheme.onSurfaceVariant,
      };

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 4),
          child: TextField(
            decoration: const InputDecoration(
              prefixIcon: Icon(Icons.search), hintText: 'Document, IRN, buyer, TIN', border: OutlineInputBorder(), isDense: true),
            textInputAction: TextInputAction.search,
            onSubmitted: (v) {
              _search = v;
              _load(reset: true);
            },
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
          child: Row(
            children: [
              for (final s in [null, ...registerStatusLabels.keys])
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ChoiceChip(
                    label: Text(s == null ? 'All' : registerStatusLabels[s]!),
                    selected: _status == s,
                    onSelected: (_) {
                      _status = s;
                      _load(reset: true);
                    },
                  ),
                ),
            ],
          ),
        ),
        if (_total > 0)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
            child: Row(children: [
              Text('$_total documents', style: Theme.of(context).textTheme.bodySmall),
              const Spacer(),
              Text('Net registered ${_money.format(_netTotal)}', style: Theme.of(context).textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w600)),
            ]),
          ),
        if (_error != null) Padding(padding: const EdgeInsets.all(12), child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () => _load(reset: true),
            child: ListView.separated(
              controller: _scroll,
              physics: const AlwaysScrollableScrollPhysics(),
              itemCount: _items.length + (_loading ? 1 : 0) + (_items.isEmpty && !_loading ? 1 : 0),
              separatorBuilder: (_, _) => const Divider(height: 1),
              itemBuilder: (context, i) {
                if (_items.isEmpty && !_loading) {
                  return const Padding(padding: EdgeInsets.all(32), child: Center(child: Text('No document matches.')));
                }
                if (i >= _items.length) return const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()));
                final r = _items[i];
                return ListTile(
                  title: Text('${r.name} · ${r.documentLabel}'),
                  subtitle: Text([
                    ?r.morDay,
                    ?r.customerName,
                    if (r.irn != null) 'IRN ${r.irn!.length > 16 ? '${r.irn!.substring(0, 16)}…' : r.irn}',
                    if (r.errorCode != null && r.status != 'registered') '${r.errorCode}: ${r.errorMessage ?? ''}',
                  ].join('\n')),
                  isThreeLine: true,
                  trailing: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(_money.format(r.total), style: const TextStyle(fontWeight: FontWeight.w600)),
                      Text(r.statusLabel, style: TextStyle(fontSize: 12, color: _tone(context, r.status))),
                    ],
                  ),
                );
              },
            ),
          ),
        ),
      ],
    );
  }
}

class _DailyTab extends ConsumerStatefulWidget {
  const _DailyTab();

  @override
  ConsumerState<_DailyTab> createState() => _DailyTabState();
}

class _DailyTabState extends ConsumerState<_DailyTab> {
  DateTime? _day;
  Future<DailySummary>? _summary;

  @override
  void initState() {
    super.initState();
    _summary = _fetch();
  }

  Future<DailySummary> _fetch() {
    final d = _day == null ? null : DateFormat('yyyy-MM-dd').format(_day!);
    return ref.read(invoicingRepositoryProvider).einvoiceDaily(date: d);
  }

  void _reload() {
    final next = _fetch();
    setState(() {
      _summary = next;
    });
  }

  Future<void> _pick() async {
    final now = DateTime.now();
    final d = await showAppDatePicker(context: context, initialDate: _day ?? now, firstDate: DateTime(now.year - 10), lastDate: now);
    if (d == null || !mounted) return;
    _day = d;
    _reload();
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<DailySummary>(
      future: _summary,
      builder: (context, snap) {
        if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        if (snap.hasError) {
          return Center(child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text(snap.error.toString(), style: TextStyle(color: Theme.of(context).colorScheme.error)),
          ));
        }
        final s = snap.data!;
        return RefreshIndicator(
          onRefresh: () async => _reload(),
          child: ListView(
            padding: const EdgeInsets.all(12),
            children: [
              Row(children: [
                Expanded(child: Text('${s.title}\n${s.date}', style: Theme.of(context).textTheme.titleSmall)),
                OutlinedButton.icon(
                  // The app theme makes buttons full width; in a row it needs a normal minimum size.
                  style: OutlinedButton.styleFrom(minimumSize: const Size(0, 40)),
                  onPressed: _pick,
                  icon: const Icon(Icons.event_outlined),
                  label: const Text('Day'),
                ),
              ]),
              const SizedBox(height: 8),
              if (s.systems.isEmpty) const Padding(padding: EdgeInsets.all(24), child: Center(child: Text('Nothing was sent to MoR on this day.'))),
              for (final sys in s.systems) _SystemCard(sys: sys),
            ],
          ),
        );
      },
    );
  }
}

class _SystemCard extends StatelessWidget {
  final DailySystem sys;
  const _SystemCard({required this.sys});

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    Widget row(String a, String b, {bool bold = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Row(children: [Expanded(child: Text(a)), Text(b, style: bold ? const TextStyle(fontWeight: FontWeight.w600) : null)]),
        );
    return Card(
      margin: const EdgeInsets.only(bottom: 12),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Source system ${sys.systemNumber ?? '(not set)'}', style: t.titleSmall),
            if (sys.firstCounter != null) Text('Counters ${sys.firstCounter} to ${sys.lastCounter}', style: t.bodySmall),
            const Divider(),
            row('Registered documents', '${sys.registered}'),
            row('Net before tax', _money.format(sys.netUntaxed)),
            row('Net tax', _money.format(sys.netTax)),
            row('Net total', _money.format(sys.netTotal), bold: true),
            if (sys.waiting > 0)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text('Still to settle: ${sys.ready} waiting, ${sys.queued} in the WORM queue, ${sys.refused} refused',
                    style: const TextStyle(color: AppColors.warning)),
              ),
            const Divider(),
            for (final d in sys.documents) row('${d.label} × ${d.registered}', _money.format(d.total)),
            if (sys.taxes.isNotEmpty) ...[
              const Divider(),
              for (final x in sys.taxes) row('${x.taxCode} on ${_money.format(x.base)}', _money.format(x.tax)),
            ],
            if (sys.receipts.isNotEmpty) ...[
              const Divider(),
              for (final x in sys.receipts) row('${x.mode} × ${x.registered}', _money.format(x.collected)),
              row('Collected', _money.format(sys.collected), bold: true),
            ],
          ],
        ),
      ),
    );
  }
}
