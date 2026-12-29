import { Body, Controller, Get, Param, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../../common/types/authenticated-request';
import { catalogContext } from '../../../common/records/record-context';
import { EIMS_PERMISSIONS as E } from '../invoicing.permissions';
import { EimsCodesService } from './eims-codes.service';
import { CreateEimsCodeDto, UpdateEimsCodeDto } from './eims.dto';

/** MoR master-data codes (E-invoicing settings -> MoR codes): read by everyone who sees the settings, changed by admins. */
@Controller('invoicing/e-invoicing/codes')
@RequireModule('einvoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class EimsCodesController {
  constructor(private readonly codes: EimsCodesService) {}

  @Get()
  @RequirePermissions(E.view)
  lists(@Request() req: AuthenticatedRequest) {
    return this.codes.lists(catalogContext(req));
  }

  @Post()
  @RequirePermissions(E.manage)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateEimsCodeDto) {
    return this.codes.create(catalogContext(req), dto);
  }

  @Patch(':list/:code')
  @RequirePermissions(E.manage)
  update(@Request() req: AuthenticatedRequest, @Param('list') list: string, @Param('code') code: string, @Body() dto: UpdateEimsCodeDto) {
    return this.codes.update(catalogContext(req), list, code, dto);
  }
}
