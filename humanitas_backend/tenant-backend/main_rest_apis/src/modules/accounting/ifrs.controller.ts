import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ACCOUNTING_PERMISSIONS as P } from './accounting.permissions';
import { IfrsService } from './ifrs.service';
import type {
  CreateNoteDto, CreateStatementLineDto, GenerateStatementQueryDto, MappingsQueryDto,
  NotesQueryDto, SetFrameworkDto, SetMappingsDto, StatementLinesQueryDto, UpdateNoteDto,
  UpdateStatementLineDto,
} from './accounting.dto';

@Controller('accounting/ifrs')
@RequireModule('accounting')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class IfrsController {
  constructor(private readonly ifrs: IfrsService) {}

  // ── Reporting framework ──────────────────────────────────────────────────

  /** The framework of the user's current company (the IFRS page). */
  @Get('framework')
  @RequirePermissions(P.view_reports)
  getOwnFramework(@Request() req: AuthenticatedRequest) {
    return this.ifrs.getFramework(catalogContext(req), null);
  }

  @Put('framework')
  @RequirePermissions(P.manage_ifrs)
  setOwnFramework(@Request() req: AuthenticatedRequest, @Body() dto: SetFrameworkDto) {
    return this.ifrs.setFramework(catalogContext(req), null, dto);
  }

  @Get('framework/:companyId')
  @RequirePermissions(P.view_reports)
  getFramework(@Request() req: AuthenticatedRequest, @Param('companyId', ParseUUIDPipe) companyId: string) {
    return this.ifrs.getFramework(catalogContext(req), companyId);
  }

  @Put('framework/:companyId')
  @RequirePermissions(P.manage_ifrs)
  setFramework(@Request() req: AuthenticatedRequest, @Param('companyId', ParseUUIDPipe) companyId: string, @Body() dto: SetFrameworkDto) {
    return this.ifrs.setFramework(catalogContext(req), companyId, dto);
  }

  // ── Statement lines ──────────────────────────────────────────────────────

  @Get('statement-lines')
  @RequirePermissions(P.view_reports)
  listStatementLines(@Request() req: AuthenticatedRequest, @Query() q: StatementLinesQueryDto) {
    return this.ifrs.listStatementLines(catalogContext(req), q);
  }

  @Post('statement-lines')
  @RequirePermissions(P.manage_ifrs)
  createStatementLine(@Request() req: AuthenticatedRequest, @Body() dto: CreateStatementLineDto) {
    return this.ifrs.createStatementLine(catalogContext(req), dto);
  }

  @Patch('statement-lines/:id')
  @RequirePermissions(P.manage_ifrs)
  updateStatementLine(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStatementLineDto) {
    return this.ifrs.updateStatementLine(catalogContext(req), id, dto);
  }

  @Delete('statement-lines/:id')
  @RequirePermissions(P.manage_ifrs)
  deleteStatementLine(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.ifrs.deleteStatementLine(catalogContext(req), id);
  }

  // ── Account-to-line mappings ─────────────────────────────────────────────

  @Get('mappings')
  @RequirePermissions(P.view_reports)
  listMappings(@Request() req: AuthenticatedRequest, @Query() q: MappingsQueryDto) {
    return this.ifrs.listMappings(catalogContext(req), q);
  }

  @Post('mappings/:lineId')
  @RequirePermissions(P.manage_ifrs)
  setMappings(@Request() req: AuthenticatedRequest, @Param('lineId', ParseUUIDPipe) lineId: string, @Body() dto: SetMappingsDto) {
    return this.ifrs.setMappings(catalogContext(req), lineId, dto);
  }

  // ── Generate IFRS statement ──────────────────────────────────────────────

  @Get('statements')
  @RequirePermissions(P.view_reports)
  generateStatement(@Request() req: AuthenticatedRequest, @Query() q: GenerateStatementQueryDto) {
    return this.ifrs.generateStatement(catalogContext(req), q);
  }

  // ── Notes ────────────────────────────────────────────────────────────────

  @Get('notes')
  @RequirePermissions(P.view_reports)
  listNotes(@Request() req: AuthenticatedRequest, @Query() q: NotesQueryDto) {
    return this.ifrs.listNotes(catalogContext(req), q);
  }

  @Post('notes')
  @RequirePermissions(P.manage_ifrs)
  createNote(@Request() req: AuthenticatedRequest, @Body() dto: CreateNoteDto) {
    return this.ifrs.createNote(catalogContext(req), dto);
  }

  @Patch('notes/:id')
  @RequirePermissions(P.manage_ifrs)
  updateNote(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateNoteDto) {
    return this.ifrs.updateNote(catalogContext(req), id, dto);
  }

  @Delete('notes/:id')
  @RequirePermissions(P.manage_ifrs)
  deleteNote(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.ifrs.deleteNote(catalogContext(req), id);
  }
}
