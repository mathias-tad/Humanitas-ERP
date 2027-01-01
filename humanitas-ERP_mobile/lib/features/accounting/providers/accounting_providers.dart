import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/accounting_models.dart';
import '../models/bank_models.dart';
import '../models/fixed_asset_models.dart';
import '../models/receivables_models.dart';
import '../models/tax_declaration_models.dart';
import '../repositories/accounting_repository.dart';
import '../repositories/bank_repository.dart';
import '../repositories/fixed_assets_repository.dart';
import '../repositories/receivables_repository.dart';
import '../repositories/tax_declarations_repository.dart';

final accountingRepositoryProvider = Provider<AccountingRepository>((ref) {
  return AccountingRepository(ref.watch(apiClientProvider));
});

final accountingSettingsProvider = FutureProvider.autoDispose<AccountingSettings>((ref) {
  return ref.watch(accountingRepositoryProvider).getSettings();
});

final accountingSyncStatusProvider = FutureProvider.autoDispose<SyncStatus>((ref) {
  return ref.watch(accountingRepositoryProvider).getSyncStatus();
});

final accountingAccountsProvider = FutureProvider.autoDispose.family<List<AccountRow>, String>((ref, q) {
  return ref.watch(accountingRepositoryProvider).listAccounts(q: q);
});

final accountingEntriesProvider = FutureProvider.autoDispose
    .family<List<JournalEntryRow>, ({String state, String q})>((ref, args) {
  return ref.watch(accountingRepositoryProvider).listEntries(state: args.state, q: args.q);
});

final accountingEntryDetailProvider = FutureProvider.autoDispose.family<JournalEntryDetail, String>((ref, id) {
  return ref.watch(accountingRepositoryProvider).getEntry(id);
});

final accountingTrialBalanceProvider = FutureProvider.autoDispose
    .family<TrialBalanceReport, ({String from, String to})>((ref, args) {
  return ref.watch(accountingRepositoryProvider).trialBalance(from: args.from, to: args.to);
});

final accountingPartnerBalancesProvider = FutureProvider.autoDispose
    .family<PartnerBalancesReport, ({String kind, String asOf})>((ref, args) {
  return ref.watch(accountingRepositoryProvider).partnerBalances(kind: args.kind, asOf: args.asOf);
});

final accountingProfitLossProvider = FutureProvider.autoDispose
    .family<FinancialStatement, ({String from, String to})>((ref, args) {
  return ref.watch(accountingRepositoryProvider).profitAndLoss(from: args.from, to: args.to);
});

final accountingBalanceSheetProvider = FutureProvider.autoDispose.family<FinancialStatement, String>((ref, asOf) {
  return ref.watch(accountingRepositoryProvider).balanceSheet(asOf: asOf);
});

final accountingStockStatusProvider = FutureProvider.autoDispose<StockAccountingStatus>((ref) {
  return ref.watch(accountingRepositoryProvider).getStockStatus();
});

final bankRepositoryProvider = Provider<BankRepository>((ref) => BankRepository(ref.watch(apiClientProvider)));

final bankJournalsProvider = FutureProvider.autoDispose<List<BankJournal>>((ref) => ref.watch(bankRepositoryProvider).journals());

final bankStatementsProvider = FutureProvider.autoDispose.family<List<BankStatementSummary>, String>(
  (ref, journalId) => ref.watch(bankRepositoryProvider).statements(journalId),
);

final bankStatementProvider = FutureProvider.autoDispose.family<BankStatement, String>(
  (ref, id) => ref.watch(bankRepositoryProvider).statement(id),
);

final fixedAssetsRepositoryProvider = Provider<FixedAssetsRepository>((ref) => FixedAssetsRepository(ref.watch(apiClientProvider)));

final fixedAssetsProvider = FutureProvider.autoDispose.family<FixedAssetList, String>(
  (ref, q) => ref.watch(fixedAssetsRepositoryProvider).list(q: q),
);

