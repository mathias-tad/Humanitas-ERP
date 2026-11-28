/// Scrap on mobile (featureslist §2); mirrors GET /inventory/scrap.
String? _str(dynamic v) {
  if (v == null) return null;
  final s = v.toString();
  return s.isEmpty ? null : s;
}

double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);

double? _numOrNull(dynamic v) => v == null ? null : _num(v);

const scrapReasons = <String, String>{
  'damaged': 'Damaged',
  'expired': 'Expired',
  'defective': 'Defective',
  'contaminated': 'Contaminated',
  'obsolete': 'Obsolete',
  'lost': 'Lost / missing',
  'sample': 'Sample / giveaway',
  'other': 'Other',
};

String _qty(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2);

/// Why a scrap cannot be sent yet, or null.
String? scrapInputProblem({required String quantity, required double available, String? reason, String? note}) {
  final q = double.tryParse(quantity.replaceAll(',', '.'));
  if (q == null || q <= 0) return 'Enter how many to scrap';
  if (q > available) return 'Only ${_qty(available)} is there';
  if (reason == null) return 'Choose why';
  if (reason == 'other' && (note == null || note.trim().isEmpty)) return 'Say why in the note';
  return null;
}

class ScrapEntry {
  final String id;
  final String reference;
  final String productName;
  final String? lotName;
  final String? locationCode;
  final String? warehouseName;
  final double quantity;
  final double? value;
  final String reason;
  final String reasonLabel;
  final String? notes;
  final String? date;
  final String? scrappedBy;
  final bool reversed;

  const ScrapEntry({
    required this.id,
    required this.reference,
    required this.productName,
    this.lotName,
    this.locationCode,
    this.warehouseName,
    this.quantity = 0,
    this.value,
    this.reason = 'other',
    this.reasonLabel = 'Other',
    this.notes,
    this.date,
    this.scrappedBy,
    this.reversed = false,
  });

  factory ScrapEntry.fromJson(Map<String, dynamic> j) {
    final reason = _str(j['reason']) ?? 'other';
    final done = _str(j['done_at']);
    return ScrapEntry(
      id: j['id'].toString(),
      reference: _str(j['reference']) ?? '',
      productName: _str(j['product_name']) ?? '',
      lotName: _str(j['lot_name']),
      locationCode: _str(j['location_code']),
      warehouseName: _str(j['warehouse_name']),
      quantity: _num(j['quantity']),
      value: _numOrNull(j['value']),
      reason: reason,
      reasonLabel: _str(j['reason_label']) ?? scrapReasons[reason] ?? reason,
      notes: _str(j['notes']),
      date: done == null ? null : (done.length >= 10 ? done.substring(0, 10) : done),
      scrappedBy: _str(j['scrapped_by']),
      reversed: j['reversed'] == true,
    );
  }

  String get quantityLabel => _qty(quantity);

  String get subtitle => [
        [?date, reasonLabel].join(' · '),
        [productName, ?lotName].join(' · '),
        [?warehouseName, ?locationCode, ?scrappedBy].join(' · '),
      ].where((s) => s.isNotEmpty).join('\n');
}

class ScrapPage {
  final List<ScrapEntry> entries;
  final int total;
  final double? value;

  const ScrapPage({this.entries = const [], this.total = 0, this.value});

  factory ScrapPage.fromJson(Map<String, dynamic> j) {
    final data = j['data'];
    final totals = j['totals'];
    final meta = j['meta'];
    return ScrapPage(
      entries: data is List ? data.whereType<Map<String, dynamic>>().map(ScrapEntry.fromJson).toList() : const [],
      total: meta is Map ? _num(meta['total']).toInt() : 0,
      value: totals is Map ? _numOrNull(totals['value']) : null,
    );
  }
}
