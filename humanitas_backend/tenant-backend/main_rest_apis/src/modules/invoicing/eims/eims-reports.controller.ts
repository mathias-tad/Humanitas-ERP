import { Controller, Get, Query, Request, Res, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../../common/types/authenticated-request';
import { catalogContext } from '../../../common/records/record-context';
import { EIMS_PERMISSIONS as E } from '../invoicing.permissions';
import { EimsReportsService } from './eims-reports.service';
import { EimsDailyQueryDto, EimsRegisterQueryDto } from './eims.dto';

/** Fastify's reply (the API runs on Fastify: header(), not setHeader()). */
type Reply = { header(name: string, value: string): unknown };

/** The e-invoice register and the daily X/Z summary per source system (featureslist §39). */
@Controller('invoicing/e-invoicing/reports')
@RequireModule('einvoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class EimsReportsController {
  constructor(private readonly reports: EimsReportsService) {}

  @Get('register')
  @RequirePermissions(E.reports)
  register(@Request() req: AuthenticatedRequest, @Query() q: EimsRegisterQueryDto) {
    return this.reports.register(catalogContext(req), q);
  }

  @Get('register/export.csv')
  @RequirePermissions(E.exportReports)
  async registerCsv(@Request() req: AuthenticatedRequest, @Query() q: EimsRegisterQueryDto, @Res({ passthrough: true }) res: Reply) {
    const f = await this.reports.registerExport(catalogContext(req), q, 'csv');
    res.header('Content-Type', f.type);
    res.header('Content-Disposition', `attachment; filename="${f.name}"`);
    return f.body;
  }

  @Get('register/export.xlsx')
  @RequirePermissions(E.exportReports)
  async registerXlsx(@Request() req: AuthenticatedRequest, @Query() q: EimsRegisterQueryDto, @Res({ passthrough: true }) res: Reply) {
    const f = await this.reports.registerExport(catalogContext(req), q, 'xlsx');
    res.header('Content-Type', f.type);
    res.header('Content-Disposition', `attachment; filename="${f.name}"`);
    return f.body;
  }

  @Get('daily')
  @RequirePermissions(E.reports)
  daily(@Request() req: AuthenticatedRequest, @Query() q: EimsDailyQueryDto) {
    return this.reports.daily(catalogContext(req), q);
  }
}
