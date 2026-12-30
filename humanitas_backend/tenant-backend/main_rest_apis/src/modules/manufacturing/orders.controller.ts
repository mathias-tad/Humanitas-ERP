import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { MO_PERMISSIONS as P } from './manufacturing.permissions';
import { OrdersService } from './orders.service';
import {
  CreateManufacturingOrderDto,
  ListManufacturingOrdersQueryDto,
  MarkDoneDto,
  MergeManufacturingOrdersDto,
  ProduceDto,
  SplitManufacturingOrderDto,
  UpdateManufacturingOrderDto,
} from './manufacturing.dto';

@Controller('manufacturing/orders')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @RequirePermissions(P.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListManufacturingOrdersQueryDto) {
    return this.orders.list(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(P.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(P.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateManufacturingOrderDto) {
    return this.orders.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(P.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateManufacturingOrderDto) {
    return this.orders.update(catalogContext(req), id, dto);
  }

  @Post(':id/confirm')
  @RequirePermissions(P.confirm)
  confirm(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.confirm(catalogContext(req), id);
  }

  @Post(':id/start')
  @RequirePermissions(P.start)
  start(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.start(catalogContext(req), id);
  }

  @Post(':id/produce')
  @RequirePermissions(P.produce)
  produce(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProduceDto) {
    return this.orders.produce(catalogContext(req), id, dto);
  }

  @Post(':id/done')
  @RequirePermissions(P.produce)
  markDone(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MarkDoneDto) {
    return this.orders.markDone(catalogContext(req), id, dto);
  }

  @Post(':id/split')
  @RequirePermissions(P.split)
  split(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SplitManufacturingOrderDto) {
    return this.orders.split(catalogContext(req), id, dto);
  }

  @Post('merge')
  @RequirePermissions(P.merge)
  merge(@Request() req: AuthenticatedRequest, @Body() dto: MergeManufacturingOrdersDto) {
    return this.orders.merge(catalogContext(req), dto);
  }

  @Post(':id/cancel')
  @RequirePermissions(P.cancel)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.cancel(catalogContext(req), id);
  }

  @Delete(':id')
  @RequirePermissions(P.delete)
  delete(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.delete(catalogContext(req), id);
  }
}
