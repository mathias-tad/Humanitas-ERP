import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import {
  DEMAND_FORECAST_PERMISSIONS as DF,
  MPS_PERMISSIONS as MPS,
  MRP_PLANNING_PERMISSIONS as MRP,
} from './manufacturing.permissions';
import { PlanningService } from './planning.service';
import {
  ComputeMpsDto,
  CreateDemandForecastDto,
  DemandForecastQueryDto,
  FirmPlannedOrderDto,
  MpsQueryDto,
  PlannedOrderQueryDto,
  RunMrpDto,
  UpdateDemandForecastDto,
} from './manufacturing.dto';

@Controller('manufacturing/planning')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PlanningController {
  constructor(private readonly planning: PlanningService) {}

  // ── Demand Forecasts ──────────────────────────────────────────────────

  @Get('forecasts')
  @RequirePermissions(DF.view)
  listForecasts(@Request() req: AuthenticatedRequest, @Query() q: DemandForecastQueryDto) {
    return this.planning.listForecasts(catalogContext(req), q);
  }

  @Get('forecasts/:id')
  @RequirePermissions(DF.view)
  getForecast(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.planning.getForecast(catalogContext(req), id);
  }

  @Post('forecasts')
  @RequirePermissions(DF.create)
  createForecast(@Request() req: AuthenticatedRequest, @Body() dto: CreateDemandForecastDto) {
    return this.planning.createForecast(catalogContext(req), dto);
  }

  @Patch('forecasts/:id')
  @RequirePermissions(DF.edit)
  updateForecast(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDemandForecastDto) {
    return this.planning.updateForecast(catalogContext(req), id, dto);
  }

  @Delete('forecasts/:id')
  @RequirePermissions(DF.delete)
  deleteForecast(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.planning.deleteForecast(catalogContext(req), id);
  }

  // ── MPS ───────────────────────────────────────────────────────────────

  @Get('mps')
  @RequirePermissions(MPS.view)
  listMps(@Request() req: AuthenticatedRequest, @Query() q: MpsQueryDto) {
    return this.planning.listMps(catalogContext(req), q);
  }

  @Post('mps/compute')
  @RequirePermissions(MPS.compute)
  computeMps(@Request() req: AuthenticatedRequest, @Body() dto: ComputeMpsDto) {
    return this.planning.computeMps(catalogContext(req), dto);
  }

  // ── MRP Run ───────────────────────────────────────────────────────────

  @Post('mrp/run')
  @RequirePermissions(MRP.run)
  runMrp(@Request() req: AuthenticatedRequest, @Body() dto: RunMrpDto) {
    return this.planning.runMrp(catalogContext(req), dto);
  }

  @Get('mrp/runs')
  @RequirePermissions(MRP.view)
  listRuns(@Request() req: AuthenticatedRequest) {
    return this.planning.listRunLog(catalogContext(req));
  }

  // ── Planned Orders ────────────────────────────────────────────────────

  @Get('orders')
  @RequirePermissions(MRP.view)
  listPlannedOrders(@Request() req: AuthenticatedRequest, @Query() q: PlannedOrderQueryDto) {
    return this.planning.listPlannedOrders(catalogContext(req), q);
  }

  @Post('orders/:id/firm')
  @RequirePermissions(MRP.firm)
  firmPlannedOrder(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FirmPlannedOrderDto) {
    return this.planning.firmPlannedOrder(catalogContext(req), id, dto);
  }

  @Post('orders/:id/release')
  @RequirePermissions(MRP.release)
  releasePlannedOrder(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.planning.releasePlannedOrder(catalogContext(req), id);
  }
}
