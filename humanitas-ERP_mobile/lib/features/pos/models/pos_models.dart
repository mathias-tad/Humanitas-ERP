/// Point of Sale module models.
library;


double _d(dynamic v) =>
    v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
String? _s(dynamic v) =>
    v == null || v.toString().isEmpty ? null : v.toString();
int _i(dynamic v) =>
    v == null ? 0 : (v is num ? v.toInt() : int.tryParse(v.toString()) ?? 0);
List<String> _sl(dynamic v) {
  if (v is List) return v.map((e) => e.toString()).toList();
  if (v is String && v.isNotEmpty) return v.split(',').map((s) => s.trim()).toList();
  return const [];
}

// ── PosConfig ────────────────────────────────────────────────────────────────

const posOrderTypeLabels = <String, String>{
  'dine_in': 'Dine In',
  'takeaway': 'Takeaway',
  'delivery': 'Delivery',
};

class PosConfig {
  final String id;
  final String name;
  final String? code;
  final String? branchId;
  final String? branchName;
  final String? companyId;
  final String? warehouseId;
  final String? warehouseName;
  final bool isActive;
  final String? receiptHeader;
  final String? receiptFooter;
  final String? receiptLogoUrl;
  final bool isRestaurant;
  final bool allowDiscount;
  final String maxDiscountPercent;
  final bool allowPriceOverride;
  final bool allowRefunds;
  final bool requireCustomer;
  final bool ifaceTaxIncluded;
  final String receiptPrefix;
  final List<String> paymentMethodIds;
  final List<PosPaymentMethod> paymentMethods;
  final String? currentSessionId;
  final String? currentSessionState;
  final String receiptPaperSize;
  final bool blindClose;

  const PosConfig({
    required this.id,
    required this.name,
    this.code,
    this.branchId,
    this.branchName,
    this.companyId,
    this.warehouseId,
    this.warehouseName,
    this.isActive = true,
    this.receiptHeader,
    this.receiptFooter,
    this.receiptLogoUrl,
    this.isRestaurant = false,
    this.allowDiscount = true,
    this.maxDiscountPercent = '0',
    this.allowPriceOverride = false,
    this.allowRefunds = true,
    this.requireCustomer = false,
    this.ifaceTaxIncluded = true,
    this.receiptPrefix = 'POS',
    this.paymentMethodIds = const [],
    this.paymentMethods = const [],
    this.currentSessionId,
    this.currentSessionState,
    this.receiptPaperSize = '80mm',
    this.blindClose = false,
  });

  factory PosConfig.fromJson(Map<String, dynamic> j) => PosConfig(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        code: _s(j['code']),
        branchId: _s(j['branch_id']),
        branchName: _s(j['branch_name']),
        companyId: _s(j['company_id']),
        warehouseId: _s(j['warehouse_id']),
        warehouseName: _s(j['warehouse_name']),
        isActive: j['is_active'] != false,
        receiptHeader: _s(j['receipt_header']),
        receiptFooter: _s(j['receipt_footer']),
        receiptLogoUrl: _s(j['receipt_logo_url']),
        isRestaurant: j['is_restaurant'] == true,
        allowDiscount: j['allow_discount'] != false,
        maxDiscountPercent: j['max_discount_percent']?.toString() ?? '0',
        allowPriceOverride: j['allow_price_override'] == true,
        allowRefunds: j['allow_refunds'] != false,
        requireCustomer: j['require_customer'] == true,
        ifaceTaxIncluded: j['iface_tax_included'] != false,
        receiptPrefix: j['receipt_prefix']?.toString() ?? 'POS',
        paymentMethodIds: _sl(j['payment_method_ids']),
        paymentMethods: ((j['payment_methods'] as List?) ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(PosPaymentMethod.fromJson)
            .toList(),
        currentSessionId: _s(j['current_session_id']),
        currentSessionState: _s(j['current_session_state']),
        receiptPaperSize: j['receipt_paper_size']?.toString() ?? '80mm',
        blindClose: j['blind_close'] == true,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'code': code,
        'branch_id': branchId,
        'warehouse_id': warehouseId,
        'is_active': isActive,
        'receipt_header': receiptHeader,
        'receipt_footer': receiptFooter,
        'receipt_logo_url': receiptLogoUrl,
        'is_restaurant': isRestaurant,
        'allow_discount': allowDiscount,
        'max_discount_percent': maxDiscountPercent,
        'allow_price_override': allowPriceOverride,
        'allow_refunds': allowRefunds,
        'require_customer': requireCustomer,
        'iface_tax_included': ifaceTaxIncluded,
        'receipt_prefix': receiptPrefix,
      };
}

// ── PosPaymentMethod ─────────────────────────────────────────────────────────

class PosPaymentMethod {
  final String id;
  final String name;
  final String type;
  final bool isCashCount;
  final bool isActive;
  final int sortOrder;
  final String? accountKey;
  final Map<String, dynamic>? gatewayConfig;

