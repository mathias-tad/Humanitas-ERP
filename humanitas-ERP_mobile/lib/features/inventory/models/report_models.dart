/// Inventory reports on mobile (featureslist §2); mirrors GET /inventory/reports/*.
/// Money fields are absent without view_stock_valuation, so they are nullable here.
String? _str(dynamic v) {
  if (v == null) return null;
  final s = v.toString();
  return s.isEmpty ? null : s;
}

double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);

double? _numOrNull(dynamic v) => v == null ? null : _num(v);

int _int(dynamic v) => v == null ? 0 : (v is num ? v.toInt() : int.tryParse(v.toString()) ?? 0);

int? _intOrNull(dynamic v) => v == null ? null : _int(v);

List<Map<String, dynamic>> _list(dynamic v) => v is List ? v.whereType<Map<String, dynamic>>().toList() : const [];

Map<String, dynamic> _map(dynamic v) => v is Map<String, dynamic> ? v : const {};

/// "12" or "12.5": quantities without trailing zeros.
String qtyText(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);

/// "92.5%" or "—" when nothing was counted.
String percentText(double? v) => v == null ? '—' : '${v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(1)}%';

const reportTabs = <String, String>{
  'valuation': 'Valuation',
  'aging': 'Aging',
  'slow-movers': 'Slow movers',
  'expiring': 'Expiring',
  'stocktake-variance': 'Variance',
  'cost-variances': 'Cost variances',
};

/// The report tabs this person can open: Cost variances is all money, so it needs view_stock_valuation.
List<String> visibleReportTabs(bool canMoney) => [for (final k in reportTabs.keys) if (k != 'cost-variances' || canMoney) k];

/// "+1250.00" (paid more than standard), "−300.00" (paid less) or "0.00".
String signedMoney(double v) => v == 0 ? '0.00' : (v > 0 ? '+${v.toStringAsFixed(2)}' : '−${(-v).toStringAsFixed(2)}');

const movementLabels = <String, String>{'dead': 'Dead stock', 'slow': 'Slow', 'moving': 'Moving'};
const expiryLabels = <String, String>{'expired': 'Expired', 'week': 'Within 7 days', 'month': 'Within 30 days', 'later': 'Later'};

class ValuationGroupRow {
  final String key;
  final String label;
  final double quantity;
  final double? value;
  final double share;

  const ValuationGroupRow({required this.key, required this.label, this.quantity = 0, this.value, this.share = 0});

  factory ValuationGroupRow.fromJson(Map<String, dynamic> j) => ValuationGroupRow(
        key: j['key'].toString(),
        label: _str(j['label']) ?? '—',
        quantity: _num(j['quantity']),
        value: _numOrNull(j['value']),
        share: _num(j['share']),
      );
}

class ValuationReport {
  final String at;
  final bool asOfToday;
  final int products;
  final double quantity;
  final double? value;
  final List<ValuationGroupRow> groups;
  final int mismatches;

  const ValuationReport({
    this.at = '',
    this.asOfToday = true,
    this.products = 0,
    this.quantity = 0,
    this.value,
    this.groups = const [],
    this.mismatches = 0,
  });

  factory ValuationReport.fromJson(Map<String, dynamic> j) {
    final t = _map(j['totals']);
    return ValuationReport(
      at: _str(j['at']) ?? '',
      asOfToday: j['as_of_today'] != false,
      products: _int(t['products']),
      quantity: _num(t['quantity']),
      value: _numOrNull(t['value']),
      groups: _list(j['data']).map(ValuationGroupRow.fromJson).toList(),
      mismatches: _list(j['mismatches']).length,
    );
  }
}

class AgeBucket {
  final String key;
  final String label;
  final double quantity;
  final double? value;

  const AgeBucket({required this.key, required this.label, this.quantity = 0, this.value});

  factory AgeBucket.fromJson(Map<String, dynamic> j) =>
      AgeBucket(key: j['key'].toString(), label: _str(j['label']) ?? '', quantity: _num(j['quantity']), value: _numOrNull(j['value']));

  /// The buckets past 90 days are the ones to act on.
  bool get old => key == 'd180' || key == 'older';
}

class AgingLine {
  final String productName;
  final String? warehouseName;
  final double quantity;
  final int? averageAgeDays;
  final int? oldestDays;

  const AgingLine({required this.productName, this.warehouseName, this.quantity = 0, this.averageAgeDays, this.oldestDays});

  factory AgingLine.fromJson(Map<String, dynamic> j) => AgingLine(
        productName: _str(j['product_name']) ?? '—',
        warehouseName: _str(j['warehouse_name']),
        quantity: _num(j['quantity']),
        averageAgeDays: _intOrNull(j['average_age_days']),
        oldestDays: _intOrNull(j['oldest_days']),
      );
}

