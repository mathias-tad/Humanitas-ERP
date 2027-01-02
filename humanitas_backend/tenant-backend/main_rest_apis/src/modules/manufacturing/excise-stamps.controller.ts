import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ExciseStampsService } from './excise-stamps.service';
import { EXCISE_STAMP_PERMISSIONS } from './manufacturing.permissions';
import {
  CreateExciseStampDto,
  UpdateExciseStampDto,
  ApplyExciseStampDto,
  ListExciseStampsQueryDto,
} from './manufacturing.dto';

@Controller('manufacturing/excise-stamps')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('manufacturing')
export class ExciseStampsController {
  constructor(private readonly exciseStamps: ExciseStampsService) {}

  @Get()
  @RequirePermissions(EXCISE_STAMP_PERMISSIONS.view)
  listStamps(@Req() req: AuthenticatedRequest, @Query() query: ListExciseStampsQueryDto) {
    return this.exciseStamps.listStamps(catalogContext(req), query);
  }

  @Post()
  @RequirePermissions(EXCISE_STAMP_PERMISSIONS.create)
  createStamp(@Req() req: AuthenticatedRequest, @Body() dto: CreateExciseStampDto) {
    return this.exciseStamps.createStamp(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(EXCISE_STAMP_PERMISSIONS.edit)
  updateStamp(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateExciseStampDto) {
    return this.exciseStamps.updateStamp(catalogContext(req), id, dto);
  }

  @Post(':id/apply')
  @RequirePermissions(EXCISE_STAMP_PERMISSIONS.apply)
  applyStamp(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ApplyExciseStampDto) {
    return this.exciseStamps.applyStamp(catalogContext(req), id, dto);
  }

  @Post(':id/void')
  @RequirePermissions(EXCISE_STAMP_PERMISSIONS.delete)
  voidStamp(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: { reason: string }) {
    return this.exciseStamps.voidStamp(catalogContext(req), id, dto.reason);
  }

  @Delete(':id')
  @RequirePermissions(EXCISE_STAMP_PERMISSIONS.delete)
  deleteStamp(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.exciseStamps.deleteStamp(catalogContext(req), id);
  }

  @Get('removals')
  @RequirePermissions(EXCISE_STAMP_PERMISSIONS.view)
  listRemovals(@Req() req: AuthenticatedRequest, @Query() query: ListExciseStampsQueryDto) {
    return this.exciseStamps.listRemovals(catalogContext(req), query);
  }

  @Post('removals')
  @RequirePermissions(EXCISE_STAMP_PERMISSIONS.create)
  createRemoval(@Req() req: AuthenticatedRequest, @Body() dto: Record<string, unknown>) {
    return this.exciseStamps.createRemoval(catalogContext(req), dto);
  }
}