  const PosPaymentMethod({
    required this.id,
    required this.name,
    this.type = 'other',
    this.isCashCount = false,
    this.isActive = true,
    this.sortOrder = 0,
    this.accountKey,
    this.gatewayConfig,
  });

  factory PosPaymentMethod.fromJson(Map<String, dynamic> j) => PosPaymentMethod(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        type: j['type']?.toString() ?? 'other',
        isCashCount: j['is_cash_count'] == true,
        isActive: j['is_active'] != false,
        sortOrder: _i(j['sort_order']),
        accountKey: j['account_key']?.toString(),
        gatewayConfig: j['gateway_config'] is Map<String, dynamic> ? j['gateway_config'] as Map<String, dynamic> : null,
      );
}

// ── PosCategory ──────────────────────────────────────────────────────────────

class PosCategory {
  final String id;
  final String name;
  final String? parentId;
  final String? color;
  final String? imageUrl;
  final int sortOrder;
  final int productCount;
  final List<PosCategory> children;

  const PosCategory({
    required this.id,
    required this.name,
    this.parentId,
    this.color,
    this.imageUrl,
    this.sortOrder = 0,
    this.productCount = 0,
    this.children = const [],
  });

  factory PosCategory.fromJson(Map<String, dynamic> j) => PosCategory(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        parentId: _s(j['parent_id']),
        color: _s(j['color']),
        imageUrl: _s(j['image_url']),
        sortOrder: _i(j['sort_order']),
        productCount: _i(j['product_count']),
        children: ((j['children'] as List?) ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(PosCategory.fromJson)
            .toList(),
      );
}

// ── PosSession ───────────────────────────────────────────────────────────────

const sessionStateLabels = <String, String>{
  'opening': 'Opening',
  'opened': 'Opened',
  'closing': 'Closing',
  'closed': 'Closed',
};

class PosSession {
  final String id;
  final String configId;
  final String configName;
  final String userId;
  final String userName;
  final String state;
  final String openingBalance;
  final String? closingBalance;
  final String? expectedBalance;
  final String? difference;
  final String? openingNotes;
  final String? closingNotes;
  final String openedAt;
  final String? closedAt;
  final int orderCount;
  final String totalRevenue;
  final List<PosCashMove>? cashMoves;
  final List<DenominationCount>? openingDenominations;
  final List<DenominationCount>? closingDenominations;

  const PosSession({
    required this.id,
    required this.configId,
    required this.configName,
    required this.userId,
    required this.userName,
    this.state = 'opened',
    this.openingBalance = '0',
    this.closingBalance,
    this.expectedBalance,
    this.difference,
    this.openingNotes,
    this.closingNotes,
    required this.openedAt,
    this.closedAt,
    this.orderCount = 0,
    this.totalRevenue = '0',
    this.cashMoves,
    this.openingDenominations,
    this.closingDenominations,
  });

