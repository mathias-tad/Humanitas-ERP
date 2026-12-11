/// Subscription contracts and down payments (/sales/subscriptions, featureslist §4).
library;

import '../../../core/printing/print_format.dart' show money;

double _d(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();

const subscriptionStateLabels = {
  'draft': 'Draft',
  'active': 'Active',
  'paused': 'Paused',
  'to_renew': 'To renew',
  'closed': 'Closed',
};

const recurrenceLabels = {
  'week': 'Weekly',
  'month': 'Monthly',
  'quarter': 'Quarterly',
  'semi_annual': 'Semi-annual',
  'year': 'Annual',
};

const closeReasonLabels = {
  'end_of_contract': 'End of contract',
  'customer_request': 'Customer request',
  'non_payment': 'Non-payment',
  'replaced': 'Replaced',
  'other': 'Other',
};

class SubscriptionPlan {
  final String id;
  final String name;
  final String recurrenceUnit;
  final int recurrenceEvery;
  final String billingMode;
  final int minimumTermMonths;
  final bool autoRenew;
  final int renewalDays;
  final String invoiceMode;
  final String? description;
  final bool isActive;

  const SubscriptionPlan({
    required this.id,
    required this.name,
    this.recurrenceUnit = 'month',
    this.recurrenceEvery = 1,
    this.billingMode = 'advance',
    this.minimumTermMonths = 0,
    this.autoRenew = true,
    this.renewalDays = 30,
    this.invoiceMode = 'draft',
    this.description,
    this.isActive = true,
  });

  factory SubscriptionPlan.fromJson(Map<String, dynamic> j) => SubscriptionPlan(
        id: j['id'].toString(),
        name: j['name']?.toString() ?? '',
        recurrenceUnit: j['recurrence_unit']?.toString() ?? 'month',
        recurrenceEvery: (j['recurrence_every'] as num?)?.toInt() ?? 1,
        billingMode: j['billing_mode']?.toString() ?? 'advance',
        minimumTermMonths: (j['minimum_term_months'] as num?)?.toInt() ?? 0,
        autoRenew: j['auto_renew'] != false,
        renewalDays: (j['renewal_days'] as num?)?.toInt() ?? 30,
        invoiceMode: j['invoice_mode']?.toString() ?? 'draft',
        description: _s(j['description']),
        isActive: j['is_active'] != false,
      );

  String get recurrenceLabel => recurrenceLabels[recurrenceUnit] ?? recurrenceUnit;
}

class SubscriptionRow {
  final String id;
  final String? name;
  final String state;
  final String customerName;
  final String recurrenceUnit;
  final int recurrenceEvery;
  final DateTime? startDate;
  final DateTime? endDate;
  final DateTime? nextInvoiceDate;
  final double mrr;
  final String currency;
  final String? lastInvoiceError;

  const SubscriptionRow({
    required this.id,
    this.name,
    required this.state,
    required this.customerName,
    this.recurrenceUnit = 'month',
    this.recurrenceEvery = 1,
    this.startDate,
    this.endDate,
    this.nextInvoiceDate,
    this.mrr = 0,
    this.currency = 'ETB',
    this.lastInvoiceError,
  });

  factory SubscriptionRow.fromJson(Map<String, dynamic> j) => SubscriptionRow(
        id: j['id'].toString(),
        name: _s(j['name']),
        state: j['state']?.toString() ?? 'draft',
        customerName: j['customer_name']?.toString() ?? '',
        recurrenceUnit: j['recurrence_unit']?.toString() ?? 'month',
        recurrenceEvery: (j['recurrence_every'] as num?)?.toInt() ?? 1,
        startDate: DateTime.tryParse(j['start_date']?.toString() ?? ''),
        endDate: DateTime.tryParse(j['end_date']?.toString() ?? ''),
        nextInvoiceDate: DateTime.tryParse(j['next_invoice_date']?.toString() ?? ''),
        mrr: _d(j['mrr']),
        currency: j['currency']?.toString().trim() ?? 'ETB',
        lastInvoiceError: _s(j['last_invoice_error']),
      );

  String get stateLabel => subscriptionStateLabels[state] ?? state;
  String get subtitle => '$customerName · MRR ${money(mrr)} $currency';
  String get recurrenceLabel => recurrenceLabels[recurrenceUnit] ?? recurrenceUnit;
}

class SubscriptionLine {
  final String? id;
  final String? displayType;
  final String? productId;
  final String name;
  final double quantity;
  final double unitPrice;
  final double discountPercent;
  final String? taxCode;

  const SubscriptionLine({
    this.id,
    this.displayType,
    this.productId,
    this.name = '',
    this.quantity = 0,
    this.unitPrice = 0,
    this.discountPercent = 0,
    this.taxCode,
  });

  factory SubscriptionLine.fromJson(Map<String, dynamic> j) => SubscriptionLine(
        id: _s(j['id']),
        displayType: _s(j['display_type']),
        productId: _s(j['product_id']),
        name: j['name']?.toString() ?? '',
        quantity: _d(j['quantity']),
        unitPrice: _d(j['unit_price']),
        discountPercent: _d(j['discount_percent']),
        taxCode: _s(j['tax_code']),
      );

  bool get isProduct => displayType == null;

  String get detail {
    final parts = <String>['${quantity % 1 == 0 ? quantity.toInt() : quantity} x ${money(unitPrice)}'];
    if (discountPercent > 0) parts.add('-${discountPercent.toStringAsFixed(0)}%');
    if (taxCode != null) parts.add(taxCode!);
    return parts.join(' · ');
  }
}

class SubscriptionInvoice {
  final String id;
  final String? invoiceName;
  final String? invoiceState;
  final double invoiceAmount;
  final DateTime? periodStart;
  final DateTime? periodEnd;
  final bool isProrated;

  const SubscriptionInvoice({
    required this.id,
    this.invoiceName,
    this.invoiceState,
    this.invoiceAmount = 0,
    this.periodStart,
    this.periodEnd,
    this.isProrated = false,
  });

  factory SubscriptionInvoice.fromJson(Map<String, dynamic> j) => SubscriptionInvoice(
        id: j['id'].toString(),
        invoiceName: _s(j['invoice_name']),
        invoiceState: _s(j['invoice_state']),
        invoiceAmount: _d(j['invoice_amount']),
        periodStart: DateTime.tryParse(j['period_start']?.toString() ?? ''),
        periodEnd: DateTime.tryParse(j['period_end']?.toString() ?? ''),
        isProrated: j['is_prorated'] == true,
      );
}

class SubscriptionDetail {
  final SubscriptionRow row;
  final List<SubscriptionLine> lines;
  final List<SubscriptionInvoice> invoices;
  final String? planId;
  final String billingMode;
  final String invoiceMode;
  final bool autoRenew;
  final int renewalDays;
  final String? salespersonId;
  final String transactionType;
  final int paymentTermsDays;
  final String? closeReason;
  final String? closeNote;

  const SubscriptionDetail({
    required this.row,
    required this.lines,
    required this.invoices,
    this.planId,
    this.billingMode = 'advance',
    this.invoiceMode = 'draft',
    this.autoRenew = true,
    this.renewalDays = 30,
    this.salespersonId,
    this.transactionType = 'B2B',
    this.paymentTermsDays = 0,
    this.closeReason,
    this.closeNote,
  });

  factory SubscriptionDetail.fromJson(Map<String, dynamic> j) {
    final row = SubscriptionRow.fromJson(j);
    final lines = (j['lines'] as List?)?.map((l) => SubscriptionLine.fromJson(l as Map<String, dynamic>)).toList() ?? [];
    final invoices = (j['invoices'] as List?)?.map((i) => SubscriptionInvoice.fromJson(i as Map<String, dynamic>)).toList() ?? [];
    return SubscriptionDetail(
      row: row,
      lines: lines,
      invoices: invoices,
      planId: _s(j['plan_id']),
      billingMode: j['billing_mode']?.toString() ?? 'advance',
      invoiceMode: j['invoice_mode']?.toString() ?? 'draft',
      autoRenew: j['auto_renew'] != false,
      renewalDays: (j['renewal_days'] as num?)?.toInt() ?? 30,
      salespersonId: _s(j['salesperson_id']),
      transactionType: j['transaction_type']?.toString() ?? 'B2B',
      paymentTermsDays: (j['payment_terms_days'] as num?)?.toInt() ?? 0,
      closeReason: _s(j['close_reason']),
      closeNote: _s(j['close_note']),
    );
  }

  List<String> actions(bool Function(String) hasPermission) {
    if (!hasPermission('view_subscriptions')) return [];
    final a = <String>[];
    switch (row.state) {
      case 'draft':
        if (hasPermission('edit_subscriptions')) a.add('activate');
        break;
      case 'active':
        if (hasPermission('invoice_subscriptions')) a.add('invoice');
        if (hasPermission('edit_subscriptions')) a.add('pause');
        if (hasPermission('close_subscriptions')) a.add('close');
        break;
      case 'paused':
        if (hasPermission('edit_subscriptions')) a.add('resume');
        if (hasPermission('close_subscriptions')) a.add('close');
        break;
      case 'to_renew':
        if (hasPermission('edit_subscriptions')) a.add('renew');
        if (hasPermission('invoice_subscriptions')) a.add('invoice');
        if (hasPermission('close_subscriptions')) a.add('close');
        break;
    }
    return a;
  }
}

class SubscriptionPage {
  final List<SubscriptionRow> items;
  final int page;
  final int total;

  const SubscriptionPage({required this.items, this.page = 1, this.total = 0});

  factory SubscriptionPage.fromJson(Map<String, dynamic> j) {
    final data = (j['data'] as List?)?.map((e) => SubscriptionRow.fromJson(e as Map<String, dynamic>)).toList() ?? [];
    final meta = j['meta'] as Map<String, dynamic>? ?? {};
    return SubscriptionPage(items: data, page: (meta['page'] as num?)?.toInt() ?? 1, total: (meta['total'] as num?)?.toInt() ?? 0);
  }

  bool get hasMore => items.length < total;

  SubscriptionPage append(SubscriptionPage next) =>
      SubscriptionPage(items: [...items, ...next.items], page: next.page, total: next.total);
}

class MrrMonth {
  final String month;
  final double newMrr;
  final double expansionMrr;
  final double contractionMrr;
  final double churnMrr;
  final double reactivationMrr;
  final double netMrr;

  const MrrMonth({
    required this.month,
    this.newMrr = 0,
    this.expansionMrr = 0,
    this.contractionMrr = 0,
    this.churnMrr = 0,
    this.reactivationMrr = 0,
    this.netMrr = 0,
  });

  factory MrrMonth.fromJson(Map<String, dynamic> j) => MrrMonth(
        month: j['month']?.toString() ?? '',
        newMrr: _d(j['new_mrr']),
        expansionMrr: _d(j['expansion_mrr']),
        contractionMrr: _d(j['contraction_mrr']),
        churnMrr: _d(j['churn_mrr']),
        reactivationMrr: _d(j['reactivation_mrr']),
        netMrr: _d(j['net_mrr']),
      );
}

class MrrSummary {
  final double totalMrr;
  final double totalArr;
  final int activeCount;
  final int toRenewCount;
  final int pausedCount;
  final List<MrrMonth> months;

  const MrrSummary({
    this.totalMrr = 0,
    this.totalArr = 0,
    this.activeCount = 0,
    this.toRenewCount = 0,
    this.pausedCount = 0,
    this.months = const [],
  });

  factory MrrSummary.fromJson(Map<String, dynamic> j) {
    final totals = j['totals'] as Map<String, dynamic>? ?? {};
    final months = (j['months'] as List?)?.map((m) => MrrMonth.fromJson(m as Map<String, dynamic>)).toList() ?? [];
    return MrrSummary(
      totalMrr: _d(totals['total_mrr']),
      totalArr: _d(totals['total_arr']),
      activeCount: (totals['active_count'] as num?)?.toInt() ?? 0,
      toRenewCount: (totals['to_renew_count'] as num?)?.toInt() ?? 0,
      pausedCount: (totals['paused_count'] as num?)?.toInt() ?? 0,
      months: months,
    );
  }
}
