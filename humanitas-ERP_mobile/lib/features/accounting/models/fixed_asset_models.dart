/// Fixed assets (/accounting/assets/*). Amounts arrive as numbers with 2 decimals.
double _d(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
double? _dn(dynamic v) => v == null ? null : _d(v);
String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();
int _i(dynamic v) => v == null ? 0 : (v is int ? v : int.tryParse(v.toString()) ?? 0);

const assetStateLabels = {
  'draft': 'Draft',
  'running': 'Depreciating',
  'closed': 'Fully depreciated',
  'disposed': 'Disposed',
  'cancelled': 'Cancelled',
};

/// "15% a year, straight line" / "25% declining balance over 48 months" / "36 months, straight line".
String assetMethodLabel(String method, double? rate, int? lifeMonths) {
  String pct(double v) => v == v.roundToDouble() ? v.toInt().toString() : v.toString();
  if (method == 'degressive') {
    return '${pct(rate ?? 0)}% declining balance${lifeMonths != null ? ' over $lifeMonths months' : ''}';
  }
  if (lifeMonths != null) return '$lifeMonths months, straight line';
  return '${pct(rate ?? 0)}% a year, straight line';
}

class FixedAsset {
  final String id;
  final String code;
  final String name;
  final String categoryName;
  final String state;
  final String acquisitionDate;
  final double cost;
  final double accumulated;
  final double bookValue;
  final String method;
  final double? rate;
  final int? lifeMonths;
  final String? serialNumber;
  final String? location;
  final String? custodian;
  final String? billName;
  final String? nextDepreciation;
  final String? disposalDate;
  final String? disposalType;
  final double? saleAmount;

  const FixedAsset({
    required this.id,
    this.code = '',
    this.name = '',
    this.categoryName = '',
    this.state = 'draft',
    this.acquisitionDate = '',
    this.cost = 0,
    this.accumulated = 0,
    this.bookValue = 0,
    this.method = 'linear',
    this.rate,
    this.lifeMonths,
    this.serialNumber,
    this.location,
    this.custodian,
    this.billName,
    this.nextDepreciation,
    this.disposalDate,
    this.disposalType,
    this.saleAmount,
  });

  String get stateLabel => assetStateLabels[state] ?? state;
  String get methodLabel => assetMethodLabel(method, rate, lifeMonths);

  factory FixedAsset.fromJson(Map<String, dynamic> j) => FixedAsset(
        id: j['id']?.toString() ?? '',
        code: j['code']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        categoryName: j['category_name']?.toString() ?? '',
        state: j['state']?.toString() ?? 'draft',
        acquisitionDate: j['acquisition_date']?.toString() ?? '',
        cost: _d(j['cost']),
        accumulated: _d(j['accumulated']),
        bookValue: _d(j['book_value']),
        method: j['method']?.toString() ?? 'linear',
        rate: _dn(j['rate']),
        lifeMonths: j['life_months'] == null ? null : _i(j['life_months']),
        serialNumber: _s(j['serial_number']),
        location: _s(j['location']),
        custodian: _s(j['custodian_name']),
        billName: _s(j['bill_name']),
        nextDepreciation: _s(j['next_depreciation']),
        disposalDate: _s(j['disposal_date']),
        disposalType: _s(j['disposal_type']),
        saleAmount: _dn(j['sale_amount']),
      );
}

class AssetScheduleLine {
  final String id;
  final int sequence;
  final String date;
  final double amount;
  final double bookValue;
  final bool posted;
  final String? entryName;

  const AssetScheduleLine({required this.id, this.sequence = 0, this.date = '', this.amount = 0, this.bookValue = 0, this.posted = false, this.entryName});

  factory AssetScheduleLine.fromJson(Map<String, dynamic> j) => AssetScheduleLine(
        id: j['id']?.toString() ?? '',
        sequence: _i(j['sequence']),
        date: j['date']?.toString() ?? '',
        amount: _d(j['amount']),
        bookValue: _d(j['book_value']),
        posted: j['state'] == 'posted',
        entryName: _s(j['entry_name']),
      );
}

class FixedAssetDetail {
  final FixedAsset asset;
  final List<AssetScheduleLine> lines;
  final bool needsReview;

  const FixedAssetDetail({required this.asset, this.lines = const [], this.needsReview = false});

  /// Months that ended and are not posted yet.
  int dueCount(String today) => asset.state == 'running' ? lines.where((l) => !l.posted && l.date.compareTo(today) <= 0).length : 0;

  factory FixedAssetDetail.fromJson(Map<String, dynamic> j) => FixedAssetDetail(
        asset: FixedAsset.fromJson(j),
        lines: j['lines'] is List ? (j['lines'] as List).whereType<Map<String, dynamic>>().map(AssetScheduleLine.fromJson).toList() : const [],
        needsReview: j['needs_review'] == true,
      );
}

class FixedAssetList {
  final List<FixedAsset> assets;
  final double cost;
  final double accumulated;
  final double bookValue;
  final int dueLines;
  final int drafts;

  const FixedAssetList({this.assets = const [], this.cost = 0, this.accumulated = 0, this.bookValue = 0, this.dueLines = 0, this.drafts = 0});

  factory FixedAssetList.fromJson(Map<String, dynamic> j) {
    final t = j['totals'] is Map<String, dynamic> ? j['totals'] as Map<String, dynamic> : const <String, dynamic>{};
    return FixedAssetList(
      assets: j['data'] is List ? (j['data'] as List).whereType<Map<String, dynamic>>().map(FixedAsset.fromJson).toList() : const [],
      cost: _d(t['cost']),
      accumulated: _d(t['accumulated']),
      bookValue: _d(t['book_value']),
      dueLines: _i(t['due_lines']),
      drafts: _i(t['drafts']),
    );
  }
}
