import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../../common/types/authenticated-request';
import { catalogContext } from '../../../common/records/record-context';
import { EIMS_PERMISSIONS as E } from '../invoicing.permissions';
import { EimsSystemsService } from './eims-systems.service';
import { CreateEimsSystemDto, UpdateEimsSystemDto } from './eims.dto';

/** MoR source systems per branch or POS terminal (E-invoicing settings -> Source systems). */
@Controller('invoicing/e-invoicing/systems')
@RequireModule('einvoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class EimsSystemsController {
  constructor(private readonly systems: EimsSystemsService) {}

  @Get()
  @RequirePermissions(E.view)
  list(@Request() req: AuthenticatedRequest) {
    return this.systems.list(catalogContext(req));
  }

  @Post()
  @RequirePermissions(E.manage)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateEimsSystemDto) {
    return this.systems.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(E.manage)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEimsSystemDto) {
    return this.systems.update(catalogContext(req), id, dto);
  }

  @Post(':id/test')
  @RequirePermissions(E.manage)
  test(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.systems.test(catalogContext(req), id);
  }
}
