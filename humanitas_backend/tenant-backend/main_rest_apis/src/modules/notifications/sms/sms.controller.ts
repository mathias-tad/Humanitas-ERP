import { Body, Controller, Delete, Get, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../../common/types/authenticated-request';
import { catalogContext } from '../../../common/records/record-context';
import { SmsService, type SmsScope } from './sms.service';
import { SaveSmsSettingsDto, SmsLogQueryDto, SmsScopeQueryDto, TestSmsDto } from './sms.dto';

const scopeOf = (q: SmsScopeQueryDto): SmsScope => ({ companyId: q.company_id ?? null, branchId: q.branch_id ?? null });

/**
 * Settings -> SMS: the default gateway, and a company's or branch's own (?company_id= / ?branch_id=).
 * The token is write-only.
 */
@Controller('settings/sms')
@RequireModule('settings')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SmsController {
  constructor(private readonly sms: SmsService) {}

  @Get()
  @RequirePermissions('view_general_settings')
  get(@Request() req: AuthenticatedRequest, @Query() q: SmsScopeQueryDto) {
    return this.sms.settings(catalogContext(req), scopeOf(q));
  }

  @Get('scopes')
  @RequirePermissions('view_general_settings')
  scopes(@Request() req: AuthenticatedRequest) {
    return this.sms.scopes(catalogContext(req));
  }

  @Put()
  @RequirePermissions('edit_general_settings')
  save(@Request() req: AuthenticatedRequest, @Query() q: SmsScopeQueryDto, @Body() dto: SaveSmsSettingsDto) {
    return this.sms.save(catalogContext(req), dto, scopeOf(q));
  }

  /** The company or branch goes back to the gateway above it. */
  @Delete()
  @RequirePermissions('edit_general_settings')
  clear(@Request() req: AuthenticatedRequest, @Query() q: SmsScopeQueryDto) {
    return this.sms.clear(catalogContext(req), scopeOf(q));
  }

  @Post('test')
  @RequirePermissions('edit_general_settings')
  test(@Request() req: AuthenticatedRequest, @Query() q: SmsScopeQueryDto, @Body() dto: TestSmsDto) {
    return this.sms.test(catalogContext(req), dto.to, scopeOf(q));
  }

  @Get('log')
  @RequirePermissions('view_general_settings')
  log(@Request() req: AuthenticatedRequest, @Query() q: SmsLogQueryDto) {
    return this.sms.log(catalogContext(req), q);
  }
}
