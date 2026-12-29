/// E-invoice register and daily X/Z summary (GET /invoicing/e-invoicing/reports/register, /daily).
/// Shapes recorded from the API: register amounts are strings (Postgres NUMERIC), daily amounts
/// are numbers; MoR days are YYYY-MM-DD in Ethiopian time.
library;

double _num(Object? v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
int _int(Object? v) => v == null ? 0 : (v is num ? v.toInt() : int.tryParse(v.toString()) ?? 0);
int? _intN(Object? v) => v == null ? null : (v is num ? v.toInt() : int.tryParse(v.toString()));
String? _str(Object? v) => v?.toString();

const registerStatusLabels = <String, String>{
  'registered': 'Registered',
  'ready': 'Waiting to be sent',
  'pending': 'Sending',
  'queued': 'In the WORM queue',
  'refused': 'Refused by MoR',
  'cancelled': 'Cancelled at MoR',
};

const registerDocumentLabels = <String, String>{'INV': 'Invoice', 'CRE': 'Credit note', 'DEB': 'Debit note'};

class RegisterRow {
  final String id;
  final String name;
  final String documentType;
  final String transactionType;
  final String? customerName;
  final String? customerTin;
  final String currency;
  final double untaxed;
  final double tax;
  final double total;
  final String? irn;
  final int? counter;
  final String? systemNumber;
  final String status;
  final String? errorCode;
  final String? errorMessage;
  final String? morDay;
  final bool hasQr;

  const RegisterRow({
    required this.id,
    required this.name,
    required this.documentType,
    required this.transactionType,
    this.customerName,
    this.customerTin,
    this.currency = 'ETB',
    this.untaxed = 0,
    this.tax = 0,
    this.total = 0,
    this.irn,
    this.counter,
    this.systemNumber,
    this.status = 'ready',
    this.errorCode,
    this.errorMessage,
    this.morDay,
    this.hasQr = false,
  });

  String get statusLabel => registerStatusLabels[status] ?? status;
  String get documentLabel => registerDocumentLabels[documentType] ?? documentType;

  factory RegisterRow.fromJson(Map<String, dynamic> j) => RegisterRow(
        id: j['id'].toString(),
        name: _str(j['name']) ?? '',
        documentType: _str(j['document_type']) ?? 'INV',
        transactionType: _str(j['transaction_type']) ?? '',
        customerName: _str(j['customer_name']),
        customerTin: _str(j['customer_tin']),
        currency: _str(j['currency']) ?? 'ETB',
        untaxed: _num(j['amount_untaxed']),
        tax: _num(j['amount_tax']),
        total: _num(j['amount_total']),
        irn: _str(j['irn']),
        counter: _intN(j['invoice_counter']),
        systemNumber: _str(j['eims_system_number']),
        status: _str(j['status']) ?? 'ready',
        errorCode: _str(j['eims_error_code']),
        errorMessage: _str(j['eims_error_message']),
        morDay: _str(j['mor_day']),
        hasQr: j['has_qr'] == true,
      );
}

class RegisterPage {
  final List<RegisterRow> items;
  final int total;
  final double netUntaxed;
  final double netTax;
  final double netTotal;

  const RegisterPage({this.items = const [], this.total = 0, this.netUntaxed = 0, this.netTax = 0, this.netTotal = 0});

  factory RegisterPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    final totals = (j['totals'] as Map?) ?? const {};
    return RegisterPage(
      items: (j['data'] as List? ?? const []).whereType<Map<String, dynamic>>().map(RegisterRow.fromJson).toList(),
      total: _int(meta['total']),
      netUntaxed: _num(totals['untaxed']),
      netTax: _num(totals['tax']),
      netTotal: _num(totals['total']),
    );
  }
}

class DailyDocuments {
  final String documentType;
  final String label;
  final int registered;
  final double untaxed;
  final double tax;
  final double total;
  final int cancelled;
  final int? firstCounter;
  final int? lastCounter;

  const DailyDocuments({required this.documentType, required this.label, this.registered = 0, this.untaxed = 0, this.tax = 0,
      this.total = 0, this.cancelled = 0, this.firstCounter, this.lastCounter});

  factory DailyDocuments.fromJson(Map<String, dynamic> j) => DailyDocuments(
        documentType: _str(j['document_type']) ?? '',
        label: _str(j['label']) ?? '',
        registered: _int(j['registered']),
        untaxed: _num(j['untaxed']),
        tax: _num(j['tax']),
        total: _num(j['total']),
        cancelled: _int(j['cancelled']),
        firstCounter: _intN(j['first_counter']),
        lastCounter: _intN(j['last_counter']),
      );
}

class DailySystem {
  final String? systemNumber;
  final List<DailyDocuments> documents;
  final List<({String taxCode, double base, double tax})> taxes;
  final List<({String mode, int registered, double collected, int waiting})> receipts;
  final int registered;
  final double netUntaxed;
  final double netTax;
  final double netTotal;
  final double collected;
  final int ready;
  final int queued;
  final int refused;
  final int? firstCounter;
  final int? lastCounter;

  const DailySystem({this.systemNumber, this.documents = const [], this.taxes = const [], this.receipts = const [], this.registered = 0,
      this.netUntaxed = 0, this.netTax = 0, this.netTotal = 0, this.collected = 0, this.ready = 0, this.queued = 0, this.refused = 0,
      this.firstCounter, this.lastCounter});

  int get waiting => ready + queued + refused;

  factory DailySystem.fromJson(Map<String, dynamic> j) {
    final t = (j['totals'] as Map?) ?? const {};
    return DailySystem(
      systemNumber: _str(j['system_number']),
      documents: (j['documents'] as List? ?? const []).whereType<Map<String, dynamic>>().map(DailyDocuments.fromJson).toList(),
      taxes: [
        for (final x in (j['taxes'] as List? ?? const []).whereType<Map<String, dynamic>>())
          (taxCode: _str(x['tax_code']) ?? '', base: _num(x['base']), tax: _num(x['tax'])),
      ],
      receipts: [
        for (final x in (j['receipts'] as List? ?? const []).whereType<Map<String, dynamic>>())
          (mode: _str(x['payment_mode']) ?? '', registered: _int(x['registered']), collected: _num(x['collected']), waiting: _int(x['waiting']) + _int(x['refused'])),
      ],
      registered: _int(t['registered']),
      netUntaxed: _num(t['net_untaxed']),
      netTax: _num(t['net_tax']),
      netTotal: _num(t['net_total']),
      collected: _num(t['collected']),
      ready: _int(t['ready']),
      queued: _int(t['queued']),
      refused: _int(t['refused']),
      firstCounter: _intN((j['first'] as Map?)?['counter']),
      lastCounter: _intN((j['last'] as Map?)?['counter']),
    );
  }
}

class DailySummary {
  final String date;
  final String kind;
  final bool closed;
  final List<DailySystem> systems;

  const DailySummary({required this.date, this.kind = 'X', this.closed = false, this.systems = const []});

  String get title => kind == 'Z' ? 'Z report (day closed)' : 'X report (day still running)';

  factory DailySummary.fromJson(Map<String, dynamic> j) => DailySummary(
        date: _str(j['date']) ?? '',
        kind: _str(j['kind']) ?? 'X',
        closed: j['closed'] == true,
        systems: (j['systems'] as List? ?? const []).whereType<Map<String, dynamic>>().map(DailySystem.fromJson).toList(),
      );
}
