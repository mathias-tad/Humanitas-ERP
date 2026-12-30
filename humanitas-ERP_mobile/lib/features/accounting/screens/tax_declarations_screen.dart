import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/calendar_preference_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/accounting_models.dart' show formatEtb;
import '../models/tax_declaration_models.dart';
import '../providers/accounting_providers.dart';

/// Accounting -> Tax tab: the month's VAT return or withholding declaration, its result and warnings,
/// and the documents behind each line. Saving and filing are done on the web.
class TaxTab extends ConsumerStatefulWidget {
  const TaxTab({super.key});

  @override
  ConsumerState<TaxTab> createState() => _TaxTabState();
}

class _TaxTabState extends ConsumerState<TaxTab> {
  ({int year, int month})? _month;
  String _kind = 'vat';

  void _invalidateCurrent(({String from, String to}) key) {
    switch (_kind) {
      case 'vat': ref.invalidate(vatReturnProvider(key));
      case 'wht': ref.invalidate(withholdingReturnProvider(key));
      case 'tot': ref.invalidate(totReturnProvider(key));
      case 'excise': ref.invalidate(exciseReturnProvider(key));
      case 'profit': ref.invalidate(profitTaxReturnProvider(key));
    }
  }

  @override
  Widget build(BuildContext context) {
    final cal = ref.watch(calendarPreferenceProvider);
    final month = _month ?? lastTaxMonth(cal, DateTime.now());
    final period = taxPeriod(cal, month.year, month.month);
    final key = (from: period.from, to: period.to);
    return RefreshIndicator(
      onRefresh: () async => _invalidateCurrent(key),
      child: ListView(
        padding: const EdgeInsets.all(12),
        children: [
          Row(
            children: [
              IconButton(
                tooltip: 'Previous month',
                icon: const Icon(Icons.chevron_left),
                onPressed: () => setState(() => _month = shiftTaxMonth(month.year, month.month, -1)),
              ),
              Expanded(
                child: Column(
                  children: [
                    Text(period.label, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                    Text(period.other, style: Theme.of(context).textTheme.bodySmall),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Next month',
                icon: const Icon(Icons.chevron_right),
                onPressed: () => setState(() => _month = shiftTaxMonth(month.year, month.month, 1)),
              ),
            ],
          ),
          const SizedBox(height: 8),
          SegmentedButton<String>(
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(value: 'vat', label: Text('VAT', style: TextStyle(fontSize: 11))),
              ButtonSegment(value: 'wht', label: Text('WHT', style: TextStyle(fontSize: 11))),
              ButtonSegment(value: 'tot', label: Text('TOT', style: TextStyle(fontSize: 11))),
              ButtonSegment(value: 'excise', label: Text('Excise', style: TextStyle(fontSize: 11))),
              ButtonSegment(value: 'profit', label: Text('Profit', style: TextStyle(fontSize: 11))),
            ],
            selected: {_kind},
            onSelectionChanged: (s) => setState(() => _kind = s.first),
          ),
          const SizedBox(height: 12),
          if (_kind == 'vat')
            ref.watch(vatReturnProvider(key)).when(
                  loading: () => const _Loading(),
                  error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(vatReturnProvider(key))),
                  data: (r) => _VatView(r: r, period: period),
                )
          else if (_kind == 'wht')
            ref.watch(withholdingReturnProvider(key)).when(
                  loading: () => const _Loading(),
                  error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(withholdingReturnProvider(key))),
                  data: (w) => _WithholdingView(w: w),
                )
          else if (_kind == 'tot')
            ref.watch(totReturnProvider(key)).when(
                  loading: () => const _Loading(),
                  error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(totReturnProvider(key))),
                  data: (t) => _TotView(t: t),
                )
          else if (_kind == 'excise')
            ref.watch(exciseReturnProvider(key)).when(
                  loading: () => const _Loading(),
                  error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(exciseReturnProvider(key))),
                  data: (x) => _ExciseViewWidget(x: x),
                )
          else
            ref.watch(profitTaxReturnProvider(key)).when(
                  loading: () => const _Loading(),
                  error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(profitTaxReturnProvider(key))),
                  data: (p) => _ProfitTaxViewWidget(p: p),
                ),
        ],
      ),
    );
  }
}

class _Loading extends StatelessWidget {
  const _Loading();
  @override
  Widget build(BuildContext context) => const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()));
}

class _Status extends StatelessWidget {
  final String? company;
  final DeclarationSummary? declaration;
  final bool filed;
  const _Status({this.company, this.declaration, required this.filed});

