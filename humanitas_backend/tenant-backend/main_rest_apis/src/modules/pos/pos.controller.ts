import { Throttle } from '@nestjs/throttler';
import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Request, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import {
  POS_CONFIG_PERMISSIONS as C, POS_PAYMENT_METHOD_PERMISSIONS as P, POS_CATEGORY_PERMISSIONS as CAT,
  POS_SESSION_PERMISSIONS as S, POS_ORDER_PERMISSIONS as O, POS_FLOOR_PERMISSIONS as F,
  POS_REPORT_PERMISSIONS as R,
} from './pos.permissions';
import { PosService } from './pos.service';
import { PosSessionService } from './pos-session.service';
import { PosOrderService } from './pos-order.service';
import { PosReportsService } from './pos-reports.service';
import { PosGatewayService } from './pos-gateway.service';
import {
  CreatePosConfigDto, UpdatePosConfigDto, CreatePaymentMethodDto, UpdatePaymentMethodDto,
  CreatePosCategoryDto, UpdatePosCategoryDto, OpenSessionDto, CashMoveDto, CloseSessionDto,
  ListSessionsQueryDto, CreatePosOrderDto, UpdatePosOrderDto, PayOrderDto, RefundOrderDto,
  ListOrdersQueryDto, MorPendingQueryDto, ReportQueryDto, CreateFloorDto, UpdateFloorDto, CreateTableDto, UpdateTableDto,
  SwitchUserDto, SetPosPinDto, SetPosBadgeCodeDto, InitiateGatewayPaymentDto,
} from './pos.dto';

