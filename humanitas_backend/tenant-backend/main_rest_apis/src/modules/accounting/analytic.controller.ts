import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ACCOUNTING_PERMISSIONS as P } from './accounting.permissions';
import { AnalyticService } from './analytic.service';
import {
  AnalyticAccountsQueryDto, AnalyticPlansQueryDto, BudgetVsActualQueryDto, BudgetsQueryDto,
  CreateAnalyticAccountDto, CreateAnalyticPlanDto, CreateBudgetDto, SetBudgetLinesDto,
  UpdateAnalyticAccountDto, UpdateAnalyticPlanDto, UpdateBudgetDto,
} from './accounting.dto';

@Controller('accounting/analytics')
@RequireModule('accounting')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class AnalyticController {
  constructor(private readonly analytic: AnalyticService) {}

  // ── Plans ─────────────────────────────────────────────────────────────────
  @Get('plans')
  @RequirePermissions(P.manage_analytics)
  plans(@Request() req: AuthenticatedRequest, @Query() q: AnalyticPlansQueryDto) {
    return this.analytic.listPlans(catalogContext(req), q);
  }

  @Post('plans')
  @RequirePermissions(P.manage_analytics)
  createPlan(@Request() req: AuthenticatedRequest, @Body() dto: CreateAnalyticPlanDto) {
    return this.analytic.createPlan(catalogContext(req), dto);
  }

  @Patch('plans/:id')
  @RequirePermissions(P.manage_analytics)
  updatePlan(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAnalyticPlanDto) {
    return this.analytic.updatePlan(catalogContext(req), id, dto);
  }

  // ── Accounts ──────────────────────────────────────────────────────────────
  @Get('accounts')
  @RequirePermissions(P.manage_analytics)
  accounts(@Request() req: AuthenticatedRequest, @Query() q: AnalyticAccountsQueryDto) {
    return this.analytic.listAccounts(catalogContext(req), q);
  }

  @Get('accounts/:id')
  @RequirePermissions(P.manage_analytics)
  account(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.analytic.getAccount(catalogContext(req), id);
  }

  @Post('accounts')
  @RequirePermissions(P.manage_analytics)
  createAccount(@Request() req: AuthenticatedRequest, @Body() dto: CreateAnalyticAccountDto) {
    return this.analytic.createAccount(catalogContext(req), dto);
  }

  @Patch('accounts/:id')
  @RequirePermissions(P.manage_analytics)
  updateAccount(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAnalyticAccountDto) {
    return this.analytic.updateAccount(catalogContext(req), id, dto);
  }

  // ── Budgets ───────────────────────────────────────────────────────────────
  @Get('budgets')
  @RequirePermissions(P.manage_budgets)
  budgets(@Request() req: AuthenticatedRequest, @Query() q: BudgetsQueryDto) {
    return this.analytic.listBudgets(catalogContext(req), q);
  }

  @Get('budgets/:id')
  @RequirePermissions(P.manage_budgets)
  budget(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.analytic.getBudget(catalogContext(req), id);
  }

  @Post('budgets')
  @RequirePermissions(P.manage_budgets)
  createBudget(@Request() req: AuthenticatedRequest, @Body() dto: CreateBudgetDto) {
    return this.analytic.createBudget(catalogContext(req), dto);
  }

  @Patch('budgets/:id')
  @RequirePermissions(P.manage_budgets)
  updateBudget(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBudgetDto) {
    return this.analytic.updateBudget(catalogContext(req), id, dto);
  }

  @Delete('budgets/:id')
  @RequirePermissions(P.manage_budgets)
  deleteBudget(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.analytic.deleteBudget(catalogContext(req), id);
  }

  @Post('budgets/:id/lines')
  @RequirePermissions(P.manage_budgets)
  setBudgetLines(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SetBudgetLinesDto) {
    return this.analytic.setBudgetLines(catalogContext(req), id, dto);
  }

  // ── Budget vs actual report ───────────────────────────────────────────────
  @Get('budget-vs-actual')
  @RequirePermissions(P.view_budget_report)
  budgetVsActual(@Request() req: AuthenticatedRequest, @Query() q: BudgetVsActualQueryDto) {
    return this.analytic.budgetVsActual(catalogContext(req), q);
  }
}
