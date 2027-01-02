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
import { ParksService } from './parks.service';
import {
  PARK_REGISTRATION_PERMISSIONS,
  PARK_REPORT_PERMISSIONS,
  EFFLUENT_LOG_PERMISSIONS,
} from './manufacturing.permissions';
import {
  CreateParkRegistrationDto,
  UpdateParkRegistrationDto,
  ListParkRegistrationsQueryDto,
  CreateParkReportDto,
  UpdateParkReportDto,
  ListParkReportsQueryDto,
  CreateEffluentLogDto,
  ListEffluentLogsQueryDto,
} from './manufacturing.dto';

@Controller('manufacturing/parks')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('manufacturing')
export class ParksController {
  constructor(private readonly parks: ParksService) {}

  // ── Registrations ─────────────────────────────────────────────────────

  @Get('registrations')
  @RequirePermissions(PARK_REGISTRATION_PERMISSIONS.view)
  listRegistrations(@Req() req: AuthenticatedRequest, @Query() query: ListParkRegistrationsQueryDto) {
    return this.parks.listRegistrations(catalogContext(req), query);
  }

  @Post('registrations')
  @RequirePermissions(PARK_REGISTRATION_PERMISSIONS.create)
  createRegistration(@Req() req: AuthenticatedRequest, @Body() dto: CreateParkRegistrationDto) {
    return this.parks.createRegistration(catalogContext(req), dto);
  }

  @Patch('registrations/:id')
  @RequirePermissions(PARK_REGISTRATION_PERMISSIONS.edit)
  updateRegistration(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateParkRegistrationDto) {
    return this.parks.updateRegistration(catalogContext(req), id, dto);
  }

  @Delete('registrations/:id')
  @RequirePermissions(PARK_REGISTRATION_PERMISSIONS.delete)
  deleteRegistration(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.parks.deleteRegistration(catalogContext(req), id);
  }

  // ── Reports ───────────────────────────────────────────────────────────

  @Get('reports')
  @RequirePermissions(PARK_REPORT_PERMISSIONS.view)
  listReports(@Req() req: AuthenticatedRequest, @Query() query: ListParkReportsQueryDto) {
    return this.parks.listReports(catalogContext(req), query);
  }

  @Post('reports')
  @RequirePermissions(PARK_REPORT_PERMISSIONS.create)
  createReport(@Req() req: AuthenticatedRequest, @Body() dto: CreateParkReportDto) {
    return this.parks.createReport(catalogContext(req), dto);
  }

  @Patch('reports/:id')
  @RequirePermissions(PARK_REPORT_PERMISSIONS.edit)
  updateReport(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateParkReportDto) {
    return this.parks.updateReport(catalogContext(req), id, dto);
  }

  @Post('reports/:id/submit')
  @RequirePermissions(PARK_REPORT_PERMISSIONS.submit)
  submitReport(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.parks.submitReport(catalogContext(req), id);
  }

  @Delete('reports/:id')
  @RequirePermissions(PARK_REPORT_PERMISSIONS.delete)
  deleteReport(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.parks.deleteReport(catalogContext(req), id);
  }

  // ── Effluent Logs ─────────────────────────────────────────────────────

  @Get('effluent-logs')
  @RequirePermissions(EFFLUENT_LOG_PERMISSIONS.view)
  listEffluentLogs(@Req() req: AuthenticatedRequest, @Query() query: ListEffluentLogsQueryDto) {
    return this.parks.listEffluentLogs(catalogContext(req), query);
  }

  @Post('effluent-logs')
  @RequirePermissions(EFFLUENT_LOG_PERMISSIONS.create)
  createEffluentLog(@Req() req: AuthenticatedRequest, @Body() dto: CreateEffluentLogDto) {
    return this.parks.createEffluentLog(catalogContext(req), dto);
  }
}
