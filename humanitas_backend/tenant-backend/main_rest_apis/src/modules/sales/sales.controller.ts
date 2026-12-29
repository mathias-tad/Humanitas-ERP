import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ORDER_PERMISSIONS as K, SALES_SETTINGS_PERMISSIONS as S } from './sales.permissions';
import { SalesOrdersService } from './sales.service';
import { SalesInvoicingService } from './sales-invoicing.service';
import { INVOICE_PERMISSIONS as I } from '../invoicing/invoicing.permissions';
import {
  CancelOrderDto, ConfirmOrderDto, CreateDownPaymentDto, CreateOrderDto, CreateOrderInvoiceDto, ListOrdersQueryDto, PreviewOrderDto, UpdateOrderDto, UpdateSalesSettingsDto,
} from './sales.dto';

/** Quotations and sales orders. One permission per endpoint (rule 27). */
@Controller('sales/orders')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SalesOrdersController {
  constructor(private readonly orders: SalesOrdersService, private readonly invoicing: SalesInvoicingService) {}

  @Get()
  @RequirePermissions(K.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListOrdersQueryDto) {
    return this.orders.list(catalogContext(req), q);
  }

  @Get('export.csv')
  @RequirePermissions(K.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="sales-orders.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query() q: ListOrdersQueryDto) {
    return this.orders.exportCsv(catalogContext(req), q);
  }

  /** Prices and taxes for lines being typed, without saving. */
  @Post('preview')
  @RequirePermissions(K.view)
  preview(@Request() req: AuthenticatedRequest, @Body() dto: PreviewOrderDto) {
    return this.orders.preview(catalogContext(req), dto);
  }

  @Get(':id')
  @RequirePermissions(K.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(catalogContext(req), id);
  }

  @Get(':id/print')
  @RequirePermissions(K.view)
  print(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.printData(catalogContext(req), id);
  }

  @Get(':id/timeline')
  @RequirePermissions(K.view)
  timeline(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string, @Query('before') before?: string) {
    return this.orders.timelineFor(catalogContext(req), id, { limit: limit ? Number(limit) : undefined, before });
  }

  @Post()
  @RequirePermissions(K.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateOrderDto) {
    return this.orders.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(K.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateOrderDto) {
    return this.orders.update(catalogContext(req), id, dto);
  }

  /** The customer takes an optional product: it becomes a line of the quotation. */
  @Post(':id/options/:optionId/add')
  @RequirePermissions(K.edit)
  addOption(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Param('optionId', ParseUUIDPipe) optionId: string) {
    return this.orders.addOption(catalogContext(req), id, optionId);
  }

  @Delete(':id')
  @RequirePermissions(K.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.remove(catalogContext(req), id);
  }

  @Post(':id/duplicate')
  @RequirePermissions(K.create)
  duplicate(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.duplicate(catalogContext(req), id);
  }

  /** Mark a quotation as sent to the customer. */
  @Post(':id/send')
  @RequirePermissions(K.edit)
  send(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.send(catalogContext(req), id);
  }

  @Post(':id/confirm')
  @RequirePermissions(K.confirm)
  confirm(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmOrderDto) {
    return this.orders.confirm(catalogContext(req), id, dto);
  }

  @Post(':id/cancel')
  @RequirePermissions(K.cancel)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelOrderDto) {
    return this.orders.cancel(catalogContext(req), id, dto);
  }

  /** A cancelled order back to quotation. */
  @Post(':id/draft')
  @RequirePermissions(K.edit)
  setToQuotation(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.setToQuotation(catalogContext(req), id);
  }

  @Post(':id/lock')
  @RequirePermissions(K.lock)
  lock(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.lock(catalogContext(req), id, true);
  }

  @Post(':id/unlock')
  @RequirePermissions(K.lock)
  unlock(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.lock(catalogContext(req), id, false);
  }

  /** The order's invoices, its invoice status and what can still be invoiced. */
  @Get(':id/invoices')
  @RequirePermissions(I.view)
  invoices(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoicing.forOrder(catalogContext(req), id);
  }

  /** Create invoice: a draft for what can be invoiced now (or the chosen quantities). */
  @Post(':id/invoices')
  @RequirePermissions(I.create)
  createInvoice(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateOrderInvoiceDto) {
    return this.invoicing.createInvoice(catalogContext(req), id, dto);
  }

  /** Create a down payment invoice for a confirmed order. */
  @Post(':id/down-payments')
  @RequirePermissions(I.create)
  createDownPayment(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateDownPaymentDto) {
    return this.invoicing.createDownPayment(catalogContext(req), id, dto);
  }
}

@Controller('sales/settings')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SalesSettingsController {
  constructor(private readonly orders: SalesOrdersService) {}

  @Get()
  @RequirePermissions(S.view)
  get(@Request() req: AuthenticatedRequest) {
    return this.orders.getSettings(catalogContext(req));
  }

  @Patch()
  @RequirePermissions(S.edit)
  update(@Request() req: AuthenticatedRequest, @Body() dto: UpdateSalesSettingsDto) {
    return this.orders.updateSettings(catalogContext(req), dto);
  }
}
