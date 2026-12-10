double _num(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
int _int(dynamic v) => v == null ? 0 : (v is int ? v : int.tryParse(v.toString()) ?? 0);
String _str(dynamic v) => v?.toString() ?? '';
String? _optStr(dynamic v) => v?.toString();

class SalesTrendRow {
  final String period;
  final double revenue;
  final double previousRevenue;
  final double growthPercent;
  final int orderCount;
  final int invoiceCount;

  const SalesTrendRow({
    required this.period,
    required this.revenue,
    required this.previousRevenue,
    required this.growthPercent,
    required this.orderCount,
    required this.invoiceCount,
  });

  factory SalesTrendRow.fromJson(Map<String, dynamic> j) => SalesTrendRow(
        period: _str(j['period']),
        revenue: _num(j['revenue']),
        previousRevenue: _num(j['previous_revenue']),
        growthPercent: _num(j['growth_percent']),
        orderCount: _int(j['order_count']),
        invoiceCount: _int(j['invoice_count']),
      );
}

class SalesTrendsReport {
  final String granularity;
  final String from;
  final String to;
  final double currentRevenue;
  final double previousRevenue;
  final double growthPercent;
  final List<SalesTrendRow> rows;

  const SalesTrendsReport({
    required this.granularity,
    required this.from,
    required this.to,
    required this.currentRevenue,
    required this.previousRevenue,
    required this.growthPercent,
    required this.rows,
  });

  factory SalesTrendsReport.fromJson(Map<String, dynamic> j) {
    final s = j['summary'] is Map ? j['summary'] as Map : const {};
    final list = (j['rows'] as List? ?? const []).whereType<Map<String, dynamic>>().map(SalesTrendRow.fromJson).toList();
    return SalesTrendsReport(
      granularity: _str(j['granularity']),
      from: _str(j['from']),
      to: _str(j['to']),
      currentRevenue: _num(s['current_revenue']),
      previousRevenue: _num(s['previous_revenue']),
      growthPercent: _num(s['growth_percent']),
      rows: list,
    );
  }
}

class SalesFunnelStage {
  final String stage;
  final String label;
  final int count;
  final double value;
  final double conversionPercent;
  final double dropOffPercent;
  final double? medianDays;

  const SalesFunnelStage({
    required this.stage,
    required this.label,
    required this.count,
    required this.value,
    required this.conversionPercent,
    required this.dropOffPercent,
    this.medianDays,
  });

  factory SalesFunnelStage.fromJson(Map<String, dynamic> j) => SalesFunnelStage(
        stage: _str(j['stage']),
        label: _str(j['label']),
        count: _int(j['count']),
        value: _num(j['value']),
        conversionPercent: _num(j['conversion_percent']),
        dropOffPercent: _num(j['drop_off_percent']),
        medianDays: j['median_days'] != null ? _num(j['median_days']) : null,
      );
}

class SalesFunnelReport {
  final double overallConversionPercent;
  final List<SalesFunnelStage> stages;

  const SalesFunnelReport({
    required this.overallConversionPercent,
    required this.stages,
  });

  factory SalesFunnelReport.fromJson(Map<String, dynamic> j) => SalesFunnelReport(
        overallConversionPercent: _num(j['overall_conversion_percent']),
        stages: (j['stages'] as List? ?? const []).whereType<Map<String, dynamic>>().map(SalesFunnelStage.fromJson).toList(),
      );
}

class AgedCustomerRow {
  final String customerId;
  final String customerName;
  final double current;
  final double d1_30;
  final double d31_60;
  final double d61_90;
  final double d90Plus;
  final double total;
  final int invoiceCount;

  const AgedCustomerRow({
    required this.customerId,
    required this.customerName,
    required this.current,
    required this.d1_30,
    required this.d31_60,
    required this.d61_90,
    required this.d90Plus,
    required this.total,
    required this.invoiceCount,
  });

  factory AgedCustomerRow.fromJson(Map<String, dynamic> j) => AgedCustomerRow(
        customerId: _str(j['customer_id']),
        customerName: _str(j['customer_name']),
        current: _num(j['current']),
        d1_30: _num(j['d1_30']),
        d31_60: _num(j['d31_60']),
        d61_90: _num(j['d61_90']),
        d90Plus: _num(j['d90_plus']),
        total: _num(j['total']),
        invoiceCount: _int(j['invoice_count']),
      );
}

class AgedReceivablesReport {
  final String asOf;
  final List<AgedCustomerRow> rows;
  final double total;
  final double d90PlusTotal;

  const AgedReceivablesReport({
    required this.asOf,
    required this.rows,
    required this.total,
    required this.d90PlusTotal,
  });

  factory AgedReceivablesReport.fromJson(Map<String, dynamic> j) {
    final t = j['totals'] is Map ? j['totals'] as Map : const {};
    return AgedReceivablesReport(
      asOf: _str(j['as_of']),
      rows: (j['rows'] as List? ?? const []).whereType<Map<String, dynamic>>().map(AgedCustomerRow.fromJson).toList(),
      total: _num(t['total']),
      d90PlusTotal: _num(t['d90_plus']),
    );
  }
}

class SalesTopCustomer {
  final String customerId;
  final String customerName;
  final int orderCount;
  final double revenue;

  const SalesTopCustomer({
    required this.customerId,
    required this.customerName,
    required this.orderCount,
    required this.revenue,
  });

  factory SalesTopCustomer.fromJson(Map<String, dynamic> j) => SalesTopCustomer(
        customerId: _str(j['customer_id']),
        customerName: _str(j['customer_name']),
        orderCount: _int(j['order_count']),
        revenue: _num(j['revenue']),
      );
}

class SalesTopProduct {
  final String productId;
  final String productName;
  final String? sku;
  final double quantity;
  final double revenue;
  final double? margin;
  final double? marginPercent;

  const SalesTopProduct({
    required this.productId,
    required this.productName,
    this.sku,
    required this.quantity,
    required this.revenue,
    this.margin,
    this.marginPercent,
  });

  factory SalesTopProduct.fromJson(Map<String, dynamic> j) => SalesTopProduct(
        productId: _str(j['product_id']),
        productName: _str(j['product_name']),
        sku: _optStr(j['sku']),
        quantity: _num(j['quantity']),
        revenue: _num(j['revenue']),
        margin: j['margin'] != null ? _num(j['margin']) : null,
        marginPercent: j['margin_percent'] != null ? _num(j['margin_percent']) : null,
      );
}

class SalesTopRegion {
  final String region;
  final String city;
  final int orderCount;
  final double revenue;

  const SalesTopRegion({
    required this.region,
    required this.city,
    required this.orderCount,
    required this.revenue,
  });

  factory SalesTopRegion.fromJson(Map<String, dynamic> j) => SalesTopRegion(
        region: _str(j['region']),
        city: _str(j['city']),
        orderCount: _int(j['order_count']),
        revenue: _num(j['revenue']),
      );
}

class SalesTopReport {
  final List<SalesTopCustomer> customers;
  final List<SalesTopProduct> products;
  final List<SalesTopRegion> regions;

  const SalesTopReport({
    required this.customers,
    required this.products,
    required this.regions,
  });

  factory SalesTopReport.fromJson(Map<String, dynamic> j) => SalesTopReport(
        customers: (j['customers'] as List? ?? const []).whereType<Map<String, dynamic>>().map(SalesTopCustomer.fromJson).toList(),
        products: (j['products'] as List? ?? const []).whereType<Map<String, dynamic>>().map(SalesTopProduct.fromJson).toList(),
        regions: (j['regions'] as List? ?? const []).whereType<Map<String, dynamic>>().map(SalesTopRegion.fromJson).toList(),
      );
}
