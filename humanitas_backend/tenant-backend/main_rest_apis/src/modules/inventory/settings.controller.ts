import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { INVENTORY_SETTINGS_PERMISSIONS as P, STOCK_PERMISSIONS } from './inventory.permissions';
import { InventorySettingsService } from './settings.service';
import { InventoryOverviewService } from './overview.service';
import { RenameStagingLocationDto, UpdateInventorySettingsDto, UpdateNumberingDto } from './settings.dto';

const canSeeMoney = (req: AuthenticatedRequest) => {
  const u = req.user;
  if (!u) return false;
  if (u.role === 'owner' || u.role === 'admin') return true;
  const perms = u.permissions ?? [];
  return perms.includes('*') || perms.includes(STOCK_PERMISSIONS.viewValuation);
};

/** Settings and numbering of the company picked in the switcher. One permission per endpoint (rule 27). */
@Controller('inventory/settings')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventorySettingsController {
  constructor(private readonly settings: InventorySettingsService) {}

  @Get()
  @RequirePermissions(P.view)
  get(@Request() req: AuthenticatedRequest) {
    return this.settings.get(catalogContext(req));
  }

  @Patch()
  @RequirePermissions(P.edit)
  update(@Request() req: AuthenticatedRequest, @Body() dto: UpdateInventorySettingsDto) {
    return this.settings.update(catalogContext(req), dto);
  }

  /** Each numbered document: prefix, next number and how the next one will look. */
  @Get('numbering')
  @RequirePermissions(P.view)
  numbering(@Request() req: AuthenticatedRequest) {
    return this.settings.numbering(catalogContext(req));
  }

  @Patch('numbering/:kind')
  @RequirePermissions(P.edit)
  updateNumbering(@Request() req: AuthenticatedRequest, @Param('kind') kind: string, @Body() dto: UpdateNumberingDto) {
    return this.settings.updateNumbering(catalogContext(req), kind, dto);
  }

  @Get('staging-locations')
  @RequirePermissions(P.view)
  stagingLocations(@Request() req: AuthenticatedRequest) {
    return this.settings.stagingLocations(catalogContext(req));
  }

  @Patch('staging-locations/:warehouseId')
  @RequirePermissions(P.edit)
  renameStagingLocation(
    @Request() req: AuthenticatedRequest,
    @Param('warehouseId', ParseUUIDPipe) warehouseId: string,
    @Body() dto: RenameStagingLocationDto,
  ) {
    return this.settings.renameStagingLocation(catalogContext(req), warehouseId, dto.name);
  }
}

/** The Inventory overview: operations to process and the warehouse at a glance. */
@Controller('inventory/overview')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryOverviewController {
  constructor(private readonly overview: InventoryOverviewService) {}

  @Get()
  @RequirePermissions(STOCK_PERMISSIONS.view)
  async get(@Request() req: AuthenticatedRequest, @Query('warehouse_id', new ParseUUIDPipe({ optional: true })) warehouseId?: string) {
    const result = await this.overview.get(catalogContext(req), warehouseId);
    if (canSeeMoney(req)) return result;
    // Quantities stay; stock and scrap values need view_stock_valuation.
    const stock: Partial<typeof result.stock> = { ...result.stock };
    const scrap: Partial<typeof result.scrap> = { ...result.scrap };
    delete stock.value;
    delete scrap.value;
    return { ...result, stock, scrap };
  }
}