  factory PosSession.fromJson(Map<String, dynamic> j) => PosSession(
        id: j['id'].toString(),
        configId: j['config_id'].toString(),
        configName: j['config_name']?.toString() ?? '',
        userId: j['user_id'].toString(),
        userName: j['user_name']?.toString() ?? '',
        state: j['state']?.toString() ?? 'opened',
        openingBalance: j['opening_balance']?.toString() ?? '0',
        closingBalance: _s(j['closing_balance']),
        expectedBalance: _s(j['expected_balance']),
        difference: _s(j['difference']),
        openingNotes: _s(j['opening_notes']),
        closingNotes: _s(j['closing_notes']),
        openedAt: j['opened_at']?.toString() ?? '',
        closedAt: _s(j['closed_at']),
        orderCount: _i(j['order_count']),
        totalRevenue: j['total_revenue']?.toString() ?? '0',
        cashMoves: j['cash_moves'] != null
            ? ((j['cash_moves'] as List?) ?? const [])
                .whereType<Map<String, dynamic>>()
                .map(PosCashMove.fromJson)
                .toList()
            : null,
        openingDenominations: j['opening_denominations'] != null
            ? ((j['opening_denominations'] as List?) ?? const [])
                .whereType<Map<String, dynamic>>()
                .map(DenominationCount.fromJson)
                .toList()
            : null,
        closingDenominations: j['closing_denominations'] != null
            ? ((j['closing_denominations'] as List?) ?? const [])
                .whereType<Map<String, dynamic>>()
                .map(DenominationCount.fromJson)
                .toList()
            : null,
      );

  String get stateLabel => sessionStateLabels[state] ?? state;
}

// ── PosOrder ─────────────────────────────────────────────────────────────────

const orderStateLabels = <String, String>{
  'draft': 'Draft',
  'paid': 'Paid',
  'done': 'Done',
  'invoiced': 'Invoiced',
  'refunded': 'Refunded',
  'cancelled': 'Cancelled',
};

class PosOrder {
  final String id;
  final String name;
  final String sessionId;
  final String configId;
  final String configName;
  final String userId;
  final String userName;
  final String? customerId;
  final String? customerName;
  final String state;
  final String orderType;
  final String? tableId;
  final String? tableName;
  final String amountTotal;
  final String amountTax;
  final String amountUntaxed;
  final String amountDiscount;
  final String amountPaid;
  final String amountReturn;
  final bool isRefund;
  final String? refundReason;
  final String? originalOrderId;
  final String? notes;
  final String dateOrder;
  final String invoiceStatus;
  final String stockStatus;
  final String? invoiceError;
  final String? stockError;
  final List<PosOrderLine> lines;
  final List<PosPaymentEntry> payments;
  /// MoR registration of the sale, from its invoice.
  final String? invoiceId;
  final String? invoiceName;
  final String? irn;
  /// MoR's signed QR (usually a base64 PNG), shown as MoR drew it.
  final String? qrCode;
  final String? morStatus;
  final String? morLabel;
  final bool morRequired;
  /// False while MoR has not given the sale an IRN: no final receipt until then.
  final bool receiptReady;
  final int receiptPrintCount;

  const PosOrder({
    required this.id,
    required this.name,
    required this.sessionId,
    required this.configId,
    required this.configName,
    required this.userId,
    required this.userName,
    this.customerId,
    this.customerName,
    this.state = 'draft',
    this.orderType = 'takeaway',
    this.tableId,
    this.tableName,
    this.amountTotal = '0',
    this.amountTax = '0',
    this.amountUntaxed = '0',
    this.amountDiscount = '0',
    this.amountPaid = '0',
    this.amountReturn = '0',
    this.isRefund = false,
    this.refundReason,
    this.originalOrderId,
    this.notes,
    required this.dateOrder,
    this.invoiceStatus = 'pending',
    this.stockStatus = 'pending',
    this.invoiceError,
    this.stockError,
    this.lines = const [],
    this.payments = const [],
    this.invoiceId,
    this.invoiceName,
    this.irn,
    this.qrCode,
    this.morStatus,
    this.morLabel,
    this.morRequired = false,
    this.receiptReady = true,
    this.receiptPrintCount = 0,
  });

