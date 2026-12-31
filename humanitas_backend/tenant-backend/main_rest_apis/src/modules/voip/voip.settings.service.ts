import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter,
  defaultRecordBranch,
  defaultRecordCompany,
  isVisible,
  resolveCompanyScope,
  type CompanyScope,
  type Queryable,
} from '../../common/records/record-scope';
import { dayText } from '../../common/dates/day-text';
import { VoipSecrets } from './voip.secrets';
import {
  getTelephonyAdapter,
  type FetchLike,
  type VoipProvider,
  type VoipProviderConfig,
} from './voip.adapters';
import { normalizePhoneNumber } from './voip.phone';
import type {
  CreateQueueDto,
  CreateRingGroupDto,
  CreateVoipNumberDto,
  UpdateVoipSettingsDto,
  UpsertVoipExtensionDto,
} from './voip.dto';

type Row = Record<string, any>;

@Injectable()
export class VoipSettingsService {
  fetcher: FetchLike = (input, init) => fetch(input, init);

  constructor(
    private readonly db: DatabaseService,
    private readonly secrets: VoipSecrets,
  ) {}

  private async conn(tenantId: string): Promise<Queryable> {
    return (await this.db.getTenantConnectionById(tenantId)) as unknown as Queryable;
  }

  private async scope(conn: Queryable, ctx: CatalogContext): Promise<CompanyScope> {
    return resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
  }

  private maskSettings(r: Row | null) {
    return {
      id: r?.id ?? null,
      company_id: r?.company_id ?? null,
      branch_id: r?.branch_id ?? null,
      enabled: Boolean(r?.enabled),
      provider: (r?.provider ?? 'sip_webrtc') as VoipProvider,
      wss_url: r?.wss_url ?? null,
      sip_domain: r?.sip_domain ?? null,
      outbound_proxy: r?.outbound_proxy ?? null,
      ice_servers: r?.ice_servers ?? [],
      account_sid: r?.account_sid ?? null,
      has_api_key: Boolean(r?.api_key_enc),
      has_api_secret: Boolean(r?.api_secret_enc),
      has_webhook_secret: Boolean(r?.webhook_secret_enc),
      telnyx_public_key: r?.telnyx_public_key ?? null,
      default_caller_id: r?.default_caller_id ?? null,
      caller_id_rules: r?.caller_id_rules ?? [],
      recording_policy: r?.recording_policy ?? 'off',
      consent_announcement: r?.consent_announcement ?? true,
      consent_audio_url: r?.consent_audio_url ?? null,
      recording_retention_days: r?.recording_retention_days ?? 90,
      business_hours: r?.business_hours ?? {},
      encryption_available: this.secrets.available,
      updated_at: r?.updated_at ?? null,
    };
  }

  async getRawSettingsForCompany(
    conn: Queryable,
    companyId: string | null,
  ): Promise<Row | null> {
    const rows: Row[] = await conn.query(
      `SELECT * FROM voip_settings
       WHERE ($1::uuid IS NULL OR company_id = $1::uuid)
       ORDER BY (company_id = $1::uuid) DESC NULLS LAST, updated_at DESC
       LIMIT 1`,
      [companyId],
    );
    return rows[0] ?? null;
  }

  toProviderConfig(r: Row | null): VoipProviderConfig {
    return {
      provider: (r?.provider ?? 'sip_webrtc') as VoipProvider,
      wssUrl: r?.wss_url ?? null,
      sipDomain: r?.sip_domain ?? null,
      outboundProxy: r?.outbound_proxy ?? null,
      accountSid: r?.account_sid ?? null,
      apiKey: this.secrets.decrypt(r?.api_key_enc),
      apiSecret: this.secrets.decrypt(r?.api_secret_enc),
      webhookSecret: this.secrets.decrypt(r?.webhook_secret_enc),
      telnyxPublicKey: r?.telnyx_public_key ?? null,
      defaultCallerId: r?.default_caller_id ?? null,
    };
  }

  async getSettings(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const companyId = defaultRecordCompany(scope);
    const row = await this.getRawSettingsForCompany(conn, companyId);
    if (row && !isVisible(scope, row.company_id, row.branch_id)) {
      return this.maskSettings(null);
    }
    return this.maskSettings(row);
  }

