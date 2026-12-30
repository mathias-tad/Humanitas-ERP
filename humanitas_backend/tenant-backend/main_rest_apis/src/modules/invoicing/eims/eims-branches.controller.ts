import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Put, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../../common/types/authenticated-request';
import { catalogContext } from '../../../common/records/record-context';
import { EIMS_PERMISSIONS as E } from '../invoicing.permissions';
import { EimsBranchesService } from './eims-branches.service';
import { EimsBranchSettingsDto } from './eims.dto';

/** E-invoicing settings per branch (E-invoicing settings -> Branches). */
@Controller('invoicing/e-invoicing/branches')
@RequireModule('einvoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class EimsBranchesController {
  constructor(private readonly branches: EimsBranchesService) {}

  @Get()
  @RequirePermissions(E.view)
  list(@Request() req: AuthenticatedRequest) {
    return this.branches.list(catalogContext(req));
  }

  @Put(':branchId')
  @RequirePermissions(E.manage)
  save(@Request() req: AuthenticatedRequest, @Param('branchId', ParseUUIDPipe) branchId: string, @Body() dto: EimsBranchSettingsDto) {
    return this.branches.save(catalogContext(req), branchId, dto);
  }

  @Delete(':branchId')
  @RequirePermissions(E.manage)
  clear(@Request() req: AuthenticatedRequest, @Param('branchId', ParseUUIDPipe) branchId: string) {
    return this.branches.clear(catalogContext(req), branchId);
  }
}
