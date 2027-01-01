import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { errorMessage } from '../../../common/errors';
import type { CatalogContext } from '../../../common/records/record-context';
import { assertCompanyAssignable, companyFilter, resolveCompanyScope, type CompanyScope } from '../../../common/records/record-scope';
import { DatabaseService } from '../../database/database.service';
import { SmsSecrets } from './sms.secrets';
import {
  SMS_PROVIDERS, SMS_PROVIDER_LABELS, buildSmsRequest, configProblem, maskPhone, normalizePhone, readSmsResponse, smsSegments,
  type SmsConfig, type SmsProvider,
} from './sms.providers';

type Row = Record<string, any>;
interface Queryable { query(sql: string, params?: unknown[]): Promise<any> }

export interface SendSmsInput {
  tenantId: string;
  to: string | null | undefined;
  text: string;
  purpose: string;
  referenceType?: string | null;
  referenceId?: string | null;
  userId?: string | null;
  companyId?: string | null;
  branchId?: string | null;
  /** The test button: send even while SMS is switched off. */
  test?: boolean;
  /** What the log keeps instead of the text (a security code must never be stored). */
  logText?: string;
}

export interface SmsSendResult { status: 'sent' | 'failed' | 'skipped'; to: string | null; error: string | null; messageId: string | null; segments: number }

export interface SaveSmsSettings {
  enabled?: boolean;
  provider?: SmsProvider;
  token?: string | null;
  clear_token?: boolean;
  sender?: string | null;
  identifier?: string | null;
  account_sid?: string | null;
  api_url?: string | null;
  http_method?: 'GET' | 'POST' | null;
  auth_header?: string | null;
  body_template?: string | null;
  callback_url?: string | null;
  daily_limit?: number;
}

/** Which gateway a page or a message is about: the tenant default, a company's own, or a branch's own. */
export interface SmsScope { companyId?: string | null; branchId?: string | null }
type Level = 'default' | 'company' | 'branch';
const LEVEL_LABEL: Record<Level, string> = { default: 'the default gateway', company: "the company's gateway", branch: "the branch's gateway" };
const AUDIT_LABELS: Record<string, string> = {
  enabled: 'on/off', provider: 'provider', sender: 'sender', identifier: 'identifier', account_sid: 'account SID', api_url: 'gateway URL',
  http_method: 'method', auth_header: 'token header', body_template: 'body', callback_url: 'delivery report URL', daily_limit: 'daily limit', token_enc: 'API token',
};

const FIELDS = ['provider', 'sender', 'identifier', 'account_sid', 'api_url', 'http_method', 'auth_header', 'body_template', 'callback_url', 'daily_limit'] as const;
const MAX_TEXT = 1000;

/**
 * SMS for the whole system (Settings -> SMS). A default gateway for the tenant; a company, and a
 * branch, may have its own (own provider, sender and token). A text goes through the gateway of the
 * branch it is sent for, else its company's, else the default. Any module texts through `send`,
 * which never throws: it returns sent / failed / skipped and logs every attempt.
 */
@Injectable()
export class SmsService {
  private readonly logger = new Logger(SmsService.name);
  /** Replaced in tests. */
  fetcher: typeof fetch = (input, init) => fetch(input, init);
  timeoutMs = 15_000;

  constructor(private readonly db: DatabaseService, private readonly secrets: SmsSecrets) {}

  private conn(tenantId: string): Promise<Queryable> {
    return this.db.getTenantConnectionById(tenantId) as unknown as Promise<Queryable>;
  }

  /** The row set at exactly this level (none: the level uses the one above). */
  private async ownRow(conn: Queryable, lvl: { company: string | null; branch: string | null }): Promise<Row | null> {
    const [r] = lvl.branch
      ? await conn.query(`SELECT * FROM sms_settings WHERE branch_id = $1 LIMIT 1`, [lvl.branch]).catch(() => [null])
      : lvl.company
        ? await conn.query(`SELECT * FROM sms_settings WHERE company_id = $1 AND branch_id IS NULL LIMIT 1`, [lvl.company]).catch(() => [null])
        : await conn.query(`SELECT * FROM sms_settings WHERE company_id IS NULL AND branch_id IS NULL LIMIT 1`).catch(() => [null]);
    return r ?? null;
  }