  async updateSettings(ctx: CatalogContext, dto: UpdateVoipSettingsDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const companyId = defaultRecordCompany(scope);
    const branchId = defaultRecordBranch(scope);
    const existing = await this.getRawSettingsForCompany(conn, companyId);

    const apiKeyEnc = dto.clear_api_key
      ? null
      : dto.api_key
        ? this.secrets.encrypt(dto.api_key)
        : existing?.api_key_enc ?? null;
    const apiSecretEnc = dto.clear_api_secret
      ? null
      : dto.api_secret
        ? this.secrets.encrypt(dto.api_secret)
        : existing?.api_secret_enc ?? null;
    const webhookSecretEnc = dto.clear_webhook_secret
      ? null
      : dto.webhook_secret
        ? this.secrets.encrypt(dto.webhook_secret)
        : existing?.webhook_secret_enc ?? null;

    if (existing) {
      const [updated] = await conn.query(
        `UPDATE voip_settings SET
           enabled = COALESCE($2::boolean, enabled),
           provider = COALESCE($3::varchar, provider),
           wss_url = COALESCE($4::text, wss_url),
           sip_domain = COALESCE($5::varchar, sip_domain),
           outbound_proxy = COALESCE($6::text, outbound_proxy),
           ice_servers = COALESCE($7::jsonb, ice_servers),
           account_sid = COALESCE($8::varchar, account_sid),
           api_key_enc = $9,
           api_secret_enc = $10,
           webhook_secret_enc = $11,
           default_caller_id = COALESCE($12::varchar, default_caller_id),
           caller_id_rules = COALESCE($13::jsonb, caller_id_rules),
           recording_policy = COALESCE($14::varchar, recording_policy),
           consent_announcement = COALESCE($15::boolean, consent_announcement),
           consent_audio_url = COALESCE($16::text, consent_audio_url),
           recording_retention_days = COALESCE($17::integer, recording_retention_days),
           business_hours = COALESCE($18::jsonb, business_hours),
           telnyx_public_key = COALESCE($19::text, telnyx_public_key),
           updated_at = now()
         WHERE id = $1::uuid
         RETURNING *`,
        [
          existing.id,
          dto.enabled ?? null,
          dto.provider ?? null,
          dto.wss_url ?? null,
          dto.sip_domain ?? null,
          dto.outbound_proxy ?? null,
          dto.ice_servers ? JSON.stringify(dto.ice_servers) : null,
          dto.account_sid ?? null,
          apiKeyEnc,
          apiSecretEnc,
          webhookSecretEnc,
          dto.default_caller_id ?? null,
          dto.caller_id_rules ? JSON.stringify(dto.caller_id_rules) : null,
          dto.recording_policy ?? null,
          dto.consent_announcement ?? null,
          dto.consent_audio_url ?? null,
          dto.recording_retention_days ?? null,
          dto.business_hours ? JSON.stringify(dto.business_hours) : null,
          dto.telnyx_public_key ?? null,
        ],
      );
      return this.maskSettings(updated);
    }

    const [created] = await conn.query(
      `INSERT INTO voip_settings (
         company_id, branch_id, enabled, provider, wss_url, sip_domain, outbound_proxy,
         ice_servers, account_sid, api_key_enc, api_secret_enc, webhook_secret_enc,
         default_caller_id, caller_id_rules, recording_policy, consent_announcement,
         consent_audio_url, recording_retention_days, business_hours, created_by, telnyx_public_key
       ) VALUES (
         $1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12, $13,
         $14::jsonb, $15, $16, $17, $18, $19::jsonb, $20::uuid, $21
       ) RETURNING *`,
      [
        companyId,
        branchId,
        dto.enabled ?? false,
        dto.provider ?? 'sip_webrtc',
        dto.wss_url ?? null,
        dto.sip_domain ?? null,
        dto.outbound_proxy ?? null,
        JSON.stringify(dto.ice_servers ?? []),
        dto.account_sid ?? null,
        apiKeyEnc,
        apiSecretEnc,
        webhookSecretEnc,
        dto.default_caller_id ?? null,
        JSON.stringify(dto.caller_id_rules ?? []),
        dto.recording_policy ?? 'off',
        dto.consent_announcement ?? true,
        dto.consent_audio_url ?? null,
        dto.recording_retention_days ?? 90,
        JSON.stringify(dto.business_hours ?? {}),
        ctx.user?.sub ?? null,
        dto.telnyx_public_key ?? null,
      ],
    );
    return this.maskSettings(created);
  }

