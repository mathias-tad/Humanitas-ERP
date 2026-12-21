import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ACCOUNTING_PERMISSIONS as P } from './accounting.permissions';
import { ReceivablesService } from './receivables.service';
import { AgedQueryDto, FollowupActionDto, FollowupsQueryDto, SaveFollowupLevelsDto, StatementQueryDto } from './receivables.dto';

/** Aged receivables and payables, partner statements, payment follow-up (featureslist §6). One permission per endpoint. */
@Controller('accounting')
@RequireModule('accounting')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class ReceivablesController {
  constructor(private readonly receivables: ReceivablesService) {}

  @Get('reports/aged')
  @RequirePermissions(P.view_reports)
  aged(@Request() req: AuthenticatedRequest, @Query() q: AgedQueryDto) {
    return this.receivables.aged(catalogContext(req), q);
  }

  @Get('reports/aged/export.csv')
  @RequirePermissions(P.export_reports)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  agedCsv(@Request() req: AuthenticatedRequest, @Query() q: AgedQueryDto) {
    return this.receivables.agedCsv(catalogContext(req), q);
  }

  @Get('statements/:partnerId')
  @RequirePermissions(P.view_reports)
  statement(@Request() req: AuthenticatedRequest, @Param('partnerId', ParseUUIDPipe) partnerId: string, @Query() q: StatementQueryDto) {
    return this.receivables.statement(catalogContext(req), partnerId, q);
  }

  @Get('follow-ups')
  @RequirePermissions(P.view_reports)
  followups(@Request() req: AuthenticatedRequest, @Query() q: FollowupsQueryDto) {
    return this.receivables.followups(catalogContext(req), q);
  }

  @Get('follow-ups/levels')
  @RequirePermissions(P.view_reports)
  levels(@Request() req: AuthenticatedRequest) {
    return this.receivables.levels(catalogContext(req));
  }

  @Put('follow-ups/levels')
  @RequirePermissions(P.manage_followups)
  saveLevels(@Request() req: AuthenticatedRequest, @Body() dto: SaveFollowupLevelsDto) {
    return this.receivables.saveLevels(catalogContext(req), dto.levels);
  }

  @Get('follow-ups/:partnerId/history')
  @RequirePermissions(P.view_reports)
  history(@Request() req: AuthenticatedRequest, @Param('partnerId', ParseUUIDPipe) partnerId: string) {
    return this.receivables.history(catalogContext(req), partnerId);
  }

  @Post('follow-ups/:partnerId/actions')
  @RequirePermissions(P.manage_followups)
  act(@Request() req: AuthenticatedRequest, @Param('partnerId', ParseUUIDPipe) partnerId: string, @Body() dto: FollowupActionDto) {
    return this.receivables.act(catalogContext(req), partnerId, dto);
  }
}
