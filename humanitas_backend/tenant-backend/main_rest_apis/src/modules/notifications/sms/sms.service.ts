import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { errorMessage } from '../../../common/errors';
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

const FIELDS = ['provider', 'sender', 'identifier', 'account_sid', 'api_url', 'http_method', 'auth_header', 'body_template', 'callback_url', 'daily_limit'] as const;
const MAX_TEXT = 1000;

/**
 * SMS for the whole system (Settings -> SMS). One gateway per tenant; any module texts through
 * `send`, which never throws: it returns sent / failed / skipped and logs every attempt.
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

  private async row(conn: Queryable): Promise<Row | null> {
    const [r] = await conn.query(`SELECT * FROM sms_settings WHERE company_id IS NULL LIMIT 1`).catch(() => [null]);
    return r ?? null;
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

  private async sentToday(conn: Queryable): Promise<number> {
    const [c] = await conn.query(`SELECT count(*)::int AS n FROM sms_messages WHERE status = 'sent' AND created_at >= date_trunc('day', now())`).catch(() => [{ n: 0 }]);
    return c?.n ?? 0;
  }

  async settings(tenantId: string) {
    const conn = await this.conn(tenantId);
    return this.view(await this.row(conn), await this.sentToday(conn));
  }

  /** Whether texts can go out now (the gateway is on and complete). */
  async ready(tenantId: string): Promise<boolean> {
    return (await this.settings(tenantId)).ready;
  }

  async save(tenantId: string, userId: string | null, dto: SaveSmsSettings) {
    const conn = await this.conn(tenantId);
    const cur = await this.row(conn);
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
                                   callback_url, daily_limit, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        vals,
      );
    }
    return this.settings(tenantId);
  }

  async test(tenantId: string, userId: string | null, to: string) {
    if (!normalizePhone(to)) throw new BadRequestException('Enter a phone number such as 0911 234 567 or +251911234567');
    return this.send({ tenantId, to, text: 'Test message from Humanitas: SMS is working.', purpose: 'test', userId, test: true });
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
    const log = async (status: SmsSendResult['status'], extra: { provider?: string | null; id?: string | null; http?: number | null; error?: string | null; ms?: number | null }) => {
      await conn.query(
        `INSERT INTO sms_messages (to_phone, body, segments, encoding, purpose, reference_type, reference_id, status, provider, provider_message_id,
                                   http_status, error, duration_ms, user_id, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
        [to ?? String(input.to ?? '').slice(0, 20), text, seg.segments, seg.encoding, input.purpose, input.referenceType ?? null, input.referenceId ?? null,
          status, extra.provider ?? null, extra.id ?? null, extra.http ?? null, extra.error ?? null, extra.ms ?? null, input.userId ?? null,
          input.companyId ?? null, input.branchId ?? null],
      ).catch((e: unknown) => this.logger.warn(`SMS log not written: ${errorMessage(e)}`));
      return { status, to, error: extra.error ?? null, messageId: extra.id ?? null, segments: seg.segments };
    };
    if (!text) return log('skipped', { error: 'The message is empty' });
    if (!to) return log('skipped', { error: `Not a phone number: ${String(input.to ?? '') || '(none)'}` });
    const r = await this.row(conn);
    if (!r || (!r.enabled && !input.test)) return log('skipped', { error: 'SMS is switched off (Settings -> SMS)' });
    let token: string | null;
    try {
      token = this.secrets.decrypt(r.token_enc);
    } catch (e) {
      return log('failed', { provider: r.provider, error: errorMessage(e) });
    }
    const cfg = this.cfg(r, token ?? '');
    const problem = configProblem(cfg);
    if (problem) return log('skipped', { provider: r.provider, error: problem });
    if ((await this.sentToday(conn)) >= Number(r.daily_limit ?? 500)) {
      return log('skipped', { provider: r.provider, error: `The daily limit of ${r.daily_limit} messages is reached (Settings -> SMS)` });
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

  async log(tenantId: string, q: { status?: string; purpose?: string; search?: string; page?: number; limit?: number }) {
    const conn = await this.conn(tenantId);
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
    const page = Math.max(Number(q.page) || 1, 1);
    const params: unknown[] = [q.status || null, q.purpose || null, q.search ? `%${q.search.trim()}%` : null];
    const where = `WHERE ($1::text IS NULL OR m.status = $1) AND ($2::text IS NULL OR m.purpose = $2)
                     AND ($3::text IS NULL OR m.to_phone ILIKE $3 OR m.body ILIKE $3 OR m.error ILIKE $3)`;
    const data = await conn.query(
      `SELECT m.id, m.created_at, m.to_phone, m.body, m.segments, m.encoding, m.purpose, m.reference_type, m.reference_id, m.status, m.provider,
              m.provider_message_id, m.http_status, m.error, m.duration_ms, u.full_name AS user_name
         FROM sms_messages m LEFT JOIN users u ON u.id = m.user_id
        ${where} ORDER BY m.created_at DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      params,
    );
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM sms_messages m ${where}`, params);
    return { data, meta: { page, limit, total } };
  }
}
