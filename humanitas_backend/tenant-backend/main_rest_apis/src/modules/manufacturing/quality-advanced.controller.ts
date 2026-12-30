import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import {
  NON_CONFORMANCE_PERMISSIONS as NC,
  CAPA_PERMISSIONS as CAPA,
  AQL_PERMISSIONS as AQL,
  SPC_PERMISSIONS as SPC,
  BATCH_GENEALOGY_PERMISSIONS as BG,
} from './manufacturing.permissions';
import { QualityAdvancedService } from './quality-advanced.service';
import {
  CreateNonConformanceDto,
  UpdateNonConformanceDto,
  ListNonConformancesQueryDto,
  CreateCapaDto,
  UpdateCapaDto,
  ListCapaQueryDto,
  CreateAqlPlanDto,
  UpdateAqlPlanDto,
  ListAqlPlansQueryDto,
  RecordSpcMeasurementDto,
  ListSpcQueryDto,
  CreateBatchGenealogyDto,
  ListBatchGenealogyQueryDto,
} from './manufacturing.dto';

@Controller('manufacturing/quality-advanced')
@RequireModule('manufacturing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class QualityAdvancedController {
  constructor(private readonly qa: QualityAdvancedService) {}

  // ── Non-Conformances ───────────────────────────────────────────────────

  @Get('non-conformances')
  @RequirePermissions(NC.view)
  listNonConformances(@Request() req: AuthenticatedRequest, @Query() q: ListNonConformancesQueryDto) {
    return this.qa.listNonConformances(catalogContext(req), q);
  }

  @Get('non-conformances/:id')
  @RequirePermissions(NC.view)
  getNonConformance(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.qa.getNonConformance(catalogContext(req), id);
  }

  @Post('non-conformances')
  @RequirePermissions(NC.create)
  createNonConformance(@Request() req: AuthenticatedRequest, @Body() dto: CreateNonConformanceDto) {
    return this.qa.createNonConformance(catalogContext(req), dto);
  }

  @Patch('non-conformances/:id')
  @RequirePermissions(NC.edit)
  updateNonConformance(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateNonConformanceDto) {
    return this.qa.updateNonConformance(catalogContext(req), id, dto);
  }

  // ── CAPA ───────────────────────────────────────────────────────────────

  @Get('capa')
  @RequirePermissions(CAPA.view)
  listCapa(@Request() req: AuthenticatedRequest, @Query() q: ListCapaQueryDto) {
    return this.qa.listCapa(catalogContext(req), q);
  }

  @Get('capa/:id')
  @RequirePermissions(CAPA.view)
  getCapa(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.qa.getCapa(catalogContext(req), id);
  }

  @Post('capa')
  @RequirePermissions(CAPA.create)
  createCapa(@Request() req: AuthenticatedRequest, @Body() dto: CreateCapaDto) {
    return this.qa.createCapa(catalogContext(req), dto);
  }

  @Patch('capa/:id')
  @RequirePermissions(CAPA.edit)
  updateCapa(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCapaDto) {
    return this.qa.updateCapa(catalogContext(req), id, dto);
  }

  // ── AQL Sampling Plans ─────────────────────────────────────────────────

  @Get('aql-plans')
  @RequirePermissions(AQL.view)
  listAqlPlans(@Request() req: AuthenticatedRequest, @Query() q: ListAqlPlansQueryDto) {
    return this.qa.listAqlPlans(catalogContext(req), q);
  }

  @Post('aql-plans')
  @RequirePermissions(AQL.create)
  createAqlPlan(@Request() req: AuthenticatedRequest, @Body() dto: CreateAqlPlanDto) {
    return this.qa.createAqlPlan(catalogContext(req), dto);
  }

  @Patch('aql-plans/:id')
  @RequirePermissions(AQL.edit)
  updateAqlPlan(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAqlPlanDto) {
    return this.qa.updateAqlPlan(catalogContext(req), id, dto);
  }

  @Delete('aql-plans/:id')
  @RequirePermissions(AQL.delete)
  deleteAqlPlan(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.qa.deleteAqlPlan(catalogContext(req), id);
  }

  // ── SPC ────────────────────────────────────────────────────────────────

  @Get('spc')
  @RequirePermissions(SPC.view)
  listSpcMeasurements(@Request() req: AuthenticatedRequest, @Query() q: ListSpcQueryDto) {
    return this.qa.listSpcMeasurements(catalogContext(req), q);
  }

  @Post('spc')
  @RequirePermissions(SPC.record)
  recordSpcMeasurement(@Request() req: AuthenticatedRequest, @Body() dto: RecordSpcMeasurementDto) {
    return this.qa.recordSpcMeasurement(catalogContext(req), dto);
  }

  @Get('spc/stats/:controlPointId')
  @RequirePermissions(SPC.view)
  getSpcStats(@Request() req: AuthenticatedRequest, @Param('controlPointId', ParseUUIDPipe) controlPointId: string) {
    return this.qa.getSpcStats(catalogContext(req), controlPointId);
  }

  // ── Batch Genealogy ────────────────────────────────────────────────────

  @Get('batch-genealogy')
  @RequirePermissions(BG.view)
  listBatchGenealogy(@Request() req: AuthenticatedRequest, @Query() q: ListBatchGenealogyQueryDto) {
    return this.qa.listBatchGenealogy(catalogContext(req), q);
  }

  @Post('batch-genealogy')
  @RequirePermissions(BG.create)
  createGenealogyLink(@Request() req: AuthenticatedRequest, @Body() dto: CreateBatchGenealogyDto) {
    return this.qa.createGenealogyLink(catalogContext(req), dto);
  }

  @Get('batch-genealogy/trace/:lotId')
  @RequirePermissions(BG.view)
  getLotTrace(@Request() req: AuthenticatedRequest, @Param('lotId', ParseUUIDPipe) lotId: string) {
    return this.qa.getLotTrace(catalogContext(req), lotId);
  }
}
