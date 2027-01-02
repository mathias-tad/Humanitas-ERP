import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { TradeService } from './trade.service';
import {
  LC_ALLOCATION_PERMISSIONS,
  CUSTOMS_DECLARATION_PERMISSIONS,
  EXPORT_PERMIT_PERMISSIONS,
  DUTY_DRAWBACK_PERMISSIONS,
  BUYER_COMPLIANCE_PERMISSIONS,
  COFFEE_TRACEABILITY_PERMISSIONS,
} from './manufacturing.permissions';
import {
  CreateLcAllocationDto,
  UpdateLcAllocationDto,
  ListLcAllocationsQueryDto,
  CreateCustomsDeclarationDto,
  UpdateCustomsDeclarationDto,
  ListCustomsDeclarationsQueryDto,
  CreateExportPermitDto,
  UpdateExportPermitDto,
  ListExportPermitsQueryDto,
  CreateDutyDrawbackDto,
  UpdateDutyDrawbackDto,
  ListDutyDrawbacksQueryDto,
  CreateBuyerComplianceDto,
  UpdateBuyerComplianceDto,
  ListBuyerComplianceQueryDto,
  CreateCoffeeTraceabilityDto,
  UpdateCoffeeTraceabilityDto,
  ListCoffeeTraceabilityQueryDto,
} from './manufacturing.dto';

@Controller('manufacturing/trade')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('manufacturing')
export class TradeController {
  constructor(private readonly trade: TradeService) {}

  // ── LC Allocations ────────────────────────────────────────────────────

  @Get('lc-allocations')
  @RequirePermissions(LC_ALLOCATION_PERMISSIONS.view)
  listLcAllocations(@Req() req: AuthenticatedRequest, @Query() query: ListLcAllocationsQueryDto) {
    return this.trade.listLcAllocations(catalogContext(req), query);
  }

  @Post('lc-allocations')
  @RequirePermissions(LC_ALLOCATION_PERMISSIONS.create)
  createLcAllocation(@Req() req: AuthenticatedRequest, @Body() dto: CreateLcAllocationDto) {
    return this.trade.createLcAllocation(catalogContext(req), dto);
  }

  @Patch('lc-allocations/:id')
  @RequirePermissions(LC_ALLOCATION_PERMISSIONS.edit)
  updateLcAllocation(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLcAllocationDto) {
    return this.trade.updateLcAllocation(catalogContext(req), id, dto);
  }

  @Delete('lc-allocations/:id')
  @RequirePermissions(LC_ALLOCATION_PERMISSIONS.delete)
  deleteLcAllocation(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.trade.deleteLcAllocation(catalogContext(req), id);
  }

  // ── Customs Declarations ──────────────────────────────────────────────

  @Get('customs-declarations')
  @RequirePermissions(CUSTOMS_DECLARATION_PERMISSIONS.view)
  listCustomsDeclarations(@Req() req: AuthenticatedRequest, @Query() query: ListCustomsDeclarationsQueryDto) {
    return this.trade.listCustomsDeclarations(catalogContext(req), query);
  }

  @Post('customs-declarations')
  @RequirePermissions(CUSTOMS_DECLARATION_PERMISSIONS.create)
  createCustomsDeclaration(@Req() req: AuthenticatedRequest, @Body() dto: CreateCustomsDeclarationDto) {
    return this.trade.createCustomsDeclaration(catalogContext(req), dto);
  }

  @Patch('customs-declarations/:id')
  @RequirePermissions(CUSTOMS_DECLARATION_PERMISSIONS.edit)
  updateCustomsDeclaration(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomsDeclarationDto) {
    return this.trade.updateCustomsDeclaration(catalogContext(req), id, dto);
  }

  @Delete('customs-declarations/:id')
  @RequirePermissions(CUSTOMS_DECLARATION_PERMISSIONS.delete)
  deleteCustomsDeclaration(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.trade.deleteCustomsDeclaration(catalogContext(req), id);
  }

  // ── Export Permits ────────────────────────────────────────────────────

  @Get('export-permits')
  @RequirePermissions(EXPORT_PERMIT_PERMISSIONS.view)
  listExportPermits(@Req() req: AuthenticatedRequest, @Query() query: ListExportPermitsQueryDto) {
    return this.trade.listExportPermits(catalogContext(req), query);
  }

