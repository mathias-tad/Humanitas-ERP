import '../../../core/printing/print_format.dart' show money;

double _d(dynamic v) => v == null ? 0 : (v is num ? v.toDouble() : double.tryParse(v.toString()) ?? 0);
String? _s(dynamic v) => v == null || v.toString().isEmpty ? null : v.toString();

String formatEtb(double v) => '${money(v)} ETB';

bool isDebitNormal(String accountType) =>
    accountType.startsWith('asset') || accountType.startsWith('expense') || accountType == 'off_balance';

class AccountingSettings {
  final bool configured;
  final String? startDate;
  final String? lockDate;
  final bool autoPost;

  /// 'manual' (stock is not posted) or 'perpetual' (valued stock moves post from [inventoryValuationStart]).
  final String inventoryValuation;
  final String? inventoryValuationStart;

  const AccountingSettings({
    this.configured = false,
    this.startDate,
    this.lockDate,
    this.autoPost = true,
    this.inventoryValuation = 'manual',
    this.inventoryValuationStart,
  });

  bool get perpetualInventory => inventoryValuation == 'perpetual';

  factory AccountingSettings.fromJson(Map<String, dynamic> j) => AccountingSettings(
        configured: j['configured'] == true,
        startDate: _s(j['start_date']),
        lockDate: _s(j['lock_date']),
        autoPost: j['auto_post'] != false,
        inventoryValuation: j['inventory_valuation']?.toString() == 'perpetual' ? 'perpetual' : 'manual',
        inventoryValuationStart: _s(j['inventory_valuation_start']),
      );
}

class SyncPendingCount {
  final String model;
  final String label;
  final int toPost;
  final int toReverse;

  const SyncPendingCount({
    required this.model,
    required this.label,
    this.toPost = 0,
    this.toReverse = 0,
  });
}

class SyncStatus {
  final List<SyncPendingCount> items;
  const SyncStatus({this.items = const []});

  int get totalWaiting => items.fold(0, (s, x) => s + x.toPost + x.toReverse);

  factory SyncStatus.fromJson(Map<String, dynamic> j) {
    final sources = j['sources'] is List ? j['sources'] as List : const [];
    final pending = j['pending'] is Map ? j['pending'] as Map : const {};
    final list = <SyncPendingCount>[];
    for (final src in sources) {
      if (src is! Map) continue;
      final model = src['model']?.toString() ?? '';
      final label = src['label']?.toString() ?? model;
      final p = pending[model] is Map ? pending[model] as Map : const {};
      list.add(SyncPendingCount(
        model: model,
        label: label,
        toPost: int.tryParse(p['to_post']?.toString() ?? '0') ?? 0,
        toReverse: int.tryParse(p['to_reverse']?.toString() ?? '0') ?? 0,
      ));
    }
    return SyncStatus(items: list);
  }
}

/// Inventory valuation in the ledger (/accounting/stock/status).
class StockAccountingStatus {
  final List<SyncPendingCount> items;
  final int waitingValuation;
  final String? openingStart;
  final double openingValue;
  final bool openingPosted;
  final bool openingUpToDate;
  final double? ledgerValue;
  final double? stockValue;
  final double? difference;
  final bool matches;

  const StockAccountingStatus({
    this.items = const [],
    this.waitingValuation = 0,
    this.openingStart,
    this.openingValue = 0,
    this.openingPosted = false,
    this.openingUpToDate = false,
    this.ledgerValue,
    this.stockValue,
    this.difference,
    this.matches = true,
  });

  factory StockAccountingStatus.fromJson(Map<String, dynamic> j) {
    final labels = <String, String>{};
    if (j['sources'] is List) {
      for (final s in (j['sources'] as List).whereType<Map>()) {
        labels[s['model']?.toString() ?? ''] = s['label']?.toString() ?? '';
      }
    }
    final pending = j['pending'] is Map ? j['pending'] as Map : const {};
    final opening = j['opening'] is Map ? j['opening'] as Map : null;
    final check = j['check'] is Map ? j['check'] as Map : null;
    return StockAccountingStatus(
      items: [
        for (final e in pending.entries)
          SyncPendingCount(
            model: e.key.toString(),
            label: labels[e.key.toString()] ?? e.key.toString(),
            toPost: int.tryParse((e.value is Map ? e.value['to_post'] : 0)?.toString() ?? '0') ?? 0,
            toReverse: int.tryParse((e.value is Map ? e.value['to_reverse'] : 0)?.toString() ?? '0') ?? 0,
          ),
      ],
      waitingValuation: int.tryParse(j['waiting_valuation']?.toString() ?? '0') ?? 0,
      openingStart: opening == null ? null : _s(opening['start']),
      openingValue: opening == null ? 0 : _d(opening['value']),
      openingPosted: opening != null && opening['entry_id'] != null,
      openingUpToDate: opening != null && opening['up_to_date'] == true,
      ledgerValue: check == null ? null : _d(check['ledger']),
      stockValue: check == null ? null : _d(check['stock']),
      difference: check == null ? null : _d(check['difference']),
      matches: check == null || check['matches'] == true,
    );
  }
}

