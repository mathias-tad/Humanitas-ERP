import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { CARRIER_PERMISSIONS as C } from './sales.permissions';
import { SalesCarriersService } from './sales-carriers.service';
import { AssignCarrierDto, CreateCarrierDto, ListCarriersDto, UpdateCarrierDto } from './sales-carriers.dto';

/** Shipping carriers and delivery tracking (featureslist §4). */
@Controller('sales/carriers')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SalesCarriersController {
  constructor(private readonly carriers: SalesCarriersService) {}

  @Get()
  @RequirePermissions(C.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListCarriersDto) {
    return this.carriers.list(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(C.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.carriers.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(C.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateCarrierDto) {
    return this.carriers.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(C.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCarrierDto) {
    return this.carriers.update(catalogContext(req), id, dto);
  }

  @Post(':id/archive')
  @RequirePermissions(C.edit)
  archive(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.carriers.archive(catalogContext(req), id);
  }
}

/** Assign a carrier to a delivery transfer. */
@Controller('sales/deliveries')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SalesDeliveryCarrierController {
  constructor(private readonly carriers: SalesCarriersService) {}

  @Post(':transferId/carrier')
  @RequirePermissions(C.assign)
  assignCarrier(@Request() req: AuthenticatedRequest, @Param('transferId', ParseUUIDPipe) transferId: string, @Body() dto: AssignCarrierDto) {
    return this.carriers.assignToDelivery(catalogContext(req), transferId, dto.carrier_id, dto.tracking_number);
  }
}
