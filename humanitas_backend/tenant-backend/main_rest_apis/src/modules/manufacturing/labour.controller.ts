import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { LABOUR_PERMISSIONS as LAB } from './manufacturing.permissions';
import { LabourService } from './labour.service';
import {
  ClockInDto,
  ClockOutDto,
  LabourSummaryQueryDto,
  ListLabourQueryDto,
} from './manufacturing.dto';

@Controller('manufacturing/labour')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class LabourController {
  constructor(private readonly labour: LabourService) {}

  @Post('clock-in')
  @RequirePermissions(LAB.clock)
  clockIn(@Request() req: AuthenticatedRequest, @Body() dto: ClockInDto) {
    return this.labour.clockIn(catalogContext(req), dto);
  }

  @Post(':id/clock-out')
  @RequirePermissions(LAB.clock)
  clockOut(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ClockOutDto) {
    return this.labour.clockOut(catalogContext(req), id, dto);
  }

  @Get()
  @RequirePermissions(LAB.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListLabourQueryDto) {
    return this.labour.list(catalogContext(req), q);
  }

  @Delete(':id')
  @RequirePermissions(LAB.delete)
  deleteEntry(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.labour.deleteEntry(catalogContext(req), id);
  }

  @Get('summary')
  @RequirePermissions(LAB.view_summary)
  summary(@Request() req: AuthenticatedRequest, @Query() q: LabourSummaryQueryDto) {
    return this.labour.summary(catalogContext(req), q);
  }
}
