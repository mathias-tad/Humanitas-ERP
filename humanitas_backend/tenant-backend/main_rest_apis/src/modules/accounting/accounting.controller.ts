import { BadRequestException, Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, Request, Res, UseGuards } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ACCOUNTING_PERMISSIONS as P } from './accounting.permissions';
import { AccountingService } from './accounting.service';
import { AccountingReportsService } from './accounting-reports.service';
import {
  AuditLogQueryDto, CloseFiscalPeriodDto, ConsolidatedQueryDto, CreateAccountDto, CreateEntryDto,
  CreateFiscalPeriodDto, CreateFleetMappingDto,
  CreateJournalDto, CreatePaymentTermDto, CreatePayrollMappingDto, CreateRecurringEntryDto, EbitdaQueryDto,
  EliminationsQueryDto, FinancialReportQueryDto, FleetMappingsQueryDto, FxRevaluationDto, FxRevaluationsQueryDto,
  ListAccountsQueryDto, ListEntriesQueryDto, ListFiscalPeriodsQueryDto, ListRecurringQueryDto,
  PartnerBalancesQueryDto, PaymentTermsQueryDto, PayrollMappingsQueryDto, ReportRangeQueryDto, ProfitLossQueryDto, BalanceSheetQueryDto,
  ConfirmSalaryPaymentDto, ReverseEntryDto, SettingsQueryDto, SetupAccountingDto, UpdateAccountDto, UpdateDefaultsDto, UpdateEntryDto,
  UpdateFleetMappingDto, UpdateJournalDto, UpdatePaymentTermDto, UpdatePayrollMappingDto, UpdateRecurringEntryDto, UpdateSettingsDto,
} from './accounting.dto';
import { AccountingReportClient } from './accounting-report.client';

