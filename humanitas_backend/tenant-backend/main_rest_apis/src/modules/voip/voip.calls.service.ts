import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { MessagingGateway } from '../messaging/messaging.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import { dayText } from '../../common/dates/day-text';
import {
  companyFilter,
  defaultRecordBranch,
  defaultRecordCompany,
  isVisible,
  resolveCompanyScope,
  type CompanyScope,
  type Queryable,
} from '../../common/records/record-scope';
import { VoipSecrets } from './voip.secrets';
import { VoipSettingsService } from './voip.settings.service';
import {
  getTelephonyAdapter,
  resolveOutboundCallerId,
  VOIP_PROVIDERS,
  type FetchLike,
  type WebhookVerifyInput,
} from './voip.adapters';
import { normalizePhoneNumber, phoneMatchVariants } from './voip.phone';
import type {
  CallControlDto,
  CreateCallDto,
  CreateCallbackDto,
  SetAgentStateDto,
  UpdateCallDto,
  UpdateCallbackDto,
  UploadRecordingDto,
} from './voip.dto';

type Row = Record<string, any>;

export interface ContactMatchResult {
  contact_id: string | null;
  contact_name: string | null;
  entity_type: 'contact' | 'crm_lead' | 'sale_order' | null;
  entity_id: string | null;
  entity_label: string | null;
}

const ENDED_STATUSES = new Set(['answered', 'missed', 'abandoned', 'voicemail', 'failed']);

@Injectable()
export class VoipCallsService {
  private readonly logger = new Logger(VoipCallsService.name);
  fetcher: FetchLike = (input, init) => fetch(input, init);
  private cleanupRunning = false;
  recordingsDir = path.join(process.cwd(), 'uploads', 'voip-recordings');

