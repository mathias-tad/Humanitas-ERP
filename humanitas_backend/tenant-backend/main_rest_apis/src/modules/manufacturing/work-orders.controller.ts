import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { WORK_ORDER_PERMISSIONS as P } from './manufacturing.permissions';
import { WorkOrdersService } from './work-orders.service';
import { ListWorkOrdersQueryDto, UpdateWorkOrderDto } from './manufacturing.dto';

@Controller('manufacturing/work-orders')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class WorkOrdersController {
  constructor(private readonly workOrders: WorkOrdersService) {}

  @Get()
  @RequirePermissions(P.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListWorkOrdersQueryDto) {
    return this.workOrders.list(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(P.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.workOrders.get(catalogContext(req), id);
  }

  @Patch(':id')
  @RequirePermissions(P.start)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWorkOrderDto) {
    return this.workOrders.update(catalogContext(req), id, dto);
  }

  @Post(':id/start')
  @RequirePermissions(P.start)
  start(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.workOrders.start(catalogContext(req), id);
  }

  @Post(':id/pause')
  @RequirePermissions(P.pause)
  pause(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.workOrders.pause(catalogContext(req), id);
  }

  @Post(':id/finish')
  @RequirePermissions(P.finish)
  finish(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.workOrders.finish(catalogContext(req), id);
  }
}
