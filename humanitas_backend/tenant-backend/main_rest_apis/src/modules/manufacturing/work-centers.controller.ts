import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { WORK_CENTER_PERMISSIONS as P } from './manufacturing.permissions';
import { WorkCentersService } from './work-centers.service';
import { CreateWorkCenterDto, ListWorkCentersQueryDto, UpdateWorkCenterDto } from './manufacturing.dto';

@Controller('manufacturing/work-centers')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class WorkCentersController {
  constructor(private readonly workCenters: WorkCentersService) {}

  @Get()
  @RequirePermissions(P.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListWorkCentersQueryDto) {
    return this.workCenters.list(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(P.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.workCenters.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(P.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateWorkCenterDto) {
    return this.workCenters.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(P.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWorkCenterDto) {
    return this.workCenters.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(P.delete)
  archive(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.workCenters.archive(catalogContext(req), id);
  }
}
