/// Alternative requests for quotation (featureslist §3; Odoo Purchase "Alternatives"): the same
/// products asked from several vendors, compared side by side, one chosen.
library;

double _num(Object? v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;
DateTime? _date(Object? v) => v == null ? null : DateTime.tryParse(v.toString());

/// Whether a request can still get alternatives or be chosen among them.
bool isOpenRequest(String state) => state == 'draft' || state == 'sent' || state == 'to_approve';

class PurchaseAlternative {
  final String id;
  final String name;
  final String vendorId;
  final String vendorName;
  final String state;
  final String stateLabel;
  final double amountUntaxed;
  final double amountTotal;
  final String currency;
  final DateTime? datePlanned;

  const PurchaseAlternative({
    required this.id,
    required this.name,
    required this.vendorId,
    required this.vendorName,
    required this.state,
    required this.stateLabel,
    required this.amountUntaxed,
    required this.amountTotal,
    required this.currency,
    this.datePlanned,
  });

  factory PurchaseAlternative.fromJson(Map<String, dynamic> j) => PurchaseAlternative(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        vendorId: j['vendor_id']?.toString() ?? '',
        vendorName: j['vendor_name']?.toString() ?? '',
        state: j['state']?.toString() ?? 'draft',
        stateLabel: j['state_label']?.toString() ?? '',
        amountUntaxed: _num(j['amount_untaxed']),
        amountTotal: _num(j['amount_total']),
        currency: j['currency']?.toString() ?? 'ETB',
        datePlanned: _date(j['date_planned']),
      );
}

class CompareCell {
  final double quantity;
  final double netUnitPrice;
  final double subtotal;
  final DateTime? datePlanned;
  final bool best;
  const CompareCell({required this.quantity, required this.netUnitPrice, required this.subtotal, this.datePlanned, this.best = false});

  factory CompareCell.fromJson(Map<String, dynamic> j) => CompareCell(
        quantity: _num(j['quantity']),
        netUnitPrice: _num(j['netUnitPrice']),
        subtotal: _num(j['subtotal']),
        datePlanned: _date(j['datePlanned']),
        best: j['best'] == true,
      );
}

class CompareOffer {
  final String orderId;
  final String name;
  final String vendorName;
  final String state;
  final String currency;
  final double amountUntaxed;
  final double amountTotal;
  final DateTime? datePlanned;
  final int productsOffered;
  final bool complete;
  const CompareOffer({
    required this.orderId,
    required this.name,
    required this.vendorName,
    required this.state,
    required this.currency,
    required this.amountUntaxed,
    required this.amountTotal,
    this.datePlanned,
    required this.productsOffered,
    required this.complete,
  });

  factory CompareOffer.fromJson(Map<String, dynamic> j) => CompareOffer(
        orderId: j['orderId'].toString(),
        name: j['name']?.toString() ?? '',
        vendorName: j['vendorName']?.toString() ?? '',
        state: j['state']?.toString() ?? 'draft',
        currency: j['currency']?.toString() ?? 'ETB',
        amountUntaxed: _num(j['amountUntaxed']),
        amountTotal: _num(j['amountTotal']),
        datePlanned: _date(j['datePlanned']),
        productsOffered: _num(j['productsOffered']).toInt(),
        complete: j['complete'] == true,
      );
}

class CompareRow {
  final String key;
  final String name;
  final Map<String, CompareCell?> cells;
  const CompareRow({required this.key, required this.name, required this.cells});

  factory CompareRow.fromJson(Map<String, dynamic> j) {
    final raw = j['cells'] is Map ? (j['cells'] as Map) : const {};
    return CompareRow(
      key: j['key']?.toString() ?? '',
      name: j['name']?.toString() ?? '',
      cells: {for (final e in raw.entries) e.key.toString(): e.value is Map<String, dynamic> ? CompareCell.fromJson(e.value as Map<String, dynamic>) : null},
    );
  }
}

class PurchaseComparison {
  final List<CompareOffer> offers;
  final List<CompareRow> rows;
  final String? cheapestOrderId;
  final String? earliestOrderId;
  const PurchaseComparison({required this.offers, required this.rows, this.cheapestOrderId, this.earliestOrderId});

  factory PurchaseComparison.fromJson(Map<String, dynamic> j) => PurchaseComparison(
        offers: (j['orders'] as List? ?? const []).whereType<Map<String, dynamic>>().map(CompareOffer.fromJson).toList(),
        rows: (j['rows'] as List? ?? const []).whereType<Map<String, dynamic>>().map(CompareRow.fromJson).toList(),
        cheapestOrderId: j['cheapestOrderId']?.toString(),
        earliestOrderId: j['earliestOrderId']?.toString(),
      );

  /// Short labels under an offer: how many products it covers, cheapest, earliest.
  String noteFor(String orderId) {
    final o = offers.where((x) => x.orderId == orderId).firstOrNull;
    if (o == null) return '';
    return [
      if (!o.complete) '${o.productsOffered} of ${rows.length} products',
      if (cheapestOrderId == orderId) 'Cheapest',
      if (earliestOrderId == orderId) 'Earliest',
    ].join(' · ');
  }
}
