import '../../../core/utils/dual_calendar.dart';
import '../../../core/utils/ethiopian_date.dart';

double _d(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
double? _dn(dynamic v) => v == null ? null : _d(v);
String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();
List<Map<String, dynamic>> _list(dynamic v) => v is List ? v.whereType<Map>().map((m) => Map<String, dynamic>.from(m)).toList() : const [];

String _iso(int y, int m, int d) => '${y.toString().padLeft(4, '0')}-${m.toString().padLeft(2, '0')}-${d.toString().padLeft(2, '0')}';

/// A declaration period: a calendar month. In the Ethiopian calendar Pagume is declared with Nehase.
class TaxPeriod {
  final String from;
  final String to;
  final String label;
  final String other;
  const TaxPeriod(this.from, this.to, this.label, this.other);
}

TaxPeriod taxPeriod(CalendarKind cal, int year, int month) {
  final t = monthTitle(cal, year, month);
  if (cal == CalendarKind.gregorian) {
    return TaxPeriod(_iso(year, month, 1), _iso(year, month, monthLength(cal, year, month)), t.main, t.other);
  }
  final last = month == 12 ? fromEthiopian(year, 13, pagumeDays(year)) : fromEthiopian(year, month, 30);
  return TaxPeriod(fromEthiopian(year, month, 1), last, month == 12 ? '${t.main} + Pagume' : t.main, t.other);
}

/// The month before or after, 12 periods a year (Pagume goes with Nehase).
({int year, int month}) shiftTaxMonth(int year, int month, int delta) {
  final index = year * 12 + (month - 1) + delta;
  return (year: index ~/ 12, month: (index % 12) + 1);
}

/// The month that ended last: returns are filed for it.
({int year, int month}) lastTaxMonth(CalendarKind cal, DateTime now) {
  final m = monthOf(cal, now);
  return shiftTaxMonth(m.year, m.month > 12 ? 12 : m.month, -1);
}

class ReturnLine {
  final String key;
  final String label;
  final double? base;
  final double? tax;
  final int? documents;
  final bool manual;
  const ReturnLine({required this.key, required this.label, this.base, this.tax, this.documents, this.manual = false});

  factory ReturnLine.fromJson(Map<String, dynamic> j) => ReturnLine(
        key: j['key']?.toString() ?? '',
        label: j['label']?.toString() ?? '',
        base: _dn(j['base']),
        tax: _dn(j['tax']),
        documents: j['documents'] == null ? null : (j['documents'] as num).toInt(),
        manual: j['manual'] == true,
      );

  /// A line whose documents can be listed.
  bool get openable => (!manual && (documents ?? 0) > 0) || (key == 'vat_withheld_by_customers' && (tax ?? 0) != 0);
}

class DeclarationSummary {
  final String id;
  final String kind;
  final String state;
  final String? reference;
  final String? filedAt;
  final String? settlementEntryName;
  const DeclarationSummary({required this.id, required this.kind, required this.state, this.reference, this.filedAt, this.settlementEntryName});

  factory DeclarationSummary.fromJson(Map<String, dynamic> j) => DeclarationSummary(
        id: j['id'].toString(),
        kind: j['kind']?.toString() ?? 'vat',
        state: j['state']?.toString() ?? 'draft',
        reference: _s(j['reference']),
        filedAt: _s(j['filed_at']),
        settlementEntryName: _s(j['settlement_entry_name']),
      );
}

class VatReturnView {
  final String? companyName;
  final bool filed;
  final DeclarationSummary? declaration;
  final List<ReturnLine> output;
  final List<ReturnLine> input;
  final List<ReturnLine> turnover;
  final List<ReturnLine> credits;
  final double outputVat;
  final double inputVat;
  final double creditsTotal;
  final double payable;
  final double creditCarriedForward;
  final List<String> warnings;
  final bool ledgerAgrees;
  final bool ledgerChecked;

  const VatReturnView({
    this.companyName,
    this.filed = false,
    this.declaration,
    this.output = const [],
    this.input = const [],
    this.turnover = const [],
    this.credits = const [],
    this.outputVat = 0,
    this.inputVat = 0,
    this.creditsTotal = 0,
    this.payable = 0,
    this.creditCarriedForward = 0,
    this.warnings = const [],
    this.ledgerAgrees = true,
    this.ledgerChecked = false,
  });

  factory VatReturnView.fromJson(Map<String, dynamic> j) {
    final t = (j['totals'] as Map?)?.cast<String, dynamic>() ?? const {};
    final check = _list(j['ledger_check']);
    return VatReturnView(
      companyName: _s(j['company_name']),
      filed: j['filed'] == true,
      declaration: j['declaration'] is Map ? DeclarationSummary.fromJson(Map<String, dynamic>.from(j['declaration'] as Map)) : null,
      output: _list(j['output']).map(ReturnLine.fromJson).toList(),
      input: _list(j['input']).map(ReturnLine.fromJson).toList(),
      turnover: _list(j['turnover']).map(ReturnLine.fromJson).toList(),
      credits: _list(j['credits']).map(ReturnLine.fromJson).toList(),
      outputVat: _d(t['output_vat']),
      inputVat: _d(t['input_vat']),
      creditsTotal: _d(t['credits']),
      payable: _d(t['payable']),
      creditCarriedForward: _d(t['credit_carried_forward']),
      warnings: (j['warnings'] as List?)?.map((e) => e.toString()).toList() ?? const [],
      ledgerChecked: j['ledger_check'] is List,
      ledgerAgrees: check.every((c) => _d(c['difference']) == 0),
    );
  }
}

class WithholdingCertificateRow {
  final String id;
  final String? number;
  final String date;
  final String? vendorName;
  final String? vendorTin;
  final double base;
  final double withheld;
  const WithholdingCertificateRow({required this.id, this.number, required this.date, this.vendorName, this.vendorTin, this.base = 0, this.withheld = 0});

  factory WithholdingCertificateRow.fromJson(Map<String, dynamic> j) => WithholdingCertificateRow(
        id: j['id'].toString(),
        number: _s(j['certificate_number']),
        date: j['certificate_date']?.toString() ?? '',
        vendorName: _s(j['vendor_name']),
        vendorTin: _s(j['vendor_tin']),
        base: _d(j['pre_tax_amount']),
        withheld: _d(j['withholding_amount']),
      );
}

class WithholdingView {
  final String? companyName;
  final bool filed;
  final DeclarationSummary? declaration;
  final List<WithholdingCertificateRow> certificates;
  final double base;
  final double withheld;
  final double payable;
  final int billsWithoutCertificate;
  final int billsToCheck;
  final List<String> warnings;
  const WithholdingView({
    this.companyName,
    this.filed = false,
    this.declaration,
    this.certificates = const [],
    this.base = 0,
    this.withheld = 0,
    this.payable = 0,
    this.billsWithoutCertificate = 0,
    this.billsToCheck = 0,
    this.warnings = const [],
  });

  factory WithholdingView.fromJson(Map<String, dynamic> j) {
    final t = (j['totals'] as Map?)?.cast<String, dynamic>() ?? const {};
    return WithholdingView(
      companyName: _s(j['company_name']),
      filed: j['filed'] == true,
      declaration: j['declaration'] is Map ? DeclarationSummary.fromJson(Map<String, dynamic>.from(j['declaration'] as Map)) : null,
      certificates: _list(j['certificates']).map(WithholdingCertificateRow.fromJson).toList(),
      base: _d(t['base']),
      withheld: _d(t['withheld']),
      payable: _d(t['payable']),
      billsWithoutCertificate: _list(j['bills_without_certificate']).length,
      billsToCheck: _list(j['bills_to_check']).length,
      warnings: (j['warnings'] as List?)?.map((e) => e.toString()).toList() ?? const [],
    );
  }
}

class TaxDocument {
  final String id;
  final String model;
  final String name;
  final String date;
  final String? partnerName;
  final String? partnerTin;
  final double base;
  final double tax;
  const TaxDocument({required this.id, required this.model, required this.name, required this.date, this.partnerName, this.partnerTin, this.base = 0, this.tax = 0});

  factory TaxDocument.fromJson(Map<String, dynamic> j) => TaxDocument(
        id: j['id'].toString(),
        model: j['model']?.toString() ?? 'invoice',
        name: j['name']?.toString() ?? '',
        date: j['date']?.toString() ?? '',
        partnerName: _s(j['partner_name']),
        partnerTin: _s(j['partner_tin']),
        base: _d(j['base']),
        tax: _d(j['tax']),
      );
}

class TotView {
  final String from, to;
  final String? companyName;
  final bool filed;
  final double grossRevenue, rate, taxDue, payable;

  const TotView({
    required this.from,
    required this.to,
    this.companyName,
    required this.filed,
    required this.grossRevenue,
    required this.rate,
    required this.taxDue,
    required this.payable,
  });

  factory TotView.fromJson(Map<String, dynamic> j) {
    final t = (j['totals'] as Map?)?.cast<String, dynamic>() ?? const {};
    return TotView(
      from: j['from']?.toString() ?? '',
      to: j['to']?.toString() ?? '',
      companyName: _s(j['company_name']),
      filed: j['filed'] == true,
      grossRevenue: _d(t['gross_revenue']),
      rate: _d(t['rate']),
      taxDue: _d(t['tax_due']),
      payable: _d(t['payable']),
    );
  }
}

class ExciseLine {
  final double exciseRate, base, exciseAmount;
  final int documents;

  const ExciseLine({
    required this.exciseRate,
    required this.base,
    required this.exciseAmount,
    required this.documents,
  });

  factory ExciseLine.fromJson(Map<String, dynamic> j) => ExciseLine(
        exciseRate: _d(j['excise_rate']),
        base: _d(j['base']),
        exciseAmount: _d(j['excise_amount']),
        documents: j['documents'] is num ? (j['documents'] as num).toInt() : 0,
      );
}

class ExciseView {
  final String from, to;
  final String? companyName;
  final bool filed;
  final List<ExciseLine> lines;
  final double exciseBase, exciseAmount, payable;

  const ExciseView({
    required this.from,
    required this.to,
    this.companyName,
    required this.filed,
    required this.lines,
    required this.exciseBase,
    required this.exciseAmount,
    required this.payable,
  });

  factory ExciseView.fromJson(Map<String, dynamic> j) {
    final t = (j['totals'] as Map?)?.cast<String, dynamic>() ?? const {};
    return ExciseView(
      from: j['from']?.toString() ?? '',
      to: j['to']?.toString() ?? '',
      companyName: _s(j['company_name']),
      filed: j['filed'] == true,
      lines: _list(j['lines']).map(ExciseLine.fromJson).toList(),
      exciseBase: _d(t['excise_base']),
      exciseAmount: _d(t['excise_amount']),
      payable: _d(t['payable']),
    );
  }
}

class ProfitTaxView {
  final String from, to;
  final String? companyName;
  final bool filed;
  final double revenue, expenses, taxableProfit, rate, taxDue, payable;

  const ProfitTaxView({
    required this.from,
    required this.to,
    this.companyName,
    required this.filed,
    required this.revenue,
    required this.expenses,
    required this.taxableProfit,
    required this.rate,
    required this.taxDue,
    required this.payable,
  });

  factory ProfitTaxView.fromJson(Map<String, dynamic> j) {
    final t = (j['totals'] as Map?)?.cast<String, dynamic>() ?? const {};
    return ProfitTaxView(
      from: j['from']?.toString() ?? '',
      to: j['to']?.toString() ?? '',
      companyName: _s(j['company_name']),
      filed: j['filed'] == true,
      revenue: _d(t['revenue']),
      expenses: _d(t['expenses']),
      taxableProfit: _d(t['taxable_profit']),
      rate: _d(t['rate']),
      taxDue: _d(t['tax_due']),
      payable: _d(t['payable']),
    );
  }
}
