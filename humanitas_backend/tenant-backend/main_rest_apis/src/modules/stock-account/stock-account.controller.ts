import { Body, Controller, Get, Post, Query, Request, UseGuards } from '@nestjs/common';
import { IsOptional, IsUUID } from 'class-validator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ACCOUNTING_PERMISSIONS as P } from '../accounting/accounting.permissions';
import { StockAccountService } from './stock-account.service';

export class StockStatusQueryDto {
  @IsOptional() @IsUUID()
  company_id?: string;
}

export class StockOpeningDto {
  @IsOptional() @IsUUID()
  company_id?: string;

  /** Where the opening stock value comes from; the suspense account when not given. */
  @IsOptional() @IsUUID()
  counterpart_account_id?: string;
}

/** Stock in the ledger (Inventory <-> Accounting bridge). Gated on Accounting; the service also needs Inventory. */
@Controller('accounting/stock')
@RequireModule('accounting')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class StockAccountController {
  constructor(private readonly bridge: StockAccountService) {}

  /** Valuation mode and start, what waits, the opening stock and the inventory account check. */
  @Get('status')
  @RequirePermissions(P.view)
  status(@Request() req: AuthenticatedRequest, @Query() q: StockStatusQueryDto) {
    return this.bridge.status(catalogContext(req), q.company_id ?? null);
  }

  /** Post now: every waiting stock move and price difference gets its entry. */
  @Post('sync')
  @RequirePermissions(P.sync)
  run(@Request() req: AuthenticatedRequest) {
    return this.bridge.syncNow(catalogContext(req), false);
  }

  /** Posts (or re-posts) the opening stock entry on the valuation start date. */
  @Post('opening')
  @RequirePermissions(P.settings)
  opening(@Request() req: AuthenticatedRequest, @Body() dto: StockOpeningDto) {
    return this.bridge.postOpening(catalogContext(req), dto);
  }
}
