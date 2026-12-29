import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  ModuleSubscriptionGuard,
  RequireModule,
} from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import {
  VOIP_CALL_PERMISSIONS as C,
  VOIP_CONTACT_CENTER_PERMISSIONS as CC,
  VOIP_EXTENSION_PERMISSIONS as E,
  VOIP_RECORDING_PERMISSIONS as R,
  VOIP_REPORT_PERMISSIONS as RP,
  VOIP_SETTINGS_PERMISSIONS as S,
} from './voip.permissions';
import { VoipSettingsService } from './voip.settings.service';
import { VoipCallsService } from './voip.calls.service';
import { VoipCompanionService } from './voip.companion.service';
import { VoipPbxService } from './voip.pbx.service';
import { VoipProvidersService } from './voip.providers.service';
import { VoipContactCenterService } from './voip.contact-center.service';
import { VoipBridgesService } from './voip.bridges.service';
import { VoipAnalyticsAiService } from './voip.analytics-ai.service';
import {
  AddDncDto,
  CallControlDto,
  CompanionCallEventDto,
  CompanionDialDto,
  ConfirmPairingDto,
  CopilotGuidanceDto,
  CreateCallDto,
  CreateCallbackDto,
  CreateCampaignDto,
  CreateIvrDto,
  CreateLcrRouteDto,
  CreateQueueDto,
  CreateRingGroupDto,
  CreateVoicemailDto,
  CreateVoipNumberDto,
  CreateWrapUpCodeDto,
  ImportCompanionRecordingDto,
  IvrEvaluateDto,
  MaskedDeliveryCallDto,
  MonitorCallDto,
  SaveAiInsightsDto,
  SendVoipMessageDto,
  SetAgentStateDto,
  UpdateCallDto,
  UpdateCallbackDto,
  UpdateCampaignDto,
  UpdateIvrDto,
  UpdatePairingPrefsDto,
  UpdateVoipSettingsDto,
  UploadRecordingDto,
  UpsertVoipExtensionDto,
} from './voip.dto';

