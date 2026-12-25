import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../../common/types/authenticated-request';
import { catalogContext } from '../../../common/records/record-context';
import { INVOICE_PERMISSIONS as K, INVOICING_SETTINGS_PERMISSIONS as S } from '../invoicing.permissions';
import { CustomerMessagesService } from './customer-messages.service';
import { CustomerMessageLogQueryDto, SaveCustomerMessageSettingsDto, SendToCustomerDto } from './customer-messages.dto';

/**
 * Customer messages and public links. Sharing a link or sending a document reveals it to someone
 * outside the company, so it has its own permission (send_invoices_to_customers).
 */
@Controller('invoicing')
@RequireModule('invoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CustomerMessagesController {
  constructor(private readonly messages: CustomerMessagesService) {}

  @Get('customer-messages/settings')
  @RequirePermissions(S.view)
  settings(@Request() req: AuthenticatedRequest) {
    return this.messages.settings(catalogContext(req));
  }

  @Put('customer-messages/settings')
  @RequirePermissions(S.edit)
  save(@Request() req: AuthenticatedRequest, @Body() dto: SaveCustomerMessageSettingsDto) {
    return this.messages.saveSettings(catalogContext(req), dto as never);
  }

  @Get('customer-messages')
  @RequirePermissions(K.view)
  log(@Request() req: AuthenticatedRequest, @Query() q: CustomerMessageLogQueryDto) {
    return this.messages.log(catalogContext(req), q);
  }

  @Get('invoices/:id/sharing')
  @RequirePermissions(K.view)
  invoiceSharing(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.messages.links(catalogContext(req), 'invoice', id);
  }

  @Post('invoices/:id/link')
  @RequirePermissions(K.send)
  invoiceLink(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.messages.shareLink(catalogContext(req), 'invoice', id);
  }

  @Post('invoices/:id/send-to-customer')
  @RequirePermissions(K.send)
  sendInvoice(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendToCustomerDto) {
    return this.messages.sendToCustomer(catalogContext(req), 'invoice', id, dto);
  }

  @Get('payments/:id/sharing')
  @RequirePermissions(K.view)
  paymentSharing(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.messages.links(catalogContext(req), 'payment', id);
  }

  @Post('payments/:id/link')
  @RequirePermissions(K.send)
  paymentLink(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.messages.shareLink(catalogContext(req), 'payment', id);
  }

  @Post('payments/:id/send-to-customer')
  @RequirePermissions(K.send)
  sendPayment(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendToCustomerDto) {
    return this.messages.sendToCustomer(catalogContext(req), 'payment', id, dto);
  }

  @Post('document-links/:id/revoke')
  @RequirePermissions(K.send)
  revoke(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.messages.revoke(catalogContext(req), id);
  }
}
