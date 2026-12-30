import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { SCHEDULING_PERMISSIONS as SCHED } from './manufacturing.permissions';
import { SchedulingService } from './scheduling.service';
import {
  CreateWorkCenterBlockDto,
  CreateWorkCenterCalendarDto,
  ListWorkCenterBlocksQueryDto,
  LockOperationDto,
  MoveOperationDto,
  ScheduleMoDto,
  ScheduleQueryDto,
  UpdateWorkCenterCalendarDto,
} from './manufacturing.dto';

@Controller('manufacturing/scheduling')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SchedulingController {
  constructor(private readonly scheduling: SchedulingService) {}

  // ── Work Center Calendars ──────────────────────────────────────────────

  @Get('calendars/:workCenterId')
  @RequirePermissions(SCHED.view)
  listCalendars(@Request() req: AuthenticatedRequest, @Param('workCenterId', ParseUUIDPipe) wcId: string) {
    return this.scheduling.listCalendars(catalogContext(req), wcId);
  }

  @Post('calendars')
  @RequirePermissions(SCHED.edit_calendar)
  upsertCalendar(@Request() req: AuthenticatedRequest, @Body() dto: CreateWorkCenterCalendarDto) {
    return this.scheduling.upsertCalendar(catalogContext(req), dto);
  }

  @Patch('calendars/:id')
  @RequirePermissions(SCHED.edit_calendar)
  updateCalendar(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWorkCenterCalendarDto) {
    return this.scheduling.updateCalendar(catalogContext(req), id, dto);
  }

  @Delete('calendars/:id')
  @RequirePermissions(SCHED.edit_calendar)
  deleteCalendar(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.scheduling.deleteCalendar(catalogContext(req), id);
  }

  // ── Work Center Blocks ─────────────────────────────────────────────────

  @Get('blocks')
  @RequirePermissions(SCHED.view)
  listBlocks(@Request() req: AuthenticatedRequest, @Query() q: ListWorkCenterBlocksQueryDto) {
    return this.scheduling.listBlocks(catalogContext(req), q);
  }

  @Post('blocks')
  @RequirePermissions(SCHED.edit_calendar)
  createBlock(@Request() req: AuthenticatedRequest, @Body() dto: CreateWorkCenterBlockDto) {
    return this.scheduling.createBlock(catalogContext(req), dto);
  }

  @Delete('blocks/:id')
  @RequirePermissions(SCHED.edit_calendar)
  deleteBlock(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.scheduling.deleteBlock(catalogContext(req), id);
  }

  // ── Gantt schedule view ────────────────────────────────────────────────

  @Get()
  @RequirePermissions(SCHED.view)
  listSchedule(@Request() req: AuthenticatedRequest, @Query() q: ScheduleQueryDto) {
    return this.scheduling.listSchedule(catalogContext(req), q);
  }

  // ── Auto-schedule ──────────────────────────────────────────────────────

  @Post('schedule')
  @RequirePermissions(SCHED.schedule)
  scheduleMo(@Request() req: AuthenticatedRequest, @Body() dto: ScheduleMoDto) {
    return this.scheduling.scheduleMo(catalogContext(req), dto);
  }

  // ── Gantt drag / lock ──────────────────────────────────────────────────

  @Patch('operations/:id/move')
  @RequirePermissions(SCHED.schedule)
  moveOperation(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveOperationDto) {
    return this.scheduling.moveOperation(catalogContext(req), id, dto);
  }

  @Patch('operations/:id/lock')
  @RequirePermissions(SCHED.schedule)
  lockOperation(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LockOperationDto) {
    return this.scheduling.lockOperation(catalogContext(req), id, dto);
  }
}