class SyncRunResult {
  final int posted;
  final int reversed;
  final List<String> problems;

  const SyncRunResult({this.posted = 0, this.reversed = 0, this.problems = const []});

  factory SyncRunResult.fromJson(Map<String, dynamic> j) {
    final probs = j['problems'] is List ? j['problems'] as List : const [];
    return SyncRunResult(
      posted: int.tryParse(j['posted']?.toString() ?? '0') ?? 0,
      reversed: int.tryParse(j['reversed']?.toString() ?? '0') ?? 0,
      problems: probs
          .whereType<Map>()
          .map((p) => '${p['name'] ?? p['id'] ?? ''}: ${p['problem'] ?? ''}')
          .toList(),
    );
  }
}

class AccountRow {
  final String id;
  final String code;
  final String name;
  final String accountType;
  final String accountTypeLabel;
  final bool isActive;
  final double debit;
  final double credit;

  const AccountRow({
    required this.id,
    this.code = '',
    this.name = '',
    this.accountType = 'asset_current',
    this.accountTypeLabel = '',
    this.isActive = true,
    this.debit = 0,
    this.credit = 0,
  });

  double get balance => isDebitNormal(accountType) ? debit - credit : credit - debit;

  factory AccountRow.fromJson(Map<String, dynamic> j) => AccountRow(
        id: j['id'].toString(),
        code: j['code']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        accountType: j['account_type']?.toString() ?? 'asset_current',
        accountTypeLabel: j['account_type_label']?.toString() ?? '',
        isActive: j['is_active'] != false,
        debit: _d(j['debit']),
        credit: _d(j['credit']),
      );
}

class JournalEntryRow {
  final String id;
  final String? name;
  final String journalCode;
  final String journalName;
  final String entryDate;
  final String state;
  final String? ref;
  final String? partnerName;
  final double amountTotal;
  final String? reversedEntryId;
  final String? reversedById;

  const JournalEntryRow({
    required this.id,
    this.name,
    this.journalCode = '',
    this.journalName = '',
    this.entryDate = '',
    this.state = 'draft',
    this.ref,
    this.partnerName,
    this.amountTotal = 0,
    this.reversedEntryId,
    this.reversedById,
  });

  String get displayName => name ?? 'Draft entry';

  factory JournalEntryRow.fromJson(Map<String, dynamic> j) => JournalEntryRow(
        id: j['id'].toString(),
        name: _s(j['name']),
        journalCode: j['journal_code']?.toString() ?? '',
        journalName: j['journal_name']?.toString() ?? '',
        entryDate: j['entry_date']?.toString() ?? '',
        state: j['state']?.toString() ?? 'draft',
        ref: _s(j['ref']),
        partnerName: _s(j['partner_name']),
        amountTotal: _d(j['amount_total']),
        reversedEntryId: _s(j['reversed_entry_id']),
        reversedById: _s(j['reversed_by_id']),
      );
}

class JournalEntryItem {
  final String accountCode;
  final String accountName;
  final String? partnerName;
  final String? label;
  final double debit;
  final double credit;
  final String? currency;
  final double? amountCurrency;

  const JournalEntryItem({
    this.accountCode = '',
    this.accountName = '',
    this.partnerName,
    this.label,
    this.debit = 0,
    this.credit = 0,
    this.currency,
    this.amountCurrency,
  });

  factory JournalEntryItem.fromJson(Map<String, dynamic> j) => JournalEntryItem(
        accountCode: j['account_code']?.toString() ?? '',
        accountName: j['account_name']?.toString() ?? '',
        partnerName: _s(j['partner_name']),
        label: _s(j['label']),
        debit: _d(j['debit']),
        credit: _d(j['credit']),
        currency: _s(j['currency']),
        amountCurrency: j['amount_currency'] != null ? _d(j['amount_currency']) : null,
      );
}

class JournalEntryDetail {
  final JournalEntryRow row;
  final List<JournalEntryItem> items;