  @override
  Widget build(BuildContext context) {
    final text = filed
        ? 'Filed${declaration?.reference != null ? ' · MoR ${declaration!.reference}' : ''}'
        : declaration != null
            ? 'Draft saved'
            : 'Not saved yet';
    final color = filed ? AppColors.success : (declaration != null ? AppColors.info : Theme.of(context).colorScheme.outline);
    return Wrap(
      spacing: 8,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        if (company != null) Text(company!, style: const TextStyle(fontWeight: FontWeight.w600)),
        Chip(
          label: Text(text),
          visualDensity: VisualDensity.compact,
          side: BorderSide(color: color),
          labelStyle: TextStyle(color: color, fontWeight: FontWeight.w600, fontSize: 12),
        ),
      ],
    );
  }
}

class _Warnings extends StatelessWidget {
  final List<String> warnings;
  const _Warnings(this.warnings);
  @override
  Widget build(BuildContext context) => Column(
        children: [
          for (final w in warnings)
            Card(
              color: AppColors.warning.withValues(alpha: 0.12),
              child: ListTile(dense: true, leading: const Icon(Icons.warning_amber_rounded, color: AppColors.warning), title: Text(w)),
            ),
        ],
      );
}

class _Result extends StatelessWidget {
  final String label;
  final double value;
  final Color color;
  const _Result({required this.label, required this.value, required this.color});
  @override
  Widget build(BuildContext context) => Card(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: color, width: 1.5)),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Expanded(child: Text(label, style: const TextStyle(fontWeight: FontWeight.w600))),
              Text(formatEtb(value), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
            ],
          ),
        ),
      );
}

class _VatView extends StatelessWidget {
  final VatReturnView r;
  final TaxPeriod period;
  const _VatView({required this.r, required this.period});

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _Status(company: r.companyName, declaration: r.declaration, filed: r.filed),
        if (!r.filed) _Warnings(r.warnings),
        r.payable > 0
            ? _Result(label: 'VAT payable', value: r.payable, color: AppColors.primary)
            : _Result(label: 'Credit carried forward', value: r.creditCarriedForward, color: AppColors.success),
        Card(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Column(
              children: [
                _Figure('Output VAT', r.outputVat),
                _Figure('Input VAT claimed', r.inputVat),
                _Figure('Credits (withheld, brought forward)', r.creditsTotal),
                if (r.ledgerChecked)
                  Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Row(
                      children: [
                        Icon(r.ledgerAgrees ? Icons.check_circle : Icons.error_outline, size: 16, color: r.ledgerAgrees ? AppColors.success : AppColors.error),
                        const SizedBox(width: 6),
                        Expanded(child: Text(r.ledgerAgrees ? 'The ledger agrees with the documents' : 'The ledger does not agree: check on the web', style: Theme.of(context).textTheme.bodySmall)),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ),
        _Section(title: 'Sales and output VAT', lines: r.output, period: period),
        _Section(title: 'Purchases and input VAT', lines: r.input, period: period),
        _Section(title: 'Credits', lines: r.credits, period: period),
        if (r.turnover.isNotEmpty) _Section(title: 'Turnover tax (separate return)', lines: r.turnover, period: period),
        const Padding(
          padding: EdgeInsets.all(8),
          child: Text('Adjustments, saving and filing are on the web: Accounting -> Tax Declarations.', textAlign: TextAlign.center),
        ),
      ],
    );
  }
}

class _Figure extends StatelessWidget {
  final String label;
  final double value;
  const _Figure(this.label, this.value);
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(children: [Expanded(child: Text(label)), Text(formatEtb(value), style: const TextStyle(fontWeight: FontWeight.w600))]),
      );
}

class _Section extends StatelessWidget {
  final String title;
  final List<ReturnLine> lines;
  final TaxPeriod period;
  const _Section({required this.title, required this.lines, required this.period});

  @override
  Widget build(BuildContext context) => Card(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 4), child: Text(title, style: const TextStyle(fontWeight: FontWeight.w700))),
            for (final l in lines)
              ListTile(
                dense: true,
                title: Text(l.label),
                subtitle: l.base == null ? null : Text('Value ${formatEtb(l.base!)}${l.manual ? ' · typed in' : ''}'),
                trailing: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(formatEtb(l.tax ?? 0), style: const TextStyle(fontWeight: FontWeight.w600)),
                    if (l.openable) const Icon(Icons.chevron_right, size: 18),
                  ],
                ),
                onTap: l.openable
                    ? () => showModalBottomSheet<void>(
                          context: context,
                          isScrollControlled: true,
                          builder: (_) => _DocumentsSheet(line: l, period: period),
                        )
                    : null,
              ),
          ],
        ),
      );
}