  /** The gateway a text for this branch/company goes through: the branch's, else its company's, else the default. */
  private async resolve(conn: Queryable, companyId: string | null | undefined, branchId: string | null | undefined): Promise<Row | null> {
    const [r] = await conn.query(
      `SELECT s.*, CASE WHEN s.branch_id IS NOT NULL THEN 'branch' WHEN s.company_id IS NOT NULL THEN 'company' ELSE 'default' END AS level
         FROM sms_settings s
        WHERE ($2::uuid IS NOT NULL AND s.branch_id = $2::uuid)
           OR (s.branch_id IS NULL AND s.company_id = COALESCE((SELECT b.company_id FROM branches b WHERE b.id = $2::uuid), $1::uuid))
           OR (s.branch_id IS NULL AND s.company_id IS NULL)
        ORDER BY (s.branch_id IS NULL), (s.company_id IS NULL) LIMIT 1`,
      [companyId ?? null, branchId ?? null],
    ).catch(() => [null]);
    return r ?? null;
  }

  /**
   * The level a settings page works on, checked against the user's companies and branches: the
   * default needs access to every company; a branch carries its own company.
   */
  private async level(conn: Queryable, ctx: CatalogContext, q: SmsScope, edit: boolean) {
    const scope: CompanyScope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    let company = q.companyId || null;
    const branch = q.branchId || null;
    let branchName: string | null = null;
    let companyName: string | null = null;
    if (branch) {
      const [b] = await conn.query(`SELECT id, name, company_id FROM branches WHERE id = $1`, [branch]);
      if (!b) throw new NotFoundException('That branch was not found');
      if (company && b.company_id && b.company_id !== company) throw new BadRequestException('That branch belongs to another company');
      company = b.company_id ?? company;
      branchName = b.name;
      if (!scope.canSeeAllBranches && scope.branchIds && !scope.branchIds.includes(branch)) throw new ForbiddenException('You can only set SMS for your own branches');
    }
    if (company) {
      const [c] = await conn.query(`SELECT id, name FROM companies WHERE id = $1`, [company]);
      if (!c) throw new NotFoundException('That company was not found');
      companyName = c.name;
    }
    if (company) assertCompanyAssignable(scope, company);
    else if (edit && !scope.canSeeAll) throw new ForbiddenException('Only users with access to every company can change the default SMS gateway');
    const level: Level = branch ? 'branch' : company ? 'company' : 'default';
    return { scope, company, branch, level, companyName, branchName };
  }

  private async audit(conn: Queryable, userId: string | null, action: string, details: Row, company: string | null, branch: string | null) {
    await conn.query(
      `INSERT INTO audit_logs (user_id, action, target_id, details, company_id, branch_id) VALUES ($1, $2, $3, $4, $5, $6)`,
      [userId, action, null, JSON.stringify(details), company, branch],
    ).catch((e: unknown) => this.logger.warn(`SMS audit not written: ${errorMessage(e)}`));
  }

  private view(r: Row | null, sentToday: number) {
    const provider = (r?.provider ?? 'afromessage') as SmsProvider;
    const cfg = r ? { ...this.cfg(r, r.token_enc ? 'set' : '') } : null;
    return {
      enabled: !!r?.enabled,
      provider,
      provider_label: SMS_PROVIDER_LABELS[provider],
      providers: SMS_PROVIDERS.map((p) => ({ value: p, label: SMS_PROVIDER_LABELS[p] })),
      has_token: !!r?.token_enc,
      sender: r?.sender ?? null,
      identifier: r?.identifier ?? null,
      account_sid: r?.account_sid ?? null,
      api_url: r?.api_url ?? null,
      http_method: r?.http_method ?? null,
      auth_header: r?.auth_header ?? null,
      body_template: r?.body_template ?? null,
      callback_url: r?.callback_url ?? null,
      daily_limit: r?.daily_limit ?? 500,
      sent_today: sentToday,
      problem: cfg ? configProblem(cfg) : 'Choose the SMS provider and enter its API token',
      ready: !!(r?.enabled && cfg && !configProblem(cfg)),
      encryption_available: this.secrets.available,
      updated_at: r?.updated_at ?? null,
    };
  }

