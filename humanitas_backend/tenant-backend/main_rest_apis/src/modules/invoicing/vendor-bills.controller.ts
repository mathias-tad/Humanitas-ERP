import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { BILL_PAYMENT_PERMISSIONS as P, VENDOR_BILL_PERMISSIONS as B } from './invoicing.permissions';
import { VendorBillsService } from './vendor-bills.service';
import {
  CancelBillPaymentDto, CancelVendorBillDto, CreateVendorBillDto, CreateVendorCreditNoteDto, CreateVendorDebitNoteDto,
  ListVendorBillsQueryDto, PostVendorBillDto, RegisterBillPaymentDto, UpdateVendorBillDto,
} from './vendor-bills.dto';

/** Vendor bills (Invoicing -> Vendors -> Bills). One permission per endpoint (rule 27). */
@Controller('invoicing/bills')
@RequireModule('invoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class VendorBillsController {
  constructor(private readonly bills: VendorBillsService) {}

  @Get()
  @RequirePermissions(B.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListVendorBillsQueryDto) {
    return this.bills.list(catalogContext(req), q);
  }

  @Get('export.csv')
  @RequirePermissions(B.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="vendor-bills.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query() q: ListVendorBillsQueryDto) {
    return this.bills.exportCsv(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(B.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bills.get(catalogContext(req), id);
  }

  @Get(':id/timeline')
  @RequirePermissions(B.view)
  timeline(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string, @Query('before') before?: string) {
    return this.bills.timelineFor(catalogContext(req), id, { limit: limit ? Number(limit) : undefined, before });
  }

  @Post()
  @RequirePermissions(B.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateVendorBillDto) {
    return this.bills.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(B.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateVendorBillDto) {
    return this.bills.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(B.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bills.remove(catalogContext(req), id);
  }

  @Post(':id/post')
  @RequirePermissions(B.post)
  post(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PostVendorBillDto) {
    return this.bills.post(catalogContext(req), id, dto);
  }

  @Post(':id/draft')
  @RequirePermissions(B.reset)
  resetToDraft(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bills.resetToDraft(catalogContext(req), id);
  }

  @Post(':id/cancel')
  @RequirePermissions(B.cancel)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelVendorBillDto) {
    return this.bills.cancel(catalogContext(req), id, dto);
  }

  /** A cancelled bill back to draft. */
  @Post(':id/set-draft')
  @RequirePermissions(B.edit)
  setDraft(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.bills.setDraft(catalogContext(req), id);
  }

  /** Create a vendor credit note against a posted bill (return / price correction). */
  @Post(':id/credit-note')
  @RequirePermissions(B.credit)
  creditNote(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateVendorCreditNoteDto) {
    return this.bills.creditNote(catalogContext(req), id, dto);
  }

  /** Create a vendor debit note against a posted bill (additional charges). */
  @Post(':id/debit-note')
  @RequirePermissions(B.debit)
  debitNote(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateVendorDebitNoteDto) {
    return this.bills.debitNote(catalogContext(req), id, dto);
  }

  @Post(':id/payments')
  @RequirePermissions(P.register)
  registerPayment(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RegisterBillPaymentDto) {
    return this.bills.registerPayment(catalogContext(req), id, dto);
  }
}

/** Vendor payments are cancelled, never edited or deleted. */
@Controller('invoicing/bill-payments')
@RequireModule('invoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class BillPaymentsController {
  constructor(private readonly bills: VendorBillsService) {}

  @Post(':id/cancel')
  @RequirePermissions(P.cancel)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelBillPaymentDto) {
    return this.bills.cancelPayment(catalogContext(req), id, dto);
  }
}
