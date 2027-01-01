import { Throttle } from '@nestjs/throttler';
import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Request, Res, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { EIMS_PERMISSIONS as E, INVOICE_PERMISSIONS as K, INVOICING_SETTINGS_PERMISSIONS as S, PAYMENT_PERMISSIONS as P } from './invoicing.permissions';
import { EimsService } from './eims/eims.service';
import { AuditQueryDto, CancelAtMorDto, CredentialCodeDto, ReopenOnboardingDto, UpdateEimsSettingsDto, EimsLogQueryDto } from './eims/eims.dto';
import { InvoicesService } from './invoices.service';
import {
  BulkCancelAtMorDto, CancelRequestsQueryDto, DecideCancelRequestDto, BulkSendEinvoiceDto, CancelInvoiceDto, CancelPaymentDto, CreateCreditNoteDto, CreateDebitNoteDto, CreateInvoiceDto, ListInvoicesQueryDto, ListPaymentsQueryDto, RegisterPaymentDto,
  UpdateInvoiceDto, UpdateInvoicingSettingsDto,
} from './invoicing.dto';

/** Customer invoices and credit notes. One permission per endpoint (rule 27). */
@Controller('invoicing/invoices')
@RequireModule('invoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  @RequirePermissions(K.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListInvoicesQueryDto) {
    return this.invoices.list(catalogContext(req), q);
  }

  @Get('export.csv')
  @RequirePermissions(K.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="invoices.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query() q: ListInvoicesQueryDto) {
    return this.invoices.exportCsv(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(K.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.get(catalogContext(req), id);
  }

  @Get(':id/timeline')
  @RequirePermissions(K.view)
  timeline(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string, @Query('before') before?: string) {
    return this.invoices.timelineFor(catalogContext(req), id, { limit: limit ? Number(limit) : undefined, before });
  }

  @Post()
  @RequirePermissions(K.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateInvoiceDto) {
    return this.invoices.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(K.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateInvoiceDto) {
    return this.invoices.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(K.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.remove(catalogContext(req), id);
  }

  @Post(':id/post')
  @RequirePermissions(K.post)
  post(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.post(catalogContext(req), id);
  }

  @Post(':id/draft')
  @RequirePermissions(K.reset)
  resetToDraft(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.resetToDraft(catalogContext(req), id);
  }

  @Post(':id/cancel')
  @RequirePermissions(K.cancel)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelInvoiceDto) {
    return this.invoices.cancel(catalogContext(req), id, dto);
  }

  @Post(':id/credit-note')
  @RequirePermissions(K.credit)
  creditNote(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateCreditNoteDto) {
    return this.invoices.creditNote(catalogContext(req), id, dto);
  }

  /** A draft debit note: charges more on a posted invoice (any payment stage). */
  @Post(':id/debit-note')
  @RequirePermissions(K.credit)
  debitNote(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateDebitNoteDto) {
    return this.invoices.debitNote(catalogContext(req), id, dto);
  }

  /** Everything the printed invoice shows (MoR layout). */
  @Get(':id/print')
  @RequirePermissions(K.view)
  print(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.printData(catalogContext(req), id);
  }

  @Post('einvoice/send-bulk')
  @RequirePermissions(E.send)
  sendEinvoiceBulk(@Request() req: AuthenticatedRequest, @Body() dto: BulkSendEinvoiceDto) {
    return this.invoices.sendEinvoiceBulk(catalogContext(req), dto.ids);
  }

  @Post(':id/einvoice/send')
  @RequirePermissions(E.send)
  sendEinvoice(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.sendEinvoice(catalogContext(req), id);
  }

  /** Cancellations waiting for (or decided by) a second person. */
  @Get('einvoice/cancel-requests')
  @RequirePermissions(E.cancel, E.approveCancel)
  cancellationRequests(@Request() req: AuthenticatedRequest, @Query() q: CancelRequestsQueryDto) {
    return this.invoices.cancellationRequests(catalogContext(req), q);
  }

  @Post('einvoice/cancel-requests/:requestId/approve')
  @RequirePermissions(E.approveCancel)
  approveCancellation(@Request() req: AuthenticatedRequest, @Param('requestId', ParseUUIDPipe) id: string, @Body() dto: DecideCancelRequestDto) {
    return this.invoices.approveCancellation(catalogContext(req), id, dto.note);
  }

  @Post('einvoice/cancel-requests/:requestId/reject')
  @RequirePermissions(E.approveCancel)
  rejectCancellation(@Request() req: AuthenticatedRequest, @Param('requestId', ParseUUIDPipe) id: string, @Body() dto: DecideCancelRequestDto) {
    return this.invoices.rejectCancellation(catalogContext(req), id, dto.note);
  }

  @Post('einvoice/cancel-requests/:requestId/withdraw')
  @RequirePermissions(E.cancel)
  withdrawCancellation(@Request() req: AuthenticatedRequest, @Param('requestId', ParseUUIDPipe) id: string) {
    return this.invoices.withdrawCancellation(catalogContext(req), id);
  }

  @Post('einvoice/cancel-bulk')
  @RequirePermissions(E.cancel)
  cancelAtMorBulk(@Request() req: AuthenticatedRequest, @Body() dto: BulkCancelAtMorDto) {
    return this.invoices.cancelAtMorBulk(catalogContext(req), dto.ids, dto.reason_code, dto.remark);
  }

  @Post(':id/einvoice/verify')
  @RequirePermissions(E.verify)
  verifyAtMor(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.verifyAtMor(catalogContext(req), id);
  }

  @Post(':id/einvoice/retry')
  @RequirePermissions(E.retry)
  retryEinvoice(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.retryEinvoice(catalogContext(req), id);
  }

  @Post(':id/einvoice/cancel')
  @RequirePermissions(E.cancel)
  cancelAtMor(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelAtMorDto) {
    return this.invoices.cancelAtMor(catalogContext(req), id, dto.reason_code, dto.remark);
  }

  @Post(':id/payments')
  @RequirePermissions(P.register)
  registerPayment(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RegisterPaymentDto) {
    return this.invoices.registerPayment(catalogContext(req), id, dto);
  }
}

/** Payments (MoR sales receipts) are cancelled, never edited or deleted. */
@Controller('invoicing/payments')
@RequireModule('invoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InvoicePaymentsController {
  constructor(private readonly invoices: InvoicesService) {}

  /** Every customer payment, with filters (Accounting -> Customers -> Payments). */
  @Get()
  @RequirePermissions(K.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListPaymentsQueryDto) {
    return this.invoices.listPayments(catalogContext(req), q);
  }

  /** The receipt voucher (CRV) as printed. */
  @Get(':id/print')
  @RequirePermissions(K.view)
  print(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.paymentPrintData(catalogContext(req), id);
  }

  @Post(':id/cancel')
  @RequirePermissions(P.cancel)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelPaymentDto) {
    return this.invoices.cancelPayment(catalogContext(req), id, dto);
  }

  @Post(':id/einvoice/send')
  @RequirePermissions(E.send)
  sendEinvoice(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.sendPaymentEinvoice(catalogContext(req), id);
  }
}

@Controller('invoicing/settings')
@RequireModule('invoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InvoicingSettingsController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  @RequirePermissions(S.view)
  get(@Request() req: AuthenticatedRequest) {
    return this.invoices.getSettings(catalogContext(req));
  }

  @Patch()
  @RequirePermissions(S.edit)
  update(@Request() req: AuthenticatedRequest, @Body() dto: UpdateInvoicingSettingsDto) {
    return this.invoices.updateSettings(catalogContext(req), dto);
  }
}

@Controller('invoicing/store-credit')
@RequireModule('invoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CustomerStoreCreditController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get(':customerId')
  @RequirePermissions(K.view)
  forCustomer(@Request() req: AuthenticatedRequest, @Param('customerId', ParseUUIDPipe) customerId: string) {
    return this.invoices.getCustomerStoreCredit(catalogContext(req), customerId);
  }
}

/** E-invoicing with MoR: onboarding, credentials, the queue and the audit log (featureslist §39). */
@Controller('invoicing/e-invoicing')
@RequireModule('einvoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class EimsController {
  constructor(private readonly eims: EimsService) {}

  @Get('settings')
  @RequirePermissions(E.view)
  settings(@Request() req: AuthenticatedRequest) {
    return this.eims.getSettings(catalogContext(req));
  }

  @Patch('settings')
  @RequirePermissions(E.manage)
  update(@Request() req: AuthenticatedRequest, @Body() dto: UpdateEimsSettingsDto) {
    return this.eims.updateSettings(catalogContext(req), dto);
  }

  /** A one-time code by email or SMS, needed before credentials already saved can be changed. */
  @Post('settings/credential-code')
  @RequirePermissions(E.manage)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  credentialCode(@Request() req: AuthenticatedRequest, @Body() dto: CredentialCodeDto) {
    return this.eims.requestCredentialCode(catalogContext(req), dto.channel);
  }

  @Post('lock')
  @RequirePermissions(E.manage)
  lock(@Request() req: AuthenticatedRequest) {
    return this.eims.lock(catalogContext(req));
  }

  @Post('reopen')
  @RequirePermissions(E.manage)
  reopen(@Request() req: AuthenticatedRequest, @Body() dto: ReopenOnboardingDto) {
    return this.eims.reopen(catalogContext(req), dto.reason);
  }

  @Post('test')
  @RequirePermissions(E.manage)
  test(@Request() req: AuthenticatedRequest) {
    return this.eims.testConnection(catalogContext(req));
  }

  @Get('queue')
  @RequirePermissions(E.view)
  queue(@Request() req: AuthenticatedRequest) {
    return this.eims.queue(catalogContext(req));
  }

  @Get('audit')
  @RequirePermissions(E.audit)
  audit(@Request() req: AuthenticatedRequest, @Query() q: AuditQueryDto) {
    return this.eims.auditLog(catalogContext(req), q);
  }

  /** Accounting -> E-invoicing log: every exchange with MoR and INSA. */
  @Get('log')
  @RequirePermissions(E.audit)
  log(@Request() req: AuthenticatedRequest, @Query() q: EimsLogQueryDto) {
    return this.eims.log(catalogContext(req), q);
  }

  @Get('log/export.csv')
  @RequirePermissions(E.audit)
  async logCsv(@Request() req: AuthenticatedRequest, @Query() q: EimsLogQueryDto, @Res({ passthrough: true }) res: { header(k: string, v: string): unknown }) {
    const f = await this.eims.logExport(catalogContext(req), q, 'csv');
    res.header('Content-Type', f.type);
    res.header('Content-Disposition', `attachment; filename="${f.name}"`);
    return f.body;
  }

  @Get('log/export.xlsx')
  @RequirePermissions(E.audit)
  async logXlsx(@Request() req: AuthenticatedRequest, @Query() q: EimsLogQueryDto, @Res({ passthrough: true }) res: { header(k: string, v: string): unknown }) {
    const f = await this.eims.logExport(catalogContext(req), q, 'xlsx');
    res.header('Content-Type', f.type);
    res.header('Content-Disposition', `attachment; filename="${f.name}"`);
    return f.body;
  }

  @Get('log/:id')
  @RequirePermissions(E.audit)
  logEntry(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.eims.logEntry(catalogContext(req), id);
  }
}
