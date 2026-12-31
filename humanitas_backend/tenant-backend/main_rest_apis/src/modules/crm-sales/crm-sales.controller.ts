import { Controller, Get, Param, ParseUUIDPipe, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { CrmSalesService } from './crm-sales.service';

/**
 * CRM <-> Sales bridge endpoints (featureslist §28): one-click quotation from an opportunity,
 * quotation tracking, customer purchase history, and linked-record lookups for both sides.
 */
@Controller('crm-sales')
@RequireModule('crm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CrmSalesController {
  constructor(private readonly bridge: CrmSalesService) {}

  /** Needs Sales (the quotation is a Sales record); the service also checks both permissions. */
  @Post('opportunities/:id/quote')
  @RequireModule('sales')
  @RequirePermissions('edit_crm_opportunities', 'create_sales_orders')
  createQuotation(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bridge.createQuotation(catalogContext(req), id);
  }

  @Get('opportunities/:id/order')
  @RequirePermissions('view_crm_opportunities', 'view_sales_orders')
  linkedOrder(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bridge.linkedOrder(catalogContext(req), id);
  }

  @Get('opportunities/:id/quotations')
  @RequirePermissions('view_crm_opportunities', 'view_sales_orders')
  opportunityQuotations(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bridge.opportunityQuotations(catalogContext(req), id);
  }

  @Post('opportunities/:id/sync-value')
  @RequirePermissions('edit_crm_opportunities', 'view_sales_orders')
  syncDealValue(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bridge.syncDealValue(catalogContext(req), id);
  }

  @Get('customers/:id/purchase-history')
  @RequirePermissions('view_crm_opportunities', 'view_sales_orders')
  customerPurchaseHistory(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.bridge.customerPurchaseHistory(catalogContext(req), id, {
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
  }

  @Get('orders/:id/opportunity')
  @RequireModule('sales')
  @RequirePermissions('view_sales_orders', 'view_crm_opportunities')
  linkedOpportunity(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bridge.linkedOpportunity(catalogContext(req), id);
  }
}
