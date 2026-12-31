import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Request, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { WITHHOLDING_PERMISSIONS as W } from './invoicing.permissions';
import { WithholdingCertificatesService } from './withholding-certificates.service';
import {
  CancelCertificateDto, ConfirmCertificateDto, CreateWithholdingCertificateDto,
  ListWithholdingCertificatesQueryDto, LookupWithholdingIrnDto, UpdateWithholdingCertificateDto,
} from './withholding-certificates.dto';

@Controller('invoicing/withholding-certificates')
@RequireModule('invoicing')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class WithholdingCertificatesController {
  constructor(private readonly certs: WithholdingCertificatesService) {}

  @Get()
  @RequirePermissions(W.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListWithholdingCertificatesQueryDto) {
    return this.certs.list(catalogContext(req), q);
  }

  // Fixed paths come before ':id' (Nest matches routes in order: 'rates' was read as an id).
  /** Certificates for a specific vendor bill. */
  @Get('for-bill/:billId')
  @RequirePermissions(W.view)
  forBill(@Request() req: AuthenticatedRequest, @Param('billId', ParseUUIDPipe) billId: string) {
    return this.certs.forBill(catalogContext(req), billId);
  }

  /** Tenant-configurable withholding tax rates (Ethiopian Proclamation 979/2016 defaults). */
  @Get('rates')
  @RequirePermissions(W.view)
  listRates(@Request() req: AuthenticatedRequest) {
    return this.certs.listRates(catalogContext(req));
  }

  /**
   * What MoR holds for the supplier's invoice IRN (seller, lines, amounts), checked for withholding,
   * with the matching vendor and bill and the suggested amounts. Declared before ':id'.
   */
  @Post('lookup')
  @RequirePermissions(W.create)
  lookup(@Request() req: AuthenticatedRequest, @Body() dto: LookupWithholdingIrnDto) {
    return this.certs.lookupIrn(catalogContext(req), dto.irn);
  }

  @Get(':id')
  @RequirePermissions(W.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.certs.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(W.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateWithholdingCertificateDto) {
    return this.certs.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(W.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWithholdingCertificateDto) {
    return this.certs.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(W.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.certs.remove(catalogContext(req), id);
  }

  @Post(':id/confirm')
  @RequirePermissions(W.confirm)
  confirm(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmCertificateDto) {
    return this.certs.confirm(catalogContext(req), id, dto);
  }

  @Post(':id/send')
  @RequirePermissions(W.send)
  send(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.certs.sendToMor(catalogContext(req), id);
  }

  @Post(':id/retry')
  @RequirePermissions(W.send)
  retry(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.certs.retry(catalogContext(req), id);
  }

  @Post(':id/cancel')
  @RequirePermissions(W.cancel)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelCertificateDto) {
    return this.certs.cancel(catalogContext(req), id, dto);
  }

  /** Certificate print data: all fields needed for the vendor PDF, including RRN and QR when registered. */
  @Get(':id/print')
  @RequirePermissions(W.view)
  print(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.certs.printData(catalogContext(req), id);
  }
}
