import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsNumber, IsUUID, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import {
  PURCHASE_PERMISSIONS as P, PURCHASE_SETTINGS_PERMISSIONS as S, VENDOR_PRICE_PERMISSIONS as V,
  LANDED_COST_PERMISSIONS as LC, REQUISITION_PERMISSIONS as R, AGREEMENT_PERMISSIONS as AG,
  PURCHASE_RETURN_PERMISSIONS as RT, VENDOR_SCORECARD_PERMISSIONS as SC, PURCHASE_REPORTS_PERMISSIONS as RP,
} from './purchasing.permissions';
import { PurchaseOrdersService } from './purchasing.service';
import { PurchaseAlternativesService } from './purchasing-alternatives.service';
import { PurchaseRequisitionsService } from './purchase-requisitions.service';
import { VendorPricesService } from './vendor-prices.service';
import { LandedCostsService } from './landed-costs.service';
import { PurchaseAgreementsService } from './purchase-agreements.service';
import { PurchaseReturnsService } from './purchase-returns.service';
import { VendorScorecardsService } from './vendor-scorecards.service';
import { PurchasingReportsService } from './purchasing-reports.service';
import {
  CancelPurchaseOrderDto, CreateAlternativeDto, CreatePurchaseOrderDto, ListPurchaseOrdersQueryDto, ListVendorPricesQueryDto, RfqsFromNeedsDto, UpdatePurchaseOrderDto,
  UpdatePurchaseSettingsDto, VendorPriceDto,
} from './purchasing.dto';
import { CancelLandedCostDto, CreateLandedCostDto, ListLandedCostsQueryDto, UpdateLandedCostDto } from './landed-costs.dto';
import {
  CancelRequisitionDto, ConvertRequisitionDto, CreateRequisitionDto, ListRequisitionsQueryDto,
  RejectRequisitionDto, UpdateRequisitionDto,
} from './purchase-requisitions.dto';
import { CancelAgreementDto, CreateAgreementDto, CreateOrderFromAgreementDto, ListAgreementsQueryDto, UpdateAgreementDto } from './purchase-agreements.dto';
import { CancelPurchaseReturnDto, CreatePurchaseReturnDto, InspectPurchaseReturnDto, ListPurchaseReturnsQueryDto, UpdatePurchaseReturnDto } from './purchase-returns.dto';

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

