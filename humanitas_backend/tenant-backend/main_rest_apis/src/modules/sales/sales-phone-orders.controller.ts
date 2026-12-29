import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { PHONE_ORDER_PERMISSIONS as P } from './sales.permissions';
import { SalesPhoneOrdersService } from './sales-phone-orders.service';
import { CreatePhoneOrderDto, LinkPhoneOrderDto, ListPhoneOrdersDto, UpdatePhoneOrderDto } from './sales-phone-orders.dto';

@Controller('sales/phone-orders')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SalesPhoneOrdersController {
  constructor(private readonly phoneOrders: SalesPhoneOrdersService) {}

  @Get()
  @RequirePermissions(P.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListPhoneOrdersDto) {
    return this.phoneOrders.list(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(P.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.phoneOrders.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(P.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreatePhoneOrderDto) {
    return this.phoneOrders.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(P.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePhoneOrderDto) {
    return this.phoneOrders.update(catalogContext(req), id, dto);
  }

  @Post(':id/link-order')
  @RequirePermissions(P.edit)
  linkToOrder(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LinkPhoneOrderDto) {
    return this.phoneOrders.linkToOrder(catalogContext(req), id, dto.order_id);
  }

  @Post(':id/ai-draft')
  @RequirePermissions(P.create)
  requestAiDraft(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.phoneOrders.requestAiDraft(catalogContext(req), id);
  }
}
