import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { EnergyService } from './energy.service';
import {
  ENERGY_METER_PERMISSIONS,
  ENERGY_READING_PERMISSIONS,
  ENERGY_ALLOCATION_PERMISSIONS,
  GENERATOR_LOG_PERMISSIONS,
} from './manufacturing.permissions';
import {
  CreateEnergyMeterDto,
  UpdateEnergyMeterDto,
  ListEnergyMetersQueryDto,
  CreateEnergyReadingDto,
  ListEnergyReadingsQueryDto,
  CreateEnergyAllocationDto,
  UpdateEnergyAllocationDto,
  ListEnergyAllocationsQueryDto,
  CreateGeneratorLogDto,
  ListGeneratorLogsQueryDto,
} from './manufacturing.dto';

@Controller('manufacturing/energy')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('manufacturing')
export class EnergyController {
  constructor(private readonly energy: EnergyService) {}

  // ── Meters ────────────────────────────────────────────────────────────

  @Get('meters')
  @RequirePermissions(ENERGY_METER_PERMISSIONS.view)
  listMeters(@Req() req: AuthenticatedRequest, @Query() query: ListEnergyMetersQueryDto) {
    return this.energy.listMeters(catalogContext(req), query);
  }

  @Post('meters')
  @RequirePermissions(ENERGY_METER_PERMISSIONS.create)
  createMeter(@Req() req: AuthenticatedRequest, @Body() dto: CreateEnergyMeterDto) {
    return this.energy.createMeter(catalogContext(req), dto);
  }

  @Patch('meters/:id')
  @RequirePermissions(ENERGY_METER_PERMISSIONS.edit)
  updateMeter(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEnergyMeterDto) {
    return this.energy.updateMeter(catalogContext(req), id, dto);
  }

  @Delete('meters/:id')
  @RequirePermissions(ENERGY_METER_PERMISSIONS.delete)
  deleteMeter(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.energy.deleteMeter(catalogContext(req), id);
  }

  // ── Readings ──────────────────────────────────────────────────────────

  @Get('readings')
  @RequirePermissions(ENERGY_READING_PERMISSIONS.view)
  listReadings(@Req() req: AuthenticatedRequest, @Query() query: ListEnergyReadingsQueryDto) {
    return this.energy.listReadings(catalogContext(req), query);
  }

  @Post('readings')
  @RequirePermissions(ENERGY_READING_PERMISSIONS.create)
  createReading(@Req() req: AuthenticatedRequest, @Body() dto: CreateEnergyReadingDto) {
    return this.energy.createReading(catalogContext(req), dto);
  }

  // ── Allocations ───────────────────────────────────────────────────────

  @Get('allocations')
  @RequirePermissions(ENERGY_ALLOCATION_PERMISSIONS.view)
  listAllocations(@Req() req: AuthenticatedRequest, @Query() query: ListEnergyAllocationsQueryDto) {
    return this.energy.listAllocations(catalogContext(req), query);
  }

  @Post('allocations')
  @RequirePermissions(ENERGY_ALLOCATION_PERMISSIONS.create)
  createAllocation(@Req() req: AuthenticatedRequest, @Body() dto: CreateEnergyAllocationDto) {
    return this.energy.createAllocation(catalogContext(req), dto);
  }

  @Patch('allocations/:id')
  @RequirePermissions(ENERGY_ALLOCATION_PERMISSIONS.edit)
  updateAllocation(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEnergyAllocationDto) {
    return this.energy.updateAllocation(catalogContext(req), id, dto);
  }

  @Delete('allocations/:id')
  @RequirePermissions(ENERGY_ALLOCATION_PERMISSIONS.delete)
  deleteAllocation(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.energy.deleteAllocation(catalogContext(req), id);
  }

  // ── Generator Logs ────────────────────────────────────────────────────

  @Get('generator-logs')
  @RequirePermissions(GENERATOR_LOG_PERMISSIONS.view)
  listGeneratorLogs(@Req() req: AuthenticatedRequest, @Query() query: ListGeneratorLogsQueryDto) {
    return this.energy.listGeneratorLogs(catalogContext(req), query);
  }

  @Post('generator-logs')
  @RequirePermissions(GENERATOR_LOG_PERMISSIONS.create)
  createGeneratorLog(@Req() req: AuthenticatedRequest, @Body() dto: CreateGeneratorLogDto) {
    return this.energy.createGeneratorLog(catalogContext(req), dto);
  }
}
