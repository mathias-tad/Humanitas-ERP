import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Query, Request, Res, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { BILL_PAYMENT_PERMISSIONS as P, VENDOR_BILL_PERMISSIONS as B } from './invoicing.permissions';
import { VendorPaymentsService } from './vendor-payments.service';
import { BillsToPayQueryDto, CancelPaymentBatchDto, CreatePaymentBatchDto, ListPaymentBatchesQueryDto } from './vendor-payments.dto';

/** Bills to pay and payment batches (Invoicing -> Vendors). One permission per endpoint (rule 27). */
@Controller('invoicing')
@RequireModule('invoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class VendorPaymentsController {
  constructor(private readonly payments: VendorPaymentsService) {}

  @Get('bills-to-pay')
  @RequirePermissions(B.view)
  billsToPay(@Request() req: AuthenticatedRequest, @Query() q: BillsToPayQueryDto) {
    return this.payments.billsToPay(catalogContext(req), q);
  }

  @Get('payment-batches')
  @RequirePermissions(B.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListPaymentBatchesQueryDto) {
    return this.payments.listBatches(catalogContext(req), q);
  }

  @Get('payment-batches/:id')
  @RequirePermissions(B.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.payments.getBatch(catalogContext(req), id);
  }

  @Get('payment-batches/:id/bank-file.csv')
  @RequirePermissions(B.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async bankFile(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: { setHeader(name: string, value: string): void }) {
    const { name, csv } = await this.payments.batchCsv(catalogContext(req), id);
    res.setHeader('Content-Disposition', `attachment; filename="${name}.csv"`);
    return csv;
  }

  @Post('payment-batches')
  @RequirePermissions(P.register)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreatePaymentBatchDto) {
    return this.payments.createBatch(catalogContext(req), dto);
  }

  @Post('payment-batches/:id/cancel')
  @RequirePermissions(P.cancel)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelPaymentBatchDto) {
    return this.payments.cancelBatch(catalogContext(req), id, dto);
  }
}
