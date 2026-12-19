import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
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
  CreateAccountDto, CreateEntryDto, CreateJournalDto, ListAccountsQueryDto, ListEntriesQueryDto, PartnerBalancesQueryDto, ReportRangeQueryDto, ProfitLossQueryDto, BalanceSheetQueryDto,
  ReverseEntryDto, SettingsQueryDto, SetupAccountingDto, UpdateAccountDto, UpdateDefaultsDto, UpdateEntryDto, UpdateJournalDto, UpdateSettingsDto,
} from './accounting.dto';

/** Accounting (featureslist §6). One permission per endpoint (rule 27). */
@Controller('accounting')
@RequireModule('accounting')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class AccountingController {
  constructor(
    private readonly accounting: AccountingService,
    private readonly reports: AccountingReportsService,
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
}
