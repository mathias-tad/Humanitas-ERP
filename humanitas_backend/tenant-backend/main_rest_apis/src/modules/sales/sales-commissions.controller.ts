import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { COMMISSION_PERMISSIONS as P, ORDER_PERMISSIONS } from './sales.permissions';
import { SalesCommissionsService } from './sales-commissions.service';
import { AssignPlanDto, CommissionPlanDto, ComputePeriodDto, OrderSplitsDto, PayCommissionDto, UpdateCommissionPlanDto } from './sales-commissions.dto';

/**
 * Sales Commission & Representative Performance (featureslist §4).
 * Zero-trust RBAC per endpoint (AGENTS.md rule 3 & 27).
 */
@Controller('sales/commissions')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SalesCommissionsController {
  constructor(private readonly commissions: SalesCommissionsService) {}

  @Get('people')
  @RequirePermissions(P.view)
  listPeople(@Request() req: AuthenticatedRequest) {
    return this.commissions.listPeople(catalogContext(req));
  }

  @Get('plans')
  @RequirePermissions(P.view)
  listPlans(@Request() req: AuthenticatedRequest) {
    return this.commissions.listPlans(catalogContext(req));
  }

  @Post('plans')
  @RequirePermissions(P.editPlans)
  createPlan(@Request() req: AuthenticatedRequest, @Body() body: CommissionPlanDto) {
    return this.commissions.createPlan(catalogContext(req), body);
  }

  @Patch('plans/:id')
  @RequirePermissions(P.editPlans)
  updatePlan(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateCommissionPlanDto) {
    return this.commissions.updatePlan(catalogContext(req), id, body);
  }

  @Delete('plans/:id')
  @RequirePermissions(P.editPlans)
  deletePlan(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.commissions.deletePlan(catalogContext(req), id);
  }

  @Post('plans/:id/assign')
  @RequirePermissions(P.editPlans)
  assignPlanUser(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: AssignPlanDto) {
    return this.commissions.assignPlanUser(catalogContext(req), id, body);
  }

  @Get('orders/:orderId/splits')
  @RequirePermissions(ORDER_PERMISSIONS.view)
  getOrderSplits(@Request() req: AuthenticatedRequest, @Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.commissions.getOrderSplits(catalogContext(req), orderId);
  }

  @Put('orders/:orderId/splits')
  @RequirePermissions(P.editSplits)
  setOrderSplits(@Request() req: AuthenticatedRequest, @Param('orderId', ParseUUIDPipe) orderId: string, @Body() body: OrderSplitsDto) {
    return this.commissions.setOrderSplits(catalogContext(req), orderId, body.splits);
  }

  @Get('periods')
  @RequirePermissions(P.view)
  listPeriods(@Request() req: AuthenticatedRequest) {
    return this.commissions.listPeriods(catalogContext(req));
  }

  @Post('periods/compute')
  @RequirePermissions(P.approve)
  computePeriod(
    @Request() req: AuthenticatedRequest,
    @Body() body: ComputePeriodDto,
  ) {
    return this.commissions.computePeriod(catalogContext(req), body);
  }

  @Get('periods/:id')
  @RequirePermissions(P.view)
  getPeriodDetail(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.commissions.getPeriodDetail(catalogContext(req), id);
  }

  @Post('periods/:id/close')
  @RequirePermissions(P.approve)
  closePeriod(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.commissions.closePeriod(catalogContext(req), id);
  }

  @Get('periods/:id/export.csv')
  @RequirePermissions(P.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="sales-commissions.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.commissions.exportPeriodCsv(catalogContext(req), id);
  }

  @Post('payouts/:id/pay')
  @RequirePermissions(P.approve)
  markPayoutPaid(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: PayCommissionDto) {
    return this.commissions.markPayoutPaid(catalogContext(req), id, body);
  }

  @Get('leaderboard')
  @RequirePermissions(P.view)
  leaderboard(
    @Request() req: AuthenticatedRequest,
    @Query('period_key') periodKey?: string,
    @Query('period_type') periodType?: string,
    @Query('branch_id') branchId?: string,
  ) {
    return this.commissions.leaderboard(catalogContext(req), { period_key: periodKey, period_type: periodType, branch_id: branchId });
  }
}
