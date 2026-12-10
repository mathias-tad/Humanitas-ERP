import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { STOCK_REQUEST_PERMISSIONS as R } from './inventory.permissions';
import { StockRequestsService } from './requests.service';
import {
  ApproveStockRequestDto, CreateStockRequestDto, ListStockRequestsQueryDto, RejectStockRequestDto, UpdateStockRequestDto,
} from './requests.dto';

/** Stock requests between warehouses (featureslist §2): one granular permission per endpoint (rule 27). */
@Controller('inventory/stock-requests')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryStockRequestsController {
  constructor(private readonly requests: StockRequestsService) {}

  @Get()
  @RequirePermissions(R.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListStockRequestsQueryDto) {
    return this.requests.list(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(R.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.requests.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(R.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateStockRequestDto) {
    return this.requests.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(R.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStockRequestDto) {
    return this.requests.update(catalogContext(req), id, dto);
  }

  @Post(':id/submit')
  @RequirePermissions(R.edit)
  submit(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.requests.submit(catalogContext(req), id);
  }

  /** Approve: decides what is sent and creates the internal transfer. */
  @Post(':id/approve')
  @RequirePermissions(R.approve)
  approve(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ApproveStockRequestDto) {
    return this.requests.approve(catalogContext(req), id, dto);
  }

  @Post(':id/reject')
  @RequirePermissions(R.approve)
  reject(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectStockRequestDto) {
    return this.requests.reject(catalogContext(req), id, dto);
  }

  @Post(':id/cancel')
  @RequirePermissions(R.cancel)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.requests.cancel(catalogContext(req), id);
  }
}