  private cfg(r: Row, token: string): SmsConfig {
    return {
      provider: r.provider, token, sender: r.sender, identifier: r.identifier, account_sid: r.account_sid, api_url: r.api_url,
      http_method: r.http_method, auth_header: r.auth_header, body_template: r.body_template, callback_url: r.callback_url,
    };
  }

  /** Sent today through this gateway (the daily limit is each gateway's own). Texts logged before gateways had ids count for the default. */
  private async sentToday(conn: Queryable, r: Row | null): Promise<number> {
    if (!r?.id) return 0;
    const isDefault = !r.company_id && !r.branch_id;
    const [c] = await conn.query(
      `SELECT count(*)::int AS n FROM sms_messages WHERE status = 'sent' AND created_at >= date_trunc('day', now()) AND (settings_id = $1 OR ($2::boolean AND settings_id IS NULL))`,
      [r.id, isDefault],
    ).catch(() => [{ n: 0 }]);
    return c?.n ?? 0;
  }

  /** One level's settings, and the gateway it uses meanwhile when it has none of its own. */
  async settings(ctx: CatalogContext, q: SmsScope = {}) {
    const conn = await this.conn(ctx.tenantId);
    const lvl = await this.level(conn, ctx, q, false);
    const own = await this.ownRow(conn, lvl);
    const used = own ?? (lvl.level === 'default' ? null : await this.resolve(conn, lvl.company, lvl.branch));
    const usedLevel = (own ? lvl.level : (used?.level ?? 'default')) as Level;
    return {
      ...this.view(own, await this.sentToday(conn, own)),
      scope: { level: lvl.level, company_id: lvl.company, branch_id: lvl.branch, company_name: lvl.companyName, branch_name: lvl.branchName },
      own: lvl.level === 'default' ? true : !!own,
      uses: own ? null : used ? { level: usedLevel, label: LEVEL_LABEL[usedLevel], ...this.summary(used) } : null,
    };
  }

  private summary(r: Row | null) {
    if (!r) return null;
    const provider = r.provider as SmsProvider;
    const problem = configProblem(this.cfg(r, r.token_enc ? 'set' : ''));
    return { provider, provider_label: SMS_PROVIDER_LABELS[provider] ?? provider, sender: r.sender ?? null, enabled: !!r.enabled, ready: !!(r.enabled && !problem), problem };
  }

  /** Every company and branch the user may see, with the gateway each one uses. */
  async scopes(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const rows: Row[] = await conn.query(`SELECT * FROM sms_settings`).catch(() => []);
    const def = rows.find((r) => !r.company_id && !r.branch_id) ?? null;
    const companies: Row[] = await conn.query(`SELECT id, name FROM companies WHERE COALESCE(is_active, true) ORDER BY name`).catch(() => []);
    const branches: Row[] = await conn.query(`SELECT id, name, company_id FROM branches WHERE COALESCE(is_active, true) ORDER BY name`).catch(() => []);
    const seeCompany = (id: string | null) => !id || scope.companyIds === null || scope.companyIds.includes(id);
    const seeBranch = (id: string) => scope.canSeeAllBranches || !scope.branchIds || scope.branchIds.includes(id);
    const pick = (b: Row) => {
      const own = rows.find((r) => r.branch_id === b.id) ?? null;
      const co = rows.find((r) => r.company_id && r.company_id === b.company_id && !r.branch_id) ?? null;
      const used = own ?? co ?? def;
      return { id: b.id, name: b.name, company_id: b.company_id ?? null, own: !!own, uses: own ? 'branch' : co ? 'company' : 'default', gateway: this.summary(used) };
    };
    const company = (c: Row) => {
      const own = rows.find((r) => r.company_id === c.id && !r.branch_id) ?? null;
      return {
        id: c.id, name: c.name, own: !!own, uses: own ? 'company' : 'default', gateway: this.summary(own ?? def),
        branches: branches.filter((b) => b.company_id === c.id && seeBranch(b.id)).map(pick),
      };
    };
    return {
      default: this.summary(def),
      can_edit_default: scope.canSeeAll,
      companies: companies.filter((c) => seeCompany(c.id)).map(company),
      // Branches with no company (a tenant with one company may not set it).
      branches: branches.filter((b) => !b.company_id && seeBranch(b.id)).map(pick),
    };
  }