  constructor(
    private readonly db: DatabaseService,
    private readonly secrets: VoipSecrets,
    private readonly settingsService: VoipSettingsService,
    @Optional() private readonly timeline?: ActivityTimelineService,
    @Optional() private readonly hooks?: ModuleHooksService,
    @Optional() private readonly gateway?: MessagingGateway,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  private async conn(tenantId: string): Promise<Queryable> {
    return (await this.db.getTenantConnectionById(tenantId)) as unknown as Queryable;
  }

  private async scope(conn: Queryable, ctx: CatalogContext): Promise<CompanyScope> {
    return resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
  }

  /**
   * Matches an incoming or outgoing phone number against Contacts, then CRM Leads, then Sales Orders.
   * Respects company/branch scope.
   */
  async matchByPhone(
    conn: Queryable,
    scope: CompanyScope | null,
    phone: string,
  ): Promise<ContactMatchResult> {
    const variants = phoneMatchVariants(phone);
    if (!variants.length) {
      return { contact_id: null, contact_name: null, entity_type: null, entity_id: null, entity_label: null };
    }

    const params: unknown[] = [variants];
    const cf = scope ? companyFilter(scope, 'c', 2) : null;
    if (cf) params.push(cf.param);

    const contacts: Row[] = await conn
      .query(
        `SELECT c.id, c.name
         FROM contacts c
         WHERE (c.phone = ANY($1::text[]) OR c.mobile = ANY($1::text[]))
           ${cf ? `AND ${cf.sql}` : ''}
         ORDER BY c.updated_at DESC NULLS LAST
         LIMIT 1`,
        params,
      )
      .catch(() => []);

    if (contacts.length > 0) {
      return {
        contact_id: String(contacts[0].id),
        contact_name: contacts[0].name ?? null,
        entity_type: 'contact',
        entity_id: String(contacts[0].id),
        entity_label: contacts[0].name ?? null,
      };
    }

    const lf = scope ? companyFilter(scope, 'l', 2) : null;
    const leads: Row[] = await conn
      .query(
        `SELECT l.id, l.name, l.contact_name
         FROM crm_leads l
         WHERE (l.phone = ANY($1::text[]) OR l.mobile = ANY($1::text[]))
           ${lf ? `AND ${lf.sql}` : ''}
         ORDER BY l.updated_at DESC NULLS LAST
         LIMIT 1`,
        params,
      )
      .catch(() => []);

    if (leads.length > 0) {
      return {
        contact_id: null,
        contact_name: leads[0].contact_name ?? leads[0].name ?? null,
        entity_type: 'crm_lead',
        entity_id: String(leads[0].id),
        entity_label: leads[0].name ?? null,
      };
    }

    return { contact_id: null, contact_name: null, entity_type: null, entity_id: null, entity_label: null };
  }

  /**
   * Resolves only users who are permitted to view VoIP/Contact Center events AND whose
   * company/branch access covers the call's company_id / branch_id. Never broadcasts to tenant:<id>.
   */
  async resolveWsAudience(
    conn: Queryable,
    companyId: string | null | undefined,
    branchId: string | null | undefined,
    assignedUserId?: string | null,
  ): Promise<string[]> {
    const audience = new Set<string>();
    if (assignedUserId) audience.add(String(assignedUserId));

    const rows: Row[] = await conn
      .query(
        `SELECT DISTINCT u.id
         FROM users u
         LEFT JOIN roles r ON r.id = u.role_id
         WHERE COALESCE(u.is_active, true) = true
           AND (
             LOWER(COALESCE(r.name, '')) IN ('admin', 'owner', 'super_admin')
             OR r.permissions::jsonb ?| ARRAY['view_calls', 'view_contact_center']
           )
           AND (
             $1::uuid IS NULL
             OR LOWER(COALESCE(r.name, '')) IN ('admin', 'owner', 'super_admin')
             OR r.permissions::jsonb ? 'view_all_companies'
             OR EXISTS (
               SELECT 1 FROM user_company_access uca
               WHERE uca.user_id = u.id
                 AND uca.company_id::text = $1::text
                 AND (
                   $2::uuid IS NULL
                   OR uca.branch_id IS NULL
                   OR uca.branch_id::text = $2::text
                   OR r.permissions::jsonb ? 'view_all_branches'
                 )
             )
             OR (
               NOT EXISTS (SELECT 1 FROM user_company_access uca2 WHERE uca2.user_id = u.id)
               AND u.company_id::text = $1::text
               AND ($2::uuid IS NULL OR u.branch_id IS NULL OR u.branch_id::text = $2::text OR r.permissions::jsonb ? 'view_all_branches')
             )
           )`,
        [companyId ?? null, branchId ?? null],
      )
      .catch(() => []);

    for (const r of rows) {
      if (r.id) audience.add(String(r.id));
    }
    return [...audience];
  }

  private async emitWs(
    tenantId: string,
    conn: Queryable,
    event: string,
    payload: Record<string, unknown>,
    scopeCtx: { company_id?: string | null; branch_id?: string | null; user_id?: string | null },
  ) {
    try {
      const server = this.gateway?.server;
      if (!server) return;
      const userIds = await this.resolveWsAudience(
        conn,
        scopeCtx.company_id,
        scopeCtx.branch_id,
        scopeCtx.user_id,
      );
      for (const uid of userIds) {
        server.to(`user:${tenantId}:${uid}`).emit(event, payload);
      }
    } catch (err) {
      this.logger.debug(`WebSocket emit skipped: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async recordTimeline(
    tenantId: string,
    call: Row,
    actorId: string | null,
    summary: string,
  ) {
    if (!this.timeline) return;
    const targets: Array<{ entityType: string; entityId: string }> = [];
    if (call.contact_id) targets.push({ entityType: 'contact', entityId: String(call.contact_id) });
    if (call.source_model && call.source_id) {
      const already = targets.some((t) => t.entityType === call.source_model && t.entityId === String(call.source_id));
      if (!already) targets.push({ entityType: String(call.source_model), entityId: String(call.source_id) });
    }
    targets.push({ entityType: 'voip_call', entityId: String(call.id) });

    for (const target of targets) {
      await this.timeline
        .record(tenantId, {
          entityType: target.entityType,
          entityId: target.entityId,
          eventType: 'interaction',
          moduleKey: 'voip',
          summary,
          payload: {
            call_id: call.id,
            direction: call.direction,
            channel: call.channel,
            status: call.status,
            outcome: call.outcome,
            from_number: call.from_number,
            to_number: call.to_number,
            duration_seconds: call.duration_seconds ?? 0,
            recording_id: call.recording_id ?? null,
          },
          actorId,
          client: { platform: call.channel === 'cellular_call' ? 'mobile_app' : 'web' },
        })
        .catch(() => {});
    }
  }

  private async fireCallEndedHook(tenantId: string, conn: Queryable, call: Row) {
    if (!this.hooks) return;
    await this.hooks
      .notify('voip.call.ended', {
        tenantId,
        conn: conn as any,
        actorId: call.user_id ?? null,
        callId: String(call.id),
        contactId: call.contact_id ?? null,
        sourceModel: call.source_model ?? null,
        sourceId: call.source_id ?? null,
        direction: call.direction,
        status: call.status,
        outcome: call.outcome ?? null,
        durationSeconds: call.duration_seconds ?? 0,
        recordingId: call.recording_id ?? null,
        notes: call.notes ?? null,
      })
      .catch(() => {});
  }

  private async notifyMissedOrVoicemail(tenantId: string, call: Row) {
    if (!this.notifications || !call.user_id) return;
    if (call.status !== 'missed' && call.status !== 'voicemail') return;
    const category = call.status === 'voicemail' ? 'voip_voicemail' : 'voip_missed_call';
    try {
      const channel = await this.notifications.getEffectiveChannel(tenantId, String(call.user_id), category);
      if (channel === 'none') return;
      await this.notifications.createNotification(tenantId, String(call.user_id), {
        type: category,
        referenceId: String(call.id),
        title: call.status === 'voicemail' ? 'New Voicemail' : 'Missed Call',
        message: `${call.status === 'voicemail' ? 'Voicemail' : 'Missed call'} from ${call.from_number}`,
      });
    } catch {
      // Notification errors never fail call logging
    }
  }

  async createCall(ctx: CatalogContext, dto: CreateCallDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const companyId = defaultRecordCompany(scope);
    const branchId = defaultRecordBranch(scope);

    // Offline mobile idempotency check
    if (dto.client_ref) {
      const existing: Row[] = await conn.query(
        `SELECT * FROM voip_calls WHERE client_ref = $1 LIMIT 1`,
        [dto.client_ref],
      );
      if (existing.length > 0 && isVisible(scope, existing[0].company_id, existing[0].branch_id)) {
        return existing[0];
      }
    }

    const settings = await this.settingsService.getRawSettingsForCompany(conn, companyId);
    const callerId = resolveOutboundCallerId(
      settings?.caller_id_rules,
      settings?.default_caller_id,
      { branchId, queueId: dto.queue_id ?? null, destination: dto.to_number },
    );

    const fromNum = dto.from_number?.trim() || callerId || 'softphone';
    const toNum = dto.to_number.trim();
    const normFrom = normalizePhoneNumber(fromNum) || fromNum;
    const normTo = normalizePhoneNumber(toNum) || toNum;

    const remoteNumber = dto.direction === 'inbound' ? fromNum : toNum;
    let contactId = dto.contact_id ?? null;
    if (!contactId) {
      const match = await this.matchByPhone(conn, scope, remoteNumber);
      contactId = match.contact_id;
    }

    let providerCallId: string | null = null;
    let providerName: string | null = settings?.provider ?? null;
    if (dto.dial_provider && settings?.enabled && dto.direction === 'outbound') {
      const cfg = this.settingsService.toProviderConfig(settings);
      const adapter = getTelephonyAdapter(cfg.provider);
      const dialRes = await adapter.dial(
        cfg,
        {
          from: fromNum,
          to: toNum,
          callerId: callerId ?? undefined,
          record: settings.recording_policy === 'all',
        },
        this.fetcher,
      );
      providerCallId = dialRes.providerCallId;
      providerName = dialRes.provider;
    }

    const status = dto.status ?? (dto.channel === 'manual' ? 'answered' : 'ringing');
    const [call] = await conn.query(
      `INSERT INTO voip_calls (
         company_id, branch_id, direction, from_number, to_number,
         normalized_from, normalized_to, contact_id, user_id, queue_id,
         source_model, source_id, channel, status, outcome,
         started_at, answered_at, ended_at, wait_seconds, duration_seconds,
         notes, recording_consent, provider, provider_call_id, client_ref, created_by
       ) VALUES (
         $1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8::uuid, $9::uuid, $10::uuid,
         $11, $12::uuid, $13, $14, $15,
         COALESCE($16::timestamptz, now()), $17::timestamptz, $18::timestamptz,
         $19, $20, $21, $22, $23, $24, $25, $26::uuid
       ) RETURNING *`,
      [
        companyId,
        branchId,
        dto.direction,
        fromNum,
        toNum,
        normFrom,
        normTo,
        contactId,
        ctx.user?.sub ?? null,
        dto.queue_id ?? null,
        dto.source_model ?? null,
        dto.source_id ?? null,
        dto.channel ?? 'voip',
        status,
        dto.outcome ?? null,
        dto.started_at ?? null,
        dto.answered_at ?? null,
        dto.ended_at ?? null,
        Math.round(dto.wait_seconds ?? 0),
        Math.round(dto.duration_seconds ?? 0),
        dto.notes ?? null,
        dto.recording_consent ?? false,
        providerName,
        providerCallId,
        dto.client_ref ?? null,
        ctx.user?.sub ?? null,
      ],
    );

    const summary = `${dto.direction === 'inbound' ? 'Inbound' : 'Outbound'} ${dto.channel === 'cellular_call' ? 'mobile' : 'VoIP'} call (${status}): ${fromNum} → ${toNum}`;
    await this.recordTimeline(ctx.tenantId, call, ctx.user?.sub ?? null, summary);

    if (ENDED_STATUSES.has(status)) {
      await this.fireCallEndedHook(ctx.tenantId, conn, call);
      await this.notifyMissedOrVoicemail(ctx.tenantId, call);
    }
    await this.emitWs(ctx.tenantId, conn, 'voip:call_created', { call }, call);
    return call;
  }

  async listCalls(
    ctx: CatalogContext,
    query: {
      page?: number;
      limit?: number;
      direction?: string;
      status?: string;
      outcome?: string;
      user_id?: string;
      contact_id?: string;
      from?: string;
      to?: string;
      search?: string;
    },
  ) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 40));
    const offset = (page - 1) * limit;

    const params: unknown[] = [
      query.direction || null,
      query.status || null,
      query.outcome || null,
      query.user_id || null,
      query.contact_id || null,
      query.from || null,
      query.to || null,
      query.search ? `%${query.search.trim()}%` : null,
    ];
    const cf = companyFilter(scope, 'vc', params.length + 1);
    if (cf) params.push(cf.param);

    const where = `
      ($1::varchar IS NULL OR vc.direction = $1::varchar)
      AND ($2::varchar IS NULL OR vc.status = $2::varchar)
      AND ($3::varchar IS NULL OR vc.outcome = $3::varchar)
      AND ($4::uuid IS NULL OR vc.user_id = $4::uuid)
      AND ($5::uuid IS NULL OR vc.contact_id = $5::uuid)
      AND ($6::date IS NULL OR vc.started_at::date >= $6::date)
      AND ($7::date IS NULL OR vc.started_at::date <= $7::date)
      AND ($8::text IS NULL OR vc.from_number ILIKE $8 OR vc.to_number ILIKE $8 OR vc.notes ILIKE $8 OR c.name ILIKE $8)
      ${cf ? `AND ${cf.sql}` : ''}
    `;

    const [{ total }] = await conn.query(
      `SELECT COUNT(*)::int AS total
       FROM voip_calls vc
       LEFT JOIN contacts c ON c.id = vc.contact_id
       WHERE ${where}`,
      params,
    );

    const rows = await conn.query(
      `SELECT vc.*,
              c.name AS contact_name,
              COALESCE(NULLIF(TRIM(u.first_name || ' ' || u.last_name), ''), u.email) AS user_name,
              q.name AS queue_name
       FROM voip_calls vc
       LEFT JOIN contacts c ON c.id = vc.contact_id
       LEFT JOIN users u ON u.id = vc.user_id
       LEFT JOIN voip_queues q ON q.id = vc.queue_id
       WHERE ${where}
       ORDER BY vc.started_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    );

    return { data: rows, meta: { total: Number(total || 0), page, limit } };
  }

  async getCall(ctx: CatalogContext, id: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [row] = await conn.query(
      `SELECT vc.*,
              c.name AS contact_name,
              COALESCE(NULLIF(TRIM(u.first_name || ' ' || u.last_name), ''), u.email) AS user_name,
              q.name AS queue_name
       FROM voip_calls vc
       LEFT JOIN contacts c ON c.id = vc.contact_id
       LEFT JOIN users u ON u.id = vc.user_id
       LEFT JOIN voip_queues q ON q.id = vc.queue_id
       WHERE vc.id = $1::uuid`,
      [id],
    );
    if (!row || !isVisible(scope, row.company_id, row.branch_id)) {
      throw new NotFoundException('Call not found');
    }
    return row;
  }

  async updateCall(ctx: CatalogContext, id: string, dto: UpdateCallDto) {
    const existing = await this.getCall(ctx, id);
    const conn = await this.conn(ctx.tenantId);
    const [updated] = await conn.query(
      `UPDATE voip_calls SET
         status = COALESCE($2::varchar, status),
         outcome = COALESCE($3::varchar, outcome),
         notes = COALESCE($4::text, notes),
         answered_at = COALESCE($5::timestamptz, answered_at),
         ended_at = COALESCE($6::timestamptz, ended_at),
         duration_seconds = COALESCE($7::integer, duration_seconds),
         contact_id = COALESCE($8::uuid, contact_id),
         recording_consent = COALESCE($9::boolean, recording_consent),
         updated_at = now()
       WHERE id = $1::uuid
       RETURNING *`,
      [
        id,
        dto.status ?? null,
        dto.outcome ?? null,
        dto.notes ?? null,
        dto.answered_at ?? null,
        dto.ended_at ?? null,
        dto.duration_seconds != null ? Math.round(dto.duration_seconds) : null,
        dto.contact_id ?? null,
        dto.recording_consent ?? null,
      ],
    );

    const becameEnded =
      dto.status && ENDED_STATUSES.has(dto.status) && !ENDED_STATUSES.has(existing.status);
    if (becameEnded || dto.outcome || dto.notes) {
      await this.recordTimeline(
        ctx.tenantId,
        updated,
        ctx.user?.sub ?? null,
        `Call updated (${updated.status}${updated.outcome ? ` · ${updated.outcome}` : ''})`,
      );
    }
    if (becameEnded) {
      await this.fireCallEndedHook(ctx.tenantId, conn, updated);
      await this.notifyMissedOrVoicemail(ctx.tenantId, updated);
    }
    await this.emitWs(ctx.tenantId, conn, 'voip:call_updated', { call: updated }, updated);
    return updated;
  }

  async deleteCall(ctx: CatalogContext, id: string) {
    await this.getCall(ctx, id);
    const conn = await this.conn(ctx.tenantId);
    await conn.query(`DELETE FROM voip_calls WHERE id = $1::uuid`, [id]);
    return { deleted: true };
  }

  async exportCallsCsv(ctx: CatalogContext, query: Record<string, string>) {
    const res = await this.listCalls(ctx, { ...query, page: 1, limit: 100 });
    const header = ['Date', 'Direction', 'From', 'To', 'Contact', 'Agent', 'Channel', 'Status', 'Outcome', 'Duration (s)', 'Notes']
      .map(csvCell)
      .join(',');
    const lines = res.data.map((r: Row) =>
      [
        dayText(r.started_at),
        r.direction,
        r.from_number,
        r.to_number,
        r.contact_name ?? '',
        r.user_name ?? '',
        r.channel,
        r.status,
        r.outcome ?? '',
        r.duration_seconds ?? 0,
        r.notes ?? '',
      ]
        .map(csvCell)
        .join(','),
    );
    return [header, ...lines].join('\n');
  }

  async controlCall(
    ctx: CatalogContext,
    id: string,
    action: 'hangup' | 'transfer' | 'hold' | 'dtmf' | 'record',
    dto: CallControlDto,
  ) {
    const call = await this.getCall(ctx, id);
    const conn = await this.conn(ctx.tenantId);
    const settings = await this.settingsService.getRawSettingsForCompany(conn, call.company_id);
    const cfg = this.settingsService.toProviderConfig(settings);
    const adapter = getTelephonyAdapter(call.provider || cfg.provider);

    if (call.provider_call_id) {
      if (action === 'hangup') await adapter.hangup(cfg, call.provider_call_id, this.fetcher);
      if (action === 'transfer' && dto.target) {
        await adapter.transfer(cfg, call.provider_call_id, dto.target, dto.mode ?? 'blind', this.fetcher);
      }
      if (action === 'hold') await adapter.hold(cfg, call.provider_call_id, Boolean(dto.hold), this.fetcher);
      if (action === 'dtmf' && dto.digits) await adapter.dtmf(cfg, call.provider_call_id, dto.digits, this.fetcher);
      if (action === 'record' && dto.recording_action) {
        await adapter.record(cfg, call.provider_call_id, dto.recording_action, this.fetcher);
      }
    }

    if (action === 'record' && (dto.recording_action === 'pause' || dto.recording_action === 'resume')) {
      const paused = dto.recording_action === 'pause';
      await conn.query(
        `UPDATE voip_calls SET recording_paused_for_payment = $2::boolean, updated_at = now() WHERE id = $1::uuid`,
        [id, paused],
      );
      if (paused && call.recording_id) {
        await conn.query(
          `UPDATE voip_recordings SET payment_pause_count = payment_pause_count + 1 WHERE id = $1::uuid`,
          [call.recording_id],
        ).catch(() => {});
      }
      return { ok: true, action: dto.recording_action, recording_paused_for_payment: paused };
    }

    if (action === 'hangup') {
      return this.updateCall(ctx, id, {
        status: call.answered_at ? 'answered' : 'missed',
        ended_at: new Date().toISOString(),
      });
    }
    return { ok: true, action };
  }

  // ── Provider Webhooks (unauthenticated, signature-verified) ────────────────────

  async handleWebhook(
    tenantId: string,
    provider: string,
    input: WebhookVerifyInput,
  ) {
    if (!VOIP_PROVIDERS.includes(provider as any)) {
      throw new UnauthorizedException('Unsupported telephony provider');
    }

    const tenants = await this.db.getAllTenants().catch(() => [] as Array<{ id: string }>);
    if (!tenants.some((t) => String(t.id) === String(tenantId))) {
      throw new UnauthorizedException('Unknown tenant');
    }

    const conn = await this.conn(tenantId);
    const adapter = getTelephonyAdapter(provider);
    const parsedPreview = adapter.parseWebhook(input.params);
    const didCandidate = parsedPreview.direction === 'inbound' ? parsedPreview.to : parsedPreview.from;
    const didVariants = phoneMatchVariants(didCandidate);

    const matchedDid: Row[] = didVariants.length
      ? await conn
          .query(
            `SELECT company_id, branch_id
             FROM voip_numbers
             WHERE is_active = true
               AND (normalized_number = ANY($1::text[]) OR phone_number = ANY($1::text[]))
             LIMIT 1`,
            [didVariants],
          )
          .catch(() => [])
      : [];

    const matchedCompanyId = matchedDid[0]?.company_id ?? null;
    const matchedBranchId = matchedDid[0]?.branch_id ?? null;
    const settings = await this.settingsService.getRawSettingsForCompany(conn, matchedCompanyId);

    if (!settings || !settings.enabled || settings.provider !== provider) {
      this.logger.warn(`Rejected VoIP webhook for tenant=${tenantId} provider=${provider}: provider not configured`);
      throw new UnauthorizedException('Telephony provider is not configured for this tenant');
    }

    const cfg = this.settingsService.toProviderConfig(settings);
    if (!adapter.verifyWebhook(cfg, input)) {
      this.logger.warn(`Rejected VoIP webhook for tenant=${tenantId} provider=${provider}: invalid or missing signature`);
      throw new UnauthorizedException('Invalid telephony webhook signature');
    }

    const evt = parsedPreview;
    const match = await this.matchByPhone(conn, null, evt.direction === 'inbound' ? evt.from : evt.to);

    const existing: Row[] = evt.providerCallId
      ? await conn.query(
          `SELECT * FROM voip_calls WHERE provider_call_id = $1 LIMIT 1`,
          [evt.providerCallId],
        )
      : [];

    let call: Row;
    if (existing.length > 0) {
      const endedAt = ENDED_STATUSES.has(evt.status) ? new Date().toISOString() : null;
      const [updated] = await conn.query(
        `UPDATE voip_calls SET
           status = $2::varchar,
           duration_seconds = COALESCE($3::integer, duration_seconds),
           answered_at = CASE WHEN $2::varchar = 'in_progress' AND answered_at IS NULL THEN now() ELSE answered_at END,
           ended_at = COALESCE($4::timestamptz, ended_at),
           contact_id = COALESCE(contact_id, $5::uuid),
           updated_at = now()
         WHERE id = $1::uuid
         RETURNING *`,
        [existing[0].id, evt.status, evt.durationSeconds ?? null, endedAt, match.contact_id],
      );
      call = updated;
    } else {
      const [created] = await conn.query(
        `INSERT INTO voip_calls (
           company_id, branch_id, direction, from_number, to_number,
           normalized_from, normalized_to, contact_id, channel, status,
           duration_seconds, provider, provider_call_id
         ) VALUES (
           $1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8::uuid, 'voip', $9, $10, $11, $12
         ) RETURNING *`,
        [
          matchedCompanyId ?? settings?.company_id ?? null,
          matchedBranchId ?? settings?.branch_id ?? null,
          evt.direction,
          evt.from,
          evt.to,
          normalizePhoneNumber(evt.from) || evt.from,
          normalizePhoneNumber(evt.to) || evt.to,
          match.contact_id,
          evt.status,
          evt.durationSeconds ?? 0,
          evt.provider,
          evt.providerCallId,
        ],
      );
      call = created;
    }

    if (evt.status === 'ringing' && evt.direction === 'inbound') {
      await this.emitWs(tenantId, conn, 'voip:incoming_call', { call, match }, call);
    } else {
      await this.emitWs(tenantId, conn, 'voip:call_updated', { call, match }, call);
    }

    if (ENDED_STATUSES.has(evt.status)) {
      await this.recordTimeline(
        tenantId,
        call,
        call.user_id ?? null,
        `Call ${evt.status}: ${evt.from} → ${evt.to}`,
      );
      await this.fireCallEndedHook(tenantId, conn, call);
      await this.notifyMissedOrVoicemail(tenantId, call);
    }

    return { ok: true, call_id: call.id, status: call.status };
  }

  // ── Encrypted Call Recordings & Retention Cleanup ────────────────────────────

  /**
   * Resolves effective recording policy: user extension override -> queue override -> company default.
   */
  async resolveEffectiveRecordingPolicy(
    conn: Queryable,
    companyId: string | null,
    queueId?: string | null,
    userId?: string | null,
  ): Promise<'off' | 'all' | 'on_demand'> {
    if (userId) {
      const [ext] = await conn
        .query(`SELECT recording_policy FROM voip_extensions WHERE user_id = $1::uuid LIMIT 1`, [userId])
        .catch(() => []);
      if (ext?.recording_policy && ext.recording_policy !== 'inherit') {
        return ext.recording_policy;
      }
    }
    if (queueId) {
      const [q] = await conn
        .query(`SELECT recording_policy FROM voip_queues WHERE id = $1::uuid LIMIT 1`, [queueId])
        .catch(() => []);
      if (q?.recording_policy && q.recording_policy !== 'inherit') {
        return q.recording_policy;
      }
    }
    const settings = await this.settingsService.getRawSettingsForCompany(conn, companyId);
    return (settings?.recording_policy as 'off' | 'all' | 'on_demand') || 'off';
  }

  async saveRecording(ctx: CatalogContext, callId: string, dto: UploadRecordingDto) {
    const call = await this.getCall(ctx, callId);
    const conn = await this.conn(ctx.tenantId);
    const settings = await this.settingsService.getRawSettingsForCompany(conn, call.company_id);
    const retentionDays = Number(settings?.recording_retention_days || 90);
    const expiresAt = new Date(Date.now() + retentionDays * 86_400_000).toISOString();

    const rawBytes = Buffer.from(dto.audio_base64, 'base64');
    const enc = this.secrets.encryptBuffer(rawBytes);

    fs.mkdirSync(this.recordingsDir, { recursive: true });
    const storageKey = `${crypto.randomUUID()}.enc`;
    fs.writeFileSync(path.join(this.recordingsDir, storageKey), enc.ciphertext);

    const [rec] = await conn.query(
      `INSERT INTO voip_recordings (
         company_id, branch_id, call_id, storage_key, mime_type, size_bytes,
         duration_seconds, encrypted, encryption_iv, encryption_tag, expires_at
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, true, $8, $9, $10::timestamptz)
       RETURNING *`,
      [
        call.company_id ?? null,
        call.branch_id ?? null,
        callId,
        storageKey,
        dto.mime_type || 'audio/webm',
        rawBytes.length,
        Math.round(dto.duration_seconds ?? call.duration_seconds ?? 0),
        enc.iv,
        enc.tag,
        expiresAt,
      ],
    );

    await conn.query(`UPDATE voip_calls SET recording_id = $2::uuid WHERE id = $1::uuid`, [
      callId,
      rec.id,
    ]);
    return rec;
  }

  async getRecordingBytes(ctx: CatalogContext, recordingId: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [rec] = await conn.query(
      `SELECT * FROM voip_recordings WHERE id = $1::uuid AND deleted_at IS NULL`,
      [recordingId],
    );
    if (!rec || !isVisible(scope, rec.company_id, rec.branch_id)) {
      throw new NotFoundException('Recording not found');
    }
    const filePath = path.join(this.recordingsDir, path.basename(String(rec.storage_key)));
    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('Recording file missing from storage');
    }
    const ciphertext = fs.readFileSync(filePath);
    const buffer = rec.encrypted
      ? this.secrets.decryptBuffer(ciphertext, rec.encryption_iv, rec.encryption_tag)
      : ciphertext;
    return { buffer, mimeType: rec.mime_type || 'audio/webm' };
  }

  async deleteRecording(ctx: CatalogContext, recordingId: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [rec] = await conn.query(
      `SELECT * FROM voip_recordings WHERE id = $1::uuid AND deleted_at IS NULL`,
      [recordingId],
    );
    if (!rec || !isVisible(scope, rec.company_id, rec.branch_id)) {
      throw new NotFoundException('Recording not found');
    }
    const filePath = path.join(this.recordingsDir, path.basename(String(rec.storage_key)));
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    await conn.query(`UPDATE voip_recordings SET deleted_at = now() WHERE id = $1::uuid`, [recordingId]);
    await conn.query(`UPDATE voip_calls SET recording_id = NULL WHERE recording_id = $1::uuid`, [recordingId]);
    return { deleted: true };
  }

  async cleanupExpiredRecordingsForTenant(tenantId: string): Promise<number> {
    const conn = await this.conn(tenantId);
    const lockRows: Row[] = await conn.query(
      `SELECT pg_try_advisory_lock(hashtext('voip_recording_cleanup')) AS locked`,
    );
    if (!lockRows[0]?.locked) return 0;

    try {
      const expired: Row[] = await conn.query(
        `SELECT id, storage_key FROM voip_recordings
         WHERE deleted_at IS NULL AND expires_at IS NOT NULL AND expires_at <= now()
         LIMIT 200`,
      );
      for (const rec of expired) {
        const filePath = path.join(this.recordingsDir, path.basename(String(rec.storage_key)));
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        await conn.query(`UPDATE voip_recordings SET deleted_at = now() WHERE id = $1::uuid`, [rec.id]);
        await conn.query(`UPDATE voip_calls SET recording_id = NULL WHERE recording_id = $1::uuid`, [rec.id]);
      }
      return expired.length;
    } finally {
      await conn.query(`SELECT pg_advisory_unlock(hashtext('voip_recording_cleanup'))`).catch(() => {});
    }
  }

  @Cron(CronExpression.EVERY_HOUR)
  async scheduledRecordingCleanup() {
    if (process.env.ENABLE_CRON !== 'true' || this.cleanupRunning) return;
    this.cleanupRunning = true;
    try {
      const tenants = (await this.db.getAllTenants().catch(() => [])) ?? [];
      for (const t of tenants) {
        await this.cleanupExpiredRecordingsForTenant(t.id).catch(() => {});
      }
    } finally {
      this.cleanupRunning = false;
    }
  }

  // ── Contact Center: Agent States, Queue Board & Callbacks ────────────────────

  async setAgentState(ctx: CatalogContext, dto: SetAgentStateDto) {
    if (!ctx.user?.sub) throw new BadRequestException('User context missing');
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [row] = await conn.query(
      `INSERT INTO voip_agent_states (company_id, branch_id, user_id, state, current_call_id, updated_at)
       VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::uuid, now())
       ON CONFLICT (user_id) DO UPDATE SET
         state = EXCLUDED.state,
         current_call_id = EXCLUDED.current_call_id,
         updated_at = now()
       RETURNING *`,
      [
        defaultRecordCompany(scope),
        defaultRecordBranch(scope),
        ctx.user.sub,
        dto.state,
        dto.current_call_id ?? null,
      ],
    );
    await this.emitWs(
      ctx.tenantId,
      conn,
      'voip:agent_state',
      {
        user_id: ctx.user.sub,
        state: dto.state,
        current_call_id: dto.current_call_id ?? null,
      },
      { company_id: defaultRecordCompany(scope), branch_id: defaultRecordBranch(scope), user_id: ctx.user.sub },
    );
    return row;
  }

  async getContactCenterBoard(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);

    const pAgents: unknown[] = [];
    const af = companyFilter(scope, 'a', 1);
    if (af) pAgents.push(af.param);
    const agents = await conn.query(
      `SELECT a.*, COALESCE(NULLIF(TRIM(u.first_name || ' ' || u.last_name), ''), u.email) AS user_name
       FROM voip_agent_states a
       LEFT JOIN users u ON u.id = a.user_id
       WHERE 1=1 ${af ? `AND ${af.sql}` : ''}
       ORDER BY a.updated_at DESC`,
      pAgents,
    );

    const pCalls: unknown[] = [];
    const cf = companyFilter(scope, 'vc', 1);
    if (cf) pCalls.push(cf.param);

    const waitingCalls = await conn.query(
      `SELECT vc.*, c.name AS contact_name, q.name AS queue_name
       FROM voip_calls vc
       LEFT JOIN contacts c ON c.id = vc.contact_id
       LEFT JOIN voip_queues q ON q.id = vc.queue_id
       WHERE vc.status IN ('ringing', 'in_progress') ${cf ? `AND ${cf.sql}` : ''}
       ORDER BY vc.started_at ASC
       LIMIT 50`,
      pCalls,
    );

    const [todayStats] = await conn.query(
      `SELECT
         COUNT(*) FILTER (WHERE status = 'answered')::int AS answered_today,
         COUNT(*) FILTER (WHERE status = 'missed')::int AS missed_today,
         COUNT(*) FILTER (WHERE status = 'abandoned')::int AS abandoned_today,
         COALESCE(ROUND(AVG(wait_seconds)), 0)::int AS avg_wait_seconds,
         COALESCE(ROUND(AVG(duration_seconds) FILTER (WHERE status = 'answered')), 0)::int AS avg_handle_seconds
       FROM voip_calls vc
       WHERE vc.started_at::date = CURRENT_DATE ${cf ? `AND ${cf.sql}` : ''}`,
      pCalls,
    );

    return {
      agents,
      waiting_calls: waitingCalls,
      today: todayStats ?? {
        answered_today: 0,
        missed_today: 0,
        abandoned_today: 0,
        avg_wait_seconds: 0,
        avg_handle_seconds: 0,
      },
    };
  }

