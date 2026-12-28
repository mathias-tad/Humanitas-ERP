import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { QUALITY_CHECK_PERMISSIONS as QC, QUALITY_CONTROL_POINT_PERMISSIONS as QP } from './manufacturing.permissions';
import { QualityService } from './quality.service';
import {
  CreateQualityControlPointDto,
  ListQualityChecksQueryDto,
  ListQualityControlPointsQueryDto,
  RecordQualityCheckDto,
  UpdateQualityControlPointDto,
} from './manufacturing.dto';

@Controller('manufacturing/quality')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class QualityController {
  constructor(private readonly quality: QualityService) {}

  @Get('control-points')
  @RequirePermissions(QP.view)
  listPoints(@Request() req: AuthenticatedRequest, @Query() q: ListQualityControlPointsQueryDto) {
    return this.quality.listPoints(catalogContext(req), q);
  }

  @Get('control-points/:id')
  @RequirePermissions(QP.view)
  getPoint(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.quality.getPoint(catalogContext(req), id);
  }

  @Post('control-points')
  @RequirePermissions(QP.create)
  createPoint(@Request() req: AuthenticatedRequest, @Body() dto: CreateQualityControlPointDto) {
    return this.quality.createPoint(catalogContext(req), dto);
  }

  @Patch('control-points/:id')
  @RequirePermissions(QP.edit)
  updatePoint(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateQualityControlPointDto) {
    return this.quality.updatePoint(catalogContext(req), id, dto);
  }

  @Delete('control-points/:id')
  @RequirePermissions(QP.delete)
  archivePoint(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.quality.archivePoint(catalogContext(req), id);
  }

  @Get('checks')
  @RequirePermissions(QC.view)
  listChecks(@Request() req: AuthenticatedRequest, @Query() q: ListQualityChecksQueryDto) {
    return this.quality.listChecks(catalogContext(req), q);
  }

  @Post('checks')
  @RequirePermissions(QC.create)
  recordCheck(@Request() req: AuthenticatedRequest, @Body() dto: RecordQualityCheckDto) {
    return this.quality.recordCheck(catalogContext(req), dto);
  }
}
