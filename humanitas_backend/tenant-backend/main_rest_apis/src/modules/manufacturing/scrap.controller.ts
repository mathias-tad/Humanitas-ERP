import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { SCRAP_ORDER_PERMISSIONS as SP, UNBUILD_ORDER_PERMISSIONS as UP } from './manufacturing.permissions';
import { ScrapService } from './scrap.service';
import {
  CreateScrapOrderDto,
  CreateUnbuildOrderDto,
  ListScrapOrdersQueryDto,
  ListUnbuildOrdersQueryDto,
} from './manufacturing.dto';

@Controller('manufacturing/scrap')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class MrpScrapController {
  constructor(private readonly scrap: ScrapService) {}

  @Get()
  @RequirePermissions(SP.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListScrapOrdersQueryDto) {
    return this.scrap.listScrap(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(SP.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.scrap.getScrap(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(SP.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateScrapOrderDto) {
    return this.scrap.createScrap(catalogContext(req), dto);
  }

  @Post(':id/confirm')
  @RequirePermissions(SP.confirm)
  confirm(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.scrap.confirmScrap(catalogContext(req), id);
  }
}

@Controller('manufacturing/unbuild')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class MrpUnbuildController {
  constructor(private readonly scrap: ScrapService) {}

  @Get()
  @RequirePermissions(UP.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListUnbuildOrdersQueryDto) {
    return this.scrap.listUnbuild(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(UP.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.scrap.getUnbuild(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(UP.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateUnbuildOrderDto) {
    return this.scrap.createUnbuild(catalogContext(req), dto);
  }

  @Post(':id/confirm')
  @RequirePermissions(UP.confirm)
  confirm(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.scrap.confirmUnbuild(catalogContext(req), id);
  }
}
