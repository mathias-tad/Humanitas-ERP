import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import {
  EQUIPMENT_PERMISSIONS as EQ,
  MAINTENANCE_PERMISSIONS as MR,
  PREVENTIVE_SCHEDULE_PERMISSIONS as PS,
  OEE_PERMISSIONS as OEE,
  MACHINE_DOWN_PERMISSIONS as MD,
} from './manufacturing.permissions';
import { MaintenanceService } from './maintenance.service';
import {
  CreateEquipmentDto,
  UpdateEquipmentDto,
  ListEquipmentQueryDto,
  CreateMaintenanceRequestDto,
  UpdateMaintenanceRequestDto,
  ListMaintenanceRequestsQueryDto,
  CreatePreventiveScheduleDto,
  UpdatePreventiveScheduleDto,
  ListPreventiveSchedulesQueryDto,
  CreateSparePartDto,
  RecordOeeSnapshotDto,
  ListOeeQueryDto,
  ReportMachineDownDto,
} from './manufacturing.dto';

@Controller('manufacturing/maintenance')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class MaintenanceController {
  constructor(private readonly maintenance: MaintenanceService) {}

  // ── Equipment ──────────────────────────────────────────────────────────

  @Get('equipment')
  @RequirePermissions(EQ.view)
  listEquipment(@Request() req: AuthenticatedRequest, @Query() q: ListEquipmentQueryDto) {
    return this.maintenance.listEquipment(catalogContext(req), q);
  }

  @Get('equipment/:id')
  @RequirePermissions(EQ.view)
  getEquipment(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.maintenance.getEquipment(catalogContext(req), id);
  }

  @Post('equipment')
  @RequirePermissions(EQ.create)
  createEquipment(@Request() req: AuthenticatedRequest, @Body() dto: CreateEquipmentDto) {
    return this.maintenance.createEquipment(catalogContext(req), dto);
  }

  @Patch('equipment/:id')
  @RequirePermissions(EQ.edit)
  updateEquipment(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEquipmentDto) {
    return this.maintenance.updateEquipment(catalogContext(req), id, dto);
  }

  @Delete('equipment/:id')
  @RequirePermissions(EQ.delete)
  deleteEquipment(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.maintenance.deleteEquipment(catalogContext(req), id);
  }

  // ── Spare Parts ────────────────────────────────────────────────────────

  @Post('spare-parts')
  @RequirePermissions(EQ.edit)
  addSparePart(@Request() req: AuthenticatedRequest, @Body() dto: CreateSparePartDto) {
    return this.maintenance.addSparePart(catalogContext(req), dto);
  }

  @Delete('spare-parts/:id')
  @RequirePermissions(EQ.edit)
  removeSparePart(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.maintenance.removeSparePart(catalogContext(req), id);
  }

  // ── Maintenance Requests ───────────────────────────────────────────────

  @Get('requests')
  @RequirePermissions(MR.view)
  listMaintenanceRequests(@Request() req: AuthenticatedRequest, @Query() q: ListMaintenanceRequestsQueryDto) {
    return this.maintenance.listMaintenanceRequests(catalogContext(req), q);
  }

  @Post('requests')
  @RequirePermissions(MR.create)
  createMaintenanceRequest(@Request() req: AuthenticatedRequest, @Body() dto: CreateMaintenanceRequestDto) {
    return this.maintenance.createMaintenanceRequest(catalogContext(req), dto);
  }

  @Patch('requests/:id')
  @RequirePermissions(MR.edit)
  updateMaintenanceRequest(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMaintenanceRequestDto) {
    return this.maintenance.updateMaintenanceRequest(catalogContext(req), id, dto);
  }

  // ── Preventive Schedules ───────────────────────────────────────────────

  @Get('preventive-schedules')
  @RequirePermissions(PS.view)
  listPreventiveSchedules(@Request() req: AuthenticatedRequest, @Query() q: ListPreventiveSchedulesQueryDto) {
    return this.maintenance.listPreventiveSchedules(catalogContext(req), q);
  }

  @Get('preventive-schedules/due')
  @RequirePermissions(PS.view)
  getDueSchedules(@Request() req: AuthenticatedRequest) {
    return this.maintenance.getDueSchedules(catalogContext(req));
  }

  @Post('preventive-schedules')
  @RequirePermissions(PS.create)
  createPreventiveSchedule(@Request() req: AuthenticatedRequest, @Body() dto: CreatePreventiveScheduleDto) {
    return this.maintenance.createPreventiveSchedule(catalogContext(req), dto);
  }

  @Patch('preventive-schedules/:id')
  @RequirePermissions(PS.edit)
  updatePreventiveSchedule(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePreventiveScheduleDto) {
    return this.maintenance.updatePreventiveSchedule(catalogContext(req), id, dto);
  }

  @Delete('preventive-schedules/:id')
  @RequirePermissions(PS.delete)
  deletePreventiveSchedule(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.maintenance.deletePreventiveSchedule(catalogContext(req), id);
  }

  // ── OEE ────────────────────────────────────────────────────────────────

  @Get('oee')
  @RequirePermissions(OEE.view)
  listOeeSnapshots(@Request() req: AuthenticatedRequest, @Query() q: ListOeeQueryDto) {
    return this.maintenance.listOeeSnapshots(catalogContext(req), q);
  }

  @Post('oee')
  @RequirePermissions(OEE.record)
  recordOeeSnapshot(@Request() req: AuthenticatedRequest, @Body() dto: RecordOeeSnapshotDto) {
    return this.maintenance.recordOeeSnapshot(catalogContext(req), dto);
  }

  // ── Machine Down ──────────────────────────────────────────────────────

  @Post('equipment/:id/report-down')
  @RequirePermissions(MD.report)
  reportMachineDown(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportMachineDownDto) {
    return this.maintenance.reportMachineDown(catalogContext(req), id, dto);
  }
}
