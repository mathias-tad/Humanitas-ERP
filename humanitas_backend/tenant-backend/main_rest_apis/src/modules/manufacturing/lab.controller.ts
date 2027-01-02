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
import { LabService } from './lab.service';
import {
  LAB_TEST_METHOD_PERMISSIONS,
  LAB_SPECIFICATION_PERMISSIONS,
  STABILITY_STUDY_PERMISSIONS,
  RETAINED_SAMPLE_PERMISSIONS,
} from './manufacturing.permissions';
import {
  CreateLabTestMethodDto,
  UpdateLabTestMethodDto,
  ListLabTestMethodsQueryDto,
  CreateLabSpecificationDto,
  UpdateLabSpecificationDto,
  ListLabSpecificationsQueryDto,
  CreateStabilityStudyDto,
  UpdateStabilityStudyDto,
  ListStabilityStudiesQueryDto,
  CreateStabilityResultDto,
  ListStabilityResultsQueryDto,
  CreateRetainedSampleDto,
  UpdateRetainedSampleDto,
  ListRetainedSamplesQueryDto,
} from './manufacturing.dto';

@Controller('manufacturing/lab')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('manufacturing')
export class LabController {
  constructor(private readonly lab: LabService) {}

  // ── Test Methods ──────────────────────────────────────────────────────

  @Get('test-methods')
  @RequirePermissions(LAB_TEST_METHOD_PERMISSIONS.view)
  listTestMethods(@Req() req: AuthenticatedRequest, @Query() query: ListLabTestMethodsQueryDto) {
    return this.lab.listTestMethods(catalogContext(req), query);
  }

  @Post('test-methods')
  @RequirePermissions(LAB_TEST_METHOD_PERMISSIONS.create)
  createTestMethod(@Req() req: AuthenticatedRequest, @Body() dto: CreateLabTestMethodDto) {
    return this.lab.createTestMethod(catalogContext(req), dto);
  }

  @Patch('test-methods/:id')
  @RequirePermissions(LAB_TEST_METHOD_PERMISSIONS.edit)
  updateTestMethod(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLabTestMethodDto) {
    return this.lab.updateTestMethod(catalogContext(req), id, dto);
  }

  @Delete('test-methods/:id')
  @RequirePermissions(LAB_TEST_METHOD_PERMISSIONS.delete)
  deleteTestMethod(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.lab.deleteTestMethod(catalogContext(req), id);
  }

  // ── Specifications ────────────────────────────────────────────────────

  @Get('specifications')
  @RequirePermissions(LAB_SPECIFICATION_PERMISSIONS.view)
  listSpecifications(@Req() req: AuthenticatedRequest, @Query() query: ListLabSpecificationsQueryDto) {
    return this.lab.listSpecifications(catalogContext(req), query);
  }

  @Post('specifications')
  @RequirePermissions(LAB_SPECIFICATION_PERMISSIONS.create)
  createSpecification(@Req() req: AuthenticatedRequest, @Body() dto: CreateLabSpecificationDto) {
    return this.lab.createSpecification(catalogContext(req), dto);
  }

  @Patch('specifications/:id')
  @RequirePermissions(LAB_SPECIFICATION_PERMISSIONS.edit)
  updateSpecification(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLabSpecificationDto) {
    return this.lab.updateSpecification(catalogContext(req), id, dto);
  }

  @Delete('specifications/:id')
  @RequirePermissions(LAB_SPECIFICATION_PERMISSIONS.delete)
  deleteSpecification(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.lab.deleteSpecification(catalogContext(req), id);
  }

  // ── Stability Studies ─────────────────────────────────────────────────

  @Get('stability-studies')
  @RequirePermissions(STABILITY_STUDY_PERMISSIONS.view)
  listStudies(@Req() req: AuthenticatedRequest, @Query() query: ListStabilityStudiesQueryDto) {
    return this.lab.listStudies(catalogContext(req), query);
  }

  @Post('stability-studies')
  @RequirePermissions(STABILITY_STUDY_PERMISSIONS.create)
  createStudy(@Req() req: AuthenticatedRequest, @Body() dto: CreateStabilityStudyDto) {
    return this.lab.createStudy(catalogContext(req), dto);
  }

  @Patch('stability-studies/:id')
  @RequirePermissions(STABILITY_STUDY_PERMISSIONS.edit)
  updateStudy(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStabilityStudyDto) {
    return this.lab.updateStudy(catalogContext(req), id, dto);
  }

  @Delete('stability-studies/:id')
  @RequirePermissions(STABILITY_STUDY_PERMISSIONS.delete)
  deleteStudy(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.lab.deleteStudy(catalogContext(req), id);
  }

  // ── Stability Results ─────────────────────────────────────────────────

  @Get('stability-results')
  @RequirePermissions(STABILITY_STUDY_PERMISSIONS.view)
  listStudyResults(@Req() req: AuthenticatedRequest, @Query() query: ListStabilityResultsQueryDto) {
    return this.lab.listStudyResults(catalogContext(req), query);
  }

  @Post('stability-results')
  @RequirePermissions(STABILITY_STUDY_PERMISSIONS.edit)
  addStudyResult(@Req() req: AuthenticatedRequest, @Body() dto: CreateStabilityResultDto) {
    return this.lab.addStudyResult(catalogContext(req), dto);
  }

  // ── Retained Samples ──────────────────────────────────────────────────

  @Get('retained-samples')
  @RequirePermissions(RETAINED_SAMPLE_PERMISSIONS.view)
  listSamples(@Req() req: AuthenticatedRequest, @Query() query: ListRetainedSamplesQueryDto) {
    return this.lab.listSamples(catalogContext(req), query);
  }

  @Post('retained-samples')
  @RequirePermissions(RETAINED_SAMPLE_PERMISSIONS.create)
  createSample(@Req() req: AuthenticatedRequest, @Body() dto: CreateRetainedSampleDto) {
    return this.lab.createSample(catalogContext(req), dto);
  }

  @Patch('retained-samples/:id')
  @RequirePermissions(RETAINED_SAMPLE_PERMISSIONS.edit)
  updateSample(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRetainedSampleDto) {
    return this.lab.updateSample(catalogContext(req), id, dto);
  }

  @Delete('retained-samples/:id')
  @RequirePermissions(RETAINED_SAMPLE_PERMISSIONS.delete)
  deleteSample(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.lab.deleteSample(catalogContext(req), id);
  }
}
