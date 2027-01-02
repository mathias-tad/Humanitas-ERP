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
import { IotService } from './iot.service';
import {
  IOT_DEVICE_PERMISSIONS,
  IOT_READING_PERMISSIONS,
  IOT_ALERT_PERMISSIONS,
  IOT_ALERT_RULE_PERMISSIONS,
} from './manufacturing.permissions';
import {
  CreateIotDeviceDto,
  UpdateIotDeviceDto,
  ListIotDevicesQueryDto,
  CreateIotReadingDto,
  ListIotReadingsQueryDto,
  ListIotAlertsQueryDto,
  CreateIotAlertRuleDto,
  UpdateIotAlertRuleDto,
  ListIotAlertRulesQueryDto,
} from './manufacturing.dto';

@Controller('manufacturing/iot')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('manufacturing')
export class IotController {
  constructor(private readonly iot: IotService) {}

  // ── Devices ───────────────────────────────────────────────────────────

  @Get('devices')
  @RequirePermissions(IOT_DEVICE_PERMISSIONS.view)
  listDevices(@Req() req: AuthenticatedRequest, @Query() query: ListIotDevicesQueryDto) {
    return this.iot.listDevices(catalogContext(req), query);
  }

  @Post('devices')
  @RequirePermissions(IOT_DEVICE_PERMISSIONS.create)
  createDevice(@Req() req: AuthenticatedRequest, @Body() dto: CreateIotDeviceDto) {
    return this.iot.createDevice(catalogContext(req), dto);
  }

  @Patch('devices/:id')
  @RequirePermissions(IOT_DEVICE_PERMISSIONS.edit)
  updateDevice(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateIotDeviceDto) {
    return this.iot.updateDevice(catalogContext(req), id, dto);
  }

  @Delete('devices/:id')
  @RequirePermissions(IOT_DEVICE_PERMISSIONS.delete)
  deleteDevice(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.iot.deleteDevice(catalogContext(req), id);
  }

  // ── Readings ──────────────────────────────────────────────────────────

  @Get('readings')
  @RequirePermissions(IOT_READING_PERMISSIONS.view)
  listReadings(@Req() req: AuthenticatedRequest, @Query() query: ListIotReadingsQueryDto) {
    return this.iot.listReadings(catalogContext(req), query);
  }

  @Post('readings')
  @RequirePermissions(IOT_DEVICE_PERMISSIONS.edit)
  createReading(@Req() req: AuthenticatedRequest, @Body() dto: CreateIotReadingDto) {
    return this.iot.createReading(catalogContext(req), dto);
  }

  // ── Alerts ────────────────────────────────────────────────────────────

  @Get('alerts')
  @RequirePermissions(IOT_ALERT_PERMISSIONS.view)
  listAlerts(@Req() req: AuthenticatedRequest, @Query() query: ListIotAlertsQueryDto) {
    return this.iot.listAlerts(catalogContext(req), query);
  }

  @Post('alerts/:id/acknowledge')
  @RequirePermissions(IOT_ALERT_PERMISSIONS.acknowledge)
  acknowledgeAlert(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.iot.acknowledgeAlert(catalogContext(req), id);
  }

  // ── Alert Rules ───────────────────────────────────────────────────────

  @Get('alert-rules')
  @RequirePermissions(IOT_ALERT_RULE_PERMISSIONS.view)
  listAlertRules(@Req() req: AuthenticatedRequest, @Query() query: ListIotAlertRulesQueryDto) {
    return this.iot.listAlertRules(catalogContext(req), query);
  }

  @Post('alert-rules')
  @RequirePermissions(IOT_ALERT_RULE_PERMISSIONS.create)
  createAlertRule(@Req() req: AuthenticatedRequest, @Body() dto: CreateIotAlertRuleDto) {
    return this.iot.createAlertRule(catalogContext(req), dto);
  }

  @Patch('alert-rules/:id')
  @RequirePermissions(IOT_ALERT_RULE_PERMISSIONS.edit)
  updateAlertRule(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateIotAlertRuleDto) {
    return this.iot.updateAlertRule(catalogContext(req), id, dto);
  }

  @Delete('alert-rules/:id')
  @RequirePermissions(IOT_ALERT_RULE_PERMISSIONS.delete)
  deleteAlertRule(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.iot.deleteAlertRule(catalogContext(req), id);
  }
}