class AgingReport {
  final List<AgeBucket> buckets;
  final List<AgingLine> lines;

  const AgingReport({this.buckets = const [], this.lines = const []});

  factory AgingReport.fromJson(Map<String, dynamic> j) => AgingReport(
        buckets: _list(j['buckets']).map(AgeBucket.fromJson).toList(),
        lines: _list(j['data']).map(AgingLine.fromJson).toList(),
      );

  double get totalQuantity => buckets.fold(0, (s, b) => s + b.quantity);

  /// A bucket's share of the stock on hand, 0–1.
  double share(AgeBucket b) => totalQuantity == 0 ? 0 : b.quantity / totalQuantity;
}

class SlowLine {
  final String productName;
  final double quantity;
  final double outQty;
  final String? lastOut;
  final int? daysOfCover;
  final String status;
  final double? value;

  const SlowLine({required this.productName, this.quantity = 0, this.outQty = 0, this.lastOut, this.daysOfCover, this.status = 'moving', this.value});

  factory SlowLine.fromJson(Map<String, dynamic> j) => SlowLine(
        productName: _str(j['product_name']) ?? '—',
        quantity: _num(j['quantity']),
        outQty: _num(j['out_qty']),
        lastOut: _str(j['last_out']),
        daysOfCover: _intOrNull(j['days_of_cover']),
        status: _str(j['status']) ?? 'moving',
        value: _numOrNull(j['value']),
      );

  String get statusLabel => movementLabels[status] ?? status;

  /// "Last out 2026-11-20 · 45 days of cover", or "Nothing went out".
  String get details => [
        lastOut == null ? 'Never went out' : 'Last out $lastOut',
        if (daysOfCover != null) '$daysOfCover days of cover',
      ].join(' · ');
}

class SlowMoversReport {
  final int windowDays;
  final Map<String, int> counts;
  final Map<String, double?> values;
  final List<SlowLine> lines;

  const SlowMoversReport({this.windowDays = 90, this.counts = const {}, this.values = const {}, this.lines = const []});

  factory SlowMoversReport.fromJson(Map<String, dynamic> j) {
    final summary = _list(j['summary']);
    return SlowMoversReport(
      windowDays: j['window_days'] == null ? 90 : _int(j['window_days']),
      counts: {for (final s in summary) s['status'].toString(): _int(s['products'])},
      values: {for (final s in summary) s['status'].toString(): _numOrNull(s['value'])},
      lines: _list(j['data']).map(SlowLine.fromJson).toList(),
    );
  }
}

class ExpiringLot {
  final String lotName;
  final String productName;
  final String expiryDate;
  final int daysLeft;
  final String status;
  final double quantity;
  final String? locations;
  final double? value;

  const ExpiringLot({
    required this.lotName,
    required this.productName,
    required this.expiryDate,
    this.daysLeft = 0,
    this.status = 'later',
    this.quantity = 0,
    this.locations,
    this.value,
  });

  factory ExpiringLot.fromJson(Map<String, dynamic> j) => ExpiringLot(
        lotName: _str(j['lot_name']) ?? '—',
        productName: _str(j['product_name']) ?? '—',
        expiryDate: _str(j['expiry_date']) ?? '',
        daysLeft: _int(j['days_left']),
        status: _str(j['status']) ?? 'later',
        quantity: _num(j['quantity']),
        locations: _str(j['locations']),
        value: _numOrNull(j['value']),
      );

  /// "Expired 3 days ago", "Expires today", "Expires in 5 days".
  String get when => daysLeft < 0
      ? 'Expired ${-daysLeft} day${daysLeft == -1 ? '' : 's'} ago'
      : daysLeft == 0
          ? 'Expires today'
          : 'Expires in $daysLeft day${daysLeft == 1 ? '' : 's'}';
}

class ExpiringReport {
  final int within;
  final Map<String, int> counts;
  final List<ExpiringLot> lots;

  const ExpiringReport({this.within = 30, this.counts = const {}, this.lots = const []});

  factory ExpiringReport.fromJson(Map<String, dynamic> j) => ExpiringReport(
        within: j['within'] == null ? 30 : _int(j['within']),
        counts: {for (final s in _list(j['summary'])) s['status'].toString(): _int(s['lots'])},
        lots: _list(j['data']).map(ExpiringLot.fromJson).toList(),
      );
}

class VarianceCount {
  final String name;
  final String? warehouseName;
  final String? postedAt;
  final int lines;
  final int off;
  final double? accuracy;
  final double? netValue;

  const VarianceCount({required this.name, this.warehouseName, this.postedAt, this.lines = 0, this.off = 0, this.accuracy, this.netValue});