/** Accounting (featureslist §6). One permission per endpoint (rule 27). */
@Controller('accounting')
@RequireModule('accounting')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class AccountingController {
  constructor(
    private readonly accounting: AccountingService,
    private readonly reports: AccountingReportsService,
    private readonly reportClient: AccountingReportClient,
  ) {}

  // Settings
  @Get('settings')
  @RequirePermissions(P.view)
  settings(@Request() req: AuthenticatedRequest, @Query() q: SettingsQueryDto) {
    return this.accounting.getSettings(catalogContext(req), q.company_id ?? null);
  }

  @Post('setup')
  @RequirePermissions(P.settings)
  setup(@Request() req: AuthenticatedRequest, @Body() dto: SetupAccountingDto) {
    return this.accounting.setup(catalogContext(req), dto);
  }

  @Patch('settings')
  @RequirePermissions(P.settings)
  updateSettings(@Request() req: AuthenticatedRequest, @Body() dto: UpdateSettingsDto) {
    return this.accounting.updateSettings(catalogContext(req), dto);
  }

  @Put('settings/defaults')
  @RequirePermissions(P.settings)
  updateDefaults(@Request() req: AuthenticatedRequest, @Body() dto: UpdateDefaultsDto) {
    return this.accounting.updateDefaults(catalogContext(req), dto);
  }

  // Chart of accounts
  @Get('accounts')
  @RequirePermissions(P.view)
  accounts(@Request() req: AuthenticatedRequest, @Query() q: ListAccountsQueryDto) {
    return this.accounting.listAccounts(catalogContext(req), q);
  }

  @Post('accounts')
  @RequirePermissions(P.manage_accounts)
  createAccount(@Request() req: AuthenticatedRequest, @Body() dto: CreateAccountDto) {
    return this.accounting.createAccount(catalogContext(req), dto);
  }

  @Patch('accounts/:id')
  @RequirePermissions(P.manage_accounts)
  updateAccount(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAccountDto) {
    return this.accounting.updateAccount(catalogContext(req), id, dto);
  }

  // Journals
  @Get('journals')
  @RequirePermissions(P.view)
  journals(@Request() req: AuthenticatedRequest) {
    return this.accounting.listJournals(catalogContext(req));
  }

  @Post('journals')
  @RequirePermissions(P.manage_journals)
  createJournal(@Request() req: AuthenticatedRequest, @Body() dto: CreateJournalDto) {
    return this.accounting.createJournal(catalogContext(req), dto);
  }

  @Patch('journals/:id')
  @RequirePermissions(P.manage_journals)
  updateJournal(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateJournalDto) {
    return this.accounting.updateJournal(catalogContext(req), id, dto);
  }

  // Journal entries
  @Get('entries')
  @RequirePermissions(P.view)
  entries(@Request() req: AuthenticatedRequest, @Query() q: ListEntriesQueryDto) {
    return this.accounting.listEntries(catalogContext(req), q);
  }

  @Get('entries/:id')
  @RequirePermissions(P.view)
  entry(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounting.getEntry(catalogContext(req), id);
  }

  @Post('entries')
  @RequirePermissions(P.create_entries)
  createEntry(@Request() req: AuthenticatedRequest, @Body() dto: CreateEntryDto) {
    return this.accounting.createEntry(catalogContext(req), dto);
  }

  @Patch('entries/:id')
  @RequirePermissions(P.create_entries)
  updateEntry(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEntryDto) {
    return this.accounting.updateEntry(catalogContext(req), id, dto);
  }

  @Delete('entries/:id')
  @RequirePermissions(P.delete_entries)
  deleteEntry(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounting.deleteEntry(catalogContext(req), id);
  }

  @Post('entries/:id/post')
  @RequirePermissions(P.post_entries)
  postEntry(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounting.postEntry(catalogContext(req), id);
  }

  @Post('entries/:id/reverse')
  @RequirePermissions(P.reverse_entries)
  reverseEntry(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReverseEntryDto) {
    return this.accounting.reverseEntry(catalogContext(req), id, dto);
  }

  // Fiscal periods
  @Get('fiscal-periods')
  @RequirePermissions(P.view)
  fiscalPeriods(@Request() req: AuthenticatedRequest, @Query() q: ListFiscalPeriodsQueryDto) {
    return this.accounting.listFiscalPeriods(catalogContext(req), q);
  }

  @Post('fiscal-periods')
  @RequirePermissions(P.manage_fiscal_periods)
  createFiscalPeriod(@Request() req: AuthenticatedRequest, @Body() dto: CreateFiscalPeriodDto) {
    return this.accounting.createFiscalPeriod(catalogContext(req), dto);
  }

  @Post('fiscal-periods/:id/close')
  @RequirePermissions(P.manage_fiscal_periods)
  closeFiscalPeriod(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounting.closeFiscalPeriod(catalogContext(req), id);
  }

  @Post('fiscal-periods/:id/reopen')
  @RequirePermissions(P.manage_fiscal_periods)
  reopenFiscalPeriod(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounting.reopenFiscalPeriod(catalogContext(req), id);
  }

  // Recurring entries
  @Get('recurring')
  @RequirePermissions(P.manage_recurring)
  recurringEntries(@Request() req: AuthenticatedRequest, @Query() q: ListRecurringQueryDto) {
    return this.accounting.listRecurringEntries(catalogContext(req), q);
  }

  @Get('recurring/:id')
  @RequirePermissions(P.manage_recurring)
  recurringEntry(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounting.getRecurringEntry(catalogContext(req), id);
  }

  @Post('recurring')
  @RequirePermissions(P.manage_recurring)
  createRecurringEntry(@Request() req: AuthenticatedRequest, @Body() dto: CreateRecurringEntryDto) {
    return this.accounting.createRecurringEntry(catalogContext(req), dto);
  }

  @Patch('recurring/:id')
  @RequirePermissions(P.manage_recurring)
  updateRecurringEntry(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRecurringEntryDto) {
    return this.accounting.updateRecurringEntry(catalogContext(req), id, dto);
  }

  @Delete('recurring/:id')
  @RequirePermissions(P.manage_recurring)
  deleteRecurringEntry(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounting.deleteRecurringEntry(catalogContext(req), id);
  }

  // Audit log
  @Get('audit-log')
  @RequirePermissions(P.view_audit_log)
  auditLog(@Request() req: AuthenticatedRequest, @Query() q: AuditLogQueryDto) {
    return this.accounting.auditLog(catalogContext(req), q);
  }

  // Payment terms
  @Get('payment-terms')
  @RequirePermissions(P.manage_payment_terms)
  paymentTerms(@Request() req: AuthenticatedRequest, @Query() q: PaymentTermsQueryDto) {
    return this.accounting.listPaymentTerms(catalogContext(req), q);
  }

  @Post('payment-terms')
  @RequirePermissions(P.manage_payment_terms)
  createPaymentTerm(@Request() req: AuthenticatedRequest, @Body() dto: CreatePaymentTermDto) {
    return this.accounting.createPaymentTerm(catalogContext(req), dto);
  }

  @Patch('payment-terms/:id')
  @RequirePermissions(P.manage_payment_terms)
  updatePaymentTerm(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePaymentTermDto) {
    return this.accounting.updatePaymentTerm(catalogContext(req), id, dto);
  }

  // FX revaluation
  @Get('fx-revaluations')
  @RequirePermissions(P.run_fx_revaluation)
  fxRevaluations(@Request() req: AuthenticatedRequest, @Query() q: FxRevaluationsQueryDto) {
    return this.accounting.listFxRevaluations(catalogContext(req), q);
  }

  @Post('fx-revaluations')
  @RequirePermissions(P.run_fx_revaluation)
  runFxRevaluation(@Request() req: AuthenticatedRequest, @Body() dto: FxRevaluationDto) {
    return this.accounting.runFxRevaluation(catalogContext(req), dto);
  }

  // Payroll bridge mappings
  @Get('payroll-bridge')
  @RequirePermissions(P.manage_payroll_bridge)
  payrollMappings(@Request() req: AuthenticatedRequest, @Query() q: PayrollMappingsQueryDto) {
    return this.accounting.listPayrollMappings(catalogContext(req), q);
  }

  @Post('payroll-bridge')
  @RequirePermissions(P.manage_payroll_bridge)
  createPayrollMapping(@Request() req: AuthenticatedRequest, @Body() dto: CreatePayrollMappingDto) {
    return this.accounting.createPayrollMapping(catalogContext(req), dto);
  }

  @Patch('payroll-bridge/:id')
  @RequirePermissions(P.manage_payroll_bridge)
  updatePayrollMapping(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePayrollMappingDto) {
    return this.accounting.updatePayrollMapping(catalogContext(req), id, dto);
  }

  @Delete('payroll-bridge/:id')
  @RequirePermissions(P.manage_payroll_bridge)
  deletePayrollMapping(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounting.deletePayrollMapping(catalogContext(req), id);
  }

  // Reports
  @Get('reports/trial-balance')
  @RequirePermissions(P.view_reports)
  trialBalance(@Request() req: AuthenticatedRequest, @Query() q: ReportRangeQueryDto) {
    return this.reports.trialBalance(catalogContext(req), q);
  }

  @Get('reports/trial-balance/export.csv')
  @RequirePermissions(P.export_reports)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="trial-balance.csv"')
  trialBalanceCsv(@Request() req: AuthenticatedRequest, @Query() q: ReportRangeQueryDto) {
    return this.reports.trialBalanceCsv(catalogContext(req), q);
  }

  @Get('reports/profit-loss')
  @RequirePermissions(P.view_reports)
  profitAndLoss(@Request() req: AuthenticatedRequest, @Query() q: ProfitLossQueryDto) {
    return this.reports.profitAndLoss(catalogContext(req), q);
  }

  @Get('reports/profit-loss/export.csv')
  @RequirePermissions(P.export_reports)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="profit-and-loss.csv"')
  profitAndLossCsv(@Request() req: AuthenticatedRequest, @Query() q: ProfitLossQueryDto) {
    return this.reports.profitAndLossCsv(catalogContext(req), q);
  }

  @Get('reports/balance-sheet')
  @RequirePermissions(P.view_reports)
  balanceSheet(@Request() req: AuthenticatedRequest, @Query() q: BalanceSheetQueryDto) {
    return this.reports.balanceSheet(catalogContext(req), q);
  }

  @Get('reports/balance-sheet/export.csv')
  @RequirePermissions(P.export_reports)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="balance-sheet.csv"')
  balanceSheetCsv(@Request() req: AuthenticatedRequest, @Query() q: BalanceSheetQueryDto) {
    return this.reports.balanceSheetCsv(catalogContext(req), q);
  }

  @Get('reports/general-ledger/:accountId')
  @RequirePermissions(P.view_reports)
  generalLedger(@Request() req: AuthenticatedRequest, @Param('accountId', ParseUUIDPipe) accountId: string, @Query() q: ReportRangeQueryDto) {
    return this.reports.generalLedger(catalogContext(req), accountId, q);
  }

  @Get('reports/general-ledger/:accountId/export.csv')
  @RequirePermissions(P.export_reports)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="general-ledger.csv"')
  generalLedgerCsv(@Request() req: AuthenticatedRequest, @Param('accountId', ParseUUIDPipe) accountId: string, @Query() q: ReportRangeQueryDto) {
    return this.reports.generalLedgerCsv(catalogContext(req), accountId, q);
  }

  @Get('reports/partner-balances')
  @RequirePermissions(P.view_reports)
  partnerBalances(@Request() req: AuthenticatedRequest, @Query() q: PartnerBalancesQueryDto) {
    return this.reports.partnerBalances(catalogContext(req), q);
  }

  // ── Financial reports (Python calculation service) ─────────────────────

  private reportScope(req: AuthenticatedRequest) {
    const ctx = catalogContext(req);
    const cids = ctx.companyHeader?.split(',').filter(Boolean);
    const bids = ctx.branchHeader?.split(',').filter(Boolean);
    return {
      tenantId: ctx.tenantId,
      company_ids: cids?.length ? cids : undefined,
      branch_ids: bids?.length ? bids : undefined,
    };
  }

  @Get('reports/financial/trial-balance')
  @RequirePermissions(P.view_reports)
  financialTrialBalance(@Request() req: AuthenticatedRequest, @Query() q: FinancialReportQueryDto) {
    const s = this.reportScope(req);
    return this.reportClient.trialBalance(s.tenantId, q.date_from ?? null, q.date_to, { company_ids: s.company_ids, branch_ids: s.branch_ids });
  }

  @Get('reports/financial/profit-and-loss')
  @RequirePermissions(P.view_reports)
  financialPnl(@Request() req: AuthenticatedRequest, @Query() q: FinancialReportQueryDto) {
    const s = this.reportScope(req);
    return this.reportClient.profitAndLoss(s.tenantId, q.date_from!, q.date_to, { company_ids: s.company_ids, branch_ids: s.branch_ids });
  }

  @Get('reports/financial/balance-sheet')
  @RequirePermissions(P.view_reports)
  financialBalanceSheet(@Request() req: AuthenticatedRequest, @Query() q: FinancialReportQueryDto) {
    const s = this.reportScope(req);
    return this.reportClient.balanceSheet(s.tenantId, q.date_to, { company_ids: s.company_ids, branch_ids: s.branch_ids });
  }

  @Get('reports/financial/ebitda')
  @RequirePermissions(P.view_reports)
  financialEbitda(@Request() req: AuthenticatedRequest, @Query() q: EbitdaQueryDto) {
    const s = this.reportScope(req);
    return this.reportClient.ebitda(s.tenantId, q.date_from!, q.date_to, { company_ids: s.company_ids, branch_ids: s.branch_ids }, {
      depreciation_account_codes: q.depreciation_account_codes,
      amortization_account_codes: q.amortization_account_codes,
      interest_account_codes: q.interest_account_codes,
      tax_account_codes: q.tax_account_codes,
    });
  }

  @Get('reports/financial/cash-flow')
  @RequirePermissions(P.view_reports)
  financialCashFlow(@Request() req: AuthenticatedRequest, @Query() q: FinancialReportQueryDto) {
    const s = this.reportScope(req);
    return this.reportClient.cashFlow(s.tenantId, q.date_from!, q.date_to, { company_ids: s.company_ids, branch_ids: s.branch_ids });
  }

  @Get('reports/financial/consolidated')
  @RequirePermissions(P.view_reports)
  financialConsolidated(@Request() req: AuthenticatedRequest, @Query() q: ConsolidatedQueryDto) {
    const s = this.reportScope(req);
    return this.reportClient.consolidated(s.tenantId, q.date_to, s.company_ids);
  }

  @Get('reports/financial/intercompany-eliminations')
  @RequirePermissions(P.view_reports)
  financialEliminations(@Request() req: AuthenticatedRequest, @Query() q: EliminationsQueryDto) {
    const s = this.reportScope(req);
    return this.reportClient.intercompanyEliminations(s.tenantId, q.date_from ?? null, q.date_to, s.company_ids);
  }

  // Fleet bridge mappings
  @Get('fleet-bridge')
  @RequirePermissions(P.manage_fleet_bridge)
  fleetMappings(@Request() req: AuthenticatedRequest, @Query() q: FleetMappingsQueryDto) {
    return this.accounting.listFleetMappings(catalogContext(req), q);
  }

  @Post('fleet-bridge')
  @RequirePermissions(P.manage_fleet_bridge)
  createFleetMapping(@Request() req: AuthenticatedRequest, @Body() dto: CreateFleetMappingDto) {
    return this.accounting.createFleetMapping(catalogContext(req), dto);
  }

  @Patch('fleet-bridge/:id')
  @RequirePermissions(P.manage_fleet_bridge)
  updateFleetMapping(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateFleetMappingDto) {
    return this.accounting.updateFleetMapping(catalogContext(req), id, dto);
  }

  @Delete('fleet-bridge/:id')
  @RequirePermissions(P.manage_fleet_bridge)
  deleteFleetMapping(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounting.deleteFleetMapping(catalogContext(req), id);
  }

  // Journal entry attachments
  @Get('entries/:entryId/attachments')
  @RequirePermissions(P.view)
  listAttachments(@Request() req: AuthenticatedRequest, @Param('entryId', ParseUUIDPipe) entryId: string) {
    return this.accounting.listEntryAttachments(catalogContext(req), entryId);
  }

  @Post('entries/:entryId/attachments')
  @RequirePermissions(P.manage_entry_attachments)
  /** multipart/form-data: file (PDF, picture, Office, CSV or text; up to 5 MB). */
  async addAttachment(@Request() req: AuthenticatedRequest, @Param('entryId', ParseUUIDPipe) entryId: string) {
    type Part = { toBuffer(): Promise<Buffer>; filename?: string; file?: { truncated?: boolean } };
    const part = (await (req as unknown as { file?: () => Promise<Part | undefined> }).file?.()) ?? null;
    const data = part ? await part.toBuffer() : null;
    if (part?.file?.truncated) throw new BadRequestException('The file is larger than 5 MB');
    return this.accounting.addEntryAttachment(catalogContext(req), entryId, data ? { data, filename: part?.filename } : null);
  }

  @Get('attachments/:id/file')
  @RequirePermissions(P.view)
  async attachmentFile(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Res() reply: FastifyReply) {
    const f = await this.accounting.entryAttachmentFile(catalogContext(req), id);
    reply.header('Content-Type', f.mime);
    const ascii = f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    reply.header('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Cache-Control', 'private, no-store');
    return reply.send(f.data);
  }

  @Delete('attachments/:id')
  @RequirePermissions(P.manage_entry_attachments)
  removeAttachment(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.accounting.removeEntryAttachment(catalogContext(req), id);
  }

  @Get('salary-payment')
  @RequirePermissions(P.manage_payroll_bridge)
  listSalaryPayments(@Request() req: AuthenticatedRequest) {
    return this.accounting.listSalaryPayments(catalogContext(req));
  }

  @Post('salary-payment/:runId/confirm')
  @RequirePermissions(P.manage_payroll_bridge)
  confirmSalaryPayment(
    @Request() req: AuthenticatedRequest,
    @Param('runId', ParseUUIDPipe) runId: string,
    @Body() dto: ConfirmSalaryPaymentDto,
  ) {
    return this.accounting.confirmSalaryPayment(catalogContext(req), runId, dto);
  }

  @Post('salary-payment/:runId/revert')
  @RequirePermissions(P.manage_payroll_bridge)
  revertSalaryPayment(@Request() req: AuthenticatedRequest, @Param('runId', ParseUUIDPipe) runId: string) {
    return this.accounting.revertSalaryPayment(catalogContext(req), runId);
  }
}
