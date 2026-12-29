import { Body, Controller, Get, Ip, Param, ParseUUIDPipe, Post, Request, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ORDER_PERMISSIONS as K, PORTAL_PERMISSIONS as P } from './sales.permissions';
import { SalesPortalService } from './sales-portal.service';
import { GeneratePortalLinkDto, AcceptQuoteDto } from './sales-portal.dto';

/** Authenticated endpoints for managing portal links on quotations. */
@Controller('sales/orders')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SalesPortalController {
  constructor(private readonly portal: SalesPortalService) {}

  @Post(':id/portal-link')
  @RequirePermissions(P.generateLink)
  generateLink(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GeneratePortalLinkDto) {
    return this.portal.generateToken(catalogContext(req), id, dto.expiry_days);
  }

  @Get(':id/portal-tokens')
  @RequirePermissions(K.view)
  listTokens(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.portal.listTokens(catalogContext(req), id);
  }
}

/** Public customer portal — no auth, rate-limited. */
@Controller('portal')
export class PortalController {
  constructor(private readonly portal: SalesPortalService) {}

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get(':tenantSlug/quote/:token')
  viewQuote(@Param('tenantSlug') tenantSlug: string, @Param('token') token: string) {
    return this.portal.getQuoteByToken(tenantSlug, token);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':tenantSlug/quote/:token/accept')
  acceptQuote(
    @Param('tenantSlug') tenantSlug: string,
    @Param('token') token: string,
    @Body() dto: AcceptQuoteDto,
    @Ip() clientIp: string,
  ) {
    return this.portal.acceptQuote(tenantSlug, token, dto.signer_name, dto.signature_data, clientIp);
  }
}
