import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ACCOUNTING_PERMISSIONS as P } from './accounting.permissions';
import { TaxDeclarationsService } from './tax-declarations.service';
import {
  FileTaxDeclarationDto, TaxDeclarationDto, TaxDeclarationsQueryDto, TaxDocumentsQueryDto, TaxExportQueryDto, TaxPeriodQueryDto,
} from './accounting.dto';

/** VAT and withholding declarations (featureslist §6). Reading needs the reports permission; drafts and filing their own. */
@Controller('accounting/tax-declarations')
@RequireModule('accounting')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class TaxDeclarationsController {
  constructor(private readonly tax: TaxDeclarationsService) {}

  @Get()
  @RequirePermissions(P.view_reports)
  list(@Request() req: AuthenticatedRequest, @Query() q: TaxDeclarationsQueryDto) {
    return this.tax.list(catalogContext(req), q);
  }

  @Get('vat')
  @RequirePermissions(P.view_reports)
  vat(@Request() req: AuthenticatedRequest, @Query() q: TaxPeriodQueryDto) {
    return this.tax.vat(catalogContext(req), q);
  }

  @Get('withholding')
  @RequirePermissions(P.view_reports)
  withholding(@Request() req: AuthenticatedRequest, @Query() q: TaxPeriodQueryDto) {
    return this.tax.withholding(catalogContext(req), q);
  }

  @Get('tot')
  @RequirePermissions(P.view_reports)
  tot(@Request() req: AuthenticatedRequest, @Query() q: TaxPeriodQueryDto) {
    return this.tax.tot(catalogContext(req), q);
  }

  @Get('excise')
  @RequirePermissions(P.view_reports)
  excise(@Request() req: AuthenticatedRequest, @Query() q: TaxPeriodQueryDto) {
    return this.tax.excise(catalogContext(req), q);
  }

  @Get('profit-tax')
  @RequirePermissions(P.view_reports)
  profitTax(@Request() req: AuthenticatedRequest, @Query() q: TaxPeriodQueryDto) {
    return this.tax.profitTax(catalogContext(req), q);
  }

  @Get('documents')
  @RequirePermissions(P.view_reports)
  documents(@Request() req: AuthenticatedRequest, @Query() q: TaxDocumentsQueryDto) {
    return this.tax.documents(catalogContext(req), q);
  }

  @Get('export.csv')
  @RequirePermissions(P.export_reports)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="tax-declaration.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query() q: TaxExportQueryDto) {
    return this.tax.exportCsv(catalogContext(req), q);
  }

  @Post()
  @RequirePermissions(P.manage_tax)
  save(@Request() req: AuthenticatedRequest, @Body() dto: TaxDeclarationDto) {
    return this.tax.save(catalogContext(req), dto);
  }

  @Get(':id')
  @RequirePermissions(P.view_reports)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.tax.get(catalogContext(req), id);
  }

  @Post(':id/file')
  @RequirePermissions(P.file_tax)
  file(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FileTaxDeclarationDto) {
    return this.tax.file(catalogContext(req), id, dto);
  }

  @Post(':id/reopen')
  @RequirePermissions(P.file_tax)
  reopen(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.tax.reopen(catalogContext(req), id);
  }

  @Delete(':id')
  @RequirePermissions(P.manage_tax)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.tax.remove(catalogContext(req), id);
  }
}
