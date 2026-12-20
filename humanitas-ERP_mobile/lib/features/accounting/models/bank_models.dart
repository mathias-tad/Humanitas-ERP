/// Bank reconciliation (/accounting/bank/*). Amounts arrive as strings with 2 decimals.
double _d(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();
int _i(dynamic v) => v == null ? 0 : (v is int ? v : int.tryParse(v.toString()) ?? 0);

/// Cents of an amount (sums without floating-point drift).
int toCents(double v) => (v * 100).round();

class BankJournal {
  final String id;
  final String code;
  final String name;
  final String journalType;
  final String? accountCode;
  final double bookBalance;
  final double? lastStatementBalance;
  final String? lastStatementDate;
  final int linesToReconcile;

  const BankJournal({
    required this.id,
    this.code = '',
    this.name = '',
    this.journalType = 'bank',
    this.accountCode,
    this.bookBalance = 0,
    this.lastStatementBalance,
    this.lastStatementDate,
    this.linesToReconcile = 0,
  });

  factory BankJournal.fromJson(Map<String, dynamic> j) => BankJournal(
        id: j['id']?.toString() ?? '',
        code: j['code']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        journalType: j['journal_type']?.toString() ?? 'bank',
        accountCode: _s(j['account_code']),
        bookBalance: _d(j['book_balance']),
        lastStatementBalance: j['last_statement_balance'] == null ? null : _d(j['last_statement_balance']),
        lastStatementDate: _s(j['last_statement_date']),
        linesToReconcile: _i(j['lines_to_reconcile']),
      );
}

class BankStatementSummary {
  final String id;
  final String name;
  final String date;
  final String state;
  final double balanceStart;
  final double balanceEnd;
  final int lineCount;
  final int reconciledCount;

  const BankStatementSummary({
    required this.id,
    this.name = '',
    this.date = '',
    this.state = 'open',
    this.balanceStart = 0,
    this.balanceEnd = 0,
    this.lineCount = 0,
    this.reconciledCount = 0,
  });

  bool get confirmed => state == 'confirmed';

  factory BankStatementSummary.fromJson(Map<String, dynamic> j) => BankStatementSummary(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        date: j['date']?.toString() ?? '',
        state: j['state']?.toString() ?? 'open',
        balanceStart: _d(j['balance_start']),
        balanceEnd: _d(j['balance_end']),
        lineCount: _i(j['line_count']),
        reconciledCount: _i(j['reconciled_count']),
      );
}

class BankStatementLine {
  final String id;
  final String date;
  final String label;
  final String? ref;
  final String? partner;
  final double amount;
  final int matchCount;
  final bool reconciled;
  final bool needsReview;
  final bool writeOff;

  const BankStatementLine({
    required this.id,
    this.date = '',
    this.label = '',
    this.ref,
    this.partner,
    this.amount = 0,
    this.matchCount = 0,
    this.reconciled = false,
    this.needsReview = false,
    this.writeOff = false,
  });

  factory BankStatementLine.fromJson(Map<String, dynamic> j) => BankStatementLine(
        id: j['id']?.toString() ?? '',
        date: j['date']?.toString() ?? '',
        label: j['label']?.toString() ?? '',
        ref: _s(j['ref']),
        partner: _s(j['partner_display']) ?? _s(j['partner_name']),
        amount: _d(j['amount']),
        matchCount: _i(j['match_count']),
        reconciled: j['reconciled'] == true,
        needsReview: j['needs_review'] == true,
        writeOff: j['write_off_entry_id'] != null,
      );
}

class BankStatement {
  final BankStatementSummary summary;
  final double linesTotal;
  final double computedEnd;
  final String? problem;
  final List<BankStatementLine> lines;

  const BankStatement({required this.summary, this.linesTotal = 0, this.computedEnd = 0, this.problem, this.lines = const []});

  factory BankStatement.fromJson(Map<String, dynamic> j) => BankStatement(
        summary: BankStatementSummary.fromJson(j),
        linesTotal: _d(j['lines_total']),
        computedEnd: _d(j['computed_end']),
        problem: _s(j['problem']),
        lines: j['lines'] is List ? (j['lines'] as List).whereType<Map<String, dynamic>>().map(BankStatementLine.fromJson).toList() : const [],
      );
}

class BankCandidate {
  final String id;
  final String date;
  final String entryName;
  final String? partner;
  final String? ref;
  final double amount;
  final bool exact;

  const BankCandidate({required this.id, this.date = '', this.entryName = '', this.partner, this.ref, this.amount = 0, this.exact = false});

  factory BankCandidate.fromJson(Map<String, dynamic> j) => BankCandidate(
        id: j['id']?.toString() ?? '',
        date: j['date']?.toString() ?? '',
        entryName: j['entry_name']?.toString() ?? '',
        partner: _s(j['partner_name']),
        ref: _s(j['ref']),
        amount: _d(j['amount']),
        exact: j['exact'] == true,
      );
}

/// What the chosen payments leave of a bank line, in cents (0 = the match is complete).
int remainderCents(double lineAmount, Iterable<BankCandidate> chosen) =>
    toCents(lineAmount) - chosen.fold<int>(0, (s, c) => s + toCents(c.amount));
