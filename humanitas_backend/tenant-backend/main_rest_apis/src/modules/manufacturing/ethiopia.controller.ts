import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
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
import { EthiopiaManufacturingService } from './ethiopia.service';
import {
  PRODUCTION_CERT_PERMISSIONS,
  LABEL_TEMPLATE_PERMISSIONS,
  LOCAL_UNIT_PERMISSIONS,
} from './manufacturing.permissions';
import {
  CreateProductionCertificateDto,
  UpdateProductionCertificateDto,
  ListProductionCertificatesQueryDto,
  CreateLabelTemplateDto,
  UpdateLabelTemplateDto,
  ListLabelTemplatesQueryDto,
  CreateLocalUnitDto,
  UpdateLocalUnitDto,
  ListLocalUnitsQueryDto,
} from './manufacturing.dto';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';

@Controller('manufacturing/ethiopia')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('manufacturing')
export class EthiopiaController {
  constructor(
    private readonly eth: EthiopiaManufacturingService,
  ) {}

  // ── Production Certificates ──────────────────────────────────────────

  @Get('certificates')
  @RequirePermissions(PRODUCTION_CERT_PERMISSIONS.view)
  listCertificates(@Req() req: AuthenticatedRequest, @Query() query: ListProductionCertificatesQueryDto) {
    return this.eth.listCertificates(catalogContext(req), query);
  }

  @Post('certificates')
  @RequirePermissions(PRODUCTION_CERT_PERMISSIONS.create)
  createCertificate(@Req() req: AuthenticatedRequest, @Body() dto: CreateProductionCertificateDto) {
    return this.eth.createCertificate(catalogContext(req), dto);
  }

  @Patch('certificates/:id')
  @RequirePermissions(PRODUCTION_CERT_PERMISSIONS.edit)
  updateCertificate(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() dto: UpdateProductionCertificateDto) {
    return this.eth.updateCertificate(catalogContext(req), id, dto);
  }

  // ── Label Templates ──────────────────────────────────────────────────

  @Get('label-templates')
  @RequirePermissions(LABEL_TEMPLATE_PERMISSIONS.view)
  listLabelTemplates(@Req() req: AuthenticatedRequest, @Query() query: ListLabelTemplatesQueryDto) {
    return this.eth.listLabelTemplates(catalogContext(req), query);
  }

  @Post('label-templates')
  @RequirePermissions(LABEL_TEMPLATE_PERMISSIONS.create)
  createLabelTemplate(@Req() req: AuthenticatedRequest, @Body() dto: CreateLabelTemplateDto) {
    return this.eth.createLabelTemplate(catalogContext(req), dto);
  }

  @Patch('label-templates/:id')
  @RequirePermissions(LABEL_TEMPLATE_PERMISSIONS.edit)
  updateLabelTemplate(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() dto: UpdateLabelTemplateDto) {
    return this.eth.updateLabelTemplate(catalogContext(req), id, dto);
  }

  @Delete('label-templates/:id')
  @RequirePermissions(LABEL_TEMPLATE_PERMISSIONS.delete)
  deleteLabelTemplate(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.eth.deleteLabelTemplate(catalogContext(req), id);
  }

  // ── Local Units ──────────────────────────────────────────────────────

  @Get('local-units')
  @RequirePermissions(LOCAL_UNIT_PERMISSIONS.view)
  listLocalUnits(@Req() req: AuthenticatedRequest, @Query() query: ListLocalUnitsQueryDto) {
    return this.eth.listLocalUnits(catalogContext(req), query);
  }

  @Post('local-units')
  @RequirePermissions(LOCAL_UNIT_PERMISSIONS.create)
  createLocalUnit(@Req() req: AuthenticatedRequest, @Body() dto: CreateLocalUnitDto) {
    return this.eth.createLocalUnit(catalogContext(req), dto);
  }

  @Patch('local-units/:id')
  @RequirePermissions(LOCAL_UNIT_PERMISSIONS.edit)
  updateLocalUnit(@Req() req: AuthenticatedRequest, @Param('id') id: string, @Body() dto: UpdateLocalUnitDto) {
    return this.eth.updateLocalUnit(catalogContext(req), id, dto);
  }

  @Delete('local-units/:id')
  @RequirePermissions(LOCAL_UNIT_PERMISSIONS.delete)
  deleteLocalUnit(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.eth.deleteLocalUnit(catalogContext(req), id);
  }
}
