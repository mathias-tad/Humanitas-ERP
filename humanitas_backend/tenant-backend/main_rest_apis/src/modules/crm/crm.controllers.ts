import { BadRequestException, Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import {
  ACTIVITY_PERMISSIONS as A, CRM_SETUP_PERMISSIONS as S, LEAD_PERMISSIONS as L, OPPORTUNITY_PERMISSIONS as O,
  TEAM_PERMISSIONS as T, TARGET_PERMISSIONS as TG, COMPLAINT_PERMISSIONS as C, CRM_REPORT_PERMISSIONS as R,
  WEB_FORM_PERMISSIONS as WF, FEEDBACK_PERMISSIONS as FB, CUSTOMER_PERMISSIONS as CU,
  HEALTH_SCORE_PERMISSIONS as HS, CRM_DISCOUNT_APPROVAL_PERMISSIONS as DA,
} from './crm.permissions';
import { HealthScoreQueryDto, RequestDiscountApprovalDto, SendSmsDto } from './dto/crm-customers.dto';
import { CrmLeadsService } from './crm-leads.service';
import { CrmOpportunitiesService } from './crm-opportunities.service';
import { CrmActivitiesService } from './crm-activities.service';
import { CrmSetupService } from './crm-setup.service';
import { CrmImportService, type ImportKind, type ImportMode, type ImportOptions } from './crm-import.service';
import { CrmFollowUpsService } from './crm-follow-ups.service';
import { CrmTeamsService } from './crm-teams.service';
import { CrmComplaintsService } from './crm-complaints.service';
import { CrmReportsService } from './crm-reports.service';
import { CrmWebFormsService } from './crm-web-forms.service';
import { CrmCustomersService } from './crm-customers.service';
import { CrmFeedbackService } from './crm-feedback.service';
import { LogFollowUpDto } from './dto/follow-up.dto';
import {
  BoardQueryDto, CompleteActivityDto, ConvertLeadDto, CreateActivityDto, CreateLeadDto, CreateOpportunityDto, ForecastQueryDto,
  ListActivitiesQueryDto, ListItemDto, ListLeadsQueryDto, ListOpportunitiesQueryDto, LoseDto, MoveStageDto, PipelineDto, ReorderStagesDto,
  StageDto, UpdateActivityDto, UpdateLeadDto, UpdateListItemDto, UpdateOpportunityDto, UpdatePipelineDto, UpdateStageDto,
} from './dto/crm.dto';

const timelineOpts = (limit?: string, before?: string) => ({ limit: limit ? Number(limit) : undefined, before });

/** multipart/form-data: file, mode (preview | check | import), mapping (JSON: field -> column), options (JSON). */
async function importRequest(req: AuthenticatedRequest) {
  const part = await (req as unknown as { file?: () => Promise<any> }).file?.();
  if (!part) throw new BadRequestException('Choose a file');
  const data: Buffer = await part.toBuffer();
  if (part.file?.truncated) throw new BadRequestException('The file is larger than 5 MB; split it');
  const field = (k: string): string | undefined => part.fields?.[k]?.value;
  const json = (k: string) => {
    const v = field(k);
    if (!v) return undefined;
    try {
      return JSON.parse(v);
    } catch {
      throw new BadRequestException(`${k} is not valid`);
    }
  };
  const mode = (field('mode') ?? 'preview') as ImportMode;
  if (!['preview', 'check', 'import'].includes(mode)) throw new BadRequestException('mode is preview, check or import');
  const mapping = json('mapping');
  if (mapping !== undefined && (typeof mapping !== 'object' || Array.isArray(mapping) || mapping === null)) throw new BadRequestException('mapping is not valid');
  const raw = (json('options') ?? {}) as Record<string, unknown>;
  const options: ImportOptions = {
    create_missing_sources: raw.create_missing_sources === true,
    create_missing_customers: raw.create_missing_customers === true,
    default_owner: raw.default_owner === 'none' ? 'none' : 'me',
  };
  return { file: { data, filename: String(part.filename ?? 'import.csv') }, mode, mapping: mapping as Record<string, number> | undefined, options };
}

async function runImport(importer: CrmImportService, req: AuthenticatedRequest, kind: ImportKind) {
  const r = await importRequest(req);
  return importer.run(catalogContext(req), kind, r.file, r.mode, r.mapping, r.options);
}

/** Leads (CRM 1.1). */
@Controller('crm/leads')
@RequireModule('crm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CrmLeadsController {
  constructor(
    private readonly leads: CrmLeadsService,
    private readonly importer: CrmImportService,
    private readonly followUps: CrmFollowUpsService,
    private readonly customers: CrmCustomersService,
  ) {}

  @Get(':id/follow-ups')
  @RequirePermissions(L.view)
  listFollowUps(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string, @Query('before') before?: string) {
    return this.followUps.list(catalogContext(req), 'lead', id, timelineOpts(limit, before));
  }

  /** Log a contact that already happened (call, meeting, visit, email, Telegram, WhatsApp, SMS or a note), optionally with the next step. */
  @Post(':id/follow-ups')
  @RequirePermissions(L.edit)
  logFollowUp(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LogFollowUpDto) {
    return this.followUps.log(catalogContext(req), 'lead', id, dto);
  }

  /** Import leads from Excel or CSV: mode=preview, then check, then import. */
  @Post('import')
  @RequirePermissions(L.create)
  importLeads(@Request() req: AuthenticatedRequest) {
    return runImport(this.importer, req, 'leads');
  }

  /** Check for duplicate leads by phone, email or company name before creating. */
  @Post('check-duplicates')
  @RequirePermissions(L.view)
  checkDuplicates(@Request() req: AuthenticatedRequest, @Body() body: { phone?: string; mobile?: string; email?: string; company_name?: string }) {
    return this.leads.checkDuplicates(catalogContext(req), body);
  }

  @Get()
  @RequirePermissions(L.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListLeadsQueryDto) {
    return this.leads.list(catalogContext(req), q);
  }

  @Get('export.csv')
  @RequirePermissions(L.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="leads.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query() q: ListLeadsQueryDto) {
    return this.leads.exportCsv(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(L.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.leads.get(catalogContext(req), id);
  }

  @Get(':id/timeline')
  @RequirePermissions(L.view)
  timeline(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string, @Query('before') before?: string) {
    return this.leads.timelineFor(catalogContext(req), id, timelineOpts(limit, before));
  }

  @Post()
  @RequirePermissions(L.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateLeadDto) {
    return this.leads.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(L.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeadDto) {
    return this.leads.update(catalogContext(req), id, dto);
  }

  @Post(':id/lose')
  @RequirePermissions(L.edit)
  lose(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LoseDto) {
    return this.leads.markLost(catalogContext(req), id, dto);
  }

  /** Convert into a contact (new or existing) and, unless told not to, an opportunity. */
  @Post(':id/convert')
  @RequirePermissions(L.edit)
  convert(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConvertLeadDto) {
    return this.leads.convert(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(L.delete)
  archive(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.leads.archive(catalogContext(req), id);
  }

  @Post(':id/restore')
  @RequirePermissions(L.restore)
  restore(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.leads.restore(catalogContext(req), id);
  }

  @Post(':id/sms')
  @RequirePermissions(CU.send_sms)
  smsLead(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendSmsDto) {
    return this.customers.sendLeadSms(catalogContext(req), id, dto);
  }
}

/** Opportunities, the pipeline board and the forecast (CRM 1.2, 1.4). */
@Controller('crm/opportunities')
@RequireModule('crm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CrmOpportunitiesController {
  constructor(
    private readonly deals: CrmOpportunitiesService,
    private readonly importer: CrmImportService,
    private readonly followUps: CrmFollowUpsService,
    private readonly customers: CrmCustomersService,
  ) {}

  @Get(':id/follow-ups')
  @RequirePermissions(O.view)
  listFollowUps(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string, @Query('before') before?: string) {
    return this.followUps.list(catalogContext(req), 'opportunity', id, timelineOpts(limit, before));
  }

  /** Log a contact that already happened (call, meeting, visit, email, Telegram, WhatsApp, SMS or a note), optionally with the next step. */
  @Post(':id/follow-ups')
  @RequirePermissions(O.edit)
  logFollowUp(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LogFollowUpDto) {
    return this.followUps.log(catalogContext(req), 'opportunity', id, dto);
  }

  /** Import deals from Excel or CSV: mode=preview, then check, then import. */
  @Post('import')
  @RequirePermissions(O.create)
  importDeals(@Request() req: AuthenticatedRequest) {
    return runImport(this.importer, req, 'opportunities');
  }

  @Get()
  @RequirePermissions(O.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListOpportunitiesQueryDto) {
    return this.deals.list(catalogContext(req), q);
  }

  @Get('board')
  @RequirePermissions(O.view)
  board(@Request() req: AuthenticatedRequest, @Query() q: BoardQueryDto) {
    return this.deals.board(catalogContext(req), q);
  }

  @Get('forecast')
  @RequirePermissions(O.view)
  forecast(@Request() req: AuthenticatedRequest, @Query() q: ForecastQueryDto) {
    return this.deals.forecast(catalogContext(req), q);
  }

  @Get('export.csv')
  @RequirePermissions(O.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="opportunities.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query() q: ListOpportunitiesQueryDto) {
    return this.deals.exportCsv(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(O.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.deals.get(catalogContext(req), id);
  }

  @Get(':id/timeline')
  @RequirePermissions(O.view)
  timeline(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string, @Query('before') before?: string) {
    return this.deals.timelineFor(catalogContext(req), id, timelineOpts(limit, before));
  }

  @Post()
  @RequirePermissions(O.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateOpportunityDto) {
    return this.deals.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(O.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateOpportunityDto) {
    return this.deals.update(catalogContext(req), id, dto);
  }

  /** Move to another stage (drag on the board). */
  @Post(':id/stage')
  @RequirePermissions(O.edit)
  move(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveStageDto) {
    return this.deals.moveStage(catalogContext(req), id, dto.stage_id);
  }

  @Post(':id/won')
  @RequirePermissions(O.edit)
  won(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.deals.markWon(catalogContext(req), id);
  }

  @Post(':id/lose')
  @RequirePermissions(O.edit)
  lose(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LoseDto) {
    return this.deals.markLost(catalogContext(req), id, dto);
  }

  @Post(':id/reopen')
  @RequirePermissions(O.edit)
  reopen(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.deals.reopen(catalogContext(req), id);
  }

  @Delete(':id')
  @RequirePermissions(O.delete)
  archive(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.deals.archive(catalogContext(req), id);
  }

  @Post(':id/restore')
  @RequirePermissions(O.restore)
  restore(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.deals.restore(catalogContext(req), id);
  }

  @Post(':id/discount-approval')
  @RequirePermissions(DA.request)
  requestDiscountApproval(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RequestDiscountApprovalDto) {
    return this.customers.requestDiscountApproval(catalogContext(req), id, dto);
  }

  @Get(':id/discount-approvals')
  @RequirePermissions(DA.view)
  getDiscountApprovals(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.getDiscountApprovalStatus(catalogContext(req), id);
  }

  @Post(':id/apply-discount')
  @RequirePermissions(DA.request)
  applyDiscount(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.applyApprovedDiscount(catalogContext(req), id);
  }

  @Get(':id/discount-blocked')
  @RequirePermissions(DA.view)
  checkDiscountBlocked(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.checkDiscountBlocked(catalogContext(req), id);
  }
}

/** Planned calls, meetings, emails, visits and to-dos (CRM 1.5). */
@Controller('crm/activities')
@RequireModule('crm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CrmActivitiesController {
  constructor(private readonly activities: CrmActivitiesService) {}

  /** GET /crm/activities?assigned_to=me|all|<user>&when=overdue|today|upcoming|open|done&tz=Africa/Addis_Ababa */
  @Get()
  @RequirePermissions(A.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListActivitiesQueryDto, @Query('tz') tz?: string) {
    return this.activities.list(catalogContext(req), { ...q, tz });
  }

  @Get('summary')
  @RequirePermissions(A.view)
  summary(@Request() req: AuthenticatedRequest, @Query('tz') tz?: string) {
    return this.activities.summary(catalogContext(req), tz);
  }

  @Get(':id')
  @RequirePermissions(A.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.activities.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(A.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateActivityDto) {
    return this.activities.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(A.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateActivityDto) {
    return this.activities.update(catalogContext(req), id, dto);
  }

  @Post(':id/done')
  @RequirePermissions(A.edit)
  done(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CompleteActivityDto) {
    return this.activities.complete(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(A.delete)
  archive(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.activities.archive(catalogContext(req), id);
  }
}

/** CRM set-up: pipelines and stages, lead sources, lost reasons. */
@Controller('crm/setup')
@RequireModule('crm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CrmSetupController {
  constructor(private readonly setup: CrmSetupService) {}

  @Get('pipelines')
  @RequirePermissions(S.view)
  pipelines(@Request() req: AuthenticatedRequest, @Query('include_archived') includeArchived?: string) {
    return this.setup.pipelines(catalogContext(req), includeArchived === 'true');
  }

  @Post('pipelines')
  @RequirePermissions(S.create)
  createPipeline(@Request() req: AuthenticatedRequest, @Body() dto: PipelineDto) {
    return this.setup.createPipeline(catalogContext(req), dto);
  }

  @Patch('pipelines/:id')
  @RequirePermissions(S.edit)
  updatePipeline(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePipelineDto) {
    return this.setup.updatePipeline(catalogContext(req), id, dto);
  }

  @Post('pipelines/:id/stages')
  @RequirePermissions(S.create)
  addStage(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StageDto) {
    return this.setup.addStage(catalogContext(req), id, dto);
  }

  @Post('pipelines/:id/stages/order')
  @RequirePermissions(S.edit)
  reorder(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReorderStagesDto) {
    return this.setup.reorderStages(catalogContext(req), id, dto);
  }

  @Patch('stages/:id')
  @RequirePermissions(S.edit)
  updateStage(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStageDto) {
    return this.setup.updateStage(catalogContext(req), id, dto);
  }

  @Delete('stages/:id')
  @RequirePermissions(S.delete)
  archiveStage(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.setup.archiveStage(catalogContext(req), id);
  }

  @Get('sources')
  @RequirePermissions(S.view)
  sources(@Request() req: AuthenticatedRequest, @Query('include_archived') includeArchived?: string) {
    return this.setup.listItems(catalogContext(req), 'crm_lead_sources', includeArchived === 'true');
  }

  @Post('sources')
  @RequirePermissions(S.create)
  createSource(@Request() req: AuthenticatedRequest, @Body() dto: ListItemDto) {
    return this.setup.createItem(catalogContext(req), 'crm_lead_sources', dto);
  }

  @Patch('sources/:id')
  @RequirePermissions(S.edit)
  updateSource(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateListItemDto) {
    return this.setup.updateItem(catalogContext(req), 'crm_lead_sources', id, dto);
  }

  @Get('lost-reasons')
  @RequirePermissions(S.view)
  lostReasons(@Request() req: AuthenticatedRequest, @Query('include_archived') includeArchived?: string) {
    return this.setup.listItems(catalogContext(req), 'crm_lost_reasons', includeArchived === 'true');
  }

  @Post('lost-reasons')
  @RequirePermissions(S.create)
  createLostReason(@Request() req: AuthenticatedRequest, @Body() dto: ListItemDto) {
    return this.setup.createItem(catalogContext(req), 'crm_lost_reasons', dto);
  }

  @Patch('lost-reasons/:id')
  @RequirePermissions(S.edit)
  updateLostReason(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateListItemDto) {
    return this.setup.updateItem(catalogContext(req), 'crm_lost_reasons', id, dto);
  }
}

/** CRM Teams, territories, targets and quotas (CRM 1.6). */
@Controller('crm/teams')
@RequireModule('crm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CrmTeamsController {
  constructor(private readonly teams: CrmTeamsService) {}

  @Get()
  @RequirePermissions(T.view)
  list(@Request() req: AuthenticatedRequest, @Query('include_archived') includeArchived?: string) {
    return this.teams.listTeams(catalogContext(req), { include_archived: includeArchived === 'true' });
  }

  @Get(':id')
  @RequirePermissions(T.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.teams.getTeam(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(T.create)
  create(@Request() req: AuthenticatedRequest, @Body() body: { name: string; leader_id?: string; member_ids?: string[]; company_id?: string; branch_id?: string }) {
    return this.teams.createTeam(catalogContext(req), body);
  }

  @Patch(':id')
  @RequirePermissions(T.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: { name?: string; leader_id?: string; is_active?: boolean; member_ids?: string[] }) {
    return this.teams.updateTeam(catalogContext(req), id, body);
  }

  @Delete(':id')
  @RequirePermissions(T.delete)
  archive(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.teams.updateTeam(catalogContext(req), id, { is_active: false });
  }
}

/** CRM Territories (1.6). */
@Controller('crm/territories')
@RequireModule('crm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CrmTerritoriesController {
  constructor(private readonly teams: CrmTeamsService) {}

  @Get()
  @RequirePermissions(T.view)
  list(@Request() req: AuthenticatedRequest) {
    return this.teams.listTerritories(catalogContext(req));
  }

  @Post()
  @RequirePermissions(T.create)
  create(@Request() req: AuthenticatedRequest, @Body() body: { name: string; regions?: string[]; industries?: string[]; company_size?: string; team_id?: string; owner_id?: string; company_id?: string; branch_id?: string }) {
    return this.teams.createTerritory(catalogContext(req), body);
  }

  @Patch(':id')
  @RequirePermissions(T.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: { name?: string; regions?: string[]; industries?: string[]; company_size?: string; team_id?: string; owner_id?: string; is_active?: boolean }) {
    return this.teams.updateTerritory(catalogContext(req), id, body);
  }
}

/** CRM Targets and quotas (1.6). */
@Controller('crm/targets')
@RequireModule('crm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CrmTargetsController {
  constructor(private readonly teams: CrmTeamsService) {}

  @Get()
  @RequirePermissions(TG.view)
  list(@Request() req: AuthenticatedRequest, @Query('period_type') periodType?: string, @Query('user_id') userId?: string, @Query('team_id') teamId?: string) {
    return this.teams.listTargets(catalogContext(req), { period_type: periodType, user_id: userId, team_id: teamId });
  }

  @Post()
  @RequirePermissions(TG.create)
  create(@Request() req: AuthenticatedRequest, @Body() body: {
    period_type: string; period_start: string; period_end: string;
    user_id?: string; team_id?: string; target_revenue?: number; target_deals?: number; target_leads?: number;
    company_id?: string; branch_id?: string;
  }) {
    return this.teams.createTarget(catalogContext(req), body);
  }

  @Patch(':id')
  @RequirePermissions(TG.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: { target_revenue?: number; target_deals?: number; target_leads?: number }) {
    return this.teams.updateTarget(catalogContext(req), id, body);
  }

  @Get('commissions')
  @RequirePermissions(TG.view)
  commissions(@Request() req: AuthenticatedRequest, @Query('user_id') userId?: string) {
    return this.teams.listCommissionRates(catalogContext(req), userId);
  }

  @Post('commissions')
  @RequirePermissions(TG.create)
  setCommission(@Request() req: AuthenticatedRequest, @Body() body: { user_id: string; rate_percent: number; effective_from?: string }) {
    return this.teams.setCommissionRate(catalogContext(req), body);
  }
}

/** Complaints and service requests (CRM 1.8). */
@Controller('crm/complaints')
@RequireModule('crm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CrmComplaintsController {
  constructor(private readonly complaints: CrmComplaintsService) {}

  @Get()
  @RequirePermissions(C.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: { q?: string; status?: string; priority?: string; assigned_to?: string; contact_id?: string; request_type?: string; page?: string; limit?: string; archived?: string }) {
    return this.complaints.list(catalogContext(req), { ...q, page: q.page ? Number(q.page) : undefined, limit: q.limit ? Number(q.limit) : undefined });
  }

  @Get('summary')
  @RequirePermissions(C.view)
  summary(@Request() req: AuthenticatedRequest, @Query('request_type') requestType?: string) {
    return this.complaints.summary(catalogContext(req), requestType);
  }

  @Get('export.csv')
  @RequirePermissions(C.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="complaints.csv"')
  exportCsv(@Request() req: AuthenticatedRequest, @Query('status') status?: string, @Query('priority') priority?: string) {
    return this.complaints.exportCsv(catalogContext(req), { status, priority });
  }

  @Get(':id')
  @RequirePermissions(C.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.complaints.get(catalogContext(req), id);
  }

  @Get(':id/timeline')
  @RequirePermissions(C.view)
  timeline(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string, @Query('before') before?: string) {
    return this.complaints.timelineFor(catalogContext(req), id, timelineOpts(limit, before));
  }

  @Post()
  @RequirePermissions(C.create)
  create(@Request() req: AuthenticatedRequest, @Body() body: {
    subject: string; description?: string; priority?: string; due_date?: string;
    contact_id?: string; assigned_to?: string; team_id?: string; tags?: string[];
    reported_by_name?: string; reported_by_email?: string; reported_by_phone?: string;
    related_type?: string; related_id?: string; request_type?: string; company_id?: string; branch_id?: string;
  }) {
    return this.complaints.create(catalogContext(req), body);
  }

  @Patch(':id')
  @RequirePermissions(C.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: {
    subject?: string; description?: string; priority?: string; due_date?: string;
    contact_id?: string; assigned_to?: string; team_id?: string; tags?: string[]; status?: string;
  }) {
    return this.complaints.update(catalogContext(req), id, body);
  }

  @Post(':id/resolve')
  @RequirePermissions(C.edit)
  resolve(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: { resolution_notes?: string }) {
    return this.complaints.resolve(catalogContext(req), id, body);
  }

  @Post(':id/close')
  @RequirePermissions(C.edit)
  close(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.complaints.close(catalogContext(req), id);
  }

  @Post(':id/reopen')
  @RequirePermissions(C.edit)
  reopen(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.complaints.reopen(catalogContext(req), id);
  }

  @Post(':id/rate')
  @RequirePermissions(C.view)
  rate(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: { rating: number; comment?: string }) {
    return this.complaints.rate(catalogContext(req), id, body);
  }

  @Delete(':id')
  @RequirePermissions(C.delete)
  archive(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.complaints.archive(catalogContext(req), id);
  }
}

/** CRM Reports and dashboard (1.9, 1.10). */
@Controller('crm/reports')
@RequireModule('crm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CrmReportsController {
  constructor(private readonly reports: CrmReportsService) {}

  @Get('dashboard')
  @RequirePermissions(R.view)
  dashboard(@Request() req: AuthenticatedRequest) {
    return this.reports.dashboard(catalogContext(req));
  }

  @Get('leads')
  @RequirePermissions(R.view)
  leadReport(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.leadReport(catalogContext(req), { from, to });
  }

  @Get('deals')
  @RequirePermissions(R.view)
  dealReport(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string, @Query('pipeline_id') pipelineId?: string) {
    return this.reports.dealReport(catalogContext(req), { from, to, pipeline_id: pipelineId });
  }

  @Get('performance')
  @RequirePermissions(R.view)
  repPerformance(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.repPerformance(catalogContext(req), { from, to });
  }

  @Get('velocity')
  @RequirePermissions(R.view)
  salesVelocity(@Request() req: AuthenticatedRequest) {
    return this.reports.salesVelocity(catalogContext(req));
  }

  @Get('funnel')
  @RequirePermissions(R.view)
  funnel(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.funnelReport(catalogContext(req), { from, to });
  }

  @Get('customer-analysis')
  @RequirePermissions(R.view)
  customerAnalysis(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.customerAnalysis(catalogContext(req), { from, to });
  }

  @Get('team-performance')
  @RequirePermissions(R.view)
  teamPerformance(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.teamPerformance(catalogContext(req), { from, to });
  }

  @Get('customer-activity')
  @RequirePermissions(R.view)
  customerActivity(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.customerActivity(catalogContext(req), { from, to });
  }

  @Get('forecast')
  @RequirePermissions(R.view)
  revenueForecast(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.revenueForecast(catalogContext(req), { from, to });
  }

  @Get('rotting-deals')
  @RequirePermissions(R.view)
  rottingDeals(@Request() req: AuthenticatedRequest, @Query('days_threshold') daysThreshold?: string) {
    return this.reports.rottingDeals(catalogContext(req), { days_threshold: daysThreshold ? Number(daysThreshold) : undefined });
  }

  @Get('cohort')
  @RequirePermissions(R.view)
  cohort(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string, @Query('granularity') granularity?: string) {
    return this.reports.cohortReport(catalogContext(req), { from, to, granularity: granularity as 'month' | 'quarter' | undefined });
  }
}

/** Web-to-lead forms (CRM 1.1 — set-up endpoints; submission is public in a separate controller). */
@Controller('crm/web-forms')
@RequireModule('crm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CrmWebFormsController {
  constructor(private readonly webForms: CrmWebFormsService) {}

  @Get()
  @RequirePermissions(WF.view)
  list(@Request() req: AuthenticatedRequest) {
    return this.webForms.list(catalogContext(req));
  }

  @Get(':id')
  @RequirePermissions(WF.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.webForms.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(WF.create)
  create(@Request() req: AuthenticatedRequest, @Body() body: { name: string; slug: string; fields?: unknown[]; campaign_tag?: string; source_id?: string; owner_id?: string; captcha?: string; redirect_url?: string; thank_you?: string; company_id?: string; branch_id?: string }) {
    return this.webForms.create(catalogContext(req), body as Parameters<CrmWebFormsService['create']>[1]);
  }

  @Patch(':id')
  @RequirePermissions(WF.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return this.webForms.update(catalogContext(req), id, body as Parameters<CrmWebFormsService['update']>[2]);
  }

  @Delete(':id')
  @RequirePermissions(WF.delete)
  archive(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.webForms.archive(catalogContext(req), id);
  }
}

/** CRM Customer enrichment, related companies, merge, duplicate detection, hierarchy, health scores, call and SMS (CRM 1.3). */
@Controller('crm/customers')
@RequireModule('crm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CrmCustomersController {
  constructor(private readonly customers: CrmCustomersService) {}

  @Get()
  @RequirePermissions(CU.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: { page?: string; limit?: string; search?: string; category_id?: string }) {
    return this.customers.enrichedList(catalogContext(req), { page: q.page ? Number(q.page) : undefined, limit: q.limit ? Number(q.limit) : undefined, search: q.search, category_id: q.category_id });
  }

  @Get('duplicates/:id')
  @RequirePermissions(CU.view)
  findDuplicates(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.findDuplicates(catalogContext(req), id);
  }

  @Get('hierarchy/:id')
  @RequirePermissions(CU.view)
  getHierarchy(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.getHierarchy(catalogContext(req), id);
  }

  @Get('children/:id')
  @RequirePermissions(CU.view)
  getChildren(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.getChildren(catalogContext(req), id);
  }

  @Get('health-scores')
  @RequirePermissions(HS.view)
  listHealthScores(@Request() req: AuthenticatedRequest, @Query() q: HealthScoreQueryDto) {
    return this.customers.listHealthScores(catalogContext(req), q);
  }

  @Get('health-scores/:id')
  @RequirePermissions(HS.view)
  getHealthScore(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.getHealthScore(catalogContext(req), id);
  }

  @Post('health-scores/:id/calculate')
  @RequirePermissions(HS.calculate)
  calculateHealthScore(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.calculateHealthScore(catalogContext(req), id);
  }

  @Post('merge')
  @RequirePermissions(CU.merge)
  merge(@Request() req: AuthenticatedRequest, @Body() body: { keep_id: string; merge_id: string }) {
    return this.customers.merge(catalogContext(req), body.keep_id, body.merge_id);
  }

  @Get(':id')
  @RequirePermissions(CU.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.enrichedGet(catalogContext(req), id);
  }

  @Post(':id/related')
  @RequirePermissions(CU.view)
  addRelated(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: { related_contact_id: string; relationship?: string; notes?: string }) {
    return this.customers.addRelated(catalogContext(req), id, body);
  }

  @Post(':id/sms')
  @RequirePermissions(CU.send_sms)
  smsContact(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendSmsDto) {
    return this.customers.sendSms(catalogContext(req), id, dto);
  }

  @Delete('related/:id')
  @RequirePermissions(CU.view)
  removeRelated(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.customers.removeRelated(catalogContext(req), id);
  }
}

/** Customer feedback (CRM 1.8). */
@Controller('crm/feedback')
@RequireModule('crm')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class CrmFeedbackController {
  constructor(private readonly feedback: CrmFeedbackService) {}

  @Get()
  @RequirePermissions(FB.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: { page?: string; limit?: string; feedback_type?: string; contact_id?: string; from?: string; to?: string }) {
    return this.feedback.list(catalogContext(req), { page: q.page ? Number(q.page) : undefined, limit: q.limit ? Number(q.limit) : undefined, feedback_type: q.feedback_type, contact_id: q.contact_id, from: q.from, to: q.to });
  }

  @Get('summary')
  @RequirePermissions(FB.view)
  summary(@Request() req: AuthenticatedRequest, @Query('from') from?: string, @Query('to') to?: string) {
    return this.feedback.summary(catalogContext(req), { from, to });
  }

  @Post()
  @RequirePermissions(FB.create)
  create(@Request() req: AuthenticatedRequest, @Body() body: {
    contact_id?: string; complaint_id?: string; feedback_type?: string;
    score?: number; comment?: string; submitted_by_name?: string; submitted_by_email?: string;
  }) {
    return this.feedback.create(catalogContext(req), body);
  }

  @Delete(':id')
  @RequirePermissions(FB.delete)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.feedback.remove(catalogContext(req), id);
  }
}
