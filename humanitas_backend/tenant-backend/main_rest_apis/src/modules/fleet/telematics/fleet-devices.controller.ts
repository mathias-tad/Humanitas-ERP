import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Req,
  UseGuards,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../../auth/guards/module-subscription.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import { FleetDevicesService, validateDeviceId } from './fleet-devices.service';
import { gatewayInfo } from './tracker-models';
import type { AuthenticatedRequest } from '../../../common/types/authenticated-request';

@Controller('fleet/devices')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('fleet')
export class FleetDevicesController {
  private readonly logger = new Logger(FleetDevicesController.name);

  constructor(private readonly devicesService: FleetDevicesService) {}

  @Get()
  @RequirePermissions('view_gps_devices')
  async listDevices(
    @Req() req: AuthenticatedRequest,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('stage') stage?: string,
  ) {
    const wanted = stage || status;
    const tab = (['all', 'pending', 'authorized', 'unbound', 'revoked'].includes(String(wanted)) ? wanted : undefined) as
      'all' | 'pending' | 'authorized' | 'unbound' | 'revoked' | undefined;
    return this.devicesService.listDevices(
      req.user.tenantId,
      req,
      { page: page || 1, limit: limit || 40, tab, search },
    );
  }

  /** Devices nobody claimed yet, masked, live on the fleet:unclaimed websocket room. */
  /** Address and port per tracker brand, for configuring trackers (the same list everywhere). */
  @Get('gateway-info')
  @RequirePermissions('view_gps_devices')
  gatewayInfo() {
    return gatewayInfo();
  }

  @Get('unclaimed')
  @RequirePermissions('view_gps_devices')
  async listUnclaimed() {
    return this.devicesService.listUnclaimed();
  }

  @Get('pending')
  @RequirePermissions('view_gps_devices')
  async listPendingDevices(
    @Req() req: AuthenticatedRequest,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.devicesService.listDevices(
      req.user.tenantId,
      req,
      { page: page || 1, limit: limit || 40, tab: 'pending' },
    );
  }

  @Get('unbound')
  @RequirePermissions('view_gps_devices')
  async listUnboundDevices(
    @Req() req: AuthenticatedRequest,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.devicesService.listDevices(
      req.user.tenantId,
      req,
      { page: page || 1, limit: limit || 40, tab: 'unbound' },
    );
  }

  @Get(':deviceId')
  @RequirePermissions('view_gps_devices')
  async getDevice(
    @Req() req: AuthenticatedRequest,
    @Param('deviceId') deviceId: string,
  ) {
    return this.devicesService.getDeviceById(req.user.tenantId, deviceId);
  }

  @Post(':deviceId/authorize')
  @RequirePermissions('authorize_gps_devices')
  async authorizeDevice(
    @Req() req: AuthenticatedRequest,
    @Param('deviceId') deviceId: string,
  ) {
    return this.devicesService.authorize(req.user.tenantId, deviceId, req.user.sub);
  }

  @Post(':deviceId/revoke')
  @RequirePermissions('authorize_gps_devices')
  async revokeDevice(
    @Req() req: AuthenticatedRequest,
    @Param('deviceId') deviceId: string,
  ) {
    return this.devicesService.revoke(req.user.tenantId, deviceId);
  }

  @Post(':deviceId/bind')
  @RequirePermissions('edit_gps_devices')
  async bindToVehicle(
    @Req() req: AuthenticatedRequest,
    @Param('deviceId') deviceId: string,
    @Body() body: { vehicleId?: string; vehicle_id?: string },
  ) {
    const vehicleId = body?.vehicleId ?? body?.vehicle_id ?? '';
    if (!vehicleId) {
      throw new BadRequestException('vehicleId is required');
    }
    return this.devicesService.bindToVehicle(req.user.tenantId, deviceId, vehicleId, req.user.sub);
  }

  @Post(':deviceId/unbind')
  @RequirePermissions('edit_gps_devices')
  async unbindDevice(
    @Req() req: AuthenticatedRequest,
    @Param('deviceId') deviceId: string,
  ) {
    return this.devicesService.unbind(req.user.tenantId, deviceId);
  }

  @Post('claim')
  @RequirePermissions('create_gps_devices')
  async claimDevice(
    @Req() req: AuthenticatedRequest,
    @Body('imei') imei: string,
  ) {
    if (!imei) {
      throw new BadRequestException('imei is required');
    }
    const cleanImei = validateDeviceId(imei);
    if (!cleanImei) {
      throw new BadRequestException('Enter the full 15-digit IMEI (or the device id the phone app shows)');
    }
    const headers = (req as unknown as { headers: Record<string, string | string[] | undefined> }).headers ?? {};
    const companyId = typeof headers['x-company-id'] === 'string' ? headers['x-company-id'] : null;
    const branchId = typeof headers['x-branch-id'] === 'string' ? headers['x-branch-id'] : null;
    return this.devicesService.claimDevice(
      req.user.tenantId,
      cleanImei,
      companyId,
      branchId,
    );
  }

  @Delete(':deviceId')
  @RequirePermissions('delete_gps_devices')
  async removeDevice(@Req() req: AuthenticatedRequest, @Param('deviceId') deviceId: string) {
    return this.devicesService.removeDevice(req.user.tenantId, deviceId);
  }

  @Patch(':deviceId')
  @RequirePermissions('edit_gps_devices')
  async updateDevice(
    @Req() req: AuthenticatedRequest,
    @Param('deviceId') deviceId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.devicesService.updateDevice(req.user.tenantId, deviceId, body);
  }
}