  /** Whether texts for this company/branch can go out now (its gateway is on and complete). */
  async ready(tenantId: string, q: SmsScope = {}): Promise<boolean> {
    const conn = await this.conn(tenantId);
    const r = await this.resolve(conn, q.companyId, q.branchId);
    return !!this.summary(r)?.ready;
  }

  async save(ctx: CatalogContext, dto: SaveSmsSettings, q: SmsScope = {}) {
    const conn = await this.conn(ctx.tenantId);
    const userId = ctx.user?.sub ?? null;
    const lvl = await this.level(conn, ctx, q, true);
    const cur = await this.ownRow(conn, lvl);
    // A company or branch that gets its own gateway starts empty: the token of the gateway above is not copied.
    const next: Row = { ...(cur ?? { provider: 'afromessage', daily_limit: 500, enabled: false }) };
    for (const k of FIELDS) {
      if (dto[k] === undefined) continue;
      const v = dto[k];
      next[k] = typeof v === 'string' ? (v.trim() || null) : v;
    }
    if (dto.provider && !SMS_PROVIDERS.includes(dto.provider)) throw new BadRequestException('Unknown SMS provider');
    if (dto.enabled !== undefined) next.enabled = !!dto.enabled;
    let tokenEnc: string | null = cur?.token_enc ?? null;
    if (dto.clear_token) tokenEnc = null;
    if (dto.token && dto.token.trim()) {
      try {
        tokenEnc = this.secrets.encrypt(dto.token.trim());
      } catch (e) {
        throw new BadRequestException(errorMessage(e));
      }
    }
    // A changed provider invalidates the old token (it belongs to another service).
    // Until the new service's token is entered, SMS stays off.
    if (cur && dto.provider && dto.provider !== cur.provider && !dto.token) {
      tokenEnc = null;
      if (dto.enabled === undefined) next.enabled = false;
    }
    const check = configProblem(this.cfg(next, tokenEnc ? 'set' : ''));
    if (next.enabled && check) throw new BadRequestException(`SMS cannot be switched on: ${check}`);
    if (next.enabled && !tokenEnc) throw new BadRequestException('SMS cannot be switched on: enter the API token');
    const vals = [next.enabled, next.provider, tokenEnc, next.sender ?? null, next.identifier ?? null, next.account_sid ?? null, next.api_url ?? null,
      next.http_method ?? null, next.auth_header ?? null, next.body_template ?? null, next.callback_url ?? null, Number(next.daily_limit ?? 500), userId];
    if (cur) {
      await conn.query(
        `UPDATE sms_settings SET enabled = $1, provider = $2, token_enc = $3, sender = $4, identifier = $5, account_sid = $6, api_url = $7,
                http_method = $8, auth_header = $9, body_template = $10, callback_url = $11, daily_limit = $12, updated_by = $13, updated_at = now()
          WHERE id = $14`,
        [...vals, cur.id],
      );
    } else {
      await conn.query(
        `INSERT INTO sms_settings (enabled, provider, token_enc, sender, identifier, account_sid, api_url, http_method, auth_header, body_template,
                                   callback_url, daily_limit, updated_by, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [...vals, lvl.company, lvl.branch],
      );
    }
    const after: Row = { ...next, token_enc: tokenEnc };
    const changed = Object.keys(AUDIT_LABELS).filter((k) => String(cur?.[k] ?? '') !== String(after[k] ?? '')).map((k) => AUDIT_LABELS[k]);
    if (!cur || changed.length) {
      await this.audit(conn, userId, 'sms_settings_changed', {
        level: lvl.level, company: lvl.companyName, branch: lvl.branchName, created: !cur, changed, enabled: !!next.enabled, provider: next.provider,
      }, lvl.company, lvl.branch);
    }
    return this.settings(ctx, q);
  }

  /** A company or branch stops using its own gateway and goes back to the one above it. */
  async clear(ctx: CatalogContext, q: SmsScope) {
    const conn = await this.conn(ctx.tenantId);
    const lvl = await this.level(conn, ctx, q, true);
    if (lvl.level === 'default') throw new BadRequestException('The default gateway cannot be removed; switch it off instead');
    const cur = await this.ownRow(conn, lvl);
    if (cur) {
      await conn.query(`DELETE FROM sms_settings WHERE id = $1`, [cur.id]);
      await this.audit(conn, ctx.user?.sub ?? null, 'sms_settings_changed', {
        level: lvl.level, company: lvl.companyName, branch: lvl.branchName, removed: true, provider: cur.provider,
      }, lvl.company, lvl.branch);
    }
    return this.settings(ctx, q);
  }

  async test(ctx: CatalogContext, to: string, q: SmsScope = {}) {
    if (!normalizePhone(to)) throw new BadRequestException('Enter a phone number such as 0911 234 567 or +251911234567');
    const conn = await this.conn(ctx.tenantId);
    const lvl = await this.level(conn, ctx, q, true);
    return this.send({ tenantId: ctx.tenantId, to, text: 'Test message from Humanitas: SMS is working.', purpose: 'test', userId: ctx.user?.sub ?? null,
      companyId: lvl.company, branchId: lvl.branch, test: true });
  }

  /** Sends one text. Never throws; every attempt is logged in sms_messages. */
  async send(input: SendSmsInput): Promise<SmsSendResult> {
    const text = String(input.text ?? '').trim().slice(0, MAX_TEXT);
    const seg = smsSegments(text);
    const to = normalizePhone(input.to);
    let conn: Queryable;
    try {
      conn = await this.conn(input.tenantId);
    } catch (e) {
      return { status: 'failed', to, error: errorMessage(e), messageId: null, segments: seg.segments };
    }
    let gatewayId: string | null = null;
    // A text sent for a branch belongs to that branch's company too (the log and its filters use both).
    let companyId = input.companyId ?? null;
    if (!companyId && input.branchId) {
      const [b] = await conn.query(`SELECT company_id FROM branches WHERE id = $1`, [input.branchId]).catch(() => [null]);
      companyId = b?.company_id ?? null;
    }
    const log = async (status: SmsSendResult['status'], extra: { provider?: string | null; id?: string | null; http?: number | null; error?: string | null; ms?: number | null }) => {
      await conn.query(
        `INSERT INTO sms_messages (to_phone, body, segments, encoding, purpose, reference_type, reference_id, status, provider, provider_message_id,
                                   http_status, error, duration_ms, user_id, company_id, branch_id, settings_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
        [to ?? String(input.to ?? '').slice(0, 20), input.logText ?? text, seg.segments, seg.encoding, input.purpose, input.referenceType ?? null, input.referenceId ?? null,
          status, extra.provider ?? null, extra.id ?? null, extra.http ?? null, extra.error ?? null, extra.ms ?? null, input.userId ?? null,
          companyId, input.branchId ?? null, gatewayId],
      ).catch((e: unknown) => this.logger.warn(`SMS log not written: ${errorMessage(e)}`));
      return { status, to, error: extra.error ?? null, messageId: extra.id ?? null, segments: seg.segments };
    };
    if (!text) return log('skipped', { error: 'The message is empty' });
    if (!to) return log('skipped', { error: `Not a phone number: ${String(input.to ?? '') || '(none)'}` });
    const r = await this.resolve(conn, companyId, input.branchId);
    gatewayId = r?.id ?? null;
    const where = r?.level && r.level !== 'default' ? ` for this ${r.level}` : '';
    if (!r || (!r.enabled && !input.test)) return log('skipped', { error: `SMS is switched off${where} (Settings -> SMS)` });
    let token: string | null;
    try {
      token = this.secrets.decrypt(r.token_enc);
    } catch (e) {
      return log('failed', { provider: r.provider, error: errorMessage(e) });
    }
    const cfg = this.cfg(r, token ?? '');
    const problem = configProblem(cfg);
    if (problem) return log('skipped', { provider: r.provider, error: problem });
    if ((await this.sentToday(conn, r)) >= Number(r.daily_limit ?? 500)) {
      return log('skipped', { provider: r.provider, error: `The daily limit of ${r.daily_limit} messages${where} is reached (Settings -> SMS)` });
    }
    const req = buildSmsRequest(cfg, to, text);
    const started = Date.now();
    try {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), this.timeoutMs);
      const res = await this.fetcher(req.url, { method: req.method, headers: req.headers, body: req.body, signal: ac.signal }).finally(() => clearTimeout(timer));
      const raw = await res.text();
      let body: unknown = raw;
      try { body = JSON.parse(raw); } catch { /* not JSON */ }
      const out = readSmsResponse(cfg.provider, res.status, body);
      if (!out.ok) this.logger.warn(`SMS to ${maskPhone(to)} refused by ${cfg.provider}: ${out.error}`);
      return log(out.ok ? 'sent' : 'failed', { provider: cfg.provider, id: out.messageId?.slice(0, 120) ?? null, http: res.status, error: out.error, ms: Date.now() - started });
    } catch (e) {
      const error = (e as Error)?.name === 'AbortError' ? `${SMS_PROVIDER_LABELS[cfg.provider]} did not answer within ${this.timeoutMs / 1000} seconds` : `Could not reach ${SMS_PROVIDER_LABELS[cfg.provider]}: ${errorMessage(e)}`;
      this.logger.warn(`SMS to ${maskPhone(to)} not sent: ${error}`);
      return log('failed', { provider: cfg.provider, error, ms: Date.now() - started });
    }
  }

  /** Texts the user may see (their companies and branches), newest first; optionally one company's or branch's. */
  async log(ctx: CatalogContext, q: { status?: string; purpose?: string; search?: string; page?: number; limit?: number; company_id?: string; branch_id?: string }) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
    const page = Math.max(Number(q.page) || 1, 1);
    const params: unknown[] = [q.status || null, q.purpose || null, q.search ? `%${q.search.trim()}%` : null, q.company_id || null, q.branch_id || null];
    const f = companyFilter(scope, 'm', 6);
    if (f) params.push(f.param);
    const where = `WHERE ($1::text IS NULL OR m.status = $1) AND ($2::text IS NULL OR m.purpose = $2)
                     AND ($3::text IS NULL OR m.to_phone ILIKE $3 OR m.body ILIKE $3 OR m.error ILIKE $3)
                     AND ($4::uuid IS NULL OR m.company_id = $4::uuid) AND ($5::uuid IS NULL OR m.branch_id = $5::uuid)${f ? ` AND ${f.sql}` : ''}`;
    const data = await conn.query(
      `SELECT m.id, m.created_at, m.to_phone, m.body, m.segments, m.encoding, m.purpose, m.reference_type, m.reference_id, m.status, m.provider,
              m.provider_message_id, m.http_status, m.error, m.duration_ms, u.full_name AS user_name,
              c.name AS company_name, b.name AS branch_name
         FROM sms_messages m LEFT JOIN users u ON u.id = m.user_id
         LEFT JOIN companies c ON c.id = m.company_id LEFT JOIN branches b ON b.id = m.branch_id
        ${where} ORDER BY m.created_at DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      params,
    );
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM sms_messages m ${where}`, params);
    return { data, meta: { page, limit, total } };
  }
}
