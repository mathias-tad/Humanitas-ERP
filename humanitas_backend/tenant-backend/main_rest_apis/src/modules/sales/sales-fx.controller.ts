import { Body, Controller, Get, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { EXCHANGE_RATE_PERMISSIONS as FX } from './sales.permissions';
import { SalesFxService } from './sales-fx.service';
import { ConvertAmountDto, ListExchangeRatesDto, SetExchangeRateDto } from './sales-fx.dto';

@Controller('sales/exchange-rates')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SalesFxController {
  constructor(private readonly fx: SalesFxService) {}

  @Get()
  @RequirePermissions(FX.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListExchangeRatesDto) {
    return this.fx.listRates(catalogContext(req), q);
  }

  @Post()
  @RequirePermissions(FX.create)
  setRate(@Request() req: AuthenticatedRequest, @Body() dto: SetExchangeRateDto) {
    return this.fx.setRate(catalogContext(req), dto);
  }

  @Post('convert')
  @RequirePermissions(FX.view)
  async convert(@Request() req: AuthenticatedRequest, @Body() dto: ConvertAmountDto) {
    const ctx = catalogContext(req);
    const conn = await (this.fx as any).databaseService.getTenantConnectionById(ctx.tenantId);
    return this.fx.convert(conn, dto.amount, dto.from_currency, dto.to_currency, dto.date);
  }
}