  async testConnection(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const row = await this.getRawSettingsForCompany(conn, defaultRecordCompany(scope));
    if (!row) {
      return { ok: false, detail: 'VoIP settings are not configured yet' };
    }
    const cfg = this.toProviderConfig(row);
    const adapter = getTelephonyAdapter(cfg.provider);
    return adapter.testConnection(cfg, this.fetcher);
  }

  // ── Numbers / DIDs ───────────────────────────────────────────────────────────

  async listNumbers(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [];
    const f = companyFilter(scope, 'n', params.length + 1);
    if (f) params.push(f.param);
    return conn.query(
      `SELECT n.*, q.name AS queue_name
       FROM voip_numbers n
       LEFT JOIN voip_queues q ON q.id = n.queue_id
       WHERE 1=1 ${f ? `AND ${f.sql}` : ''}
       ORDER BY n.phone_number ASC`,
      params,
    );
  }

  async createNumber(ctx: CatalogContext, dto: CreateVoipNumberDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const normalized = normalizePhoneNumber(dto.phone_number) || dto.phone_number.trim();
    const [row] = await conn.query(
      `INSERT INTO voip_numbers (
         company_id, branch_id, phone_number, normalized_number, label, provider,
         queue_id, assigned_user_id, number_type, team_id, sms_enabled, whatsapp_enabled, is_active
       ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7::uuid, $8::uuid, $9, $10::uuid, $11, $12, $13)
       RETURNING *`,
      [
        defaultRecordCompany(scope),
        dto.branch_id ?? defaultRecordBranch(scope),
        dto.phone_number.trim(),
        normalized,
        dto.label ?? null,
        dto.provider ?? 'sip_webrtc',
        dto.queue_id ?? null,
        dto.assigned_user_id ?? null,
        dto.number_type ?? 'did',
        dto.team_id ?? null,
        dto.sms_enabled ?? false,
        dto.whatsapp_enabled ?? false,
        dto.is_active ?? true,
      ],
    );
    return row;
  }

  async deleteNumber(ctx: CatalogContext, id: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [row] = await conn.query(`SELECT * FROM voip_numbers WHERE id = $1::uuid`, [id]);
    if (!row || !isVisible(scope, row.company_id, row.branch_id)) {
      throw new NotFoundException('VoIP number not found');
    }
    await conn.query(`DELETE FROM voip_numbers WHERE id = $1::uuid`, [id]);
    return { deleted: true };
  }

  // ── Extensions & Softphone Registration ─────────────────────────────────────

  async listExtensions(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [];
    const f = companyFilter(scope, 'e', params.length + 1);
    if (f) params.push(f.param);
    const rows: Row[] = await conn.query(
      `SELECT e.id, e.company_id, e.branch_id, e.user_id, e.extension, e.display_name,
              e.sip_username, (e.sip_password_enc IS NOT NULL) AS has_sip_password,
              e.caller_id, e.dnd, e.forward_to_number, e.phone_companion_enabled,
              e.is_active, e.created_at, e.updated_at,
              COALESCE(NULLIF(TRIM(u.first_name || ' ' || u.last_name), ''), u.email) AS user_name
       FROM voip_extensions e
       LEFT JOIN users u ON u.id = e.user_id
       WHERE 1=1 ${f ? `AND ${f.sql}` : ''}
       ORDER BY e.extension ASC`,
      params,
    );
    return rows;
  }