/** Purchase agreements: blanket orders and calls for tender (rule 27: one permission per action). */
@Controller('purchasing/agreements')
@RequireModule('purchasing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PurchaseAgreementsController {
  constructor(private readonly agreements: PurchaseAgreementsService) {}

  @Get()
  @RequirePermissions(AG.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListAgreementsQueryDto) {
    return this.agreements.list(catalogContext(req), q);
  }

  @Get('export.csv')
  @RequirePermissions(AG.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="purchase-agreements.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query() q: ListAgreementsQueryDto) {
    return this.agreements.exportCsv(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(AG.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.agreements.get(catalogContext(req), id);
  }

  @Get(':id/timeline')
  @RequirePermissions(AG.view)
  timeline(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string, @Query('before') before?: string) {
    return this.agreements.timelineFor(catalogContext(req), id, { limit: limit ? Number(limit) : undefined, before });
  }

  @Post()
  @RequirePermissions(AG.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateAgreementDto) {
    return this.agreements.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(AG.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAgreementDto) {
    return this.agreements.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(AG.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.agreements.remove(catalogContext(req), id);
  }

  @Post(':id/confirm')
  @RequirePermissions(AG.confirm)
  confirm(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.agreements.confirm(catalogContext(req), id);
  }

  @Post(':id/close')
  @RequirePermissions(AG.edit)
  close(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.agreements.close(catalogContext(req), id);
  }

  @Post(':id/cancel')
  @RequirePermissions(AG.cancel)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelAgreementDto) {
    return this.agreements.cancel(catalogContext(req), id, dto);
  }

  @Post(':id/draft')
  @RequirePermissions(AG.edit)
  setDraft(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.agreements.setDraft(catalogContext(req), id);
  }

  @Post(':id/new-order')
  @RequirePermissions(AG.confirm)
  createOrder(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateOrderFromAgreementDto) {
    return this.agreements.createOrder(catalogContext(req), id, dto);
  }
}

/** Purchase returns — full workflow with reasons, inspection and credit note (rule 27: one permission per action). */
@Controller('purchasing/returns')
@RequireModule('purchasing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PurchaseReturnsController {
  constructor(private readonly returns: PurchaseReturnsService) {}

  @Get()
  @RequirePermissions(RT.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListPurchaseReturnsQueryDto) {
    return this.returns.list(catalogContext(req), q);
  }

  @Get('export.csv')
  @RequirePermissions(RT.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="purchase-returns.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query() q: ListPurchaseReturnsQueryDto) {
    return this.returns.exportCsv(catalogContext(req), q);
  }

  @Get('reasons')
  @RequirePermissions(RT.view)
  listReasons(@Request() req: AuthenticatedRequest) {
    return this.returns.listReasons(catalogContext(req));
  }

  @Get(':id')
  @RequirePermissions(RT.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.returns.get(catalogContext(req), id);
  }

  @Get(':id/timeline')
  @RequirePermissions(RT.view)
  timeline(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string, @Query('before') before?: string) {
    return this.returns.timelineFor(catalogContext(req), id, { limit: limit ? Number(limit) : undefined, before });
  }

  @Post()
  @RequirePermissions(RT.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreatePurchaseReturnDto) {
    return this.returns.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(RT.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePurchaseReturnDto) {
    return this.returns.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(RT.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.returns.remove(catalogContext(req), id);
  }

  @Post(':id/approve')
  @RequirePermissions(RT.approve)
  approve(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.returns.approve(catalogContext(req), id);
  }

  @Post(':id/receive')
  @RequirePermissions(RT.edit)
  receive(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.returns.receive(catalogContext(req), id);
  }

  @Post(':id/inspect')
  @RequirePermissions(RT.inspect)
  inspect(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: InspectPurchaseReturnDto) {
    return this.returns.inspect(catalogContext(req), id, dto);
  }

  @Post(':id/complete')
  @RequirePermissions(RT.edit)
  complete(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.returns.complete(catalogContext(req), id);
  }

  @Post(':id/cancel')
  @RequirePermissions(RT.edit)
  cancelReturn(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelPurchaseReturnDto) {
    return this.returns.cancel(catalogContext(req), id, dto);
  }

  @Post(':id/draft')
  @RequirePermissions(RT.edit)
  setDraft(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.returns.setDraft(catalogContext(req), id);
  }
}

/** Vendor directory and scorecards (rule 27: one permission per action). */
@Controller('purchasing/vendors')
@RequireModule('purchasing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class VendorDirectoryController {
  constructor(private readonly scorecards: VendorScorecardsService) {}

  @Get()
  @RequirePermissions(SC.view)
  directory(@Request() req: AuthenticatedRequest, @Query('page') page?: string, @Query('limit') limit?: string, @Query('search') search?: string) {
    return this.scorecards.vendorDirectory(catalogContext(req), { page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined, search });
  }

  @Get('export.csv')
  @RequirePermissions(SC.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="vendor-directory.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query('search') search?: string) {
    return this.scorecards.exportVendorDirectoryCsv(catalogContext(req), { search });
  }

  @Get('scorecards')
  @RequirePermissions(SC.view)
  listScorecards(@Request() req: AuthenticatedRequest, @Query('page') page?: string, @Query('limit') limit?: string, @Query('vendor_id') vendorId?: string, @Query('period') period?: string) {
    return this.scorecards.list(catalogContext(req), { page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined, vendor_id: vendorId, period });
  }

  @Get('scorecards/:id')
  @RequirePermissions(SC.view)
  getScorecard(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.scorecards.get(catalogContext(req), id);
  }

  @Get(':id')
  @RequirePermissions(SC.view)
  getVendorDetail(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.scorecards.getVendorDetail(catalogContext(req), id);
  }

  @Post(':vendorId/scorecard')
  @RequirePermissions(SC.calculate)
  calculate(@Request() req: AuthenticatedRequest, @Param('vendorId', ParseUUIDPipe) vendorId: string, @Body('period') period: string) {
    return this.scorecards.calculate(catalogContext(req), vendorId, period);
  }
}

/** Purchasing reports dashboard (rule 27: one permission per action). */
@Controller('purchasing/reports')
@RequireModule('purchasing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PurchasingReportsController {
  constructor(private readonly reports: PurchasingReportsService) {}

  @Get()
  @RequirePermissions(RP.view)
  dashboard(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.dashboard(catalogContext(req), { from, to });
  }

  @Get('outstanding')
  @RequirePermissions(RP.view)
  outstanding(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string, @Query('vendor_id') vendorId?: string,
    @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.reports.outstandingPOs(catalogContext(req), { from, to, vendor_id: vendorId, page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined });
  }

  @Get('vendor-spend')
  @RequirePermissions(RP.view)
  vendorSpend(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string, @Query('vendor_id') vendorId?: string) {
    return this.reports.vendorSpendAnalysis(catalogContext(req), { from, to, vendor_id: vendorId });
  }

  @Get('export.csv')
  @RequirePermissions(RP.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="purchasing-report.csv"')
  exportReport(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string, @Query('report') report?: string) {
    return this.reports.exportReport(catalogContext(req), { from, to, report: report ?? 'orders' });
  }
}

