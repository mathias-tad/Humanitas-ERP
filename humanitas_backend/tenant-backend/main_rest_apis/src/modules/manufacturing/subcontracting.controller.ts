import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { SUBCONTRACTING_PERMISSIONS as SUB } from './manufacturing.permissions';
import { SubcontractingService } from './subcontracting.service';
import {
  CreateSubcontractingOrderDto,
  ListSubcontractingOrdersQueryDto,
  ReceiveSubcontractingDto,
} from './manufacturing.dto';

@Controller('manufacturing/subcontracting')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SubcontractingController {
  constructor(private readonly subcontracting: SubcontractingService) {}

  @Get()
  @RequirePermissions(SUB.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListSubcontractingOrdersQueryDto) {
    return this.subcontracting.list(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(SUB.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.subcontracting.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(SUB.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateSubcontractingOrderDto) {
    return this.subcontracting.create(catalogContext(req), dto);
  }

  @Post(':id/send')
  @RequirePermissions(SUB.send)
  send(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.subcontracting.send(catalogContext(req), id);
  }

  @Patch(':id/receive')
  @RequirePermissions(SUB.receive)
  receive(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReceiveSubcontractingDto) {
    return this.subcontracting.receive(catalogContext(req), id, dto);
  }

  @Post(':id/cancel')
  @RequirePermissions(SUB.cancel)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.subcontracting.cancel(catalogContext(req), id);
  }
}