class _DocumentsSheet extends ConsumerWidget {
  final ReturnLine line;
  final TaxPeriod period;
  const _DocumentsSheet({required this.line, required this.period});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final key = (key: line.key, from: period.from, to: period.to);
    final docs = ref.watch(taxDocumentsProvider(key));
    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.6,
      builder: (context, controller) => docs.when(
        loading: () => const _Loading(),
        error: (e, _) => ProductsErrorView(error: e, onRetry: () => ref.invalidate(taxDocumentsProvider(key))),
        data: (list) => ListView(
          controller: controller,
          padding: const EdgeInsets.all(12),
          children: [
            Text(line.label, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
            Text('${list.length} document(s) · ${period.label}', style: Theme.of(context).textTheme.bodySmall),
            const Divider(),
            for (final d in list)
              ListTile(
                dense: true,
                title: Text(d.name),
                subtitle: Text('${d.date} · ${d.partnerName ?? ''}${d.partnerTin != null ? ' · TIN ${d.partnerTin}' : ''}'),
                trailing: Text(formatEtb(d.tax), style: const TextStyle(fontWeight: FontWeight.w600)),
              ),
          ],
        ),
      ),
    );
  }
}

class _WithholdingView extends StatelessWidget {
  final WithholdingView w;
  const _WithholdingView({required this.w});

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _Status(company: w.companyName, declaration: w.declaration, filed: w.filed),
          if (!w.filed) _Warnings(w.warnings),
          _Result(label: 'Withholding to pay', value: w.payable, color: AppColors.primary),
          Card(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Column(children: [_Figure('Value withheld on', w.base), _Figure('Withheld on ${w.certificates.length} certificate(s)', w.withheld)]),
            ),
          ),
          Card(
            child: Column(
              children: [
                if (w.certificates.isEmpty) const Padding(padding: EdgeInsets.all(16), child: Text('No certificates this month.')),
                for (final c in w.certificates)
                  ListTile(
                    dense: true,
                    title: Text(c.number ?? '—'),
                    subtitle: Text('${c.date} · ${c.vendorName ?? ''}${c.vendorTin != null ? ' · TIN ${c.vendorTin}' : ' · TIN missing'}'),
                    trailing: Text(formatEtb(c.withheld), style: const TextStyle(fontWeight: FontWeight.w600)),
                  ),
              ],
            ),
          ),
        ],
      );
}

class _TotView extends StatelessWidget {
  final TotView t;
  const _TotView({required this.t});

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _Status(company: t.companyName, declaration: null, filed: t.filed),
          _Result(label: 'TOT payable', value: t.payable, color: AppColors.primary),
          Card(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Column(children: [
                _Figure('Gross revenue', t.grossRevenue),
                _Figure('TOT rate', t.rate),
                _Figure('Tax due', t.taxDue),
              ]),
            ),
          ),
          const Padding(
            padding: EdgeInsets.all(8),
            child: Text('Filing is done on the web: Accounting -> Tax Declarations -> TOT.', textAlign: TextAlign.center),
          ),
        ],
      );
}

class _ExciseViewWidget extends StatelessWidget {
  final ExciseView x;
  const _ExciseViewWidget({required this.x});

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _Status(company: x.companyName, declaration: null, filed: x.filed),
          _Result(label: 'Excise payable', value: x.payable, color: AppColors.primary),
          Card(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Column(children: [
                _Figure('Excise base', x.exciseBase),
                _Figure('Excise amount', x.exciseAmount),
              ]),
            ),
          ),
          if (x.lines.isNotEmpty)
            Card(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Padding(padding: EdgeInsets.fromLTRB(16, 12, 16, 4), child: Text('Excise lines', style: TextStyle(fontWeight: FontWeight.w700))),
                  for (final l in x.lines)
                    ListTile(
                      dense: true,
                      title: Text('Rate ${l.exciseRate}%'),
                      subtitle: Text('Base ${formatEtb(l.base)} \u00b7 ${l.documents} doc(s)'),
                      trailing: Text(formatEtb(l.exciseAmount), style: const TextStyle(fontWeight: FontWeight.w600)),
                    ),
                ],
              ),
            ),
          const Padding(
            padding: EdgeInsets.all(8),
            child: Text('Filing is done on the web: Accounting -> Tax Declarations -> Excise.', textAlign: TextAlign.center),
          ),
        ],
      );
}

class _ProfitTaxViewWidget extends StatelessWidget {
  final ProfitTaxView p;
  const _ProfitTaxViewWidget({required this.p});

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _Status(company: p.companyName, declaration: null, filed: p.filed),
          _Result(label: 'Profit tax payable', value: p.payable, color: AppColors.primary),
          Card(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Column(children: [
                _Figure('Revenue', p.revenue),
                _Figure('Expenses', p.expenses),
                _Figure('Taxable profit', p.taxableProfit),
                _Figure('Tax rate', p.rate),
                _Figure('Tax due', p.taxDue),
              ]),
            ),
          ),
          const Padding(
            padding: EdgeInsets.all(8),
            child: Text('Filing is done on the web: Accounting -> Tax Declarations -> Profit Tax.', textAlign: TextAlign.center),
          ),
        ],
      );
}
