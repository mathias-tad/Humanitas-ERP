import 'accounting_models.dart' show formatEtb;

/// Receivables and payables: aged balances, partner statements and payment follow-up (/accounting/reports/aged, statements, follow-ups).
double _d(dynamic v) => v is num ? v.toDouble() : double.tryParse('${v ?? 0}') ?? 0;
int _i(dynamic v) => v is num ? v.toInt() : int.tryParse('${v ?? 0}') ?? 0;
String? _s(dynamic v) => v == null || '$v'.isEmpty ? null : '$v';

const ageBucketKeys = ['current', 'd1_30', 'd31_60', 'd61_90', 'd90_plus'];
const ageBucketLabels = {'current': 'Not due', 'd1_30': '1-30 days', 'd31_60': '31-60 days', 'd61_90': '61-90 days', 'd90_plus': 'Over 90 days'};

class AgedRow {
  final String? partnerId;
  final String partnerName;
  final Map<String, double> buckets;
  final double credits;
  final double total;
  final double overdue;
  final int documents;
  final int oldestDays;
  final double? difference;
  const AgedRow({
    required this.partnerId,
    required this.partnerName,
    required this.buckets,
    this.credits = 0,
    required this.total,
    this.overdue = 0,
    this.documents = 0,
    this.oldestDays = 0,
    this.difference,
  });

  factory AgedRow.fromJson(Map<String, dynamic> j) => AgedRow(
        partnerId: _s(j['partner_id']),
        partnerName: '${j['partner_name'] ?? ''}',
        buckets: {for (final k in ageBucketKeys) k: _d(j[k])},
        credits: _d(j['credits']),
        total: _d(j['total']),
        overdue: _d(j['overdue']),
        documents: _i(j['documents']),
        oldestDays: _i(j['oldest_days']),
        difference: j['difference'] == null ? null : _d(j['difference']),
      );

  /// The bucket that holds the oldest open amount, for a one-line summary.
  String get worstBucket {
    for (final k in ageBucketKeys.reversed) {
      if ((buckets[k] ?? 0) > 0.004) return ageBucketLabels[k]!;
    }
    return ageBucketLabels['current']!;
  }
}

class AgedReport {
  final String kind;
  final String asOf;
  final List<AgedRow> rows;
  final AgedRow totals;
  final double? ledgerDifference;
  const AgedReport({required this.kind, required this.asOf, required this.rows, required this.totals, this.ledgerDifference});

  factory AgedReport.fromJson(Map<String, dynamic> j) => AgedReport(
        kind: '${j['kind'] ?? 'receivable'}',
        asOf: '${j['as_of'] ?? ''}',
        rows: (j['rows'] as List? ?? const []).whereType<Map>().map((m) => AgedRow.fromJson(Map<String, dynamic>.from(m))).toList(),
        totals: AgedRow.fromJson(Map<String, dynamic>.from(j['totals'] as Map? ?? const {})),
        ledgerDifference: j['ledger_difference'] == null ? null : _d(j['ledger_difference']),
      );

  bool get ledgerMismatch => (ledgerDifference ?? 0).abs() > 0.004;
}

const statementLineLabels = {
  'invoice': 'Invoice',
  'credit_note': 'Credit note',
  'payment': 'Payment',
  'bill': 'Bill',
  'bill_payment': 'Payment',
  'refund': 'Refund',
};

class StatementLine {
  final String date;
  final String type;
  final String reference;
  final String? dueDate;
  final double increase;
  final double decrease;
  final double balance;
  final String? memo;
  const StatementLine({
    required this.date,
    required this.type,
    required this.reference,
    this.dueDate,
    required this.increase,
    required this.decrease,
    required this.balance,
    this.memo,
  });

  factory StatementLine.fromJson(Map<String, dynamic> j) => StatementLine(
        date: '${j['date'] ?? ''}',
        type: '${j['type'] ?? ''}',
        reference: '${j['reference'] ?? ''}',
        dueDate: _s(j['due_date']),
        increase: _d(j['increase']),
        decrease: _d(j['decrease']),
        balance: _d(j['balance']),
        memo: _s(j['memo']),
      );

  String get label => statementLineLabels[type] ?? type;
  String get amountText => increase > 0 ? '+${formatEtb(increase)}' : '-${formatEtb(decrease)}';
}

class OverdueDocument {
  final String name;
  final String? dueDate;
  final double open;
  final int daysOverdue;
  const OverdueDocument({required this.name, this.dueDate, required this.open, required this.daysOverdue});
  factory OverdueDocument.fromJson(Map<String, dynamic> j) =>
      OverdueDocument(name: '${j['name'] ?? ''}', dueDate: _s(j['due_date']), open: _d(j['open']), daysOverdue: _i(j['days_overdue']));
}

class PartnerStatement {
  final String kind;
  final String from;
  final String to;
  final String partnerName;
  final double opening;
  final double closing;
  final List<StatementLine> lines;
  final List<OverdueDocument> overdue;
  const PartnerStatement({
    required this.kind,
    required this.from,
    required this.to,
    required this.partnerName,
    required this.opening,
    required this.closing,
    required this.lines,
    required this.overdue,
  });

  factory PartnerStatement.fromJson(Map<String, dynamic> j) => PartnerStatement(
        kind: '${j['kind'] ?? 'receivable'}',
        from: '${j['from'] ?? ''}',
        to: '${j['to'] ?? ''}',
        partnerName: '${(j['partner'] as Map?)?['name'] ?? ''}',
        opening: _d(j['opening']),
        closing: _d(j['closing']),
        lines: (j['lines'] as List? ?? const []).whereType<Map>().map((m) => StatementLine.fromJson(Map<String, dynamic>.from(m))).toList(),
        overdue: (j['overdue'] as List? ?? const []).whereType<Map>().map((m) => OverdueDocument.fromJson(Map<String, dynamic>.from(m))).toList(),
      );
}

