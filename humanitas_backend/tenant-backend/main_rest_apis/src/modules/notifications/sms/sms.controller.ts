import { Body, Controller, Get, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../../common/types/authenticated-request';
import { SmsService } from './sms.service';
import { SaveSmsSettingsDto, SmsLogQueryDto, TestSmsDto } from './sms.dto';

/** Settings -> SMS: the gateway for the whole system. The token is write-only. */
@Controller('settings/sms')
@RequireModule('settings')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SmsController {
  constructor(private readonly sms: SmsService) {}

  @Get()
  @RequirePermissions('view_general_settings')
  get(@Request() req: AuthenticatedRequest) {
    return this.sms.settings(req.user.tenantId);
  }

  @Put()
  @RequirePermissions('edit_general_settings')
  save(@Request() req: AuthenticatedRequest, @Body() dto: SaveSmsSettingsDto) {
    return this.sms.save(req.user.tenantId, req.user.sub ?? null, dto);
  }

  @Post('test')
  @RequirePermissions('edit_general_settings')
  test(@Request() req: AuthenticatedRequest, @Body() dto: TestSmsDto) {
    return this.sms.test(req.user.tenantId, req.user.sub ?? null, dto.to);
  }

  @Get('log')
  @RequirePermissions('view_general_settings')
  log(@Request() req: AuthenticatedRequest, @Query() q: SmsLogQueryDto) {
    return this.sms.log(req.user.tenantId, q);
  }
}