/** POS configuration: terminals, payment methods, categories. One permission per endpoint (rule 27). */
@Controller('pos/config')
@RequireModule('pos')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PosConfigController {
  constructor(private readonly pos: PosService) {}

  @Get()
  @RequirePermissions(C.view)
  listConfigs(@Request() req: AuthenticatedRequest) {
    return this.pos.listConfigs(catalogContext(req));
  }

  @Get(':id')
  @RequirePermissions(C.view)
  getConfig(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.pos.getConfig(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(C.create)
  createConfig(@Request() req: AuthenticatedRequest, @Body() dto: CreatePosConfigDto) {
    return this.pos.createConfig(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(C.edit)
  updateConfig(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePosConfigDto) {
    return this.pos.updateConfig(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(C.delete)
  deleteConfig(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.pos.deleteConfig(catalogContext(req), id);
  }
}

@Controller('pos/payment-methods')
@RequireModule('pos')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PosPaymentMethodsController {
  constructor(private readonly pos: PosService) {}

  @Get()
  @RequirePermissions(P.view)
  list(@Request() req: AuthenticatedRequest) {
    return this.pos.listPaymentMethods(catalogContext(req));
  }

  @Get(':id')
  @RequirePermissions(P.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.pos.getPaymentMethod(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(P.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreatePaymentMethodDto) {
    return this.pos.createPaymentMethod(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(P.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePaymentMethodDto) {
    return this.pos.updatePaymentMethod(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(P.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.pos.deletePaymentMethod(catalogContext(req), id);
  }
}

@Controller('pos/categories')
@RequireModule('pos')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PosCategoriesController {
  constructor(private readonly pos: PosService) {}

  @Get()
  @RequirePermissions(CAT.view)
  list(@Request() req: AuthenticatedRequest) {
    return this.pos.listCategories(catalogContext(req));
  }

  @Get(':id')
  @RequirePermissions(CAT.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.pos.getCategory(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(CAT.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreatePosCategoryDto) {
    return this.pos.createCategory(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(CAT.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePosCategoryDto) {
    return this.pos.updateCategory(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(CAT.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.pos.deleteCategory(catalogContext(req), id);
  }
}

@Controller('pos/sessions')
@RequireModule('pos')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PosSessionsController {
  constructor(
    private readonly sessions: PosSessionService,
    private readonly configService: ConfigService,
  ) {}

  private getCookieOptions(maxAgeSeconds: number) {
    const isHttps = this.configService.get<string>('COOKIE_SECURE', 'false') === 'true';
    return { httpOnly: true, secure: isHttps, sameSite: 'lax' as const, path: '/', maxAge: maxAgeSeconds };
  }

  @Post('open')
  @RequirePermissions(S.create)
  open(@Request() req: AuthenticatedRequest, @Body() dto: OpenSessionDto) {
    return this.sessions.openSession(catalogContext(req), dto);
  }

  @Get('cashiers')
  @RequirePermissions(S.switchUser)
  cashiers(@Request() req: AuthenticatedRequest) {
    return this.sessions.cashiers(catalogContext(req));
  }

  @Get('current')
  @RequirePermissions(S.view)
  current(@Request() req: AuthenticatedRequest, @Query('config_id') configId?: string) {
    return this.sessions.currentSession(catalogContext(req), configId);
  }

  @Get()
  @RequirePermissions(S.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListSessionsQueryDto) {
    return this.sessions.list(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(S.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.sessions.getSession(catalogContext(req), id);
  }

  @Get(':id/cash-moves')
  @RequirePermissions(S.view)
  cashMoves(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.sessions.getCashMoves(catalogContext(req), id);
  }

  @Post(':id/cash-in')
  @RequirePermissions(S.create)
  cashIn(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CashMoveDto) {
    return this.sessions.cashIn(catalogContext(req), id, dto);
  }

  @Post(':id/cash-out')
  @RequirePermissions(S.create)
  cashOut(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CashMoveDto) {
    return this.sessions.cashOut(catalogContext(req), id, dto);
  }

  @Post(':id/close')
  @RequirePermissions(S.close)
  close(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CloseSessionDto) {
    return this.sessions.closeSession(catalogContext(req), id, dto);
  }

  @Post(':id/switch-user')
  @RequirePermissions(S.switchUser)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async switchUser(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SwitchUserDto,
    @Res({ passthrough: true }) reply: any,
  ) {
    const result = await this.sessions.switchUser(catalogContext(req), id, dto);
    reply.setCookie('access_token', result.access_token, this.getCookieOptions(6 * 60 * 60));
    reply.setCookie('refresh_token', result.refresh_token, this.getCookieOptions(7 * 24 * 60 * 60));
    return result;
  }

  @Post('pin')
  @RequirePermissions(S.view)
  setPin(@Request() req: AuthenticatedRequest, @Body() dto: SetPosPinDto) {
    return this.sessions.setPin(catalogContext(req), dto);
  }

  @Post('badge-code')
  @RequirePermissions(S.view)
  setBadgeCode(@Request() req: AuthenticatedRequest, @Body() dto: SetPosBadgeCodeDto) {
    return this.sessions.setBadgeCode(catalogContext(req), dto);
  }
}

@Controller('pos/orders')
@RequireModule('pos')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PosOrdersController {
  constructor(private readonly orders: PosOrderService) {}

  @Get()
  @RequirePermissions(O.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListOrdersQueryDto) {
    return this.orders.list(catalogContext(req), q);
  }

  /** Sales that MoR has not registered yet (no final receipt until the IRN arrives). */
  @Get('mor-pending')
  @RequirePermissions(O.view)
  morPending(@Request() req: AuthenticatedRequest, @Query() q: MorPendingQueryDto) {
    return this.orders.morPending(catalogContext(req), q.session_id);
  }

  @Get(':id')
  @RequirePermissions(O.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(O.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreatePosOrderDto) {
    return this.orders.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(O.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePosOrderDto) {
    return this.orders.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(O.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.delete(catalogContext(req), id);
  }

  /** The final receipt was printed (refused until MoR registered the sale). */
  @Post(':id/receipt-printed')
  @RequirePermissions(O.create)
  receiptPrinted(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.receiptPrinted(catalogContext(req), id);
  }

  @Post(':id/pay')
  @RequirePermissions(O.create)
  pay(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PayOrderDto) {
    return this.orders.pay(catalogContext(req), id, dto);
  }

  @Post(':id/refund')
  @RequirePermissions(O.create)
  refund(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RefundOrderDto) {
    return this.orders.refund(catalogContext(req), id, dto);
  }

  @Post(':id/retry-bridges')
  @RequirePermissions(O.edit)
  retryBridges(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.retryPendingBridges(catalogContext(req), id);
  }

  @Post('retry-all-bridges')
  @RequirePermissions(O.edit)
  retryAllBridges(@Request() req: AuthenticatedRequest) {
    return this.orders.retryPendingBridges(catalogContext(req));
  }
}

/** Payment gateway: Telebirr QR, card terminal. */
@Controller('pos/gateway')
@RequireModule('pos')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PosGatewayController {
  constructor(private readonly gateway: PosGatewayService) {}

  @Post('telebirr')
  @RequirePermissions(O.create)
  initiateTelebirr(@Request() req: AuthenticatedRequest, @Body() dto: InitiateGatewayPaymentDto) {
    return this.gateway.initiateTelebirrPayment(
      catalogContext(req), dto.order_id, dto.payment_method_id, dto.amount,
    );
  }

  @Post('card-terminal')
  @RequirePermissions(O.create)
  initiateCardTerminal(@Request() req: AuthenticatedRequest, @Body() dto: InitiateGatewayPaymentDto) {
    return this.gateway.initiateCardTerminalPayment(
      catalogContext(req), dto.order_id, dto.payment_method_id, dto.amount,
    );
  }

  @Get(':id/status')
  @RequirePermissions(O.view)
  checkStatus(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.gateway.checkTransactionStatus(catalogContext(req), id);
  }

  @Post(':id/cancel')
  @RequirePermissions(O.create)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.gateway.cancelTransaction(catalogContext(req), id);
  }

  @Post(':id/confirm')
  @RequirePermissions(O.create)
  confirmManually(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { gateway_ref?: string },
  ) {
    return this.gateway.confirmManually(catalogContext(req), id, body.gateway_ref);
  }
}

@Controller('pos/floors')
@RequireModule('pos')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PosFloorsController {
  constructor(private readonly pos: PosService) {}

  @Get()
  @RequirePermissions(F.view)
  list(@Request() req: AuthenticatedRequest, @Query('config_id') configId?: string) {
    return this.pos.listFloors(catalogContext(req), configId);
  }

  @Get(':id')
  @RequirePermissions(F.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.pos.getFloor(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(F.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateFloorDto) {
    return this.pos.createFloor(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(F.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateFloorDto) {
    return this.pos.updateFloor(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(F.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.pos.deleteFloor(catalogContext(req), id);
  }

  @Get(':id/tables')
  @RequirePermissions(F.view)
  tables(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.pos.listTables(catalogContext(req), id);
  }
}

@Controller('pos/tables')
@RequireModule('pos')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PosTablesController {
  constructor(private readonly pos: PosService) {}

  @Get(':id')
  @RequirePermissions(F.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.pos.getTable(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(F.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateTableDto) {
    return this.pos.createTable(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(F.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTableDto) {
    return this.pos.updateTable(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(F.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.pos.deleteTable(catalogContext(req), id);
  }
}

@Controller('pos/reports')
@RequireModule('pos')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PosReportsController {
  constructor(private readonly reports: PosReportsService) {}

  @Get('sales-summary')
  @RequirePermissions(R.view)
  salesSummary(@Request() req: AuthenticatedRequest, @Query() q: ReportQueryDto) {
    return this.reports.salesSummary(catalogContext(req), q);
  }

  @Get('z-reports')
  @RequirePermissions(R.view)
  zReports(@Request() req: AuthenticatedRequest, @Query() q: ReportQueryDto) {
    return this.reports.zReports(catalogContext(req), q);
  }

  @Get('top-products')
  @RequirePermissions(R.view)
  topProducts(@Request() req: AuthenticatedRequest, @Query() q: ReportQueryDto) {
    return this.reports.topProducts(catalogContext(req), q);
  }

  @Get('discount-audit')
  @RequirePermissions(R.view)
  discountAudit(@Request() req: AuthenticatedRequest, @Query() q: ReportQueryDto) {
    return this.reports.discountAudit(catalogContext(req), q);
  }

  @Get('hourly-sales')
  @RequirePermissions(R.view)
  hourlySales(@Request() req: AuthenticatedRequest, @Query() q: ReportQueryDto) {
    return this.reports.hourlySales(catalogContext(req), q);
  }

  @Get('export.csv')
  @RequirePermissions(R.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="pos-sales.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query() q: ReportQueryDto) {
    return this.reports.exportCsv(catalogContext(req), q);
  }

  @Get('z-reports/export.csv')
  @RequirePermissions(R.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="pos-z-reports.csv"')
  exportZReportsCsv(@Request() req: AuthenticatedRequest, @Query() q: ReportQueryDto) {
    return this.reports.exportZReportsCsv(catalogContext(req), q);
  }
}

@Controller('pos/denominations')
@RequireModule('pos')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class PosDenominationsController {
  constructor(private readonly pos: PosService) {}

  @Get()
  @RequirePermissions(S.view)
  list(@Request() req: AuthenticatedRequest, @Query('currency_code') currencyCode?: string) {
    return this.pos.listDenominations(catalogContext(req), currencyCode);
  }
}