  async listCallbacks(ctx: CatalogContext, status?: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [status || null];
    const cf = companyFilter(scope, 'cb', 2);
    if (cf) params.push(cf.param);
    return conn.query(
      `SELECT cb.*, c.name AS contact_name,
              COALESCE(NULLIF(TRIM(u.first_name || ' ' || u.last_name), ''), u.email) AS assigned_user_name
       FROM voip_callbacks cb
       LEFT JOIN contacts c ON c.id = cb.contact_id
       LEFT JOIN users u ON u.id = cb.assigned_user_id
       WHERE ($1::varchar IS NULL OR cb.status = $1::varchar)
         ${cf ? `AND ${cf.sql}` : ''}
       ORDER BY cb.scheduled_for ASC
       LIMIT 100`,
      params,
    );
  }

  async createCallback(ctx: CatalogContext, dto: CreateCallbackDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [row] = await conn.query(
      `INSERT INTO voip_callbacks (
         company_id, branch_id, call_id, contact_id, phone_number,
         assigned_user_id, queue_id, scheduled_for, notes, created_by
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6::uuid, $7::uuid, $8::timestamptz, $9, $10::uuid)
       RETURNING *`,
      [
        defaultRecordCompany(scope),
        defaultRecordBranch(scope),
        dto.call_id ?? null,
        dto.contact_id ?? null,
        dto.phone_number.trim(),
        dto.assigned_user_id ?? ctx.user?.sub ?? null,
        dto.queue_id ?? null,
        dto.scheduled_for,
        dto.notes ?? null,
        ctx.user?.sub ?? null,
      ],
    );
    return row;
  }

