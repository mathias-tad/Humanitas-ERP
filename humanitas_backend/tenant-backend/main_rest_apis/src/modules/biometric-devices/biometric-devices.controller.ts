import {
    Controller,
    Get,
    Post,
    Patch,
    Delete,
    Body,
    Param,
    Req,
    UseGuards,
    BadRequestException,
    ParseUUIDPipe,
} from '@nestjs/common';
import { BiometricDevicesService } from './biometric-devices.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';

import { DeviceConnectorService } from './device-connector.service';
import { CreateDeviceDto, ShareTemplatesDto, UpdateDeviceDto } from './dto/device.dto';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';

@Controller('biometric-devices')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('attendance')
export class BiometricDevicesController {
    constructor(
        private readonly biometricDevicesService: BiometricDevicesService,
        private readonly deviceConnectorService: DeviceConnectorService
    ) { }

    @Get()
    @RequirePermissions('view_devices', 'manage_devices')
    async getAllDevices(@Req() req: AuthenticatedRequest) {
        const tenantId = req.user.tenantId;
        return this.biometricDevicesService.getAllDevices(tenantId);
    }

    @Get('server-info')
    @RequirePermissions('view_devices', 'manage_devices')
    async getServerInfo(@Req() req: AuthenticatedRequest) {
        const tenantId = req.user.tenantId;
        return this.biometricDevicesService.getServerInfo(tenantId);
    }

    @Get('pending')
    @RequirePermissions('view_devices', 'manage_devices')
    async getPendingDevices(@Req() req: AuthenticatedRequest) {
        const tenantId = req.user.tenantId;
        return this.biometricDevicesService.getPendingDevices(tenantId);
    }

    /** Send an employee's fingerprints, faces and palms to terminals: their branch's by default, or the ones chosen. */
    @Post('users/:userId/templates/share')
    @RequirePermissions('sync_devices', 'manage_devices')
    async shareUserTemplates(@Req() req: AuthenticatedRequest, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: ShareTemplatesDto) {
        return this.biometricDevicesService.shareUserTemplates(req.user.tenantId, userId, dto?.deviceIds ?? null);
    }

    @Get('users/:userId/biometric-status')
    @RequirePermissions('view_devices', 'view_users')
    async getUserBiometricStatus(@Req() req: AuthenticatedRequest, @Param('userId') userId: string) {
        const tenantId = req.user.tenantId;
        return this.biometricDevicesService.getUserBiometricStatus(tenantId, userId);
    }

    @Get('sync-summary')
    @RequirePermissions('view_devices', 'sync_devices', 'manage_devices')
    async getSyncSummaries(@Req() req: AuthenticatedRequest) {
        return this.biometricDevicesService.getSyncSummaries(req.user.tenantId);
    }

    @Get(':id/sync-queue')
    @RequirePermissions('view_devices', 'sync_devices', 'manage_devices')
    async getSyncQueue(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
        return this.biometricDevicesService.getSyncQueue(req.user.tenantId, id);
    }

    /** Ask the device which employees it still has; the ones deleted on it are sent again. */
    @Post(':id/sync-queue/check')
    @RequirePermissions('sync_devices', 'manage_devices')
    async checkDeviceUsers(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
        return this.biometricDevicesService.checkDeviceUsers(req.user.tenantId, id, { force: true });
    }

    @Post(':id/sync-queue/retry')
    @RequirePermissions('sync_devices', 'manage_devices')
    async retryFailedSync(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
        return this.biometricDevicesService.retryFailedSync(req.user.tenantId, id);
    }

    @Get('protocols')
    @RequirePermissions('view_devices', 'manage_devices')
    async getProtocols(@Req() req: AuthenticatedRequest) {
        const tenantId = req.user.tenantId;
        return this.biometricDevicesService.getProtocols(tenantId);
    }

    @Get(':id')
    @RequirePermissions('view_devices', 'manage_devices')
    async getDeviceById(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
        const tenantId = req.user.tenantId;
        const device = await this.biometricDevicesService.getDeviceById(tenantId, id);
        if (!device) {
            throw new BadRequestException('Device not found');
        }
        return device;
    }

    @Patch(':id/authorize')
    @RequirePermissions('authorize_devices')
    async authorizeDevice(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
        const tenantId = req.user.tenantId;
        return this.biometricDevicesService.authorizeDevice(tenantId, id, req.user.sub);
    }

    @Patch(':id/revoke')
    @RequirePermissions('authorize_devices')
    async revokeDevice(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
        const tenantId = req.user.tenantId;
        return this.biometricDevicesService.revokeDevice(tenantId, id);
    }

    @Post()
    @RequirePermissions('manage_devices')
    async createDevice(@Req() req: AuthenticatedRequest, @Body() body: CreateDeviceDto) {
        const tenantId = req.user.tenantId;
        return this.biometricDevicesService.createDevice(tenantId, {
            ...body,
            created_by: req.user.sub,
        });
    }

    @Patch(':id')
    @RequirePermissions('manage_devices')
    async updateDevice(
        @Req() req: AuthenticatedRequest,
        @Param('id') id: string,
        @Body() body: UpdateDeviceDto,
    ) {
        const tenantId = req.user.tenantId;
        return this.biometricDevicesService.updateDevice(tenantId, id, body);
    }

    @Delete(':id')
    @RequirePermissions('manage_devices')
    async deleteDevice(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
        const tenantId = req.user.tenantId;
        return this.biometricDevicesService.deleteDevice(tenantId, id);
    }

    @Post(':id/test-connection')
    @RequirePermissions('manage_devices')
    async testConnection(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
        const tenantId = req.user.tenantId;
        return this.deviceConnectorService.testConnection(tenantId, id);
    }

    @Post(':id/sync')
    @RequirePermissions('manage_devices')
    async syncDevice(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
        const tenantId = req.user.tenantId;
        return this.deviceConnectorService.syncDeviceLogs(tenantId, id);
    }

    @Post(':id/sync-users')
    @RequirePermissions('sync_devices', 'manage_devices')
    async syncUsers(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
        const tenantId = req.user.tenantId;
        return this.biometricDevicesService.syncUsersToDevice(tenantId, id);
    }
}
