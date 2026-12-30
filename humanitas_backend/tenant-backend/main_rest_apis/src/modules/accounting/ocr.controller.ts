import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { OcrService } from './ocr.service';

const P = {
  view: 'view_ocr_scans',
  create: 'create_ocr_scans',
  edit: 'edit_ocr_scans',
  delete: 'delete_ocr_scans',
};

@Controller('accounting/ocr')
@RequireModule('accounting')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class OcrController {
  constructor(private readonly ocr: OcrService) {}

  @Get('scans')
  @RequirePermissions(P.view)
  listScans(@Request() req: AuthenticatedRequest, @Query() q: { status?: string; page?: string; limit?: string }) {
    return this.ocr.listScans(catalogContext(req), {
      status: q.status, page: q.page ? Number(q.page) : undefined, limit: q.limit ? Number(q.limit) : undefined,
    });
  }

  @Get('scans/:id')
  @RequirePermissions(P.view)
  getScan(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.ocr.getScan(catalogContext(req), id);
  }

  @Post('scans')
  @RequirePermissions(P.create)
  createScan(@Request() req: AuthenticatedRequest, @Body() dto: { file_name: string; file_path?: string; file_size?: number; mime_type?: string }) {
    return this.ocr.createScan(catalogContext(req), dto);
  }

  @Patch('scans/:id')
  @RequirePermissions(P.edit)
  updateScan(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: Record<string, unknown>) {
    return this.ocr.updateScanResults(catalogContext(req), id, dto as any);
  }

  @Post('scans/:id/lines')
  @RequirePermissions(P.edit)
  saveLines(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: { lines: unknown[] }) {
    return this.ocr.saveLines(catalogContext(req), id, dto.lines as any[]);
  }

  @Post('scans/:id/confirm')
  @RequirePermissions(P.edit)
  confirmScan(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.ocr.confirmScan(catalogContext(req), id);
  }

  @Delete('scans/:id')
  @RequirePermissions(P.delete)
  deleteScan(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.ocr.deleteScan(catalogContext(req), id);
  }
}