  @Post('export-permits')
  @RequirePermissions(EXPORT_PERMIT_PERMISSIONS.create)
  createExportPermit(@Req() req: AuthenticatedRequest, @Body() dto: CreateExportPermitDto) {
    return this.trade.createExportPermit(catalogContext(req), dto);
  }

  @Patch('export-permits/:id')
  @RequirePermissions(EXPORT_PERMIT_PERMISSIONS.edit)
  updateExportPermit(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateExportPermitDto) {
    return this.trade.updateExportPermit(catalogContext(req), id, dto);
  }

  @Delete('export-permits/:id')
  @RequirePermissions(EXPORT_PERMIT_PERMISSIONS.delete)
  deleteExportPermit(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.trade.deleteExportPermit(catalogContext(req), id);
  }

  // ── Duty Drawbacks ────────────────────────────────────────────────────

  @Get('duty-drawbacks')
  @RequirePermissions(DUTY_DRAWBACK_PERMISSIONS.view)
  listDutyDrawbacks(@Req() req: AuthenticatedRequest, @Query() query: ListDutyDrawbacksQueryDto) {
    return this.trade.listDutyDrawbacks(catalogContext(req), query);
  }

  @Post('duty-drawbacks')
  @RequirePermissions(DUTY_DRAWBACK_PERMISSIONS.create)
  createDutyDrawback(@Req() req: AuthenticatedRequest, @Body() dto: CreateDutyDrawbackDto) {
    return this.trade.createDutyDrawback(catalogContext(req), dto);
  }

  @Patch('duty-drawbacks/:id')
  @RequirePermissions(DUTY_DRAWBACK_PERMISSIONS.edit)
  updateDutyDrawback(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDutyDrawbackDto) {
    return this.trade.updateDutyDrawback(catalogContext(req), id, dto);
  }

  // ── Buyer Compliance ──────────────────────────────────────────────────

  @Get('buyer-compliance')
  @RequirePermissions(BUYER_COMPLIANCE_PERMISSIONS.view)
  listBuyerCompliance(@Req() req: AuthenticatedRequest, @Query() query: ListBuyerComplianceQueryDto) {
    return this.trade.listBuyerCompliance(catalogContext(req), query);
  }

  @Post('buyer-compliance')
  @RequirePermissions(BUYER_COMPLIANCE_PERMISSIONS.create)
  createBuyerCompliance(@Req() req: AuthenticatedRequest, @Body() dto: CreateBuyerComplianceDto) {
    return this.trade.createBuyerCompliance(catalogContext(req), dto);
  }

  @Patch('buyer-compliance/:id')
  @RequirePermissions(BUYER_COMPLIANCE_PERMISSIONS.edit)
  updateBuyerCompliance(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBuyerComplianceDto) {
    return this.trade.updateBuyerCompliance(catalogContext(req), id, dto);
  }

  @Delete('buyer-compliance/:id')
  @RequirePermissions(BUYER_COMPLIANCE_PERMISSIONS.delete)
  deleteBuyerCompliance(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.trade.deleteBuyerCompliance(catalogContext(req), id);
  }

  // ── Coffee Traceability ───────────────────────────────────────────────

  @Get('coffee-traceability')
  @RequirePermissions(COFFEE_TRACEABILITY_PERMISSIONS.view)
  listCoffeeTraceability(@Req() req: AuthenticatedRequest, @Query() query: ListCoffeeTraceabilityQueryDto) {
    return this.trade.listCoffeeTraceability(catalogContext(req), query);
  }

  @Post('coffee-traceability')
  @RequirePermissions(COFFEE_TRACEABILITY_PERMISSIONS.create)
  createCoffeeTraceability(@Req() req: AuthenticatedRequest, @Body() dto: CreateCoffeeTraceabilityDto) {
    return this.trade.createCoffeeTraceability(catalogContext(req), dto);
  }

  @Patch('coffee-traceability/:id')
  @RequirePermissions(COFFEE_TRACEABILITY_PERMISSIONS.edit)
  updateCoffeeTraceability(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCoffeeTraceabilityDto) {
    return this.trade.updateCoffeeTraceability(catalogContext(req), id, dto);
  }
}
