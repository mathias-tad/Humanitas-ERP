import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import {
  SUBSCRIPTION_PERMISSIONS as K, SALES_SETTINGS_PERMISSIONS as S,
} from './sales.permissions';
import { INVOICE_PERMISSIONS as I } from '../invoicing/invoicing.permissions';
import { SubscriptionsService } from './subscriptions.service';
import {
  CloseSubscriptionDto, CreateSubscriptionDto, CreateSubscriptionPlanDto,
  ListSubscriptionsQueryDto, MrrQueryDto, UpdateSubscriptionDto, UpdateSubscriptionPlanDto, UpsellDownsellDto,
} from './subscriptions.dto';

@Controller('sales/subscriptions')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SubscriptionsController {
  constructor(private readonly subs: SubscriptionsService) {}

  @Get()
  @RequirePermissions(K.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListSubscriptionsQueryDto) {
    return this.subs.list(catalogContext(req), q);
  }

  @Get('export.csv')
  @RequirePermissions(K.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="subscriptions.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query() q: ListSubscriptionsQueryDto) {
    return this.subs.exportCsv(catalogContext(req), q);
  }

  @Get('mrr')
  @RequirePermissions(K.view)
  mrr(@Request() req: AuthenticatedRequest, @Query() q: MrrQueryDto) {
    return this.subs.mrrDashboard(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(K.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.subs.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(K.edit)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateSubscriptionDto) {
    return this.subs.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(K.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSubscriptionDto) {
    return this.subs.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(K.edit)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.subs.remove(catalogContext(req), id);
  }

  @Post(':id/activate')
  @RequirePermissions(K.edit)
  activate(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.subs.activate(catalogContext(req), id);
  }

  @Post(':id/pause')
  @RequirePermissions(K.edit)
  pause(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.subs.pause(catalogContext(req), id);
  }

  @Post(':id/close')
  @RequirePermissions(K.close)
  close(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CloseSubscriptionDto) {
    return this.subs.close(catalogContext(req), id, dto);
  }

  @Post(':id/invoice')
  @RequirePermissions(K.invoice)
  generateInvoice(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.subs.generateInvoice(catalogContext(req), id);
  }

  @Post(':id/upsell')
  @RequirePermissions(K.edit)
  upsell(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpsellDownsellDto) {
    return this.subs.upsellDownsell(catalogContext(req), id, dto);
  }

  @Post(':id/renew')
  @RequirePermissions(K.edit)
  renew(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.subs.renew(catalogContext(req), id);
  }
}

@Controller('sales/subscription-plans')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SubscriptionPlansController {
  constructor(private readonly subs: SubscriptionsService) {}

  @Get()
  @RequirePermissions(S.view)
  list(@Request() req: AuthenticatedRequest) {
    return this.subs.listPlans(catalogContext(req));
  }

  @Post()
  @RequirePermissions(S.edit)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateSubscriptionPlanDto) {
    return this.subs.createPlan(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(S.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSubscriptionPlanDto) {
    return this.subs.updatePlan(catalogContext(req), id, dto);
  }
}
