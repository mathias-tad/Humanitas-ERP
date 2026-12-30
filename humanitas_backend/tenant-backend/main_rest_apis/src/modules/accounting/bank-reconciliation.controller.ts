import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ACCOUNTING_PERMISSIONS as P } from './accounting.permissions';
import { BankReconciliationService } from './bank-reconciliation.service';
import {
  BankCandidatesQueryDto, BankReportQueryDto, BankStatementLineDto, BankStatementsQueryDto, CreateBankStatementDto,
  CreateReconciliationRuleDto, ImportBankStatementDto, ImportCamtDto, ImportOfxDto,
  ReconcileLineDto, ReconciliationRulesQueryDto, UpdateBankStatementDto, UpdateBankStatementLineDto, UpdateReconciliationRuleDto,
} from './accounting.dto';

/** Bank reconciliation (featureslist §6). Reading needs view_accounting; every change reconcile_bank_statements. */
@Controller('accounting/bank')
@RequireModule('accounting')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class BankReconciliationController {
  constructor(private readonly bank: BankReconciliationService) {}

  @Get('journals')
  @RequirePermissions(P.view)
  journals(@Request() req: AuthenticatedRequest) {
    return this.bank.journals(catalogContext(req));
  }

  @Get('journals/:id/report')
  @RequirePermissions(P.view_reports)
  report(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query() q: BankReportQueryDto) {
    return this.bank.report(catalogContext(req), id, q.as_of);
  }

  @Get('statements')
  @RequirePermissions(P.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: BankStatementsQueryDto) {
    return this.bank.listStatements(catalogContext(req), q);
  }

  @Post('statements')
  @RequirePermissions(P.reconcile_bank)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateBankStatementDto) {
    return this.bank.createStatement(catalogContext(req), dto);
  }

  @Get('statements/:id')
  @RequirePermissions(P.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bank.getStatement(catalogContext(req), id);
  }

  @Patch('statements/:id')
  @RequirePermissions(P.reconcile_bank)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBankStatementDto) {
    return this.bank.updateStatement(catalogContext(req), id, dto);
  }

  @Delete('statements/:id')
  @RequirePermissions(P.reconcile_bank)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bank.deleteStatement(catalogContext(req), id);
  }

  @Post('statements/:id/lines')
  @RequirePermissions(P.reconcile_bank)
  addLine(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: BankStatementLineDto) {
    return this.bank.addLine(catalogContext(req), id, dto);
  }

  @Post('statements/:id/import')
  @RequirePermissions(P.reconcile_bank)
  importCsv(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ImportBankStatementDto) {
    return this.bank.importCsv(catalogContext(req), id, dto);
  }

  @Post('statements/:id/auto-reconcile')
  @RequirePermissions(P.reconcile_bank)
  auto(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bank.autoReconcile(catalogContext(req), id);
  }

  @Post('statements/:id/confirm')
  @RequirePermissions(P.reconcile_bank)
  confirm(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bank.confirm(catalogContext(req), id);
  }

  @Post('statements/:id/reopen')
  @RequirePermissions(P.reconcile_bank)
  reopen(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bank.reopen(catalogContext(req), id);
  }

  @Patch('lines/:id')
  @RequirePermissions(P.reconcile_bank)
  updateLine(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBankStatementLineDto) {
    return this.bank.updateLine(catalogContext(req), id, dto);
  }

  @Delete('lines/:id')
  @RequirePermissions(P.reconcile_bank)
  deleteLine(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bank.deleteLine(catalogContext(req), id);
  }

  @Get('lines/:id/candidates')
  @RequirePermissions(P.view)
  candidates(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query() q: BankCandidatesQueryDto) {
    return this.bank.candidates(catalogContext(req), id, q.q);
  }

  @Post('lines/:id/reconcile')
  @RequirePermissions(P.reconcile_bank)
  reconcile(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReconcileLineDto) {
    return this.bank.reconcile(catalogContext(req), id, dto);
  }

  @Post('lines/:id/unreconcile')
  @RequirePermissions(P.reconcile_bank)
  unreconcile(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bank.unreconcile(catalogContext(req), id);
  }

  // OFX/CAMT.053 import
  @Post('statements/:id/import-ofx')
  @RequirePermissions(P.reconcile_bank)
  importOfx(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ImportOfxDto) {
    return this.bank.importOfx(catalogContext(req), id, dto);
  }

  @Post('statements/:id/import-camt')
  @RequirePermissions(P.reconcile_bank)
  importCamt(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ImportCamtDto) {
    return this.bank.importCamt(catalogContext(req), id, dto);
  }

  // Reconciliation rules
  @Get('reconciliation-rules')
  @RequirePermissions(P.manage_reconciliation_rules)
  reconciliationRules(@Request() req: AuthenticatedRequest, @Query() q: ReconciliationRulesQueryDto) {
    return this.bank.listReconciliationRules(catalogContext(req), q);
  }

  @Post('reconciliation-rules')
  @RequirePermissions(P.manage_reconciliation_rules)
  createReconciliationRule(@Request() req: AuthenticatedRequest, @Body() dto: CreateReconciliationRuleDto) {
    return this.bank.createReconciliationRule(catalogContext(req), dto);
  }

  @Patch('reconciliation-rules/:id')
  @RequirePermissions(P.manage_reconciliation_rules)
  updateReconciliationRule(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateReconciliationRuleDto) {
    return this.bank.updateReconciliationRule(catalogContext(req), id, dto);
  }

  @Delete('reconciliation-rules/:id')
  @RequirePermissions(P.manage_reconciliation_rules)
  deleteReconciliationRule(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bank.deleteReconciliationRule(catalogContext(req), id);
  }
}
