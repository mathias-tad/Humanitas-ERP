import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ACCOUNTING_PERMISSIONS as P } from './accounting.permissions';
import { CashMovesService } from './cash-moves.service';
import { CancelCashMoveDto, CashAccountsQueryDto, CreateCashMoveDto, ListCashMovesQueryDto } from './cash-moves.dto';

/** Internal transfers and petty cash expenses (Accounting -> Cash & transfers). One permission per endpoint (rule 27). */
@Controller('accounting/cash')
@RequireModule('accounting')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CashMovesController {
  constructor(private readonly moves: CashMovesService) {}

  @Get('accounts')
  @RequirePermissions(P.view)
  accounts(@Request() req: AuthenticatedRequest, @Query() q: CashAccountsQueryDto) {
    return this.moves.accounts(catalogContext(req), q);
  }

  @Get('moves')
  @RequirePermissions(P.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListCashMovesQueryDto) {
    return this.moves.list(catalogContext(req), q);
  }

  @Get('moves/:id')
  @RequirePermissions(P.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.moves.get(catalogContext(req), id);
  }

  @Post('moves')
  @RequirePermissions(P.manage_cash)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateCashMoveDto) {
    return this.moves.create(catalogContext(req), dto);
  }

  @Post('moves/:id/cancel')
  @RequirePermissions(P.cancel_cash)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelCashMoveDto) {
    return this.moves.cancel(catalogContext(req), id, dto);
  }
}
