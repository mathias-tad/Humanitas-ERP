import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { errorMessage } from '../../../common/errors';
import type { CatalogContext } from '../../../common/records/record-context';
import { defaultRecordCompany, isVisible, resolveCompanyScope, type Queryable } from '../../../common/records/record-scope';
import { Tenant } from '../../auth/entities/tenant.entity';
import { withDependencies } from '../../../common/modules/module-manifest';
import { DatabaseService } from '../../database/database.service';
import { NotificationEmailService } from '../../notifications/notification-email.service';
import { SmsService } from '../../notifications/sms/sms.service';
import { normalizePhone } from '../../notifications/sms/sms.providers';
import { InvoicesService } from '../invoices.service';
import {
  CUSTOMER_EVENTS, DOCUMENT_WORDS, EVENT_INFO, TEMPLATE_KEYS, day, eventForDocument, eventSettings, linkKey, linkProblem, linkToken, looksLikeToken,
  money, POS_RECEIPT_WAIT_MINUTES, publicUrl, publicView, readyToSend, render, tokenHash, unknownPlaceholders, type CustomerEvent,
} from './customer-messages.rules';

type Row = Record<string, any>;
type Kind = 'invoice' | 'payment';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BATCH = 50;

export interface SendToCustomerInput {
  email?: boolean;
  sms?: boolean;
  to_email?: string | null;
  to_phone?: string | null;
  /** Overrides the event's SMS text for this one message. */
  sms_text?: string | null;
}

export interface SaveCustomerMessageSettings {
  auto_send?: boolean;
  link_days?: number | null;
  events?: Partial<Record<CustomerEvent, { email?: boolean; sms?: boolean; sms_text?: string | null }>>;
}

interface Run { conn: Queryable; tenantId: string; tenantSlug: string; userId: string | null }

/**
 * Customer messages and public document links (Settings -> Customer messages):
 *   - a link per invoice, credit or debit note and receipt that opens the MoR printout without
 *     signing in; the token is an HMAC of the link id (only its SHA-256 is stored), revocable;
 *   - Send to customer from the document: email and/or SMS with the link;
 *   - with "Send automatically" on, a job every minute sends each event once per channel (posted
 *     documents once MoR registered them, receipts, cancellations of documents the customer got).
 * A customer with both an email address and a mobile number gets both. Never blocks the document.
 */
@Injectable()
export class CustomerMessagesService {
  private readonly logger = new Logger(CustomerMessagesService.name);
  private running = false;

  constructor(
    private readonly db: DatabaseService,
    private readonly invoices: InvoicesService,
    private readonly email: NotificationEmailService,
    private readonly sms: SmsService,
    @Optional() @InjectRepository(Tenant) private readonly tenants?: Repository<Tenant>,
  ) {}