  factory VarianceCount.fromJson(Map<String, dynamic> j) => VarianceCount(
        name: _str(j['name']) ?? '—',
        warehouseName: _str(j['warehouse_name']),
        postedAt: _str(j['posted_at']),
        lines: _int(j['lines']),
        off: _int(j['with_variance']),
        accuracy: _numOrNull(j['accuracy']),
        netValue: _numOrNull(j['net_value']),
      );
}

class ReportCounter {
  final String name;
  final int lines;
  final int off;
  final double? accuracy;

  const ReportCounter({required this.name, this.lines = 0, this.off = 0, this.accuracy});

  factory ReportCounter.fromJson(Map<String, dynamic> j) =>
      ReportCounter(name: _str(j['name']) ?? 'Unknown', lines: _int(j['lines']), off: _int(j['off']), accuracy: _numOrNull(j['accuracy']));
}

class VarianceReport {
  final int counts;
  final int lines;
  final double? accuracy;
  final double? gained;
  final double? lost;
  final List<VarianceCount> stocktakes;
  final List<ReportCounter> counters;
  final int repeatProducts;

  const VarianceReport({
    this.counts = 0,
    this.lines = 0,
    this.accuracy,
    this.gained,
    this.lost,
    this.stocktakes = const [],
    this.counters = const [],
    this.repeatProducts = 0,
  });

  factory VarianceReport.fromJson(Map<String, dynamic> j) {
    final t = _map(j['totals']);
    return VarianceReport(
      counts: _int(t['counts']),
      lines: _int(t['lines']),
      accuracy: _numOrNull(t['accuracy']),
      gained: _numOrNull(t['gain_value']),
      lost: _numOrNull(t['loss_value']),
      stocktakes: _list(j['counts']).map(VarianceCount.fromJson).toList(),
      counters: _list(j['counters']).map(ReportCounter.fromJson).toList(),
      repeatProducts: _list(j['products']).where((p) => p['repeat'] == true).length,
    );
  }
}

/// One product on the cost variances report (standard costing).
class CostVarianceProduct {
  final String productId;
  final String productName;
  final double quantity;
  final double standardCost;
  final double averagePaid;
  final double variance;
  final double? gapPercent;
  final double? suggestedStandard;

  const CostVarianceProduct({
    required this.productId,
    required this.productName,
    this.quantity = 0,
    this.standardCost = 0,
    this.averagePaid = 0,
    this.variance = 0,
    this.gapPercent,
    this.suggestedStandard,
  });

  factory CostVarianceProduct.fromJson(Map<String, dynamic> j) => CostVarianceProduct(
        productId: j['product_id']?.toString() ?? '',
        productName: j['product_name']?.toString() ?? '',
        quantity: _num(j['quantity']),
        standardCost: _num(j['standard_cost']),
        averagePaid: _num(j['average_paid']),
        variance: _num(j['variance']),
        gapPercent: _numOrNull(j['gap_percent']),
        suggestedStandard: _numOrNull(j['suggested_standard']),
      );
}

/// Standard costing: purchase price variance (paid against standard) and revaluations, all money.
class CostVarianceReport {
  final double purchasePriceVariance;
  final double unfavourable;
  final double favourable;
  final double revaluation;
  final int receipts;
  final List<CostVarianceProduct> products;
  final List<({String vendor, int receipts, double variance})> vendors;
  final List<({String product, String? warehouse, double oldCost, double newCost, double amount, String? date})> revaluations;

  const CostVarianceReport({
    this.purchasePriceVariance = 0,
    this.unfavourable = 0,
    this.favourable = 0,
    this.revaluation = 0,
    this.receipts = 0,
    this.products = const [],
    this.vendors = const [],
    this.revaluations = const [],
  });

  factory CostVarianceReport.fromJson(Map<String, dynamic> j) {
    final t = _map(j['totals']);
    return CostVarianceReport(
      purchasePriceVariance: _num(t['purchase_price_variance']),
      unfavourable: _num(t['unfavourable']),
      favourable: _num(t['favourable']),
      revaluation: _num(t['revaluation']),
      receipts: _int(t['receipts']),
      products: _list(j['products']).map(CostVarianceProduct.fromJson).toList(),
      vendors: [
        for (final v in _list(j['vendors'])) (vendor: v['partner_name']?.toString() ?? 'No vendor', receipts: _int(v['receipts']), variance: _num(v['variance'])),
      ],
      revaluations: [
        for (final r in _list(j['revaluations']))
          (
            product: r['product_name']?.toString() ?? '',
            warehouse: _str(r['warehouse_name']),
            oldCost: _num(r['old_cost']),
            newCost: _num(r['new_cost']),
            amount: _num(r['amount']),
            date: _str(r['date']),
          ),
      ],
    );
  }
}
