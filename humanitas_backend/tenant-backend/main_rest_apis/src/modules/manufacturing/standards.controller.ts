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
import { StandardsService } from './standards.service';
import {
  PRODUCT_STANDARD_PERMISSIONS,
  ES_MARK_PERMISSIONS,
  CONFORMITY_CERT_PERMISSIONS,
  METROLOGY_PERMISSIONS,
  ACCREDITED_LAB_PERMISSIONS,
} from './manufacturing.permissions';
import {
  CreateProductStandardDto,
  UpdateProductStandardDto,
  ListProductStandardsQueryDto,
  CreateEsMarkAuthorizationDto,
  UpdateEsMarkAuthorizationDto,
  ListEsMarkAuthorizationsQueryDto,
  CreateConformityCertificateDto,
  UpdateConformityCertificateDto,
  ListConformityCertificatesQueryDto,
  CreateMetrologyRecordDto,
  UpdateMetrologyRecordDto,
  ListMetrologyRecordsQueryDto,
  CreateAccreditedLabResultDto,
  UpdateAccreditedLabResultDto,
  ListAccreditedLabResultsQueryDto,
} from './manufacturing.dto';

@Controller('manufacturing/standards')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('manufacturing')
export class StandardsController {
  constructor(private readonly standards: StandardsService) {}

  // ── Product Standards ─────────────────────────────────────────────────

  @Get('product-standards')
  @RequirePermissions(PRODUCT_STANDARD_PERMISSIONS.view)
  listProductStandards(@Req() req: AuthenticatedRequest, @Query() query: ListProductStandardsQueryDto) {
    return this.standards.listProductStandards(catalogContext(req), query);
  }

  @Post('product-standards')
  @RequirePermissions(PRODUCT_STANDARD_PERMISSIONS.create)
  createProductStandard(@Req() req: AuthenticatedRequest, @Body() dto: CreateProductStandardDto) {
    return this.standards.createProductStandard(catalogContext(req), dto);
  }

  @Patch('product-standards/:id')
  @RequirePermissions(PRODUCT_STANDARD_PERMISSIONS.edit)
  updateProductStandard(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProductStandardDto) {
    return this.standards.updateProductStandard(catalogContext(req), id, dto);
  }

  @Delete('product-standards/:id')
  @RequirePermissions(PRODUCT_STANDARD_PERMISSIONS.delete)
  deleteProductStandard(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.standards.deleteProductStandard(catalogContext(req), id);
  }

  // ── ES Mark Authorizations ────────────────────────────────────────────

  @Get('es-mark-authorizations')
  @RequirePermissions(ES_MARK_PERMISSIONS.view)
  listEsMarkAuthorizations(@Req() req: AuthenticatedRequest, @Query() query: ListEsMarkAuthorizationsQueryDto) {
    return this.standards.listEsMarkAuthorizations(catalogContext(req), query);
  }

  @Post('es-mark-authorizations')
  @RequirePermissions(ES_MARK_PERMISSIONS.create)
  createEsMarkAuthorization(@Req() req: AuthenticatedRequest, @Body() dto: CreateEsMarkAuthorizationDto) {
    return this.standards.createEsMarkAuthorization(catalogContext(req), dto);
  }

  @Patch('es-mark-authorizations/:id')
  @RequirePermissions(ES_MARK_PERMISSIONS.edit)
  updateEsMarkAuthorization(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEsMarkAuthorizationDto) {
    return this.standards.updateEsMarkAuthorization(catalogContext(req), id, dto);
  }

  // ── Conformity Certificates ───────────────────────────────────────────

  @Get('conformity-certificates')
  @RequirePermissions(CONFORMITY_CERT_PERMISSIONS.view)
  listConformityCertificates(@Req() req: AuthenticatedRequest, @Query() query: ListConformityCertificatesQueryDto) {
    return this.standards.listConformityCertificates(catalogContext(req), query);
  }

  @Post('conformity-certificates')
  @RequirePermissions(CONFORMITY_CERT_PERMISSIONS.create)
  createConformityCertificate(@Req() req: AuthenticatedRequest, @Body() dto: CreateConformityCertificateDto) {
    return this.standards.createConformityCertificate(catalogContext(req), dto);
  }

  @Patch('conformity-certificates/:id')
  @RequirePermissions(CONFORMITY_CERT_PERMISSIONS.edit)
  updateConformityCertificate(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateConformityCertificateDto) {
    return this.standards.updateConformityCertificate(catalogContext(req), id, dto);
  }

  @Delete('conformity-certificates/:id')
  @RequirePermissions(CONFORMITY_CERT_PERMISSIONS.delete)
  deleteConformityCertificate(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.standards.deleteConformityCertificate(catalogContext(req), id);
  }

  // ── Metrology Records ─────────────────────────────────────────────────

  @Get('metrology-records')
  @RequirePermissions(METROLOGY_PERMISSIONS.view)
  listMetrologyRecords(@Req() req: AuthenticatedRequest, @Query() query: ListMetrologyRecordsQueryDto) {
    return this.standards.listMetrologyRecords(catalogContext(req), query);
  }

  @Post('metrology-records')
  @RequirePermissions(METROLOGY_PERMISSIONS.create)
  createMetrologyRecord(@Req() req: AuthenticatedRequest, @Body() dto: CreateMetrologyRecordDto) {
    return this.standards.createMetrologyRecord(catalogContext(req), dto);
  }

  @Patch('metrology-records/:id')
  @RequirePermissions(METROLOGY_PERMISSIONS.edit)
  updateMetrologyRecord(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateMetrologyRecordDto) {
    return this.standards.updateMetrologyRecord(catalogContext(req), id, dto);
  }

  // ── Accredited Lab Results ────────────────────────────────────────────

  @Get('accredited-lab-results')
  @RequirePermissions(ACCREDITED_LAB_PERMISSIONS.view)
  listAccreditedLabResults(@Req() req: AuthenticatedRequest, @Query() query: ListAccreditedLabResultsQueryDto) {
    return this.standards.listAccreditedLabResults(catalogContext(req), query);
  }

  @Post('accredited-lab-results')
  @RequirePermissions(ACCREDITED_LAB_PERMISSIONS.create)
  createAccreditedLabResult(@Req() req: AuthenticatedRequest, @Body() dto: CreateAccreditedLabResultDto) {
    return this.standards.createAccreditedLabResult(catalogContext(req), dto);
  }

  @Patch('accredited-lab-results/:id')
  @RequirePermissions(ACCREDITED_LAB_PERMISSIONS.edit)
  updateAccreditedLabResult(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAccreditedLabResultDto) {
    return this.standards.updateAccreditedLabResult(catalogContext(req), id, dto);
  }
}