  private async open(ctx: CatalogContext) {
    const conn = (await this.db.getTenantConnectionById(ctx.tenantId)) as unknown as Queryable;
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private run(ctx: CatalogContext, conn: Queryable): Run {
    return { conn, tenantId: ctx.tenantId, tenantSlug: ctx.user?.tenantSlug ?? '', userId: ctx.user?.sub ?? null };
  }

  // ── Settings ─────────────────────────────────────────────────────────────────────────

  private async settingsRow(conn: Queryable, companyId: string | null): Promise<Row | null> {
    const [r] = await conn.query(
      `SELECT * FROM customer_message_settings WHERE company_id IS NOT DISTINCT FROM $1 OR company_id IS NULL ORDER BY (company_id IS NULL) LIMIT 1`,
      [companyId],
    ).catch(() => [null]);
    return r ?? null;
  }

  private settingsView(r: Row | null, smsReady: boolean, emailReady: boolean) {
    const events = eventSettings(r?.events);
    return {
      auto_send: !!r?.auto_send,
      auto_send_since: r?.auto_send_since ?? null,
      link_days: r ? r.link_days : 365,
      sms_ready: smsReady,
      email_ready: emailReady,
      placeholders: TEMPLATE_KEYS,
      events: CUSTOMER_EVENTS.map((e) => ({ event: e, label: EVENT_INFO[e].label, when: EVENT_INFO[e].when, default_sms_text: EVENT_INFO[e].sms_text, ...events[e] })),
    };
  }

  async settings(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const company = defaultRecordCompany(scope);
    const r = await this.settingsRow(conn, company);
    const sender = await this.email.senderAddress(ctx.user?.tenantSlug ?? '').catch(() => ({ configured: false }));
    return this.settingsView(r, await this.sms.ready(ctx.tenantId, { companyId: company }).catch(() => false), !!sender.configured);
  }

  async saveSettings(ctx: CatalogContext, dto: SaveCustomerMessageSettings) {
    const { conn, scope } = await this.open(ctx);
    const company = defaultRecordCompany(scope);
    const cur = await this.settingsRow(conn, company);
    const own = cur && (cur.company_id ?? null) === company ? cur : null;
    const events = eventSettings(cur?.events);
    for (const [k, v] of Object.entries(dto.events ?? {})) {
      if (!(CUSTOMER_EVENTS as readonly string[]).includes(k) || !v) continue;
      const e = events[k as CustomerEvent];
      if (typeof v.email === 'boolean') e.email = v.email;
      if (typeof v.sms === 'boolean') e.sms = v.sms;
      if (v.sms_text !== undefined) {
        const t = String(v.sms_text ?? '').trim() || EVENT_INFO[k as CustomerEvent].sms_text;
        const bad = unknownPlaceholders(t);
        if (bad.length) throw new BadRequestException(`${EVENT_INFO[k as CustomerEvent].label}: unknown ${bad.map((b) => `{${b}}`).join(', ')}. Use ${TEMPLATE_KEYS.map((x) => `{${x}}`).join(' ')}`);
        if (t.length > 480) throw new BadRequestException(`${EVENT_INFO[k as CustomerEvent].label}: the SMS text is too long (480 characters at most)`);
        e.sms_text = t;
      }
    }
    const auto = dto.auto_send !== undefined ? !!dto.auto_send : !!cur?.auto_send;
    const since = auto ? (cur?.auto_send && cur?.auto_send_since ? cur.auto_send_since : new Date()) : null;
    const linkDays = dto.link_days !== undefined ? dto.link_days : cur ? cur.link_days : 365;
    if (linkDays !== null && (!Number.isInteger(linkDays) || linkDays < 1 || linkDays > 3650)) throw new BadRequestException('Links work 1 to 3650 days, or until withdrawn');
    if (own) {
      await conn.query(
        `UPDATE customer_message_settings SET auto_send = $1, auto_send_since = $2, link_days = $3, events = $4::jsonb, updated_by = $5, updated_at = now() WHERE id = $6`,
        [auto, since, linkDays, JSON.stringify(events), ctx.user?.sub ?? null, own.id],
      );
    } else {
      await conn.query(
        `INSERT INTO customer_message_settings (auto_send, auto_send_since, link_days, events, company_id, updated_by) VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
        [auto, since, linkDays, JSON.stringify(events), company, ctx.user?.sub ?? null],
      );
    }
    return this.settings(ctx);
  }

  // ── Links ────────────────────────────────────────────────────────────────────────────

  private async appUrl(conn: Queryable): Promise<string> {
    const [r] = await conn.query(`SELECT value FROM system_settings WHERE key = 'app_url' AND value IS NOT NULL AND value <> '' LIMIT 1`).catch(() => [null]);
    return String(r?.value || process.env.APP_URL || process.env.FRONTEND_URL || 'https://app.humanitas.io');
  }

  private async record(conn: Queryable, kind: Kind, id: string): Promise<Row> {
    if (kind === 'invoice') {
      const [inv] = await conn.query(`SELECT * FROM invoices WHERE id = $1`, [id]);
      if (!inv) throw new NotFoundException('That document was not found');
      return inv;
    }
    const [p] = await conn.query(
      `SELECT p.*, i.name AS invoice_name, i.customer_id, i.customer_name, i.customer_email, i.customer_phone, i.document_type, i.irn AS invoice_irn
         FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id WHERE p.id = $1`,
      [id],
    );
    if (!p) throw new NotFoundException('That payment was not found');
    return p;
  }

  /** The document's link (made once and reused while it works). */
  private async linkFor(run: Run, kind: Kind, rec: Row, linkDays: number | null): Promise<{ link: Row; url: string }> {
    const key = linkKey();
    let [link] = await run.conn.query(
      `SELECT * FROM document_links WHERE kind = $1 AND record_id = $2 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())
        ORDER BY created_at DESC LIMIT 1`,
      [kind, rec.id],
    );
    if (!link) {
      const [{ id }] = await run.conn.query(`SELECT gen_random_uuid() AS id`);
      [link] = await run.conn.query(
        `INSERT INTO document_links (id, token_hash, kind, record_id, expires_at, company_id, branch_id, created_by)
         VALUES ($1, $2, $3, $4, CASE WHEN $5::int IS NULL THEN NULL ELSE now() + make_interval(days => $5::int) END, $6, $7, $8) RETURNING *`,
        [id, tokenHash(linkToken(key, id)), kind, rec.id, linkDays, rec.company_id ?? null, rec.branch_id ?? null, run.userId],
      );
    }
    return { link, url: publicUrl(await this.appUrl(run.conn), run.tenantSlug, linkToken(key, link.id)) };
  }

  private linkView(l: Row, url: string | null) {
    return { id: l.id, kind: l.kind, url, expires_at: l.expires_at, revoked_at: l.revoked_at, views: l.views, last_viewed_at: l.last_viewed_at, created_at: l.created_at };
  }

  private async visible(ctx: CatalogContext, kind: Kind, id: string) {
    const { conn, scope } = await this.open(ctx);
    const rec = await this.record(conn, kind, id);
    if (!isVisible(scope, rec.company_id, rec.branch_id)) throw new NotFoundException(kind === 'invoice' ? 'That document was not found' : 'That payment was not found');
    if (kind === 'invoice' && rec.state === 'draft') throw new BadRequestException('Post the document first: a draft has no link');
    if (kind === 'payment' && rec.state === 'draft') throw new BadRequestException('Only a posted payment has a receipt');
    return { conn, scope, rec };
  }

  async shareLink(ctx: CatalogContext, kind: Kind, id: string) {
    const { conn, rec } = await this.visible(ctx, kind, id);
    const s = await this.settingsRow(conn, rec.company_id ?? null);
    const { link, url } = await this.linkFor(this.run(ctx, conn), kind, rec, s ? s.link_days : 365);
    return this.linkView(link, url);
  }

  async links(ctx: CatalogContext, kind: Kind, id: string) {
    const { conn, rec } = await this.visible(ctx, kind, id);
    const key = linkKey();
    const base = await this.appUrl(conn);
    const rows: Row[] = await conn.query(`SELECT * FROM document_links WHERE kind = $1 AND record_id = $2 ORDER BY created_at DESC`, [kind, rec.id]);
    const messages: Row[] = await conn.query(
      `SELECT m.id, m.event, m.channel, m.trigger, m.recipient, m.status, m.error, m.created_at, u.full_name AS user_name
         FROM customer_messages m LEFT JOIN users u ON u.id = m.user_id
        WHERE ${kind === 'invoice' ? 'm.invoice_id = $1 AND m.payment_id IS NULL' : 'm.payment_id = $1'} ORDER BY m.created_at DESC LIMIT 50`,
      [rec.id],
    );
    return {
      links: rows.map((l) => this.linkView(l, linkProblem(l) ? null : publicUrl(base, ctx.user?.tenantSlug ?? '', linkToken(key, l.id)))),
      messages,
      recipients: await this.recipients(conn, rec),
    };
  }

  async revoke(ctx: CatalogContext, linkId: string) {
    const { conn, scope } = await this.open(ctx);
    const [l] = await conn.query(`SELECT * FROM document_links WHERE id = $1`, [linkId]);
    if (!l || !isVisible(scope, l.company_id, l.branch_id)) throw new NotFoundException('That link was not found');
    const [r] = await conn.query(`UPDATE document_links SET revoked_at = COALESCE(revoked_at, now()), revoked_by = COALESCE(revoked_by, $2) WHERE id = $1 RETURNING *`, [linkId, ctx.user?.sub ?? null]);
    return this.linkView(r, null);
  }

  /** The public page: the document for a link, or why it does not open. */
  async publicDocument(tenantSlug: string, token: string) {
    const gone = new NotFoundException('This link does not open a document. Check it, or ask the sender for a new one.');
    if (!looksLikeToken(token) || !/^[a-z0-9][a-z0-9-]{0,62}$/i.test(tenantSlug)) throw gone;
    const tenant = await this.tenants?.findOne({ where: { slug: tenantSlug } }).catch(() => null);
    if (!tenant?.database_name || tenant.is_active === false) throw gone;
    // Links stop working when the tenant no longer has Invoicing (or a module built on it).
    const features = withDependencies((tenant.enabled_features ?? []).map((f) => String(f).toLowerCase()));
    if (!features.has('invoicing')) throw gone;
    const conn = (await this.db.getTenantConnection(tenant.database_name)) as unknown as Queryable;
    const [l] = await conn.query(`SELECT * FROM document_links WHERE token_hash = $1`, [tokenHash(token)]).catch(() => [null]);
    if (!l) throw gone;
    const problem = linkProblem(l);
    if (problem) throw new NotFoundException(problem);
    const data = await this.invoices.printForLink(conn, l.kind, l.record_id);
    if (!data) throw gone;
    await conn.query(`UPDATE document_links SET views = views + 1, last_viewed_at = now() WHERE id = $1`, [l.id]).catch(() => undefined);
    return { kind: l.kind as Kind, expires_at: l.expires_at, document: publicView(data) };
  }

  // ── Sending ──────────────────────────────────────────────────────────────────────────

  /** Where the customer is reached: the document's email and the contact's mobile first. */
  private async recipients(conn: Queryable, rec: Row): Promise<{ email: string | null; phone: string | null }> {
    const [c] = rec.customer_id
      ? await conn.query(`SELECT email, mobile, phone FROM contacts WHERE id = $1`, [rec.customer_id]).catch(() => [null])
      : [null];
    const email = [rec.customer_email, c?.email].map((e) => String(e ?? '').trim()).find((e) => EMAIL_RE.test(e)) ?? null;
    const phone = [c?.mobile, rec.customer_phone, c?.phone].map((p) => normalizePhone(p)).find(Boolean) ?? null;
    return { email, phone };
  }

  private async company(conn: Queryable, companyId: string | null): Promise<string> {
    const [s] = await conn.query(
      `SELECT seller_trade_name, seller_legal_name FROM eims_settings WHERE company_id IS NOT DISTINCT FROM $1 OR company_id IS NULL ORDER BY (company_id IS NULL) LIMIT 1`,
      [companyId],
    ).catch(() => [null]);
    if (s?.seller_trade_name || s?.seller_legal_name) return s.seller_trade_name || s.seller_legal_name;
    const [c] = await conn.query(
      `SELECT name FROM companies WHERE ($1::uuid IS NULL OR id = $1::uuid) ORDER BY is_default DESC NULLS LAST, created_at LIMIT 1`, [companyId],
    ).catch(() => [null]);
    return c?.name ?? '';
  }

  private async facts(conn: Queryable, kind: Kind, rec: Row) {
    if (kind === 'invoice') {
      const [orig] = rec.reversed_invoice_id ? await conn.query(`SELECT name FROM invoices WHERE id = $1`, [rec.reversed_invoice_id]) : [null];
      return {
        document: DOCUMENT_WORDS[rec.document_type] ?? 'invoice', number: rec.name ?? '', amount: money(rec.amount_total), currency: rec.currency ?? 'ETB',
        due: day(rec.due_date ?? rec.invoice_date), date: day(rec.invoice_date), origin: orig?.name ?? rec.origin ?? '', irn: rec.irn ? String(rec.irn).slice(0, 12) : '',
      };
    }
    return {
      document: 'receipt', number: rec.name ?? '', amount: money(rec.amount), currency: rec.currency ?? 'ETB', due: '', date: day(rec.payment_date),
      origin: rec.invoice_name ?? '', irn: rec.rrn ? String(rec.rrn).slice(0, 12) : '',
    };
  }

  /**
   * Sends one event's message to the customer on the channels asked for, and logs each. Returns
   * what happened per channel. `channels` defaults to the event's settings.
   */
  private async deliver(run: Run, event: CustomerEvent, kind: Kind, rec: Row, trigger: 'auto' | 'manual', opts: SendToCustomerInput = {}) {
    const s = await this.settingsRow(run.conn, rec.company_id ?? null);
    const ev = eventSettings(s?.events)[event];
    const want = { email: opts.email ?? ev.email, sms: opts.sms ?? ev.sms };
    const to = await this.recipients(run.conn, rec);
    const email = opts.to_email !== undefined && opts.to_email !== null ? String(opts.to_email).trim() : to.email;
    const phone = opts.to_phone !== undefined && opts.to_phone !== null ? normalizePhone(opts.to_phone) : to.phone;
    if (trigger === 'manual') {
      if (want.email && email && !EMAIL_RE.test(email)) throw new BadRequestException('That email address is not valid');
      if (want.sms && opts.to_phone && !phone) throw new BadRequestException('That phone number is not a mobile number (e.g. 0911 234 567)');
      if (!want.email && !want.sms) throw new BadRequestException('Choose email, SMS or both');
    }
    const { link, url } = await this.linkFor(run, kind, rec, s ? s.link_days : 365);
    const company = await this.company(run.conn, rec.company_id ?? null);
    const f = await this.facts(run.conn, kind, rec);
    const vars = { ...f, company, customer: rec.customer_name ?? '', link: url };
    const label = EVENT_INFO[event].label;
    const docLabel = f.document.charAt(0).toUpperCase() + f.document.slice(1);
    const results: { channel: 'email' | 'sms'; status: string; recipient: string | null; error: string | null }[] = [];
    const record = async (channel: 'email' | 'sms', recipient: string | null, status: 'sent' | 'failed' | 'skipped', subject: string | null, body: string, error: string | null) => {
      results.push({ channel, status, recipient, error });
      await run.conn.query(
        `INSERT INTO customer_messages (event, channel, trigger, recipient, customer_id, customer_name, invoice_id, payment_id, document_name, link_id,
                                        subject, body, status, error, user_id, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
         ON CONFLICT DO NOTHING`,
        [event, channel, trigger, (recipient ?? '(none)').slice(0, 150), rec.customer_id ?? null, rec.customer_name ?? null,
          kind === 'invoice' ? rec.id : rec.invoice_id, kind === 'payment' ? rec.id : null, rec.name ?? null, link.id, subject, body, status, error,
          trigger === 'manual' ? run.userId : null, rec.company_id ?? null, rec.branch_id ?? null],
      ).catch((e: unknown) => this.logger.warn(`Customer message log not written: ${errorMessage(e)}`));
    };

    if (want.email) {
      const subject = event === 'einvoice_cancelled'
        ? `${docLabel} ${f.number} cancelled - ${company}`
        : `${docLabel} ${f.number} from ${company}`.trim();
      const intro = event === 'payment_received'
        ? `Thank you: we received ${f.amount} ${f.currency} for ${f.origin}. Your receipt ${f.number} is ready.`
        : event === 'einvoice_cancelled'
          ? `${docLabel} ${f.number} has been cancelled.`
          : `Your ${f.document} ${f.number} for ${f.amount} ${f.currency} is ready${f.due && event === 'invoice_posted' ? `, due ${f.due}` : ''}.`;
      if (!email) {
        await record('email', null, 'skipped', subject, intro, 'The customer has no email address');
      } else {
        const r = await this.email.sendEmailChecked({
          tenantSlug: run.tenantSlug, tenantId: run.tenantId, to: email, subject, templateName: 'customer-document', deepLink: url,
          context: { customerName: rec.customer_name ?? '', companyName: company, intro, documentLabel: docLabel, number: f.number, amount: f.amount,
            currency: f.currency, date: f.date, due: event === 'invoice_posted' ? f.due : '', irn: rec.irn ?? '', link: url, eventLabel: label },
        }).catch((e: unknown) => ({ sent: false, reason: errorMessage(e) }));
        await record('email', email, r.sent ? 'sent' : 'failed', subject, intro, r.sent ? null : r.reason ?? 'The email could not be sent');
      }
    }
    if (want.sms) {
      const text = render(opts.sms_text?.trim() || ev.sms_text, vars);
      if (!phone) {
        await record('sms', null, 'skipped', null, text, 'The customer has no mobile number');
      } else {
        const r = await this.sms.send({ tenantId: run.tenantId, to: phone, text, purpose: 'customer_message', referenceType: kind, referenceId: rec.id,
          userId: trigger === 'manual' ? run.userId : null, companyId: rec.company_id ?? null, branchId: rec.branch_id ?? null });
        await record('sms', phone, r.status, null, text, r.error);
      }
    }
    return { event, url, results };
  }

  /** Send to customer (from the invoice or the payment). */
  async sendToCustomer(ctx: CatalogContext, kind: Kind, id: string, dto: SendToCustomerInput) {
    const { conn, rec } = await this.visible(ctx, kind, id);
    const event: CustomerEvent = kind === 'payment' ? 'payment_received'
      : rec.state === 'cancel' || rec.eims_status === 'cancelled' ? 'einvoice_cancelled' : eventForDocument(rec.document_type);
    return this.deliver(this.run(ctx, conn), event, kind, rec, 'manual', dto);
  }

  /** SMS half of a payment reminder (the email is sent by Receivables follow-up). */
  async reminderSms(ctx: CatalogContext, partner: { id: string; name: string; mobile?: string | null; phone?: string | null; company_id?: string | null },
    overdue: number, currency = 'ETB'): Promise<{ status: string; recipient: string | null; error: string | null } | null> {
    const { conn } = await this.open(ctx);
    const s = await this.settingsRow(conn, partner.company_id ?? null);
    const ev = eventSettings(s?.events).payment_reminder;
    if (!ev.sms) return null;
    const phone = normalizePhone(partner.mobile) ?? normalizePhone(partner.phone);
    const text = render(ev.sms_text, { company: await this.company(conn, partner.company_id ?? null), customer: partner.name, amount: money(overdue), currency, link: '' });
    const r = phone
      ? await this.sms.send({ tenantId: ctx.tenantId, to: phone, text, purpose: 'customer_message', referenceType: 'contact', referenceId: partner.id, userId: ctx.user?.sub ?? null, companyId: partner.company_id ?? null })
      : { status: 'skipped' as const, error: 'The customer has no mobile number' };
    await conn.query(
      `INSERT INTO customer_messages (event, channel, trigger, recipient, customer_id, customer_name, body, status, error, user_id, company_id)
       VALUES ('payment_reminder', 'sms', 'manual', $1, $2, $3, $4, $5, $6, $7, $8)`,
      [phone ?? '(none)', partner.id, partner.name, text, r.status, r.error, ctx.user?.sub ?? null, partner.company_id ?? null],
    ).catch(() => undefined);
    return { status: r.status, recipient: phone, error: r.error };
  }

  async log(ctx: CatalogContext, q: { event?: string; channel?: string; status?: string; search?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
    const page = Math.max(Number(q.page) || 1, 1);
    const ids = scope.canSeeAll ? null : scope.companyIds;
    const params: unknown[] = [q.event || null, q.channel || null, q.status || null, q.search ? `%${q.search.trim()}%` : null, ids];
    const where = `WHERE ($1::text IS NULL OR m.event = $1) AND ($2::text IS NULL OR m.channel = $2) AND ($3::text IS NULL OR m.status = $3)
                     AND ($4::text IS NULL OR m.recipient ILIKE $4 OR m.customer_name ILIKE $4 OR m.document_name ILIKE $4)
                     AND ($5::uuid[] IS NULL OR m.company_id IS NULL OR m.company_id = ANY($5::uuid[]))`;
    const data = await conn.query(
      `SELECT m.id, m.created_at, m.event, m.channel, m.trigger, m.recipient, m.customer_name, m.invoice_id, m.payment_id, m.document_name, m.subject,
              m.body, m.status, m.error, u.full_name AS user_name
         FROM customer_messages m LEFT JOIN users u ON u.id = m.user_id
        ${where} ORDER BY m.created_at DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      params,
    );
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM customer_messages m ${where}`, params);
    return { data, meta: { page, limit, total } };
  }

  // ── Automatic sending ────────────────────────────────────────────────────────────────

  @Cron(CronExpression.EVERY_MINUTE)
  async tick(): Promise<void> {
    if (process.env.ENABLE_CRON !== 'true' || this.running) return;
    this.running = true;
    try {
      for (const t of (await this.db.getAllTenants().catch(() => [])) ?? []) {
        try {
          const conn = (await this.db.getTenantConnection(t.database_name)) as unknown as Queryable;
          await this.runTenant({ conn, tenantId: t.id, tenantSlug: t.slug, userId: null });
        } catch (e) {
          this.logger.warn(`Customer messages skipped for ${t.slug}: ${errorMessage(e)}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  /**
   * POS sales: texted when the cashier typed the customer's phone (that is the request; no switch
   * needed), or, with automatic sending on, when the sale has a named customer. One message once
   * MoR registered the invoice and the receipt; the invoice alone after 5 minutes if the receipt is
   * held up, and then the receipt when it is registered.
   */
  async runPos(run: Run): Promise<number> {
    let n = 0;
    const sales: Row[] = await run.conn.query(
      `SELECT i.*, o.customer_phone AS pos_phone, p.id AS pay_id, p.eims_status AS pay_eims,
              (i.posted_at < now() - make_interval(mins => $1::int)) AS waited
         FROM invoices i
         JOIN pos_order o ON o.id = i.source_id
         LEFT JOIN LATERAL (SELECT id, eims_status FROM invoice_payments WHERE invoice_id = i.id AND state = 'posted' ORDER BY created_at LIMIT 1) p ON true
        WHERE i.source_model = 'pos_order' AND i.state = 'posted' AND i.posted_at > now() - interval '1 day'
          AND (i.eims_status IS NULL OR i.eims_status IN ('not_required', 'registered'))
          AND (o.customer_phone IS NOT NULL OR EXISTS (
                SELECT 1 FROM customer_message_settings s WHERE s.auto_send AND i.posted_at >= s.auto_send_since
                   AND (s.company_id IS NULL OR s.company_id = i.company_id)
                   AND NOT EXISTS (SELECT 1 FROM contacts c WHERE c.id = i.customer_id AND 'pos_walk_in' = ANY(c.tags))))
          AND NOT EXISTS (SELECT 1 FROM customer_messages m WHERE m.invoice_id = i.id AND m.event = 'pos_sale' AND m.trigger = 'auto')
        ORDER BY i.posted_at LIMIT ${BATCH}`,
      [POS_RECEIPT_WAIT_MINUTES],
    ).catch((e: unknown) => { this.logger.warn(`POS messages: ${errorMessage(e)}`); return []; });
    for (const sale of sales) {
      const receiptReady = !!sale.pay_id && readyToSend(sale.pay_eims);
      if (!receiptReady && !sale.waited) continue;
      try {
        const rec = receiptReady ? await this.record(run.conn, 'payment', sale.pay_id) : sale;
        const to = await this.recipients(run.conn, rec);
        await this.deliver(run, 'pos_sale', receiptReady ? 'payment' : 'invoice', rec, 'auto', { to_phone: sale.pos_phone ?? undefined, email: to.email ? undefined : false });
        n++;
      } catch (e) {
        this.logger.warn(`POS message for ${sale.name} not sent: ${errorMessage(e)}`);
      }
    }
    // The receipt after an invoice that went alone.
    const receipts: Row[] = await run.conn.query(
      `SELECT d.*, i.name AS invoice_name, i.customer_id, i.customer_name, i.customer_email, i.customer_phone, i.document_type, o.customer_phone AS pos_phone
         FROM invoice_payments d
         JOIN invoices i ON i.id = d.invoice_id
         JOIN pos_order o ON o.id = i.source_id
        WHERE i.source_model = 'pos_order' AND d.state = 'posted' AND d.created_at > now() - interval '1 day'
          AND (d.eims_status IS NULL OR d.eims_status IN ('not_required', 'registered'))
          AND EXISTS (SELECT 1 FROM customer_messages m WHERE m.invoice_id = i.id AND m.payment_id IS NULL AND m.event = 'pos_sale' AND m.trigger = 'auto')
          AND NOT EXISTS (SELECT 1 FROM customer_messages m WHERE m.payment_id = d.id AND m.trigger = 'auto')
        ORDER BY d.created_at LIMIT ${BATCH}`,
    ).catch(() => []);
    for (const p of receipts) {
      await this.deliver(run, 'payment_received', 'payment', p, 'auto', { to_phone: p.pos_phone ?? undefined })
        .catch((e) => this.logger.warn(`POS receipt message for ${p.name} not sent: ${errorMessage(e)}`));
      n++;
    }
    return n;
  }

  /** One pass for a tenant: what is due, at most 50 documents. Returns how many were handled. */
  async runTenant(run: Run): Promise<number> {
    let n = await this.runPos(run);
    const on: Row[] = await run.conn.query(`SELECT company_id, auto_send_since FROM customer_message_settings WHERE auto_send`).catch(() => []);
    if (!on.length) return n;
    for (const s of on) {
      const since = s.auto_send_since ?? new Date();
      // Settings of one company apply to its documents; the shared row (NULL) to companies without their own.
      const companyCond = s.company_id
        ? `d.company_id = $2`
        : `NOT EXISTS (SELECT 1 FROM customer_message_settings o WHERE o.company_id IS NOT NULL AND o.company_id = d.company_id) AND $2::uuid IS NULL`;
      const docs: Row[] = await run.conn.query(
        `SELECT d.* FROM invoices d
          WHERE d.state = 'posted' AND d.posted_at >= $1 AND d.posted_at > now() - interval '7 days' AND ${companyCond}
            AND COALESCE(d.source_model, '') <> 'pos_order'
            AND (d.eims_status IS NULL OR d.eims_status IN ('not_required', 'registered'))
            AND NOT EXISTS (SELECT 1 FROM customer_messages m WHERE m.invoice_id = d.id AND m.payment_id IS NULL AND m.trigger = 'auto'
                              AND m.event IN ('invoice_posted', 'credit_note_posted', 'debit_note_posted'))
          ORDER BY d.posted_at LIMIT ${BATCH}`,
        [since, s.company_id ?? null],
      );
      for (const d of docs) {
        if (!readyToSend(d.eims_status)) continue;
        await this.deliver(run, eventForDocument(d.document_type), 'invoice', d, 'auto').catch((e) => this.logger.warn(`Message for ${d.name} not sent: ${errorMessage(e)}`));
        n++;
      }
      const pays: Row[] = await run.conn.query(
        `SELECT d.*, i.name AS invoice_name, i.customer_id, i.customer_name, i.customer_email, i.customer_phone, i.document_type
           FROM invoice_payments d JOIN invoices i ON i.id = d.invoice_id
          WHERE d.state = 'posted' AND d.created_at >= $1 AND d.created_at > now() - interval '7 days' AND ${companyCond}
            AND COALESCE(i.source_model, '') <> 'pos_order'
            AND (d.eims_status IS NULL OR d.eims_status IN ('not_required', 'registered'))
            AND NOT EXISTS (SELECT 1 FROM customer_messages m WHERE m.payment_id = d.id AND m.trigger = 'auto' AND m.event = 'payment_received')
          ORDER BY d.created_at LIMIT ${BATCH}`,
        [since, s.company_id ?? null],
      );
      for (const p of pays) {
        await this.deliver(run, 'payment_received', 'payment', p, 'auto').catch((e) => this.logger.warn(`Receipt message for ${p.name} not sent: ${errorMessage(e)}`));
        n++;
      }
      // Cancellations: only of documents the customer was actually sent.
      const cancelled: Row[] = await run.conn.query(
        `SELECT d.* FROM invoices d
          WHERE (d.state = 'cancel' OR d.eims_status = 'cancelled') AND COALESCE(d.eims_cancelled_at, d.cancelled_at) >= $1
            AND COALESCE(d.eims_cancelled_at, d.cancelled_at) > now() - interval '7 days' AND ${companyCond}
            AND EXISTS (SELECT 1 FROM customer_messages m WHERE m.invoice_id = d.id AND m.payment_id IS NULL AND m.status = 'sent' AND m.event <> 'einvoice_cancelled')
            AND NOT EXISTS (SELECT 1 FROM customer_messages m WHERE m.invoice_id = d.id AND m.payment_id IS NULL AND m.trigger = 'auto' AND m.event = 'einvoice_cancelled')
          ORDER BY COALESCE(d.eims_cancelled_at, d.cancelled_at) LIMIT ${BATCH}`,
        [since, s.company_id ?? null],
      );
      for (const d of cancelled) {
        await this.deliver(run, 'einvoice_cancelled', 'invoice', d, 'auto').catch((e) => this.logger.warn(`Cancellation message for ${d.name} not sent: ${errorMessage(e)}`));
        n++;
      }
    }
    return n;
  }
}

