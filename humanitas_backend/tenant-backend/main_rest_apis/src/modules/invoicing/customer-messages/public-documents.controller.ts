import { Controller, Get, Header, Param } from '@nestjs/common';
import { CustomerMessagesService } from './customer-messages.service';

/**
 * The public document page (no sign-in): /public/documents/<tenant>/<token> returns the printout
 * the link was made for. The 256-bit token is the permission; it can be withdrawn and expires.
 * Nothing is cached by proxies or the browser.
 */
@Controller('public/documents')
export class PublicDocumentsController {
  constructor(private readonly messages: CustomerMessagesService) {}

  @Get(':tenant/:token')
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex, nofollow')
  @Header('Referrer-Policy', 'no-referrer')
  get(@Param('tenant') tenant: string, @Param('token') token: string) {
    return this.messages.publicDocument(tenant, token);
  }
}
