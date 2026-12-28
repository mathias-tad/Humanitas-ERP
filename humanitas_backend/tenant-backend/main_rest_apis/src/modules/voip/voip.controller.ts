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
import {
  CallControlDto,
  CreateCallDto,
  CreateCallbackDto,
  CreateQueueDto,
  CreateRingGroupDto,
  CreateVoipNumberDto,
  SetAgentStateDto,
  UpdateCallDto,
  UpdateCallbackDto,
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