  factory PosOrder.fromJson(Map<String, dynamic> j) => PosOrder(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        sessionId: j['session_id'].toString(),
        configId: j['config_id'].toString(),
        configName: j['config_name']?.toString() ?? '',
        userId: j['user_id'].toString(),
        userName: j['user_name']?.toString() ?? '',
        customerId: _s(j['customer_id']),
        customerName: _s(j['customer_name']),
        state: j['state']?.toString() ?? 'draft',
        orderType: j['order_type']?.toString() ?? 'takeaway',
        tableId: _s(j['table_id']),
        tableName: _s(j['table_name']),
        amountTotal: j['amount_total']?.toString() ?? '0',
        amountTax: j['amount_tax']?.toString() ?? '0',
        amountUntaxed: j['amount_untaxed']?.toString() ?? '0',
        amountDiscount: j['amount_discount']?.toString() ?? '0',
        amountPaid: j['amount_paid']?.toString() ?? '0',
        amountReturn: j['amount_return']?.toString() ?? '0',
        isRefund: j['is_refund'] == true,
        refundReason: _s(j['refund_reason']),
        originalOrderId: _s(j['original_order_id']),
        notes: _s(j['notes']),
        dateOrder: j['date_order']?.toString() ?? '',
        invoiceStatus: j['invoice_status']?.toString() ?? 'pending',
        stockStatus: j['stock_status']?.toString() ?? 'pending',
        invoiceError: _s(j['invoice_error']),
        stockError: _s(j['stock_error']),
        lines: ((j['lines'] as List?) ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(PosOrderLine.fromJson)
            .toList(),
        payments: ((j['payments'] as List?) ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(PosPaymentEntry.fromJson)
            .toList(),
        invoiceId: _s(j['invoice_id']),
        invoiceName: _s(j['invoice_name']),
        irn: _s(j['irn']),
        qrCode: _s(j['qr_code']),
        morStatus: _s(j['mor_status']),
        morLabel: _s(j['mor_label']),
        morRequired: j['mor_required'] == true,
        receiptReady: j['receipt_ready'] != false,
        receiptPrintCount: int.tryParse(j['receipt_print_count']?.toString() ?? '') ?? 0,
      );

  bool get hasIrn => irn != null && irn!.isNotEmpty;
  /// MoR refused it, or the invoice could not be made: someone has to act.
  bool get morProblem => morStatus == 'refused' || morStatus == 'failed' || invoiceStatus == 'failed';

  String get stateLabel => orderStateLabels[state] ?? state;
  String get orderTypeLabel => posOrderTypeLabels[orderType] ?? orderType;
}

// ── PosOrderLine ─────────────────────────────────────────────────────────────

class PosOrderLine {
  final String? id;
  final String productId;
  final String productName;
  final String? sku;
  final String quantity;
  final String unitPrice;
  final String discountPercent;
  final String discountAmount;
  final String? taxCode;
  final String taxAmount;
  final String exciseRate;
  final String exciseAmount;
  final String lineTotal;
  final String? note;

  const PosOrderLine({
    this.id,
    required this.productId,
    required this.productName,
    this.sku,
    this.quantity = '1',
    this.unitPrice = '0',
    this.discountPercent = '0',
    this.discountAmount = '0',
    this.taxCode,
    this.taxAmount = '0',
    this.exciseRate = '0',
    this.exciseAmount = '0',
    this.lineTotal = '0',
    this.note,
  });

  factory PosOrderLine.fromJson(Map<String, dynamic> j) => PosOrderLine(
        id: _s(j['id']),
        productId: j['product_id'].toString(),
        productName: j['product_name']?.toString() ?? '',
        sku: _s(j['sku']),
        quantity: j['quantity']?.toString() ?? '1',
        unitPrice: j['unit_price']?.toString() ?? '0',
        discountPercent: j['discount_percent']?.toString() ?? '0',
        discountAmount: j['discount_amount']?.toString() ?? '0',
        taxCode: _s(j['tax_code']),
        taxAmount: j['tax_amount']?.toString() ?? '0',
        exciseRate: j['excise_rate']?.toString() ?? '0',
        exciseAmount: j['excise_amount']?.toString() ?? '0',
        lineTotal: j['line_total']?.toString() ?? '0',
        note: _s(j['note']),
      );

  Map<String, dynamic> toJson() => {
        if (id != null) 'id': id,
        'product_id': productId,
        'product_name': productName,
        'sku': sku,
        'quantity': quantity,
        'unit_price': unitPrice,
        'discount_percent': discountPercent,
        'discount_amount': discountAmount,
        'tax_code': taxCode,
        'tax_amount': taxAmount,
        'excise_rate': exciseRate,
        'excise_amount': exciseAmount,
        'line_total': lineTotal,
        'note': note,
      };
}

// ── PosPaymentEntry ──────────────────────────────────────────────────────────

class PosPaymentEntry {
  final String? id;
  final String paymentMethodId;
  final String paymentMethodName;
  final String amount;
  final bool isChange;

  const PosPaymentEntry({
    this.id,
    required this.paymentMethodId,
    required this.paymentMethodName,
    this.amount = '0',
    this.isChange = false,
  });

  factory PosPaymentEntry.fromJson(Map<String, dynamic> j) => PosPaymentEntry(
        id: _s(j['id']),
        paymentMethodId: j['payment_method_id'].toString(),
        paymentMethodName: j['payment_method_name']?.toString() ?? '',
        amount: j['amount']?.toString() ?? '0',
        isChange: j['is_change'] == true,
      );

  Map<String, dynamic> toJson() => {
        if (id != null) 'id': id,
        'payment_method_id': paymentMethodId,
        'payment_method_name': paymentMethodName,
        'amount': amount,
        'is_change': isChange,
      };
}

// ── PosCashMove ──────────────────────────────────────────────────────────────

const cashMoveTypeLabels = <String, String>{
  'in': 'Cash In',
  'out': 'Cash Out',
};

class PosCashMove {
  final String id;
  final String userId;
  final String userName;
  final String type;
  final String amount;
  final String? reason;
  final String createdAt;

  const PosCashMove({
    required this.id,
    required this.userId,
    required this.userName,
    this.type = 'in',
    this.amount = '0',
    this.reason,
    required this.createdAt,
  });

  factory PosCashMove.fromJson(Map<String, dynamic> j) => PosCashMove(
        id: j['id'].toString(),
        userId: j['user_id'].toString(),
        userName: j['user_name']?.toString() ?? '',
        type: j['type']?.toString() ?? 'in',
        amount: j['amount']?.toString() ?? '0',
        reason: _s(j['reason']),
        createdAt: j['created_at']?.toString() ?? '',
      );

  String get typeLabel => cashMoveTypeLabels[type] ?? type;
}

// ── PosFloor ─────────────────────────────────────────────────────────────────

class PosFloor {
  final String id;
  final String configId;
  final String name;
  final String backgroundColor;
  final int sortOrder;
  final bool isActive;
  final List<PosTable> tables;

  const PosFloor({
    required this.id,
    required this.configId,
    required this.name,
    this.backgroundColor = '#FFFFFF',
    this.sortOrder = 0,
    this.isActive = true,
    this.tables = const [],
  });

  factory PosFloor.fromJson(Map<String, dynamic> j) => PosFloor(
        id: j['id'].toString(),
        configId: j['config_id'].toString(),
        name: j['name']?.toString() ?? '',
        backgroundColor: j['background_color']?.toString() ?? '#FFFFFF',
        sortOrder: _i(j['sort_order']),
        isActive: j['is_active'] != false,
        tables: ((j['tables'] as List?) ?? const [])
            .whereType<Map<String, dynamic>>()
            .map(PosTable.fromJson)
            .toList(),
      );
}

// ── PosTable ─────────────────────────────────────────────────────────────────

const tableStateLabels = <String, String>{
  'available': 'Available',
  'occupied': 'Occupied',
  'reserved': 'Reserved',
};

class PosTable {
  final String id;
  final String floorId;
  final String name;
  final int seats;
  final String shape;
  final double positionX;
  final double positionY;
  final double width;
  final double height;
  final String color;
  final String? activeOrderId;
  final String state;

  const PosTable({
    required this.id,
    required this.floorId,
    required this.name,
    this.seats = 4,
    this.shape = 'square',
    this.positionX = 0,
    this.positionY = 0,
    this.width = 100,
    this.height = 100,
    this.color = '#CCCCCC',
    this.activeOrderId,
    this.state = 'available',
  });

  factory PosTable.fromJson(Map<String, dynamic> j) => PosTable(
        id: j['id'].toString(),
        floorId: j['floor_id'].toString(),
        name: j['name']?.toString() ?? '',
        seats: _i(j['seats']),
        shape: j['shape']?.toString() ?? 'square',
        positionX: _d(j['position_x']),
        positionY: _d(j['position_y']),
        width: _d(j['width']),
        height: _d(j['height']),
        color: j['color']?.toString() ?? '#CCCCCC',
        activeOrderId: _s(j['active_order_id']),
        state: j['state']?.toString() ?? 'available',
      );

  String get stateLabel => tableStateLabels[state] ?? state;
}

// ── Report Models ────────────────────────────────────────────────────────────

class SalesSummary {
  final int totalOrders;
  final String totalRevenue;
  final String averageOrderValue;
  final String totalTax;
  final String totalDiscount;
  final int totalRefunds;
  final String refundAmount;

  const SalesSummary({
    this.totalOrders = 0,
    this.totalRevenue = '0',
    this.averageOrderValue = '0',
    this.totalTax = '0',
    this.totalDiscount = '0',
    this.totalRefunds = 0,
    this.refundAmount = '0',
  });

  factory SalesSummary.fromJson(Map<String, dynamic> j) => SalesSummary(
        totalOrders: _i(j['total_orders']),
        totalRevenue: j['total_revenue']?.toString() ?? '0',
        averageOrderValue: j['average_order_value']?.toString() ?? '0',
        totalTax: j['total_tax']?.toString() ?? '0',
        totalDiscount: j['total_discount']?.toString() ?? '0',
        totalRefunds: _i(j['total_refunds']),
        refundAmount: j['refund_amount']?.toString() ?? '0',
      );
}

class ZReport {
  final String sessionId;
  final String configName;
  final String userName;
  final String openedAt;
  final String closedAt;
  final String openingBalance;
  final String closingBalance;
  final String expectedBalance;
  final String difference;
  final int orderCount;
  final String totalRevenue;
  final String cashSales;
  final String cardSales;
  final String otherSales;

  const ZReport({
    required this.sessionId,
    required this.configName,
    required this.userName,
    required this.openedAt,
    required this.closedAt,
    this.openingBalance = '0',
    this.closingBalance = '0',
    this.expectedBalance = '0',
    this.difference = '0',
    this.orderCount = 0,
    this.totalRevenue = '0',
    this.cashSales = '0',
    this.cardSales = '0',
    this.otherSales = '0',
  });

  factory ZReport.fromJson(Map<String, dynamic> j) => ZReport(
        sessionId: j['session_id'].toString(),
        configName: j['config_name']?.toString() ?? '',
        userName: j['user_name']?.toString() ?? '',
        openedAt: j['opened_at']?.toString() ?? '',
        closedAt: j['closed_at']?.toString() ?? '',
        openingBalance: j['opening_balance']?.toString() ?? '0',
        closingBalance: j['closing_balance']?.toString() ?? '0',
        expectedBalance: j['expected_balance']?.toString() ?? '0',
        difference: j['difference']?.toString() ?? '0',
        orderCount: _i(j['order_count']),
        totalRevenue: j['total_revenue']?.toString() ?? '0',
        cashSales: j['cash_sales']?.toString() ?? '0',
        cardSales: j['card_sales']?.toString() ?? '0',
        otherSales: j['other_sales']?.toString() ?? '0',
      );
}

class TopProduct {
  final String productId;
  final String productName;
  final String quantitySold;
  final String revenue;

  const TopProduct({
    required this.productId,
    required this.productName,
    this.quantitySold = '0',
    this.revenue = '0',
  });

  factory TopProduct.fromJson(Map<String, dynamic> j) => TopProduct(
        productId: j['product_id'].toString(),
        productName: j['product_name']?.toString() ?? '',
        quantitySold: j['quantity_sold']?.toString() ?? '0',
        revenue: j['revenue']?.toString() ?? '0',
      );
}

class HourlySales {
  final int hour;
  final int orderCount;
  final String revenue;

  const HourlySales({
    required this.hour,
    this.orderCount = 0,
    this.revenue = '0',
  });

  factory HourlySales.fromJson(Map<String, dynamic> j) => HourlySales(
        hour: _i(j['hour']),
        orderCount: _i(j['order_count']),
        revenue: j['revenue']?.toString() ?? '0',
      );
}

// ── Paged Responses ──────────────────────────────────────────────────────────

class PosSessionPage {
  final List<PosSession> items;
  final int page;
  final int total;

  const PosSessionPage({this.items = const [], this.page = 1, this.total = 0});

  factory PosSessionPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return PosSessionPage(
      items: ((j['data'] as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(PosSession.fromJson)
          .toList(),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      total: _i(meta['total']),
    );
  }

  bool get hasMore => items.length < total;
  PosSessionPage append(PosSessionPage next) => PosSessionPage(
      items: [...items, ...next.items], page: next.page, total: next.total);
}

class PosOrderPage {
  final List<PosOrder> items;
  final int page;
  final int total;

  const PosOrderPage({this.items = const [], this.page = 1, this.total = 0});

  factory PosOrderPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return PosOrderPage(
      items: ((j['data'] as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(PosOrder.fromJson)
          .toList(),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      total: _i(meta['total']),
    );
  }

  bool get hasMore => items.length < total;
  PosOrderPage append(PosOrderPage next) => PosOrderPage(
      items: [...items, ...next.items], page: next.page, total: next.total);
}

// ── Denomination ────────────────────────────────────────────────────────────

class Denomination {
  final String id;
  final String currencyCode;
  final String label;
  final double value;
  final bool isCoin;
  final int sortOrder;

  const Denomination({
    required this.id,
    required this.currencyCode,
    required this.label,
    required this.value,
    this.isCoin = false,
    this.sortOrder = 0,
  });

  factory Denomination.fromJson(Map<String, dynamic> j) => Denomination(
        id: j['id'].toString(),
        currencyCode: j['currency_code']?.toString() ?? 'ETB',
        label: j['label']?.toString() ?? '',
        value: _d(j['value']),
        isCoin: j['is_coin'] == true,
        sortOrder: _i(j['sort_order']),
      );
}

class DenominationCount {
  final String label;
  final double value;
  final int count;

  const DenominationCount({required this.label, required this.value, this.count = 0});

  double get subtotal => value * count;

  factory DenominationCount.fromJson(Map<String, dynamic> j) => DenominationCount(
        label: j['label']?.toString() ?? '',
        value: _d(j['value']),
        count: _i(j['count']),
      );

  Map<String, dynamic> toJson() => {'label': label, 'value': value, 'count': count};
}

// ── Paged Responses ──────────────────────────────────────────────────────────

class ZReportPage {
  final List<ZReport> items;
  final int page;
  final int total;

  const ZReportPage({this.items = const [], this.page = 1, this.total = 0});

  factory ZReportPage.fromJson(Map<String, dynamic> j) {
    final meta = (j['meta'] as Map?) ?? const {};
    return ZReportPage(
      items: ((j['data'] as List?) ?? const [])
          .whereType<Map<String, dynamic>>()
          .map(ZReport.fromJson)
          .toList(),
      page: _i(meta['page']) == 0 ? 1 : _i(meta['page']),
      total: _i(meta['total']),
    );
  }

  bool get hasMore => items.length < total;
  ZReportPage append(ZReportPage next) => ZReportPage(
      items: [...items, ...next.items], page: next.page, total: next.total);
}


/// Sales of a session whose final receipt waits for MoR (GET /pos/orders/mor-pending).
class PosMorPending {
  /// Not registered by MoR yet.
  final List<PosOrder> waiting;
  /// Registered after the sale; the receipt is still to print.
  final List<PosOrder> ready;
  const PosMorPending({this.waiting = const [], this.ready = const []});

  int get count => waiting.length + ready.length;

  factory PosMorPending.fromJson(Map<String, dynamic> j) {
    List<PosOrder> list(dynamic v) => ((v as List?) ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(PosOrder.fromJson)
        .toList();
    return PosMorPending(waiting: list(j['waiting']), ready: list(j['ready']));
  }
}