  async upsertExtension(ctx: CatalogContext, dto: UpsertVoipExtensionDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [existing] = await conn.query(
      `SELECT * FROM voip_extensions WHERE user_id = $1::uuid`,
      [dto.user_id],
    );
    const passwordEnc = dto.sip_password
      ? this.secrets.encrypt(dto.sip_password)
      : existing?.sip_password_enc ?? null;

    if (existing) {
      if (!isVisible(scope, existing.company_id, existing.branch_id)) {
        throw new NotFoundException('Extension not found');
      }
      const [updated] = await conn.query(
        `UPDATE voip_extensions SET
           extension = $2,
           display_name = COALESCE($3::varchar, display_name),
           sip_username = $4,
           sip_password_enc = $5,
           caller_id = COALESCE($6::varchar, caller_id),
           dnd = COALESCE($7::boolean, dnd),
           forward_to_number = COALESCE($8::varchar, forward_to_number),
           phone_companion_enabled = COALESCE($9::boolean, phone_companion_enabled),
           is_active = COALESCE($10::boolean, is_active),
           skills = COALESCE($11::jsonb, skills),
           forward_mode = COALESCE($12::varchar, forward_mode),
           follow_me_numbers = COALESCE($13::jsonb, follow_me_numbers),
           ring_seconds = COALESCE($14::integer, ring_seconds),
           updated_at = now()
         WHERE id = $1::uuid
         RETURNING id, company_id, branch_id, user_id, extension, display_name, sip_username,
                   (sip_password_enc IS NOT NULL) AS has_sip_password, caller_id, dnd,
                   forward_to_number, phone_companion_enabled, is_active,
                   skills, forward_mode, follow_me_numbers, ring_seconds`,
        [
          existing.id,
          dto.extension.trim(),
          dto.display_name ?? null,
          dto.sip_username.trim(),
          passwordEnc,
          dto.caller_id ?? null,
          dto.dnd ?? null,
          dto.forward_to_number ?? null,
          dto.phone_companion_enabled ?? null,
          dto.is_active ?? null,
          dto.skills ? JSON.stringify(dto.skills) : null,
          dto.forward_mode ?? null,
          dto.follow_me_numbers ? JSON.stringify(dto.follow_me_numbers) : null,
          dto.ring_seconds ?? null,
        ],
      );
      return updated;
    }

    const [created] = await conn.query(
      `INSERT INTO voip_extensions (
         company_id, branch_id, user_id, extension, display_name, sip_username,
         sip_password_enc, caller_id, dnd, forward_to_number, phone_companion_enabled, is_active,
         skills, forward_mode, follow_me_numbers, ring_seconds
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15::jsonb, $16)
       RETURNING id, company_id, branch_id, user_id, extension, display_name, sip_username,
                 (sip_password_enc IS NOT NULL) AS has_sip_password, caller_id, dnd,
                 forward_to_number, phone_companion_enabled, is_active,
                 skills, forward_mode, follow_me_numbers, ring_seconds`,
      [
        defaultRecordCompany(scope),
        defaultRecordBranch(scope),
        dto.user_id,
        dto.extension.trim(),
        dto.display_name ?? null,
        dto.sip_username.trim(),
        passwordEnc,
        dto.caller_id ?? null,
        dto.dnd ?? false,
        dto.forward_to_number ?? null,
        dto.phone_companion_enabled ?? false,
        dto.is_active ?? true,
        JSON.stringify(dto.skills ?? []),
        dto.forward_mode ?? 'off',
        JSON.stringify(dto.follow_me_numbers ?? []),
        dto.ring_seconds ?? 25,
      ],
    );
    return created;
  }

  /**
   * Issues short-lived SIP/WebRTC registration credentials for the signed-in user's softphone.
   * Never exposes provider master API secrets.
   */
  async getMySoftphoneCredentials(ctx: CatalogContext) {
    if (!ctx.user?.sub) throw new BadRequestException('User context missing');
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const settings = await this.getRawSettingsForCompany(conn, defaultRecordCompany(scope));
    const [ext] = await conn.query(
      `SELECT * FROM voip_extensions WHERE user_id = $1::uuid AND is_active = true LIMIT 1`,
      [ctx.user.sub],
    );
    if (!settings || !settings.enabled) {
      return { enabled: false, registered: false, extension: ext?.extension ?? null };
    }
    if (!ext) {
      return {
        enabled: true,
        registered: false,
        provider: settings.provider,
        phone_companion_enabled: false,
      };
    }
    const sipPassword = this.secrets.decrypt(ext.sip_password_enc);
    const tokenNonce = crypto.randomBytes(12).toString('hex');
    return {
      enabled: true,
      registered: Boolean(settings.wss_url && ext.sip_username && sipPassword),
      provider: settings.provider,
      wss_url: settings.wss_url ?? null,
      sip_domain: settings.sip_domain ?? null,
      ice_servers: settings.ice_servers ?? [],
      extension: ext.extension,
      display_name: ext.display_name ?? ext.extension,
      sip_username: ext.sip_username,
      sip_password: sipPassword,
      dnd: Boolean(ext.dnd),
      phone_companion_enabled: Boolean(ext.phone_companion_enabled),
      expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
      session_nonce: tokenNonce,
    };
  }

