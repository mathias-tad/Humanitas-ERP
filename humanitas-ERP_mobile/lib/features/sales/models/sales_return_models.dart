double _d(dynamic v) => v is num ? v.toDouble() : double.tryParse(v?.toString() ?? '') ?? 0;

class SalesReturnLine {
  final String id;
  final String productId;
  final String productName;
  final String? sku;
  final double quantity;
  final double receivedQty;
  final double restockQty;
  final double scrapQty;
  final double replaceQty;
  final double unitPrice;

  const SalesReturnLine({
    required this.id,
    required this.productId,
    required this.productName,
    this.sku,
    required this.quantity,
    required this.receivedQty,
    required this.restockQty,
    required this.scrapQty,
    required this.replaceQty,
    required this.unitPrice,
  });

  factory SalesReturnLine.fromJson(Map<String, dynamic> j) => SalesReturnLine(
        id: j['id']?.toString() ?? '',
        productId: j['product_id']?.toString() ?? '',
        productName: j['product_name']?.toString() ?? '',
        sku: j['sku']?.toString(),
        quantity: _d(j['quantity']),
        receivedQty: _d(j['received_qty']),
        restockQty: _d(j['restock_qty']),
        scrapQty: _d(j['scrap_qty']),
        replaceQty: _d(j['replace_qty']),
        unitPrice: _d(j['unit_price']),
      );
}

class SalesReturnRow {
  final String id;
  final String name;
  final String state;
  final String customerId;
  final String customerName;
  final String? orderName;
  final String? invoiceName;
  final String reason;
  final String? reasonNote;
  final String? resolutionType;
  final double refundAmount;
  final double totalQty;
  final List<SalesReturnLine> lines;

  const SalesReturnRow({
    required this.id,
    required this.name,
    required this.state,
    required this.customerId,
    required this.customerName,
    this.orderName,
    this.invoiceName,
    required this.reason,
    this.reasonNote,
    this.resolutionType,
    required this.refundAmount,
    required this.totalQty,
    this.lines = const [],
  });

  factory SalesReturnRow.fromJson(Map<String, dynamic> j) => SalesReturnRow(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        state: j['state']?.toString() ?? 'draft',
        customerId: j['customer_id']?.toString() ?? '',
        customerName: j['customer_name']?.toString() ?? '',
        orderName: j['order_name']?.toString(),
        invoiceName: j['invoice_name']?.toString(),
        reason: j['reason']?.toString() ?? 'damaged',
        reasonNote: j['reason_note']?.toString(),
        resolutionType: j['resolution_type']?.toString(),
        refundAmount: _d(j['refund_amount']),
        totalQty: _d(j['total_qty']),
        lines: (j['lines'] as List<dynamic>? ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(SalesReturnLine.fromJson)
            .toList(),
      );
}