  async updateCallback(ctx: CatalogContext, id: string, dto: UpdateCallbackDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [existing] = await conn.query(`SELECT * FROM voip_callbacks WHERE id = $1::uuid`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) {
      throw new NotFoundException('Callback not found');
    }
    const [updated] = await conn.query(
      `UPDATE voip_callbacks SET
         status = COALESCE($2::varchar, status),
         notes = COALESCE($3::text, notes),
         assigned_user_id = COALESCE($4::uuid, assigned_user_id),
         completed_at = CASE WHEN $2::varchar = 'completed' THEN now() ELSE completed_at END,
         updated_at = now()
       WHERE id = $1::uuid
       RETURNING *`,
      [id, dto.status ?? null, dto.notes ?? null, dto.assigned_user_id ?? null],
    );
    return updated;
  }

  // ── Reports & Analytics ──────────────────────────────────────────────────────

  async getReports(ctx: CatalogContext, from?: string, to?: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [from || null, to || null];
    const cf = companyFilter(scope, 'vc', 3);
    if (cf) params.push(cf.param);
    const where = `($1::date IS NULL OR vc.started_at::date >= $1::date) AND ($2::date IS NULL OR vc.started_at::date <= $2::date) ${cf ? `AND ${cf.sql}` : ''}`;

    const [summary] = await conn.query(
      `SELECT
         COUNT(*)::int AS total_calls,
         COUNT(*) FILTER (WHERE direction = 'inbound')::int AS inbound_calls,
         COUNT(*) FILTER (WHERE direction = 'outbound')::int AS outbound_calls,
         COUNT(*) FILTER (WHERE status = 'answered')::int AS answered_calls,
         COUNT(*) FILTER (WHERE status = 'missed')::int AS missed_calls,
         COUNT(*) FILTER (WHERE status = 'abandoned')::int AS abandoned_calls,
         COALESCE(ROUND(AVG(duration_seconds) FILTER (WHERE status = 'answered')), 0)::int AS avg_handle_seconds,
         COALESCE(ROUND(AVG(wait_seconds)), 0)::int AS avg_wait_seconds
       FROM voip_calls vc
       WHERE ${where}`,
      params,
    );

    const byDay: Row[] = await conn.query(
      `SELECT vc.started_at::date AS day,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE direction = 'inbound')::int AS inbound,
              COUNT(*) FILTER (WHERE direction = 'outbound')::int AS outbound,
              COUNT(*) FILTER (WHERE status = 'answered')::int AS answered,
              COUNT(*) FILTER (WHERE status = 'missed')::int AS missed
       FROM voip_calls vc
       WHERE ${where}
       GROUP BY vc.started_at::date
       ORDER BY vc.started_at::date ASC`,
      params,
    );

    const byUser: Row[] = await conn.query(
      `SELECT vc.user_id,
              COALESCE(NULLIF(TRIM(u.first_name || ' ' || u.last_name), ''), u.email, 'Unassigned') AS user_name,
              COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE vc.status = 'answered')::int AS answered,
              COUNT(*) FILTER (WHERE vc.status = 'missed')::int AS missed,
              COALESCE(ROUND(AVG(vc.duration_seconds) FILTER (WHERE vc.status = 'answered')), 0)::int AS avg_handle_seconds
       FROM voip_calls vc
       LEFT JOIN users u ON u.id = vc.user_id
       WHERE ${where}
       GROUP BY vc.user_id, u.first_name, u.last_name, u.email
       ORDER BY total DESC
       LIMIT 50`,
      params,
    );

    const byContact: Row[] = await conn.query(
      `SELECT vc.contact_id,
              COALESCE(c.name, vc.from_number) AS contact_name,
              COUNT(*)::int AS total,
              COALESCE(SUM(vc.duration_seconds), 0)::int AS total_duration_seconds
       FROM voip_calls vc
       LEFT JOIN contacts c ON c.id = vc.contact_id
       WHERE ${where}
       GROUP BY vc.contact_id, c.name, vc.from_number
       ORDER BY total DESC
       LIMIT 25`,
      params,
    );

    return {
      summary: summary ?? {
        total_calls: 0,
        inbound_calls: 0,
        outbound_calls: 0,
        answered_calls: 0,
        missed_calls: 0,
        abandoned_calls: 0,
        avg_handle_seconds: 0,
        avg_wait_seconds: 0,
      },
      by_day: byDay.map((r) => ({ ...r, day: dayText(r.day) })),
      by_user: byUser,
      by_contact: byContact,
    };
  }
}
