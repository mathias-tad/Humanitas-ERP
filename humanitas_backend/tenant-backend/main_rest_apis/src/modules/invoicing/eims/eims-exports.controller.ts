import { Controller, Get, Query, Request, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../../common/types/authenticated-request';
import { catalogContext } from '../../../common/records/record-context';
import { EIMS_PERMISSIONS as E } from '../invoicing.permissions';
import { EimsExportsService } from './eims-exports.service';
import { EimsAuditExportQueryDto } from './eims.dto';

type Reply = { header(name: string, value: string): unknown };

/** The MoR auditor export and the taxpayer's full data export (featureslist §39). */
@Controller('invoicing/e-invoicing/exports')
@RequireModule('einvoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class EimsExportsController {
  constructor(private readonly exports: EimsExportsService) {}

  @Get('audit.zip')
  @RequirePermissions(E.auditExport)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async audit(@Request() req: AuthenticatedRequest, @Query() q: EimsAuditExportQueryDto, @Res({ passthrough: true }) res: Reply) {
    const f = await this.exports.auditorExport(catalogContext(req), q);
    res.header('Content-Type', 'application/zip');
    res.header('Content-Disposition', `attachment; filename="${f.name}"`);
    return f.body;
  }

  @Get('taxpayer-data.zip')
  @RequirePermissions(E.dataExport)
  @Throttle({ default: { limit: 2, ttl: 300_000 } })
  async taxpayer(@Request() req: AuthenticatedRequest, @Res({ passthrough: true }) res: Reply) {
    const f = await this.exports.taxpayerExport(catalogContext(req));
    res.header('Content-Type', 'application/zip');
    res.header('Content-Disposition', `attachment; filename="${f.name}"`);
    return f.body;
  }
}