final fixedAssetProvider = FutureProvider.autoDispose.family<FixedAssetDetail, String>(
  (ref, id) => ref.watch(fixedAssetsRepositoryProvider).get(id),
);

final taxDeclarationsRepositoryProvider = Provider<TaxDeclarationsRepository>((ref) => TaxDeclarationsRepository(ref.watch(apiClientProvider)));

final vatReturnProvider = FutureProvider.autoDispose.family<VatReturnView, ({String from, String to})>(
  (ref, p) => ref.watch(taxDeclarationsRepositoryProvider).vat(p.from, p.to),
);

final withholdingReturnProvider = FutureProvider.autoDispose.family<WithholdingView, ({String from, String to})>(
  (ref, p) => ref.watch(taxDeclarationsRepositoryProvider).withholding(p.from, p.to),
);

final taxDocumentsProvider = FutureProvider.autoDispose.family<List<TaxDocument>, ({String key, String from, String to})>(
  (ref, p) => ref.watch(taxDeclarationsRepositoryProvider).documents(p.key, p.from, p.to),
);

final receivablesRepositoryProvider = Provider<ReceivablesRepository>((ref) => ReceivablesRepository(ref.watch(apiClientProvider)));

final agedBalancesProvider = FutureProvider.autoDispose.family<AgedReport, ({String kind, String asOf})>(
  (ref, p) => ref.watch(receivablesRepositoryProvider).aged(p.kind, p.asOf),
);

final partnerStatementProvider = FutureProvider.autoDispose.family<PartnerStatement, ({String partnerId, String kind, String from, String to})>(
  (ref, p) => ref.watch(receivablesRepositoryProvider).statement(p.partnerId, p.kind, p.from, p.to),
);

final followupsProvider = FutureProvider.autoDispose.family<FollowupList, bool>(
  (ref, onlyDue) => ref.watch(receivablesRepositoryProvider).followups(onlyDue: onlyDue),
);

final billsToPayProvider = FutureProvider.autoDispose<BillsToPay>((ref) => ref.watch(receivablesRepositoryProvider).billsToPay());

final fiscalPeriodsProvider = FutureProvider.autoDispose<List<FiscalPeriod>>((ref) {
  return ref.watch(accountingRepositoryProvider).listFiscalPeriods();
});

final recurringEntriesProvider = FutureProvider.autoDispose<List<RecurringEntry>>((ref) {
  return ref.watch(accountingRepositoryProvider).listRecurringEntries();
});

final auditLogProvider = FutureProvider.autoDispose<List<AuditLogEntry>>((ref) {
  return ref.watch(accountingRepositoryProvider).listAuditLog();
});

final paymentTermsProvider = FutureProvider.autoDispose<List<PaymentTerm>>((ref) {
  return ref.watch(accountingRepositoryProvider).listPaymentTerms();
});

final totReturnProvider = FutureProvider.autoDispose.family<TotView, ({String from, String to})>(
  (ref, p) => ref.watch(taxDeclarationsRepositoryProvider).tot(p.from, p.to),
);

final exciseReturnProvider = FutureProvider.autoDispose.family<ExciseView, ({String from, String to})>(
  (ref, p) => ref.watch(taxDeclarationsRepositoryProvider).excise(p.from, p.to),
);

final profitTaxReturnProvider = FutureProvider.autoDispose.family<ProfitTaxView, ({String from, String to})>(
  (ref, p) => ref.watch(taxDeclarationsRepositoryProvider).profitTax(p.from, p.to),
);

final payrollMappingsProvider = FutureProvider.autoDispose<List<PayrollMapping>>((ref) {
  return ref.watch(accountingRepositoryProvider).listPayrollMappings();
});

final fleetMappingsProvider = FutureProvider.autoDispose<List<FleetMapping>>((ref) {
  return ref.watch(accountingRepositoryProvider).listFleetMappings();
});

final entryAttachmentsProvider = FutureProvider.autoDispose.family<List<EntryAttachment>, String>((ref, entryId) {
  return ref.watch(accountingRepositoryProvider).listEntryAttachments(entryId);
});
