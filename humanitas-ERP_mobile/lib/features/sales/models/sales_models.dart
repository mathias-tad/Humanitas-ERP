/// Sales quotations and orders (/sales/orders, featureslist §4).
library;

import '../../invoicing/models/invoicing_models.dart';
import '../../../core/printing/print_format.dart' show money;
export '../../../core/printing/print_format.dart' show money;

double _d(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();

const orderStateLabels = {
  'draft': 'Quotation',
  'sent': 'Quotation sent',
  'sale': 'Sales order',
  'done': 'Locked',
  'cancel': 'Cancelled',
};

const deliveryLabels = {'nothing': 'Not delivered', 'partial': 'Partly delivered', 'full': 'Delivered'};

class SalesOrderRow {
  final String id;
  final String name;
  final String state;
  final String? customerId;
  final String customerName;
  final DateTime? orderDate;
  final DateTime? validityDate;
  final String? salespersonName;
  final String currency;
  final double amountTotal;
  final bool totalsStale;
  final String? deliveryStatus;

  const SalesOrderRow({
    required this.id,
    required this.name,
    required this.state,
    this.customerId,
    required this.customerName,
    this.orderDate,
    this.validityDate,
    this.salespersonName,
    this.currency = 'ETB',
    this.amountTotal = 0,
    this.totalsStale = false,
    this.deliveryStatus,
  });

      factory SalesOrderRow.fromJson(Map<String, dynamic> j) => SalesOrderRow(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        state: j['state']?.toString() ?? 'draft',
        customerId: _s(j['customer_id']),
        customerName: j['customer_name']?.toString() ?? '',
        orderDate: DateTime.tryParse(j['order_date']?.toString() ?? ''),
        validityDate: DateTime.tryParse(j['validity_date']?.toString() ?? ''),
        salespersonName: _s(j['salesperson_name']),
        currency: j['currency']?.toString().trim() ?? 'ETB',
        amountTotal: _d(j['amount_total']),
        totalsStale: j['totals_stale'] == true,
        deliveryStatus: _s(j['delivery_status']),
      );

  bool get isQuotation => state == 'draft' || state == 'sent';
  String get stateLabel => orderStateLabels[state] ?? state;

  /// "Abebe Trading · 1,380.00 ETB" (or "Totals pending" when the tax calculator was not reachable).
  String get subtitle => '$customerName · ${totalsStale ? 'Totals pending' : '${money(amountTotal)} $currency'}';
}

class SalesOrderLine {
  final String? id;
  final String? displayType;
  final String? productId;
  final String productName;
  final String? productType;
  final String name;
  final double quantity;
  final double unitPrice;
  final double discountPercent;
  final String? taxCode;
  final double taxAmount;
  final double preTaxValue;
  final double qtyDelivered;
  final String? uomName;

  /// Margin from the product's cost, only for people who may see margins (null: hidden or no cost).
  final double? margin;
  final double? marginPercent;

  const SalesOrderLine({
    this.id,
    this.displayType,
    this.productId,
    this.productName = '',
    this.productType,
    this.name = '',
    this.quantity = 0,
    this.unitPrice = 0,
    this.discountPercent = 0,
    this.taxCode,
    this.taxAmount = 0,
    this.preTaxValue = 0,
    this.qtyDelivered = 0,
    this.uomName,
    this.margin,
    this.marginPercent,
  });

  factory SalesOrderLine.fromJson(Map<String, dynamic> j) => SalesOrderLine(
        id: _s(j['id']),
        displayType: _s(j['display_type']),
        productId: _s(j['product_id']),
        productName: j['product_name']?.toString() ?? '',
        productType: _s(j['product_type']),
        name: j['name']?.toString() ?? '',
        quantity: _d(j['quantity']),
        unitPrice: _d(j['unit_price']),
        discountPercent: _d(j['discount_percent']),
        taxCode: _s(j['tax_code']),
        taxAmount: _d(j['tax_amount']),
        preTaxValue: _d(j['pre_tax_value']),
        qtyDelivered: _d(j['qty_delivered']),
        uomName: _s(j['uom_name']),
        margin: j['margin'] is Map ? _d((j['margin'] as Map)['margin']) : null,
        marginPercent: j['margin'] is Map && (j['margin'] as Map)['margin_percent'] != null ? _d((j['margin'] as Map)['margin_percent']) : null,
      );

  bool get isProduct => displayType == null;

  /// "Margin 80.00 (40.0%)", or null when margins are hidden or the product has no cost.
  String? get marginText => margin == null ? null : 'Margin ${money(margin!)}${marginPercent == null ? '' : ' (${marginPercent!.toStringAsFixed(1)}%)'}';

  /// "2 x 100.00 · VAT15" (and the discount when there is one).
  String get detail {
    String q(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toString();
    return [
      '${q(quantity)} x ${money(unitPrice)}',
      if (discountPercent > 0) '-${q(discountPercent)}%',
      ?taxCode,
    ].join(' · ');
  }

  /// "4 of 10 delivered" (goods only).
  String? get delivered {
    if (!isProduct || productType == 'service') return null;
    String q(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toString();
    return qtyDelivered >= quantity ? '${q(quantity)} delivered' : '${q(qtyDelivered)} of ${q(quantity)} delivered';
  }
}

class SalesOrderDetail {
  final SalesOrderRow row;
  final String? customerId;
  final String? customerTin;
  final String? customerVatNumber;
  final String? customerPhone;
  final String? customerEmail;
  final String? customerRegion;
  final String? customerCity;
  final String? customerSubcity;
  final String? customerWoreda;
  final String? customerKebele;
  final String? customerHouseNumber;
  final String? customerZone;
  final String transactionType;
  final String? priceListName;
  final String? customerReference;
  final DateTime? commitmentDate;
  final DateTime? confirmedAt;
  final int paymentTermsDays;
  final String? notes;
  final String? terms;
  final double untaxed;
  final double tax;
  final double vatWithheld;
  final double incomeWithholding;
  final String? cancelReason;
  final bool everConfirmed;
  final List<SalesOrderLine> lines;

  /// Optional products offered on the quotation (outside the totals).
  final List<SalesOrderOption> options;

  /// The order's margin, only for people who may see margins.
  final ({double cost, double margin, double? percent, int withoutCost})? margin;

  /// What the order's invoices say: 'no', 'to_invoice' or 'invoiced'.
  final String? invoiceStatus;

  /// The customer's overdue invoices (when Sales Settings warn or block), else null.
  final ({int count, double amount, int days, String check})? overdue;

  const SalesOrderDetail({
    required this.row,
    this.customerId,
    this.customerTin,
    this.customerVatNumber,
    this.customerPhone,
    this.customerEmail,
    this.customerRegion,
    this.customerCity,
    this.customerSubcity,
    this.customerWoreda,
    this.customerKebele,
    this.customerHouseNumber,
    this.customerZone,
    this.transactionType = 'B2C',
    this.priceListName,
    this.customerReference,
    this.commitmentDate,
    this.confirmedAt,
    this.paymentTermsDays = 0,
    this.notes,
    this.terms,
    this.untaxed = 0,
    this.tax = 0,
    this.vatWithheld = 0,
    this.incomeWithholding = 0,
    this.cancelReason,
    this.everConfirmed = false,
    this.lines = const [],
    this.options = const [],
    this.margin,
    this.invoiceStatus,
    this.overdue,
  });

  /// "Abebe Trading has 2 overdue invoices (4,000.00 due, the oldest 70 days overdue)."
  String? get overdueText {
    final o = overdue;
    if (o == null || o.count <= 0) return null;
    return '${row.customerName} has ${o.count} overdue invoice${o.count == 1 ? '' : 's'} (${money(o.amount)} due, '
        'the oldest ${o.days} day${o.days == 1 ? '' : 's'} overdue).${o.check == 'block' ? ' Their goods cannot ship until they are paid.' : ''}';
  }

  /// Where the order is: Quotation -> Sales order -> Picking -> Shipped -> Invoiced (services skip the
  /// shipping steps). Returns the steps and the furthest one reached (null when cancelled).
  ({List<String> steps, String? current}) get progress {
    final ships = row.deliveryStatus != null && row.deliveryStatus != 'none';
    final steps = ['Quotation', 'Sales order', if (ships) 'Picking', if (ships) 'Shipped', 'Invoiced'];
    if (row.state == 'cancel') return (steps: steps, current: null);
    String current = 'Quotation';
    if (row.state == 'sale' || row.state == 'done') {
      current = 'Sales order';
      if (ships && row.deliveryStatus == 'partial') current = 'Picking';
      if (ships && row.deliveryStatus == 'full') current = 'Shipped';
      if (invoiceStatus == 'invoiced') current = 'Invoiced';
    }
    return (steps: steps, current: current);
  }

  factory SalesOrderDetail.fromJson(Map<String, dynamic> j) => SalesOrderDetail(
        row: SalesOrderRow.fromJson(j),
        customerId: _s(j['customer_id']),
        customerTin: _s(j['customer_tin']),
        customerVatNumber: _s(j['customer_vat_number']),
        customerPhone: _s(j['customer_phone']),
        customerEmail: _s(j['customer_email']),
        customerRegion: _s(j['customer_region']),
        customerCity: _s(j['customer_city']),
        customerSubcity: _s(j['customer_subcity']),
        customerWoreda: _s(j['customer_woreda']),
        customerKebele: _s(j['customer_kebele']),
        customerHouseNumber: _s(j['customer_house_number']),
        customerZone: _s(j['customer_zone']),
        transactionType: j['transaction_type']?.toString() ?? 'B2C',
        priceListName: _s(j['price_list_name']),
        customerReference: _s(j['customer_reference']),
        commitmentDate: DateTime.tryParse(j['commitment_date']?.toString() ?? ''),
        confirmedAt: DateTime.tryParse(j['confirmed_at']?.toString() ?? ''),
        paymentTermsDays: (j['payment_terms_days'] is num)
            ? (j['payment_terms_days'] as num).toInt()
            : int.tryParse(j['payment_terms_days']?.toString() ?? '0') ?? 0,
        notes: _s(j['notes']),
        terms: _s(j['terms']),
        untaxed: _d(j['amount_untaxed']),
        tax: _d(j['amount_tax']),
        vatWithheld: _d(j['amount_vat_withheld']),
        incomeWithholding: _d(j['amount_income_withholding']),
        cancelReason: _s(j['cancel_reason']),
        everConfirmed: j['confirmed_at'] != null,
        lines: j['lines'] is List ? (j['lines'] as List).whereType<Map<String, dynamic>>().map(SalesOrderLine.fromJson).toList() : const [],
        options: j['options'] is List ? (j['options'] as List).whereType<Map<String, dynamic>>().map(SalesOrderOption.fromJson).toList() : const [],
        margin: j['margin'] is Map
            ? (
                cost: _d((j['margin'] as Map)['cost']),
                margin: _d((j['margin'] as Map)['margin']),
                percent: (j['margin'] as Map)['margin_percent'] == null ? null : _d((j['margin'] as Map)['margin_percent']),
                withoutCost: _d((j['margin'] as Map)['lines_without_cost']).toInt(),
              )
            : null,
        invoiceStatus: _s(j['invoice_status']),
        overdue: j['overdue'] is Map
            ? (
                count: _d((j['overdue'] as Map)['count']).toInt(),
                amount: _d((j['overdue'] as Map)['amount']),
                days: _d((j['overdue'] as Map)['days']).toInt(),
                check: (j['overdue'] as Map)['check']?.toString() ?? 'warn',
              )
            : null,
      );

  /// The buttons the order offers for these permissions (same rules as the web).
  List<String> actions(bool Function(String) can) => [
        if (row.isQuotation && can('confirm_sales_orders')) 'confirm',
        if (row.isQuotation && can('edit_sales_orders')) 'send',
        if (row.state == 'cancel' && can('edit_sales_orders')) 'draft',
        if (row.state != 'cancel' && row.state != 'done' && can('cancel_sales_orders')) 'cancel',
      ];
}

/// An optional product on a quotation: outside the totals until the customer takes it.
class SalesOrderOption {
  final String id;
  final String productName;
  final String name;
  final double quantity;
  final double unitPrice;
  final double discountPercent;

  const SalesOrderOption({required this.id, this.productName = '', this.name = '', this.quantity = 1, this.unitPrice = 0, this.discountPercent = 0});

  factory SalesOrderOption.fromJson(Map<String, dynamic> j) => SalesOrderOption(
        id: j['id'].toString(),
        productName: j['product_name']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        quantity: _d(j['quantity']),
        unitPrice: _d(j['unit_price']),
        discountPercent: _d(j['discount_percent']),
      );

  /// Before tax: quantity x price less the discount.
  double get amount => (quantity * unitPrice * (1 - discountPercent / 100) * 100).roundToDouble() / 100;

  String get detail {
    String q(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toString();
    return ['${q(quantity)} x ${money(unitPrice)}', if (discountPercent > 0) '-${q(discountPercent)}%'].join(' · ');
  }
}

/// A quotation template to start a new quotation from.
class QuotationTemplateRow {
  final String id;
  final String name;
  final int products;
  final int options;

  const QuotationTemplateRow({required this.id, required this.name, this.products = 0, this.options = 0});

  factory QuotationTemplateRow.fromJson(Map<String, dynamic> j) => QuotationTemplateRow(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        products: _d(j['products']).toInt(),
        options: _d(j['options']).toInt(),
      );

  /// "3 products · 2 optional".
  String get summary => ['$products product${products == 1 ? '' : 's'}', if (options > 0) '$options optional'].join(' · ');
}

class SalesOrderPrintData {
  final SalesOrderDetail order;
  final InvoiceSeller seller;

  const SalesOrderPrintData({required this.order, required this.seller});

  factory SalesOrderPrintData.fromJson(Map<String, dynamic> j) {
    final sellerMap = j['seller'] is Map<String, dynamic> ? j['seller'] as Map<String, dynamic> : const <String, dynamic>{};
    return SalesOrderPrintData(
      order: SalesOrderDetail.fromJson(j),
      seller: InvoiceSeller.fromJson(sellerMap),
    );
  }
}

class SalesOrderPage {
  final List<SalesOrderRow> items;
  final int page;
  final int total;

  const SalesOrderPage({this.items = const [], this.page = 1, this.total = 0});

  factory SalesOrderPage.fromJson(Map<String, dynamic> j) {
    final meta = j['meta'] is Map<String, dynamic> ? j['meta'] as Map<String, dynamic> : const <String, dynamic>{};
    return SalesOrderPage(
      items: j['data'] is List ? (j['data'] as List).whereType<Map<String, dynamic>>().map(SalesOrderRow.fromJson).toList() : const [],
      page: (meta['page'] as num?)?.toInt() ?? 1,
      total: (meta['total'] as num?)?.toInt() ?? 0,
    );
  }

  bool get hasMore => items.length < total;
  SalesOrderPage append(SalesOrderPage next) => SalesOrderPage(items: [...items, ...next.items], page: next.page, total: next.total);
}

/// A line being typed on the phone: product, quantity (prices come from the price list).
class DraftLine {
  final String productId;
  final String productName;
  final double quantity;

  const DraftLine({required this.productId, required this.productName, this.quantity = 1});

  DraftLine copyWith({double? quantity}) => DraftLine(productId: productId, productName: productName, quantity: quantity ?? this.quantity);

  Map<String, dynamic> toJson() => {'product_id': productId, 'quantity': quantity};
}