  const JournalEntryDetail({required this.row, this.items = const []});

  bool get canPost => row.state == 'draft';
  bool get canReverse => row.state == 'posted' && row.reversedById == null;

  factory JournalEntryDetail.fromJson(Map<String, dynamic> j) => JournalEntryDetail(
        row: JournalEntryRow.fromJson(j),
        items: j['items'] is List
            ? (j['items'] as List).whereType<Map<String, dynamic>>().map(JournalEntryItem.fromJson).toList()
            : const [],
      );
}

class TrialBalanceLine {
  final String code;
  final String name;
  final String accountTypeLabel;
  final double opening;
  final double debit;
  final double credit;
  final double closing;

  const TrialBalanceLine({
    this.code = '',
    this.name = '',
    this.accountTypeLabel = '',
    this.opening = 0,
    this.debit = 0,
    this.credit = 0,
    this.closing = 0,
  });

  factory TrialBalanceLine.fromJson(Map<String, dynamic> j) => TrialBalanceLine(
        code: j['code']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        accountTypeLabel: j['account_type_label']?.toString() ?? '',
        opening: _d(j['opening']),
        debit: _d(j['debit']),
        credit: _d(j['credit']),
        closing: _d(j['closing']),
      );
}

class TrialBalanceReport {
  final String from;
  final String to;
  final bool balanced;
  final double totalDebit;
  final double totalCredit;
  final List<TrialBalanceLine> lines;

  const TrialBalanceReport({
    this.from = '',
    this.to = '',
    this.balanced = true,
    this.totalDebit = 0,
    this.totalCredit = 0,
    this.lines = const [],
  });

  factory TrialBalanceReport.fromJson(Map<String, dynamic> j) {
    final totals = j['totals'] is Map ? j['totals'] as Map : const {};
    return TrialBalanceReport(
      from: j['from']?.toString() ?? '',
      to: j['to']?.toString() ?? '',
      balanced: j['balanced'] != false,
      totalDebit: _d(totals['debit']),
      totalCredit: _d(totals['credit']),
      lines: j['lines'] is List
          ? (j['lines'] as List).whereType<Map<String, dynamic>>().map(TrialBalanceLine.fromJson).toList()
          : const [],
    );
  }
}

class PartnerBalanceRow {
  final String? partnerId;
  final String partnerName;
  final double balance;

  const PartnerBalanceRow({this.partnerId, this.partnerName = '', this.balance = 0});

  factory PartnerBalanceRow.fromJson(Map<String, dynamic> j) => PartnerBalanceRow(
        partnerId: _s(j['partner_id']),
        partnerName: j['partner_name']?.toString() ?? 'No partner',
        balance: _d(j['balance']),
      );
}

class PartnerBalancesReport {
  final String kind;
  final String asOf;
  final double total;
  final List<PartnerBalanceRow> data;

  const PartnerBalancesReport({this.kind = 'receivable', this.asOf = '', this.total = 0, this.data = const []});

  factory PartnerBalancesReport.fromJson(Map<String, dynamic> j) => PartnerBalancesReport(
        kind: j['kind']?.toString() ?? 'receivable',
        asOf: j['as_of']?.toString() ?? '',
        total: _d(j['total']),
        data: j['data'] is List
            ? (j['data'] as List).whereType<Map<String, dynamic>>().map(PartnerBalanceRow.fromJson).toList()
            : const [],
      );
}

/// One account (or computed equity) line of a financial statement.
class StatementLine {
  final String? accountId;
  final String code;
  final String name;
  final double amount;
  final double? compare;

  const StatementLine({this.accountId, this.code = '', this.name = '', this.amount = 0, this.compare});

  factory StatementLine.fromJson(Map<String, dynamic> j) => StatementLine(
        accountId: _s(j['account_id']),
        code: j['code']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        amount: _d(j['amount']),
        compare: j['compare'] == null ? null : _d(j['compare']),
      );
}

class StatementSection {
  final String key;
  final String label;
  final List<StatementLine> lines;
  final double total;
  final double? compareTotal;

  const StatementSection({this.key = '', this.label = '', this.lines = const [], this.total = 0, this.compareTotal});

  factory StatementSection.fromJson(Map<String, dynamic> j) => StatementSection(
        key: j['key']?.toString() ?? '',
        label: j['label']?.toString() ?? '',
        lines: j['lines'] is List
            ? (j['lines'] as List).whereType<Map<String, dynamic>>().map(StatementLine.fromJson).toList()
            : const [],
        total: _d(j['total']),
        compareTotal: j['compare_total'] == null ? null : _d(j['compare_total']),
      );
}

