import { Body, Controller, Get, Patch, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { MRP_SETTINGS_PERMISSIONS as P } from './manufacturing.permissions';
import { MrpSettingsService } from './settings.service';
import { UpdateMrpSettingsDto } from './manufacturing.dto';

@Controller('manufacturing/settings')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class MrpSettingsController {
  constructor(private readonly settings: MrpSettingsService) {}

  @Get()
  @RequirePermissions(P.view)
  get(@Request() req: AuthenticatedRequest) {
    return this.settings.get(catalogContext(req));
  }

  @Patch()
  @RequirePermissions(P.edit)
  update(@Request() req: AuthenticatedRequest, @Body() dto: UpdateMrpSettingsDto) {
    return this.settings.update(catalogContext(req), dto);
  }
}
