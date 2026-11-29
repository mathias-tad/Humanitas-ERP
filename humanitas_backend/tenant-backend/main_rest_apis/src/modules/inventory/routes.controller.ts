import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { PUTAWAY_PERMISSIONS as P, TRANSFER_PERMISSIONS as T, WAREHOUSE_PERMISSIONS as W } from './inventory.permissions';
import { InventoryRoutesService } from './routes.service';
import {
  CreatePutawayRuleDto, ListOperationsQueryDto, ListPutawayRulesQueryDto, PutawayPreviewQueryDto, SetRoutesDto, UpdatePutawayRuleDto,
} from './routes.dto';

/** How a warehouse receives and delivers (1, 2 or 3 steps each). One permission per endpoint (rule 27). */
@Controller('inventory/routes')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryRoutesController {
  constructor(private readonly routes: InventoryRoutesService) {}

  @Get(':warehouseId')
  @RequirePermissions(W.view)
  get(@Request() req: AuthenticatedRequest, @Param('warehouseId', ParseUUIDPipe) id: string) {
    return this.routes.getRoutes(catalogContext(req), id);
  }

  @Patch(':warehouseId')
  @RequirePermissions(W.edit)
  set(@Request() req: AuthenticatedRequest, @Param('warehouseId', ParseUUIDPipe) id: string, @Body() dto: SetRoutesDto) {
    return this.routes.setRoutes(catalogContext(req), id, dto);
  }
}

/** Putaway rules (Odoo Inventory -> Configuration -> Putaway Rules, with capacity). */
@Controller('inventory/putaway-rules')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryPutawayController {
  constructor(private readonly routes: InventoryRoutesService) {}

  @Get()
  @RequirePermissions(P.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListPutawayRulesQueryDto) {
    return this.routes.listRules(catalogContext(req), q);
  }

  /** ?product_id=&location_id=&quantity= : where it would go. */
  @Get('preview')
  @RequirePermissions(P.view)
  preview(@Request() req: AuthenticatedRequest, @Query() q: PutawayPreviewQueryDto) {
    return this.routes.preview(catalogContext(req), q);
  }

  @Post()
  @RequirePermissions(P.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreatePutawayRuleDto) {
    return this.routes.createRule(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(P.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePutawayRuleDto) {
    return this.routes.updateRule(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(P.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.routes.removeRule(catalogContext(req), id);
  }
}

/** The operations to do now, by step (Pick, Pack, Store...), for the floor and the mobile To do list. */
@Controller('inventory/operations')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryOperationsController {
  constructor(private readonly routes: InventoryRoutesService) {}

  /** ?step=&transfer_type=&warehouse_id=&show=ready|waiting|all */
  @Get()
  @RequirePermissions(T.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListOperationsQueryDto) {
    return this.routes.operations(catalogContext(req), q);
  }
}