@Controller('voip')
@RequireModule('voip')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class VoipController {
  constructor(
    private readonly settings: VoipSettingsService,
    private readonly calls: VoipCallsService,
    private readonly companion: VoipCompanionService,
    private readonly pbx: VoipPbxService,
    private readonly providers: VoipProvidersService,
    private readonly contactCenter: VoipContactCenterService,
    private readonly bridges: VoipBridgesService,
    private readonly analyticsAi: VoipAnalyticsAiService,
  ) {}

  // ── Settings & Numbers ───────────────────────────────────────────────────────

  @Get('settings')
  @RequirePermissions(S.view)
  getSettings(@Request() req: AuthenticatedRequest) {
    return this.settings.getSettings(catalogContext(req));
  }

  @Patch('settings')
  @RequirePermissions(S.edit)
  updateSettings(
    @Request() req: AuthenticatedRequest,
    @Body() dto: UpdateVoipSettingsDto,
  ) {
    return this.settings.updateSettings(catalogContext(req), dto);
  }

  @Post('settings/test')
  @RequirePermissions(S.edit)
  testConnection(@Request() req: AuthenticatedRequest) {
    return this.settings.testConnection(catalogContext(req));
  }

  @Get('numbers')
  @RequirePermissions(S.view)
  listNumbers(@Request() req: AuthenticatedRequest) {
    return this.settings.listNumbers(catalogContext(req));
  }

  @Post('numbers')
  @RequirePermissions(S.edit)
  createNumber(
    @Request() req: AuthenticatedRequest,
    @Body() dto: CreateVoipNumberDto,
  ) {
    return this.settings.createNumber(catalogContext(req), dto);
  }

  @Delete('numbers/:id')
  @RequirePermissions(S.edit)
  deleteNumber(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.settings.deleteNumber(catalogContext(req), id);
  }

  // ── LCR, Failover & SMS/WhatsApp (Stage 3) ─────────────────────────────────

  @Get('lcr-routes')
  @RequirePermissions(S.view)
  listLcrRoutes(@Request() req: AuthenticatedRequest) {
    return this.providers.listLcrRoutes(catalogContext(req));
  }

  @Post('lcr-routes')
  @RequirePermissions(S.edit)
  createLcrRoute(
    @Request() req: AuthenticatedRequest,
    @Body() dto: CreateLcrRouteDto,
  ) {
    return this.providers.createLcrRoute(catalogContext(req), dto);
  }

  @Delete('lcr-routes/:id')
  @RequirePermissions(S.edit)
  deleteLcrRoute(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.providers.deleteLcrRoute(catalogContext(req), id);
  }

  @Post('messages/send')
  @RequirePermissions(C.create)
  sendMessage(
    @Request() req: AuthenticatedRequest,
    @Body() dto: SendVoipMessageDto,
  ) {
    return this.providers.sendMessage(catalogContext(req), dto);
  }

  // ── Extensions, Ring Groups, Queues & Softphone Credentials ──────────────────

  @Get('extensions')
  @RequirePermissions(E.view)
  listExtensions(@Request() req: AuthenticatedRequest) {
    return this.settings.listExtensions(catalogContext(req));
  }

  @Put('extensions')
  @RequirePermissions(E.edit)
  upsertExtension(
    @Request() req: AuthenticatedRequest,
    @Body() dto: UpsertVoipExtensionDto,
  ) {
    return this.settings.upsertExtension(catalogContext(req), dto);
  }

  @Get('softphone/credentials')
  @RequirePermissions(E.view)
  getMyCredentials(@Request() req: AuthenticatedRequest) {
    return this.settings.getMySoftphoneCredentials(catalogContext(req));
  }

  @Get('ring-groups')
  @RequirePermissions(E.view)
  listRingGroups(@Request() req: AuthenticatedRequest) {
    return this.settings.listRingGroups(catalogContext(req));
  }

  @Post('ring-groups')
  @RequirePermissions(E.edit)
  createRingGroup(
    @Request() req: AuthenticatedRequest,
    @Body() dto: CreateRingGroupDto,
  ) {
    return this.settings.createRingGroup(catalogContext(req), dto);
  }

  @Get('queues')
  @RequirePermissions(E.view)
  listQueues(@Request() req: AuthenticatedRequest) {
    return this.settings.listQueues(catalogContext(req));
  }

  @Post('queues')
  @RequirePermissions(E.edit)
  createQueue(
    @Request() req: AuthenticatedRequest,
    @Body() dto: CreateQueueDto,
  ) {
    return this.settings.createQueue(catalogContext(req), dto);
  }

  @Get('queues/:id/route')
  @RequirePermissions(E.view)
  routeQueue(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.pbx.routeQueueToBestAgent(catalogContext(req), id);
  }

  // ── IVR Builder, Voicemail & GSM Setup (Stage 2) ────────────────────────────

  @Get('gsm/setup-steps')
  @RequirePermissions(S.view)
  getGsmSetupSteps() {
    return this.pbx.getGsmSetupSteps();
  }

  @Get('ivrs')
  @RequirePermissions(E.view)
  listIvrs(@Request() req: AuthenticatedRequest) {
    return this.pbx.listIvrs(catalogContext(req));
  }

  @Post('ivrs')
  @RequirePermissions(E.edit)
  createIvr(@Request() req: AuthenticatedRequest, @Body() dto: CreateIvrDto) {
    return this.pbx.createIvr(catalogContext(req), dto);
  }

  @Patch('ivrs/:id')
  @RequirePermissions(E.edit)
  updateIvr(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateIvrDto,
  ) {
    return this.pbx.updateIvr(catalogContext(req), id, dto);
  }

  @Delete('ivrs/:id')
  @RequirePermissions(E.edit)
  deleteIvr(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.pbx.deleteIvr(catalogContext(req), id);
  }

  @Post('ivrs/:id/evaluate')
  @RequirePermissions(C.view)
  evaluateIvr(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: IvrEvaluateDto,
  ) {
    return this.pbx.evaluateIvr(catalogContext(req), id, dto);
  }

  @Get('voicemails')
  @RequirePermissions(C.view)
  listVoicemails(@Request() req: AuthenticatedRequest) {
    return this.pbx.listVoicemails(catalogContext(req));
  }

  @Post('voicemails')
  @RequirePermissions(C.create)
  createVoicemail(
    @Request() req: AuthenticatedRequest,
    @Body() dto: CreateVoicemailDto,
  ) {
    return this.pbx.createVoicemail(catalogContext(req), dto);
  }

  @Patch('voicemails/:id/read')
  @RequirePermissions(C.edit)
  markVoicemailRead(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.pbx.markVoicemailRead(catalogContext(req), id);
  }

  // ── Calls & Controls ─────────────────────────────────────────────────────────

  @Get('calls')
  @RequirePermissions(C.view)
  listCalls(
    @Request() req: AuthenticatedRequest,
    @Query() query: Record<string, string>,
  ) {
    return this.calls.listCalls(catalogContext(req), {
      page: query.page ? Number(query.page) : undefined,
      limit: query.limit ? Number(query.limit) : undefined,
      direction: query.direction,
      status: query.status,
      outcome: query.outcome,
      user_id: query.user_id,
      contact_id: query.contact_id,
      from: query.from,
      to: query.to,
      search: query.search,
    });
  }

  @Get('calls/export.csv')
  @RequirePermissions(C.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="voip-calls.csv"')
  exportCallsCsv(
    @Request() req: AuthenticatedRequest,
    @Query() query: Record<string, string>,
  ) {
    return this.calls.exportCallsCsv(catalogContext(req), query);
  }

  @Get('calls/:id')
  @RequirePermissions(C.view)
  getCall(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.calls.getCall(catalogContext(req), id);
  }

  @Post('calls')
  @RequirePermissions(C.create)
  createCall(
    @Request() req: AuthenticatedRequest,
    @Body() dto: CreateCallDto,
  ) {
    return this.calls.createCall(catalogContext(req), dto);
  }

  @Patch('calls/:id')
  @RequirePermissions(C.edit)
  updateCall(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCallDto,
  ) {
    return this.calls.updateCall(catalogContext(req), id, dto);
  }

  @Delete('calls/:id')
  @RequirePermissions(C.delete)
  deleteCall(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.calls.deleteCall(catalogContext(req), id);
  }

  @Post('calls/:id/hangup')
  @RequirePermissions(C.edit)
  hangupCall(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CallControlDto,
  ) {
    return this.calls.controlCall(catalogContext(req), id, 'hangup', dto);
  }

  @Post('calls/:id/transfer')
  @RequirePermissions(C.edit)
  transferCall(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CallControlDto,
  ) {
    return this.calls.controlCall(catalogContext(req), id, 'transfer', dto);
  }

  @Post('calls/:id/hold')
  @RequirePermissions(C.edit)
  holdCall(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CallControlDto,
  ) {
    return this.calls.controlCall(catalogContext(req), id, 'hold', dto);
  }

  @Post('calls/:id/dtmf')
  @RequirePermissions(C.edit)
  dtmfCall(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CallControlDto,
  ) {
    return this.calls.controlCall(catalogContext(req), id, 'dtmf', dto);
  }

  @Post('calls/:id/record')
  @RequirePermissions(C.edit)
  recordCall(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CallControlDto,
  ) {
    return this.calls.controlCall(catalogContext(req), id, 'record', dto);
  }

  // ── Recordings ───────────────────────────────────────────────────────────────

  @Post('calls/:id/recording')
  @RequirePermissions(C.edit)
  uploadRecording(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UploadRecordingDto,
  ) {
    return this.calls.saveRecording(catalogContext(req), id, dto);
  }

  @Get('recordings/:id/audio')
  @RequirePermissions(R.view)
  async getRecordingAudio(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() reply: FastifyReply,
  ) {
    const { buffer, mimeType } = await this.calls.getRecordingBytes(
      catalogContext(req),
      id,
    );
    reply.header('Content-Type', mimeType);
    reply.header('Cache-Control', 'private, no-store');
    return reply.send(buffer);
  }

  @Delete('recordings/:id')
  @RequirePermissions(R.delete)
  deleteRecording(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.calls.deleteRecording(catalogContext(req), id);
  }

  // ── Contact Center & Callbacks ───────────────────────────────────────────────

  @Post('agent-state')
  @RequirePermissions(C.create)
  setAgentState(
    @Request() req: AuthenticatedRequest,
    @Body() dto: SetAgentStateDto,
  ) {
    return this.calls.setAgentState(catalogContext(req), dto);
  }

  @Get('contact-center/board')
  @RequirePermissions(CC.view)
  getBoard(@Request() req: AuthenticatedRequest) {
    return this.calls.getContactCenterBoard(catalogContext(req));
  }

  @Get('contact-center/wallboard')
  @RequirePermissions(CC.view)
  getWallboard(@Request() req: AuthenticatedRequest) {
    return this.contactCenter.getWallboard(catalogContext(req));
  }

  @Post('calls/:id/monitor')
  @RequirePermissions(CC.monitor)
  monitorCall(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MonitorCallDto,
  ) {
    return this.contactCenter.monitorCall(catalogContext(req), id, dto);
  }

  @Get('wrap-up-codes')
  @RequirePermissions(C.view)
  listWrapUpCodes(@Request() req: AuthenticatedRequest) {
    return this.contactCenter.listWrapUpCodes(catalogContext(req));
  }

  @Post('wrap-up-codes')
  @RequirePermissions(E.edit)
  createWrapUpCode(
    @Request() req: AuthenticatedRequest,
    @Body() dto: CreateWrapUpCodeDto,
  ) {
    return this.contactCenter.createWrapUpCode(catalogContext(req), dto);
  }

  @Get('dnc')
  @RequirePermissions(CC.view)
  listDnc(@Request() req: AuthenticatedRequest) {
    return this.contactCenter.listDnc(catalogContext(req));
  }

  @Post('dnc')
  @RequirePermissions(E.edit)
  addDnc(@Request() req: AuthenticatedRequest, @Body() dto: AddDncDto) {
    return this.contactCenter.addDnc(catalogContext(req), dto);
  }

  @Delete('dnc/:id')
  @RequirePermissions(E.edit)
  removeDnc(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.contactCenter.removeDnc(catalogContext(req), id);
  }

  @Get('campaigns')
  @RequirePermissions(CC.view)
  listCampaigns(@Request() req: AuthenticatedRequest) {
    return this.contactCenter.listCampaigns(catalogContext(req));
  }

  @Post('campaigns')
  @RequirePermissions(E.edit)
  createCampaign(
    @Request() req: AuthenticatedRequest,
    @Body() dto: CreateCampaignDto,
  ) {
    return this.contactCenter.createCampaign(catalogContext(req), dto);
  }

  @Patch('campaigns/:id')
  @RequirePermissions(E.edit)
  updateCampaign(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCampaignDto,
  ) {
    return this.contactCenter.updateCampaign(catalogContext(req), id, dto);
  }

  @Post('campaigns/:id/dial-next')
  @RequirePermissions(C.create)
  dialNextCampaignLead(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.contactCenter.dialNextCampaignLead(catalogContext(req), id);
  }

  @Post('bridges/masked-call')
  @RequirePermissions(C.create)
  maskedDeliveryCall(
    @Request() req: AuthenticatedRequest,
    @Body() dto: MaskedDeliveryCallDto,
  ) {
    return this.bridges.startMaskedDeliveryCall(catalogContext(req), dto);
  }

  @Get('callbacks')
  @RequirePermissions(CC.view)
  listCallbacks(
    @Request() req: AuthenticatedRequest,
    @Query('status') status?: string,
  ) {
    return this.calls.listCallbacks(catalogContext(req), status);
  }

  @Post('callbacks')
  @RequirePermissions(C.create)
  createCallback(
    @Request() req: AuthenticatedRequest,
    @Body() dto: CreateCallbackDto,
  ) {
    return this.calls.createCallback(catalogContext(req), dto);
  }

  @Patch('callbacks/:id')
  @RequirePermissions(C.edit)
  updateCallback(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCallbackDto,
  ) {
    return this.calls.updateCallback(catalogContext(req), id, dto);
  }

  // ── Phone Companion Pairing & Sync (Stage 1) ────────────────────────────────

  @Get('companion/pairing')
  @RequirePermissions(C.view)
  listPairings(@Request() req: AuthenticatedRequest) {
    return this.companion.listPairings(catalogContext(req));
  }

  @Post('companion/pairing/start')
  @RequirePermissions(C.create)
  startPairing(@Request() req: AuthenticatedRequest) {
    return this.companion.startPairing(catalogContext(req));
  }

  @Post('companion/pairing/confirm')
  @RequirePermissions(C.create)
  confirmPairing(
    @Request() req: AuthenticatedRequest,
    @Body() dto: ConfirmPairingDto,
  ) {
    return this.companion.confirmPairing(catalogContext(req), dto);
  }

  @Patch('companion/pairing/:id')
  @RequirePermissions(C.edit)
  updatePairingPrefs(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePairingPrefsDto,
  ) {
    return this.companion.updatePairingPrefs(catalogContext(req), id, dto);
  }

  @Delete('companion/pairing/:id')
  @RequirePermissions(C.edit)
  removePairing(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.companion.removePairing(catalogContext(req), id);
  }

  @Post('companion/call-event')
  @RequirePermissions(C.create)
  companionCallEvent(
    @Request() req: AuthenticatedRequest,
    @Body() dto: CompanionCallEventDto,
  ) {
    return this.companion.handleCompanionCallEvent(catalogContext(req), dto);
  }

  @Post('companion/dial-on-phone')
  @RequirePermissions(C.create)
  dialOnPhone(
    @Request() req: AuthenticatedRequest,
    @Body() dto: CompanionDialDto,
  ) {
    return this.companion.dialOnPairedPhone(catalogContext(req), dto);
  }

  @Post('companion/import-recording')
  @RequirePermissions(C.edit)
  importCompanionRecording(
    @Request() req: AuthenticatedRequest,
    @Body() dto: ImportCompanionRecordingDto,
  ) {
    return this.companion.importCompanionRecording(catalogContext(req), dto);
  }

  // ── Reports ──────────────────────────────────────────────────────────────────

  @Get('reports')
  @RequirePermissions(RP.view)
  getReports(
    @Request() req: AuthenticatedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.calls.getReports(catalogContext(req), from, to);
  }

  @Get('reports/metering')
  @RequirePermissions(RP.view)
  getMetering(
    @Request() req: AuthenticatedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.analyticsAi.getMetering(catalogContext(req), from, to);
  }

  @Get('reports/kpis')
  @RequirePermissions(RP.view)
  getExtendedKpis(
    @Request() req: AuthenticatedRequest,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.analyticsAi.getExtendedKpis(catalogContext(req), from, to);
  }

  @Post('calls/:id/ai-insights')
  @RequirePermissions(C.edit)
  saveAiInsights(
    @Request() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveAiInsightsDto,
  ) {
    return this.analyticsAi.saveAiInsights(catalogContext(req), id, dto);
  }

  @Post('copilot/guidance')
  @RequirePermissions(C.view)
  getCopilotGuidance(@Body() dto: CopilotGuidanceDto) {
    return this.analyticsAi.getCopilotGuidance(dto.utterance);
  }
}

/**
 * Unauthenticated telephony provider webhook receiver.
 * Every request is cryptographically verified by the provider adapter's signature check.
 */
@Controller('voip/webhooks')
export class VoipWebhooksController {
  constructor(private readonly calls: VoipCallsService) {}

  @Post(':tenantId/:provider')
  handleWebhook(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Param('provider') provider: string,
    @Request() req: {
      headers: Record<string, string | string[] | undefined>;
      url: string;
      protocol?: string;
      rawBody?: Buffer;
    },
    @Body() body: Record<string, unknown>,
  ) {
    const publicBase = (process.env.PUBLIC_API_URL || '').replace(/\/+$/, '');
    const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
    const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
    const protoHeader = req.headers['x-forwarded-proto'];
    const proto = (Array.isArray(protoHeader) ? protoHeader[0] : protoHeader) || req.protocol || 'https';
    const fullUrl = publicBase
      ? `${publicBase}${req.url}`
      : host
        ? `${proto}://${host}${req.url}`
        : req.url;

    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : '';
    return this.calls.handleWebhook(tenantId, provider, {
      url: fullUrl,
      headers: req.headers,
      rawBody,
      params: body ?? {},
    });
  }
}
