import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsNumber, IsUUID, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { PURCHASE_PERMISSIONS as P, PURCHASE_SETTINGS_PERMISSIONS as S, VENDOR_PRICE_PERMISSIONS as V, LANDED_COST_PERMISSIONS as LC, REQUISITION_PERMISSIONS as R } from './purchasing.permissions';
import { PurchaseOrdersService } from './purchasing.service';
import { PurchaseAlternativesService } from './purchasing-alternatives.service';
import { PurchaseRequisitionsService } from './purchase-requisitions.service';
import { VendorPricesService } from './vendor-prices.service';
import { LandedCostsService } from './landed-costs.service';
import {
  CancelPurchaseOrderDto, CreateAlternativeDto, CreatePurchaseOrderDto, ListPurchaseOrdersQueryDto, ListVendorPricesQueryDto, RfqsFromNeedsDto, UpdatePurchaseOrderDto,
  UpdatePurchaseSettingsDto, VendorPriceDto,
} from './purchasing.dto';
import { CancelLandedCostDto, CreateLandedCostDto, ListLandedCostsQueryDto, UpdateLandedCostDto } from './landed-costs.dto';
import {
  CancelRequisitionDto, ConvertRequisitionDto, CreateRequisitionDto, ListRequisitionsQueryDto,
  RejectRequisitionDto, UpdateRequisitionDto,
} from './purchase-requisitions.dto';

export class VendorQuoteQueryDto {
  @IsUUID()
  vendor_id!: string;

  @IsUUID()
  product_id!: string;

  @Type(() => Number) @IsNumber() @Min(0)
  quantity!: number;
}