const followupActionLabels = {'email': 'Email reminder', 'letter': 'Letter', 'call': 'Call', 'note': 'Note'};

class FollowupRow {
  final String partnerId;
  final String partnerName;
  final double overdue;
  final int oldestDays;
  final int overdueDocuments;
  final String? email;
  final String? phone;
  final String? levelId;
  final String? levelName;
  final String? levelAction;
  final String? lastAction;
  final String? lastStatus;
  final String? lastDate;
  final bool due;
  final String reminderText;
  const FollowupRow({
    required this.partnerId,
    required this.partnerName,
    required this.overdue,
    required this.oldestDays,
    this.overdueDocuments = 0,
    this.email,
    this.phone,
    this.levelId,
    this.levelName,
    this.levelAction,
    this.lastAction,
    this.lastStatus,
    this.lastDate,
    required this.due,
    this.reminderText = '',
  });

  factory FollowupRow.fromJson(Map<String, dynamic> j) {
    final level = j['level'] as Map?;
    final last = j['last'] as Map?;
    return FollowupRow(
      partnerId: '${j['partner_id']}',
      partnerName: '${j['partner_name'] ?? ''}',
      overdue: _d(j['overdue']),
      oldestDays: _i(j['oldest_days']),
      overdueDocuments: _i(j['overdue_documents']),
      email: _s(j['email']),
      phone: _s(j['phone']),
      levelId: _s(level?['id']),
      levelName: _s(level?['name']),
      levelAction: _s(level?['action']),
      lastAction: _s(last?['action']),
      lastStatus: _s(last?['status']),
      lastDate: _s(last?['date']),
      due: j['due'] == true,
      reminderText: '${j['reminder_text'] ?? ''}',
    );
  }

  /// "Final notice · last: Email reminder 2026-12-01 (failed)"
  String get summary {
    final parts = <String>[if (levelName != null) levelName!, '$oldestDays days overdue'];
    if (lastAction != null) {
      final when = lastDate == null ? '' : ' ${lastDate!.split('T').first}';
      final failed = lastStatus == 'failed' ? ' (not sent)' : '';
      parts.add('last: ${followupActionLabels[lastAction] ?? lastAction}$when$failed');
    }
    return parts.join(' · ');
  }
}

class FollowupList {
  final List<FollowupRow> rows;
  final int dueCount;
  final double overdueTotal;
  const FollowupList({required this.rows, required this.dueCount, required this.overdueTotal});
  factory FollowupList.fromJson(Map<String, dynamic> j) {
    final totals = Map<String, dynamic>.from(j['totals'] as Map? ?? const {});
    return FollowupList(
      rows: (j['data'] as List? ?? const []).whereType<Map>().map((m) => FollowupRow.fromJson(Map<String, dynamic>.from(m))).toList(),
      dueCount: _i(totals['due']),
      overdueTotal: _d(totals['overdue']),
    );
  }
}

class FollowupResult {
  final String status;
  final String? error;
  final String? sentTo;
  const FollowupResult({required this.status, this.error, this.sentTo});
  factory FollowupResult.fromJson(Map<String, dynamic> j) => FollowupResult(status: '${j['status'] ?? 'done'}', error: _s(j['error']), sentTo: _s(j['sent_to']));
}

/// Bills to pay (/invoicing/bills-to-pay): posted vendor bills still owing money, by due date.
class BillToPay {
  final String id;
  final String name;
  final String vendorName;
  final String? dueDate;
  final double residual;
  final String group;
  final int? daysToDue;
  const BillToPay({required this.id, required this.name, required this.vendorName, this.dueDate, required this.residual, required this.group, this.daysToDue});

  factory BillToPay.fromJson(Map<String, dynamic> j) => BillToPay(
        id: '${j['id']}',
        name: '${j['name'] ?? ''}',
        vendorName: '${j['vendor_name'] ?? ''}',
        dueDate: _s(j['due_date']),
        residual: _d(j['amount_residual']),
        group: '${j['group'] ?? 'no_due_date'}',
        daysToDue: j['days_to_due'] == null ? null : _i(j['days_to_due']),
      );

  /// "13 days late", "Due today", "In 3 days", "No due date"
  String get dueText {
    final d = daysToDue;
    if (d == null) return 'No due date';
    if (d < 0) return '${-d} day${d == -1 ? '' : 's'} late';
    if (d == 0) return 'Due today';
    return 'In $d day${d == 1 ? '' : 's'}';
  }
}

class ForecastWeek {
  final String label;
  final double amount;
  final int bills;
  const ForecastWeek({required this.label, required this.amount, required this.bills});
  factory ForecastWeek.fromJson(Map<String, dynamic> j) => ForecastWeek(label: '${j['label'] ?? ''}', amount: _d(j['amount']), bills: _i(j['bills']));
}

class BillsToPay {
  final double total;
  final double overdue;
  final List<BillToPay> bills;
  final List<ForecastWeek> forecast;
  const BillsToPay({required this.total, required this.overdue, required this.bills, required this.forecast});

  factory BillsToPay.fromJson(Map<String, dynamic> j) {
    final totals = Map<String, dynamic>.from(j['totals'] as Map? ?? const {});
    return BillsToPay(
      total: _d(j['total']),
      overdue: _d((totals['overdue'] as Map?)?['amount']),
      bills: (j['data'] as List? ?? const []).whereType<Map>().map((m) => BillToPay.fromJson(Map<String, dynamic>.from(m))).toList(),
      forecast: (j['forecast'] as List? ?? const []).whereType<Map>().map((m) => ForecastWeek.fromJson(Map<String, dynamic>.from(m))).toList(),
    );
  }
}
