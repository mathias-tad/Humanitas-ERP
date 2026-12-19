import { Controller, Get, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ACCOUNTING_PERMISSIONS as P } from '../accounting/accounting.permissions';
import { INVOICING_ACCOUNT_SOURCES, InvoicingAccountService } from './invoicing-account.service';

/** Invoicing documents in the ledger (Invoicing <-> Accounting bridge). Gated on Accounting. */
@Controller('accounting/sync')
@RequireModule('accounting')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InvoicingAccountController {
  constructor(private readonly bridge: InvoicingAccountService) {}

  /** What is waiting to be posted or reversed, without changing anything. */
  @Get('status')
  @RequirePermissions(P.view)
  async status(@Request() req: AuthenticatedRequest) {
    const r = await this.bridge.syncNow(catalogContext(req), true);
    return { sources: INVOICING_ACCOUNT_SOURCES, pending: r.pending };
  }

  /** Post now: every waiting document gets its entry; changed ones are reversed first. */
  @Post()
  @RequirePermissions(P.sync)
  run(@Request() req: AuthenticatedRequest) {
    return this.bridge.syncNow(catalogContext(req), false);
  }
}
