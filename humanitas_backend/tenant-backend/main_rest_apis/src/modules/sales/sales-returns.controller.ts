import { Body, Controller, Get, Header, Param, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { RETURN_PERMISSIONS as P } from './sales.permissions';
import {
  SalesReturnsService,
  type CreateReturnInput,
  type InspectReturnInput,
  type ListReturnsQuery,
  type ResolveReturnInput,
} from './sales-returns.service';

@Controller('sales/returns')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SalesReturnsController {
  constructor(private readonly returns: SalesReturnsService) {}

  @Get()
  @RequirePermissions(P.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListReturnsQuery) {
    return this.returns.list(catalogContext(req), q);
  }

  @Get('export.csv')
  @RequirePermissions(P.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="sales-returns.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query() q: ListReturnsQuery) {
    return this.returns.exportCsv(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(P.view)
  get(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.returns.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(P.create)
  create(@Request() req: AuthenticatedRequest, @Body() body: CreateReturnInput) {
    return this.returns.create(catalogContext(req), body);
  }

  @Post(':id/approve')
  @RequirePermissions(P.approve)
  approve(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.returns.approve(catalogContext(req), id);
  }

  @Post(':id/receive')
  @RequirePermissions(P.inspect)
  receive(@Request() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: { received?: Record<string, number> }) {
    return this.returns.receive(catalogContext(req), id, body?.received);
  }

  @Post(':id/inspect')
  @RequirePermissions(P.inspect)
  inspect(@Request() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: InspectReturnInput) {
    return this.returns.inspect(catalogContext(req), id, body);
  }

  @Post(':id/resolve')
  @RequirePermissions(P.refund)
  resolve(@Request() req: AuthenticatedRequest, @Param('id') id: string, @Body() body: ResolveReturnInput) {
    return this.returns.resolve(catalogContext(req), id, body);
  }

  @Post(':id/cancel')
  @RequirePermissions(P.create)
  cancel(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.returns.cancel(catalogContext(req), id);
  }
}
