import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { PACKAGE_PERMISSIONS as K, TRANSFER_PERMISSIONS as T } from './inventory.permissions';
import { InventoryPackagesService } from './packages.service';
import { AddPackageDto, CreatePackageDto, ListPackagesQueryDto, MovePackageDto, PackDto, PutInPackDto, UpdatePackageDto } from './packages.dto';

/** Packages and pallets. One permission per endpoint (rule 27): view, create, and edit (pack, unpack, move). */
@Controller('inventory/packages')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryPackagesController {
  constructor(private readonly packages: InventoryPackagesService) {}

  @Get()
  @RequirePermissions(K.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListPackagesQueryDto) {
    return this.packages.list(catalogContext(req), q);
  }

  /** ?code=PACK00012 (a scanned label) */
  @Get('lookup')
  @RequirePermissions(K.view)
  lookup(@Request() req: AuthenticatedRequest, @Query('code') code: string) {
    return this.packages.lookup(catalogContext(req), String(code ?? ''));
  }

  @Get(':id')
  @RequirePermissions(K.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.packages.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(K.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreatePackageDto) {
    return this.packages.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(K.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePackageDto) {
    return this.packages.update(catalogContext(req), id, dto);
  }

  @Post(':id/pack')
  @RequirePermissions(K.edit)
  pack(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PackDto) {
    return this.packages.pack(catalogContext(req), id, dto);
  }

  @Post(':id/unpack')
  @RequirePermissions(K.edit)
  unpack(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.packages.unpack(catalogContext(req), id);
  }

  @Post(':id/move')
  @RequirePermissions(K.edit)
  move(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MovePackageDto) {
    return this.packages.move(catalogContext(req), id, dto);
  }
}

/** Packages on a transfer: Put in pack, and Add package. Changing a transfer's lines needs edit_transfers. */
@Controller('inventory/transfers/:id')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryTransferPackagesController {
  constructor(private readonly packages: InventoryPackagesService) {}

  @Post('put-in-pack')
  @RequirePermissions(T.edit)
  putInPack(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PutInPackDto) {
    return this.packages.putInPack(catalogContext(req), id, dto);
  }

  @Post('packages')
  @RequirePermissions(T.edit)
  addPackage(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddPackageDto) {
    return this.packages.addPackage(catalogContext(req), id, dto);
  }
}