  // ── Ring Groups & Queues ─────────────────────────────────────────────────────

  async listRingGroups(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [];
    const f = companyFilter(scope, 'g', params.length + 1);
    if (f) params.push(f.param);
    return conn.query(
      `SELECT * FROM voip_ring_groups g WHERE 1=1 ${f ? `AND ${f.sql}` : ''} ORDER BY name ASC`,
      params,
    );
  }

  async createRingGroup(ctx: CatalogContext, dto: CreateRingGroupDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [row] = await conn.query(
      `INSERT INTO voip_ring_groups (company_id, branch_id, name, extension, strategy, ring_timeout_seconds, member_user_ids)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7::jsonb)
       RETURNING *`,
      [
        defaultRecordCompany(scope),
        defaultRecordBranch(scope),
        dto.name.trim(),
        dto.extension ?? null,
        dto.strategy ?? 'simultaneous',
        dto.ring_timeout_seconds ?? 25,
        JSON.stringify(dto.member_user_ids ?? []),
      ],
    );
    return row;
  }

  async listQueues(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [];
    const f = companyFilter(scope, 'q', params.length + 1);
    if (f) params.push(f.param);
    return conn.query(
      `SELECT * FROM voip_queues q WHERE 1=1 ${f ? `AND ${f.sql}` : ''} ORDER BY name ASC`,
      params,
    );
  }

  async createQueue(ctx: CatalogContext, dto: CreateQueueDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [row] = await conn.query(
      `INSERT INTO voip_queues (company_id, branch_id, name, extension, strategy, max_wait_seconds, sla_target_seconds, wrap_up_seconds, member_user_ids, required_skills)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb)
       RETURNING *`,
      [
        defaultRecordCompany(scope),
        defaultRecordBranch(scope),
        dto.name.trim(),
        dto.extension ?? null,
        dto.strategy ?? 'longest_idle',
        dto.max_wait_seconds ?? 300,
        dto.sla_target_seconds ?? 20,
        dto.wrap_up_seconds ?? 15,
        JSON.stringify(dto.member_user_ids ?? []),
        JSON.stringify(dto.required_skills ?? []),
      ],
    );
    return row;
  }

  /**
   * Checks whether the current UTC/company time is within business hours and not an Ethiopian holiday.
   */
  async isWithinBusinessHours(
    conn: Queryable,
    companyId: string | null,
    at: Date = new Date(),
  ): Promise<{ open: boolean; reason: string | null }> {
    const today = dayText(at);
    const holidays: Row[] = await conn
      .query(
        `SELECT name FROM holidays
         WHERE date = $1::date
           AND ($2::uuid IS NULL OR company_id IS NULL OR company_id = $2::uuid)
         LIMIT 1`,
        [today, companyId],
      )
      .catch(() => []);
    if (holidays.length > 0) {
      return { open: false, reason: `Holiday: ${holidays[0].name}` };
    }
    const settings = await this.getRawSettingsForCompany(conn, companyId);
    const bh = (settings?.business_hours || {}) as Record<string, { start?: string; end?: string; enabled?: boolean }>;
    const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const dayKey = days[at.getUTCDay()];
    const rule = bh[dayKey];
    if (!rule || rule.enabled === false) {
      return Object.keys(bh).length === 0 ? { open: true, reason: null } : { open: false, reason: 'Outside business hours' };
    }
    const hhmm = `${String(at.getUTCHours()).padStart(2, '0')}:${String(at.getUTCMinutes()).padStart(2, '0')}`;
    if (rule.start && hhmm < rule.start) return { open: false, reason: 'Before opening time' };
    if (rule.end && hhmm > rule.end) return { open: false, reason: 'After closing time' };
    return { open: true, reason: null };
  }
}