class StatementTotal {
  final String key;
  final String label;
  final double amount;
  final double? compare;

  const StatementTotal({this.key = '', this.label = '', this.amount = 0, this.compare});

  factory StatementTotal.fromJson(Map<String, dynamic> j) => StatementTotal(
        key: j['key']?.toString() ?? '',
        label: j['label']?.toString() ?? '',
        amount: _d(j['amount']),
        compare: j['compare'] == null ? null : _d(j['compare']),
      );
}

/// Profit and loss (/accounting/reports/profit-loss) or balance sheet (/accounting/reports/balance-sheet).
class FinancialStatement {
  final List<StatementSection> sections;
  final List<StatementTotal> totals;

  /// False when the statement does not add up (balance sheet: assets differ from liabilities and equity).
  final bool ok;
  final double difference;
  final String? fiscalYearStart;

  const FinancialStatement({this.sections = const [], this.totals = const [], this.ok = true, this.difference = 0, this.fiscalYearStart});

  factory FinancialStatement.fromJson(Map<String, dynamic> j) => FinancialStatement(
        sections: j['sections'] is List
            ? (j['sections'] as List).whereType<Map<String, dynamic>>().map(StatementSection.fromJson).toList()
            : const [],
        totals: j['totals'] is List
            ? (j['totals'] as List).whereType<Map<String, dynamic>>().map(StatementTotal.fromJson).toList()
            : const [],
        ok: j['balanced'] != false && j['consistent'] != false,
        difference: _d(j['difference']),
        fiscalYearStart: _s(j['fiscal_year_start']),
      );

  /// Subtotals shown right after a section: gross profit after cost of sales, total assets after
  /// non-current assets, total liabilities after non-current liabilities. The rest go at the end.
  static const Map<String, List<String>> placedAfter = {
    'cost_of_sales': ['gross_profit'],
    'non_current_assets': ['total_assets'],
    'non_current_liabilities': ['total_liabilities'],
  };

  List<StatementTotal> totalsAfter(String sectionKey) => [
        for (final k in placedAfter[sectionKey] ?? const <String>[]) ...totals.where((t) => t.key == k),
      ];

  List<StatementTotal> get closingTotals {
    final placed = placedAfter.values.expand((v) => v).toSet();
    return totals.where((t) => !placed.contains(t.key)).toList();
  }
}

class FiscalPeriod {
  final String id, name, dateFrom, dateTo, state;
  final String? companyId;

  const FiscalPeriod({
    required this.id,
    required this.name,
    required this.dateFrom,
    required this.dateTo,
    required this.state,
    this.companyId,
  });

  factory FiscalPeriod.fromJson(Map<String, dynamic> j) => FiscalPeriod(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        dateFrom: j['date_from']?.toString() ?? '',
        dateTo: j['date_to']?.toString() ?? '',
        state: j['state']?.toString() ?? 'open',
        companyId: _s(j['company_id']),
      );
}

class RecurringEntry {
  final String id, name, frequency, nextDate;
  final String? journalCode, journalName, endDate;
  final int? remaining;
  final bool isActive;

  const RecurringEntry({
    required this.id,
    required this.name,
    required this.frequency,
    required this.nextDate,
    this.journalCode,
    this.journalName,
    this.endDate,
    this.remaining,
    this.isActive = true,
  });

  factory RecurringEntry.fromJson(Map<String, dynamic> j) => RecurringEntry(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        frequency: j['frequency']?.toString() ?? 'monthly',
        nextDate: j['next_date']?.toString() ?? '',
        journalCode: _s(j['journal_code']),
        journalName: _s(j['journal_name']),
        endDate: _s(j['end_date']),
        remaining: j['remaining'] is num ? (j['remaining'] as num).toInt() : null,
        isActive: j['is_active'] != false,
      );
}

class AuditLogEntry {
  final String id, action, entityType, createdAt;
  final String? entityId, userId, userName;

  const AuditLogEntry({
    required this.id,
    required this.action,
    required this.entityType,
    required this.createdAt,
    this.entityId,
    this.userId,
    this.userName,
  });

  factory AuditLogEntry.fromJson(Map<String, dynamic> j) => AuditLogEntry(
        id: j['id']?.toString() ?? '',
        action: j['action']?.toString() ?? '',
        entityType: j['entity_type']?.toString() ?? '',
        createdAt: j['created_at']?.toString() ?? '',
        entityId: _s(j['entity_id']),
        userId: _s(j['user_id']),
        userName: _s(j['user_name']),
      );
}