/** Requests for quotation and purchase orders (rule 27: one permission per action). */
@Controller('purchasing/orders')
@RequireModule('purchasing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PurchaseOrdersController {
  constructor(private readonly orders: PurchaseOrdersService, private readonly alternatives: PurchaseAlternativesService) {}

  @Get()
  @RequirePermissions(P.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListPurchaseOrdersQueryDto) {
    return this.orders.list(catalogContext(req), q);
  }

  @Get('export.csv')
  @RequirePermissions(P.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="purchase-orders.csv"')
  export(@Request() req: AuthenticatedRequest, @Query() q: ListPurchaseOrdersQueryDto) {
    return this.orders.exportCsv(catalogContext(req), q);
  }

  /** One request for quotation per preferred vendor for what replenishment needs. */
  @Post('from-needs')
  @RequirePermissions(P.create)
  fromNeeds(@Request() req: AuthenticatedRequest, @Body() dto: RfqsFromNeedsDto) {
    return this.orders.rfqsFromNeeds(catalogContext(req), dto.needs);
  }

  @Get(':id')
  @RequirePermissions(P.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(catalogContext(req), id);
  }

  @Get(':id/timeline')
  @RequirePermissions(P.view)
  timeline(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string, @Query('before') before?: string) {
    return this.orders.timelineFor(catalogContext(req), id, { limit: limit ? Number(limit) : undefined, before });
  }

  @Get(':id/print')
  @RequirePermissions(P.view)
  print(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.printData(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(P.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreatePurchaseOrderDto) {
    return this.orders.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(P.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePurchaseOrderDto) {
    return this.orders.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(P.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.remove(catalogContext(req), id);
  }

  @Post(':id/duplicate')
  @RequirePermissions(P.create)
  duplicate(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.duplicate(catalogContext(req), id);
  }

  @Post(':id/send')
  @RequirePermissions(P.edit)
  send(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.send(catalogContext(req), id);
  }

  @Post(':id/confirm')
  @RequirePermissions(P.confirm)
  confirm(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.confirm(catalogContext(req), id);
  }

  @Post(':id/approve')
  @RequirePermissions(P.approve)
  approve(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.approve(catalogContext(req), id);
  }

  @Post(':id/cancel')
  @RequirePermissions(P.cancel)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelPurchaseOrderDto) {
    return this.orders.cancel(catalogContext(req), id, dto);
  }

  /** Requests for the same products from other vendors (Odoo "Alternatives"). */
  @Get(':id/alternatives')
  @RequirePermissions(P.view)
  listAlternatives(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.alternatives.list(catalogContext(req), id);
  }

  @Post(':id/alternatives')
  @RequirePermissions(P.create)
  createAlternative(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateAlternativeDto) {
    return this.alternatives.create(catalogContext(req), id, dto);
  }

  /** The alternatives side by side: price and date per product, best price and cheapest request. */
  @Get(':id/compare')
  @RequirePermissions(P.view)
  compare(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.alternatives.compare(catalogContext(req), id);
  }

  /** Confirm this request and cancel its other open alternatives. */
  @Post(':id/choose')
  @RequirePermissions(P.confirm)
  choose(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.alternatives.choose(catalogContext(req), id);
  }

  @Post(':id/unlink-alternative')
  @RequirePermissions(P.edit)
  unlinkAlternative(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.alternatives.unlink(catalogContext(req), id);
  }

  @Post(':id/draft')
  @RequirePermissions(P.edit)
  draft(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.setDraft(catalogContext(req), id);
  }

  @Post(':id/lock')
  @RequirePermissions(P.lock)
  lock(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.lock(catalogContext(req), id, true);
  }

  @Post(':id/unlock')
  @RequirePermissions(P.lock)
  unlock(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.lock(catalogContext(req), id, false);
  }
}

@Controller('purchasing/settings')
@RequireModule('purchasing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PurchaseSettingsController {
  constructor(private readonly orders: PurchaseOrdersService) {}

  @Get()
  @RequirePermissions(S.view)
  get(@Request() req: AuthenticatedRequest) {
    return this.orders.getSettings(catalogContext(req));
  }

  @Put()
  @RequirePermissions(S.edit)
  update(@Request() req: AuthenticatedRequest, @Body() dto: UpdatePurchaseSettingsDto) {
    return this.orders.updateSettings(catalogContext(req), dto);
  }
}

@Controller('purchasing/vendor-prices')
@RequireModule('purchasing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class VendorPricesController {
  constructor(private readonly prices: VendorPricesService) {}

  @Get()
  @RequirePermissions(V.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListVendorPricesQueryDto) {
    return this.prices.list(catalogContext(req), q);
  }

  /** The price a purchase line would get from this vendor for this quantity. */
  @Get('quote')
  @RequirePermissions(P.view)
  quote(@Request() req: AuthenticatedRequest, @Query() q: VendorQuoteQueryDto) {
    return this.prices.quote(catalogContext(req), q.vendor_id, q.product_id, q.quantity);
  }

  @Post()
  @RequirePermissions(V.edit)
  create(@Request() req: AuthenticatedRequest, @Body() dto: VendorPriceDto) {
    return this.prices.create(catalogContext(req), dto);
  }

  @Put(':id')
  @RequirePermissions(V.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VendorPriceDto) {
    return this.prices.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(V.edit)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.prices.remove(catalogContext(req), id);
  }
}

/** Landed costs allocated across receipts (rule 27: one permission per action). */
@Controller('purchasing/landed-costs')
@RequireModule('purchasing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class LandedCostsController {
  constructor(private readonly landedCosts: LandedCostsService) {}

  @Get()
  @RequirePermissions(LC.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListLandedCostsQueryDto) {
    return this.landedCosts.list(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(LC.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.landedCosts.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(LC.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateLandedCostDto) {
    return this.landedCosts.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(LC.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLandedCostDto) {
    return this.landedCosts.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(LC.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.landedCosts.remove(catalogContext(req), id);
  }

  @Post(':id/post')
  @RequirePermissions(LC.post)
  post(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.landedCosts.post(catalogContext(req), id);
  }

  @Post(':id/cancel')
  @RequirePermissions(LC.post)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelLandedCostDto) {
    return this.landedCosts.cancel(catalogContext(req), id, dto);
  }
}

/** Purchase requisitions — internal requests with approval workflow (rule 27: one permission per action). */
@Controller('purchasing/requisitions')
@RequireModule('purchasing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PurchaseRequisitionsController {
  constructor(private readonly requisitions: PurchaseRequisitionsService) {}

  @Get()
  @RequirePermissions(R.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListRequisitionsQueryDto) {
    return this.requisitions.list(catalogContext(req), q);
  }

  @Get('export.csv')
  @RequirePermissions(R.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="purchase-requisitions.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query() q: ListRequisitionsQueryDto) {
    return this.requisitions.exportCsv(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(R.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.requisitions.get(catalogContext(req), id);
  }

  @Get(':id/timeline')
  @RequirePermissions(R.view)
  timeline(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string, @Query('before') before?: string) {
    return this.requisitions.timelineFor(catalogContext(req), id, { limit: limit ? Number(limit) : undefined, before });
  }

  @Post()
  @RequirePermissions(R.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateRequisitionDto) {
    return this.requisitions.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(R.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRequisitionDto) {
    return this.requisitions.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(R.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.requisitions.remove(catalogContext(req), id);
  }

  @Post(':id/submit')
  @RequirePermissions(R.edit)
  submit(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.requisitions.submit(catalogContext(req), id);
  }

  @Post(':id/approve')
  @RequirePermissions(R.approve)
  approve(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.requisitions.approve(catalogContext(req), id);
  }

  @Post(':id/reject')
  @RequirePermissions(R.approve)
  reject(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectRequisitionDto) {
    return this.requisitions.reject(catalogContext(req), id, dto);
  }

  @Post(':id/cancel')
  @RequirePermissions(R.edit)
  cancelRequisition(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelRequisitionDto) {
    return this.requisitions.cancel(catalogContext(req), id, dto);
  }

  @Post(':id/convert')
  @RequirePermissions(R.convert)
  convert(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConvertRequisitionDto) {
    return this.requisitions.convertToOrder(catalogContext(req), id, dto.vendor_id);
  }
}
