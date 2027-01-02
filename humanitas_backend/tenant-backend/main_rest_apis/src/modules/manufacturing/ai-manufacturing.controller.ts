import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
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
import { AiManufacturingService } from './ai-manufacturing.service';
import {
  AI_PLANNING_PERMISSIONS,
  AI_QUALITY_PERMISSIONS,
} from './manufacturing.permissions';
import {
  CreateAiPlanningRunDto,
  ListAiPlanningRunsQueryDto,
  CreateAiQualityAnalysisDto,
  ListAiQualityAnalysesQueryDto,
} from './manufacturing.dto';

@Controller('manufacturing/ai')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('manufacturing')
export class AiManufacturingController {
  constructor(private readonly ai: AiManufacturingService) {}

  // ── AI Planning ───────────────────────────────────────────────────────

  @Get('planning')
  @RequirePermissions(AI_PLANNING_PERMISSIONS.view)
  listPlanningRuns(@Req() req: AuthenticatedRequest, @Query() query: ListAiPlanningRunsQueryDto) {
    return this.ai.listPlanningRuns(catalogContext(req), query);
  }

  @Post('planning')
  @RequirePermissions(AI_PLANNING_PERMISSIONS.run)
  createPlanningRun(@Req() req: AuthenticatedRequest, @Body() dto: CreateAiPlanningRunDto) {
    return this.ai.createPlanningRun(catalogContext(req), dto);
  }

  @Get('planning/:id')
  @RequirePermissions(AI_PLANNING_PERMISSIONS.view)
  getPlanningRun(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.ai.getPlanningRun(catalogContext(req), id);
  }

  // ── AI Quality ────────────────────────────────────────────────────────

  @Get('quality')
  @RequirePermissions(AI_QUALITY_PERMISSIONS.view)
  listQualityAnalyses(@Req() req: AuthenticatedRequest, @Query() query: ListAiQualityAnalysesQueryDto) {
    return this.ai.listQualityAnalyses(catalogContext(req), query);
  }

  @Post('quality')
  @RequirePermissions(AI_QUALITY_PERMISSIONS.run)
  createQualityAnalysis(@Req() req: AuthenticatedRequest, @Body() dto: CreateAiQualityAnalysisDto) {
    return this.ai.createQualityAnalysis(catalogContext(req), dto);
  }

  @Get('quality/:id')
  @RequirePermissions(AI_QUALITY_PERMISSIONS.view)
  getQualityAnalysis(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.ai.getQualityAnalysis(catalogContext(req), id);
  }
}