class PaymentTerm {
  final String id, name;
  final int dueDays;
  final int? discountDays;
  final double? discountPercent;
  final bool isActive;

  const PaymentTerm({
    required this.id,
    required this.name,
    required this.dueDays,
    this.discountDays,
    this.discountPercent,
    this.isActive = true,
  });

  factory PaymentTerm.fromJson(Map<String, dynamic> j) => PaymentTerm(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        dueDays: j['due_days'] is num ? (j['due_days'] as num).toInt() : 0,
        discountDays: j['discount_days'] is num ? (j['discount_days'] as num).toInt() : null,
        discountPercent: j['discount_percent'] != null ? _d(j['discount_percent']) : null,
        isActive: j['is_active'] != false,
      );
}

class AnalyticPlan {
  final String id, name;
  final bool isActive;

  const AnalyticPlan({required this.id, required this.name, this.isActive = true});

  factory AnalyticPlan.fromJson(Map<String, dynamic> j) => AnalyticPlan(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        isActive: j['is_active'] != false,
      );
}

class AnalyticAccount {
  final String id, name, planId;
  final String? code, partnerId;
  final bool isActive;

  const AnalyticAccount({
    required this.id,
    required this.name,
    required this.planId,
    this.code,
    this.partnerId,
    this.isActive = true,
  });

  factory AnalyticAccount.fromJson(Map<String, dynamic> j) => AnalyticAccount(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        planId: j['plan_id']?.toString() ?? '',
        code: _s(j['code']),
        partnerId: _s(j['partner_id']),
        isActive: j['is_active'] != false,
      );
}

class Budget {
  final String id, name, dateFrom, dateTo;
  final String? analyticId, state;

  const Budget({
    required this.id,
    required this.name,
    required this.dateFrom,
    required this.dateTo,
    this.analyticId,
    this.state,
  });

  factory Budget.fromJson(Map<String, dynamic> j) => Budget(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? '',
        dateFrom: j['date_from']?.toString() ?? '',
        dateTo: j['date_to']?.toString() ?? '',
        analyticId: _s(j['analytic_id']),
        state: _s(j['state']),
      );
}

class PayrollMapping {
  final String id, componentKey, componentLabel, debitAccountId, creditAccountId;
  final String? journalCode, companyId;
  final bool isActive;

  const PayrollMapping({
    required this.id,
    required this.componentKey,
    required this.componentLabel,
    required this.debitAccountId,
    required this.creditAccountId,
    this.journalCode,
    this.companyId,
    this.isActive = true,
  });

  factory PayrollMapping.fromJson(Map<String, dynamic> j) => PayrollMapping(
        id: j['id']?.toString() ?? '',
        componentKey: j['component_key']?.toString() ?? '',
        componentLabel: j['component_label']?.toString() ?? '',
        debitAccountId: j['debit_account_id']?.toString() ?? '',
        creditAccountId: j['credit_account_id']?.toString() ?? '',
        journalCode: _s(j['journal_code']),
        companyId: _s(j['company_id']),
        isActive: j['is_active'] == true,
      );
}

class FleetMapping {
  final String id, costType;
  final String? debitAccountId, creditAccountId, companyId;
  final bool isActive;

  const FleetMapping({
    required this.id,
    required this.costType,
    this.debitAccountId,
    this.creditAccountId,
    this.companyId,
    this.isActive = true,
  });

  factory FleetMapping.fromJson(Map<String, dynamic> j) => FleetMapping(
        id: j['id']?.toString() ?? '',
        costType: j['cost_type']?.toString() ?? '',
        debitAccountId: _s(j['debit_account_id']),
        creditAccountId: _s(j['credit_account_id']),
        companyId: _s(j['company_id']),
        isActive: j['is_active'] == true,
      );
}

class EntryAttachment {
  final String id, entryId, fileName, mimeType, createdAt;
  final int fileSize;

  const EntryAttachment({
    required this.id,
    required this.entryId,
    required this.fileName,
    required this.mimeType,
    required this.createdAt,
    required this.fileSize,
  });

  factory EntryAttachment.fromJson(Map<String, dynamic> j) => EntryAttachment(
        id: j['id']?.toString() ?? '',
        entryId: j['entry_id']?.toString() ?? '',
        fileName: j['file_name']?.toString() ?? '',
        mimeType: j['mime_type']?.toString() ?? 'application/octet-stream',
        createdAt: j['created_at']?.toString() ?? '',
        fileSize: (j['file_size'] as num?)?.toInt() ?? 0,
      );
}
