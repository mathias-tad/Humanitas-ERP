import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { csvCell } from '../../../common/records/csv';
import * as crypto from 'crypto';
import { DatabaseService } from '../../database/database.service';
import type { CatalogContext } from '../../../common/records/record-context';
import { companyFilter, defaultRecordCompany, isVisible, resolveCompanyScope, type Queryable } from '../../../common/records/record-scope';
import { paymentTerm } from '../invoicing.rules';
import { EimsSecrets } from './eims.secrets';
import { MorClient, MorRefusedError, MorUnreachableError, type MorConnection } from './mor.client';
import { morMessage } from './mor.errors';
import {
  bulkCancelPayload, cancelPayload, readAnswer, readBulkCancel, readVendorInvoice, readVerify, type VendorInvoice, receiptPayload, registerPayload, registerProblems, verifyPayload,
  type VerifyResult,
} from './mor.payload';
import type { EimsLogQueryDto, UpdateEimsSettingsDto } from './eims.dto';
import { activateCertificate, installedFields } from './certificate-store';
import { checkChain } from './certificates';
import { dayText } from '../../../common/dates/day-text';
import { NotificationEmailService } from '../../notifications/notification-email.service';
import { SmsService } from '../../notifications/sms/sms.service';

/**
 * What kind of document a logged exchange is about: INV, CRE, DEB (from the request or the
 * invoice), RCT (sales receipt), WHT (withholding receipt), CERT (INSA certificate) or OTHER
 * (sign-in, settings, tests).
 */
const DOCUMENT_KIND_SQL = `CASE WHEN a.action = 'withholding' OR a.endpoint LIKE '%receipt/withholding%' THEN 'WHT'
                WHEN a.action = 'receipt' OR a.endpoint LIKE '%receipt/sales%' OR (a.payment_id IS NOT NULL AND a.action <> 'cancel') THEN 'RCT'
                WHEN COALESCE(a.request #>> '{DocumentDetails,Type}', i.document_type) IS NOT NULL THEN COALESCE(a.request #>> '{DocumentDetails,Type}', i.document_type)
                WHEN a.action IN ('csr_generated', 'insa_request', 'certificate_installed', 'certificate_switched') THEN 'CERT'
                ELSE 'OTHER' END`;

/**
 * MoR refused the document or the sign-in, or our side could not build or send it. Nothing is
 * queued; the message carries MoR's code and detail (or ours) so the user can fix it.
 */
export class EimsRefusal extends BadRequestException {
  constructor(readonly morCode: string | null, message: string) {
    super({ statusCode: 400, error: 'Bad Request', message, mor_code: morCode });
    this.message = message;
  }
}

type Ready = { s: Record<string, any>; c: MorConnection };
type Job = { kind: 'register' | 'receipt'; endpoint: string; invoice_id: string; payment_id: string | null; counter: number;
  payload: Record<string, any>; company_id: string | null; branch_id: string | null; system_number: string | null };
export type RegisterOutcome = { status: 'registered' | 'queued'; irn: string | null; message: string | null };

type Row = Record<string, any>;
type Conn = Queryable & { transaction: <T>(fn: (m: Queryable) => Promise<T>) => Promise<T> };

/** Seller fields, editable only while onboarding is open (the database trigger enforces the lock). */
export const SELLER_FIELDS = ['seller_tin', 'seller_legal_name', 'seller_trade_name', 'seller_sub_tin', 'seller_vat_number', 'seller_vat_registered_on',
  'seller_region', 'seller_city', 'seller_zone', 'seller_subcity', 'seller_wereda', 'seller_kebele', 'seller_house_number', 'seller_locality',
  'seller_phone', 'seller_email', 'business_size', 'tax_account', 'seller_is_government', 'system_type', 'system_number', 'tax_center'] as const;
const CONNECTION_FIELDS = ['enabled', 'auto_send_pos', 'cancel_approval', 'environment', 'base_url', 'sandbox_url', 'api_timeout_seconds', 'fx_max_deviation_pct', 'retention_years',
  'insa_email', 'csr_contact_name', 'csr_contact_email', 'csr_contact_phone', 'csr_contact_address', 'csr_department', 'software_supplier'] as const;

/** Only Point of Sale documents (when enabled in settings) are sent to MoR automatically. */
/** What a branch may set for itself; identity, VAT, credentials and certificate stay the company's. */
export const BRANCH_FIELDS = ['seller_sub_tin', 'seller_trade_name', 'seller_region', 'seller_city', 'seller_zone', 'seller_subcity',
  'seller_wereda', 'seller_kebele', 'seller_house_number', 'seller_locality', 'seller_phone', 'seller_email', 'tax_center'] as const;

export const shouldAutoSend = (settings: { auto_send_pos?: boolean } | null | undefined, sourceModel: string | null | undefined): boolean =>
  settings?.auto_send_pos === true && sourceModel === 'pos_order';
const SECRET_FIELDS = { client_id: 'client_id_enc', client_secret: 'client_secret_enc', api_key: 'api_key_enc', private_key_pem: 'private_key_enc', key_passphrase: 'key_passphrase_enc' } as const;
const REQUIRED_TO_LOCK: [string, string][] = [['seller_tin', 'Seller TIN'], ['seller_legal_name', 'Legal name'], ['seller_region', 'Region code'],
  ['seller_city', 'City'], ['system_number', 'System number']];
export const MAX_ATTEMPTS = 10;

/** Changing these once set needs a one-time code: they decide who MoR thinks is signing in, and where documents go. */
const GUARDED_SETTINGS = ['environment', 'base_url', 'sandbox_url'] as const;
export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
export const CODES_PER_HOUR = 5;
const hashCode = (salt: string, code: string) => crypto.createHmac('sha256', salt).update(code).digest('hex');
const maskEmail = (e: string) => e.replace(/^(.)(.*)(@.*)$/, (_m, a: string, b: string, d: string) => `${a}${'*'.repeat(Math.min(b.length, 6))}${d}`);
const maskPhoneTail = (p: string) => `${'*'.repeat(Math.max(0, p.length - 3))}${p.slice(-3)}`;

/** Minutes to wait before the next try: 1, 2, 4 ... capped at an hour. */
export const backoffMinutes = (attempts: number) => Math.min(60, 2 ** Math.max(0, attempts - 1));

const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);

/**
 * E-invoicing with MoR (featureslist §39, AGENTS.md rule 28, EIMS_REFERENCE.md):
 *
 *   - Onboarding per company: seller identity (locked afterwards; re-opening is audited), source
 *     system, sandbox or production, encrypted credentials and the INSA certificate and key.
 *   - Registration: a posted invoice or credit note is queued; documents are sent one at a time in
 *     the order they were posted, each with the next InvoiceCounter and the last accepted IRN, so the
 *     chain never forks. An answer with an IRN registers it; a refusal stores MoR's message and gives
 *     the counter back; no answer keeps the document in the append-only outbox and retries with
 *     backoff (up to 10 times) - nothing is lost.
 *   - Receipts (CRV) for payments against registered invoices, cancellation at MoR with a reason
 *     code, and an audit log of every exchange with secrets removed.
 */
@Injectable()
export class EimsService {
  private readonly logger = new Logger('EimsService');
  /** One sender per company at a time (in this process; the chain row lock covers several). */
  private readonly running = new Set<string>();

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly secrets: EimsSecrets,
    private readonly mor: MorClient,
    @Optional() private readonly email?: NotificationEmailService,
    @Optional() private readonly sms?: SmsService,
  ) {}

  // ── Settings and onboarding ────────────────────────────────────────────────────

  private async open(ctx: CatalogContext) {
    const conn: Conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope, company: defaultRecordCompany(scope) };
  }

  /**
   * The company's settings row, or null. A company only ever uses its own: the shared row (company_id
   * NULL, made before companies existed) counts only while the tenant has a single company, so a second
   * company never registers documents under the first company's TIN, credentials and counters.
   */
  async settingsRow(conn: Queryable, companyId: string | null): Promise<Row | null> {
    const rows: Row[] = await conn.query(
      `SELECT * FROM eims_settings WHERE company_id IS NOT DISTINCT FROM $1
           OR (company_id IS NULL AND (SELECT count(*) FROM companies WHERE COALESCE(is_active, true)) <= 1)
        ORDER BY (company_id IS NULL) LIMIT 1`,
      [companyId],
    ).catch(() => []);
    return rows[0] ?? null;
  }

  /** A branch's own e-invoicing details (address, sub-TIN, contact, auto-send), or null. */
  async branchRow(conn: Queryable, branchId: string | null | undefined): Promise<Row | null> {
    if (!branchId) return null;
    const [b] = await conn.query(`SELECT * FROM eims_branch_settings WHERE branch_id = $1`, [branchId]).catch(() => []);
    return b ?? null;
  }

  /** The settings a document of this branch goes out with: the company's, with the branch's own details over them. */
  withBranch(s: Row, b: Row | null): Row {
    if (!b) return s;
    const out: Row = { ...s };
    for (const k of BRANCH_FIELDS) if (b[k] !== null && b[k] !== undefined && b[k] !== '') out[k] = b[k];
    if (b.auto_send_pos !== null && b.auto_send_pos !== undefined) out.auto_send_pos = b.auto_send_pos;
    return out;
  }

  /** Whether a document from this branch is sent at once (POS auto-send, the branch's choice over the company's). */
  async autoSendFor(conn: Queryable, s: Row, branchId: string | null | undefined, sourceModel: string | null | undefined): Promise<boolean> {
    return shouldAutoSend(this.withBranch(s, await this.branchRow(conn, branchId)), sourceModel);
  }

  private readonly subscriptions = new Map<string, { at: number; on: boolean }>();

  /**
   * Whether the tenant has the E-invoicing module (an add-on to Invoicing). Read from the tenant of
   * the connection, cached for a minute; when the subscription cannot be read, the last answer
   * holds (or on), so a passing master-database hiccup never stops legal documents.
   */
  async subscribed(conn: Queryable): Promise<boolean> {
    const c = conn as unknown as { options?: { database?: string }; connection?: { options?: { database?: string } } };
    const db = c?.options?.database ?? c?.connection?.options?.database ?? null;
    if (!db || !this.databaseService?.tenantHasModule) return true;
    const hit = this.subscriptions.get(db);
    if (hit && Date.now() - hit.at < 60_000) return hit.on;
    try {
      const on = await this.databaseService.tenantHasModule(db, 'einvoicing');
      this.subscriptions.set(db, { at: Date.now(), on });
      return on;
    } catch (e) {
      this.logger.warn(`E-invoicing subscription of ${db} not read: ${(e as Error).message}`);
      return hit?.on ?? true;
    }
  }

  /** Whether a tenant (by database) has the E-invoicing module; true when it cannot be read. */
  async tenantSubscribed(databaseName: string): Promise<boolean> {
    if (!this.databaseService?.tenantHasModule) return true;
    return this.databaseService.tenantHasModule(databaseName, 'einvoicing').catch(() => true);
  }

  /**
   * E-invoicing became its own module: a tenant that had already set it up (switched on, onboarding
   * locked, or a seller TIN entered) gets the module once. Every settings row is then marked, so a
   * later removal by the platform admin stays removed. Returns what happened ('done' when already handled).
   */
  async keepModuleForEarlyUsers(databaseName: string): Promise<'master' | 'tenant' | 'already' | 'skipped' | 'unused' | 'done'> {
    const conn = await this.databaseService.getTenantConnection(databaseName);
    const rows: { used: boolean }[] = await conn.query(
      `SELECT bool_or(enabled OR onboarding_state = 'locked' OR seller_tin IS NOT NULL) AS used
         FROM eims_settings WHERE module_granted_at IS NULL HAVING count(*) > 0`,
    );
    if (!rows.length) return 'done';
    const out = rows[0].used ? await this.databaseService.grantTenantModule(databaseName, 'einvoicing', conn) : 'unused';
    await conn.query(`UPDATE eims_settings SET module_granted_at = now() WHERE module_granted_at IS NULL`);
    this.subscriptions.clear();
    return out;
  }

  /**
   * E-invoicing is on for a company once the tenant has the E-invoicing module, it is enabled and
   * onboarding is locked. Without the module nothing goes to MoR: invoices post as plain invoices.
   */
  async active(conn: Queryable, companyId: string | null): Promise<Row | null> {
    if (!(await this.subscribed(conn))) return null;
    const s = await this.settingsRow(conn, companyId);
    return s && s.enabled && s.onboarding_state === 'locked' ? s : null;
  }

  /** What the browser may see: never a secret, only whether it is set. */
  view(s: Row | null) {
    const base = s ?? { enabled: false, auto_send_pos: false, cancel_approval: false, environment: 'sandbox', base_url: 'https://core.mor.gov.et', onboarding_state: 'draft', tax_account: 'VAT', system_type: 'ERP', api_timeout_seconds: 15, seller_is_government: false, fx_max_deviation_pct: 2, retention_years: 10 };
    const out: Row = {};
    for (const [k, v] of Object.entries(base)) if (!k.endsWith('_enc')) out[k] = v;
    const days = s?.certificate_expires_at ? Math.floor((Date.parse(s.certificate_expires_at) - Date.now()) / 86_400_000) : null;
    return {
      ...out,
      has_client_id: !!s?.client_id_enc, has_client_secret: !!s?.client_secret_enc, has_api_key: !!s?.api_key_enc,
      has_private_key: !!s?.private_key_enc, has_certificate: !!s?.certificate_pem,
      certificate_days_left: days, certificate_expiring: days !== null && days <= 30, certificate_expired: days !== null && days < 0,
      missing_to_lock: REQUIRED_TO_LOCK.filter(([k]) => !s?.[k]).map(([, label]) => label)
        .concat(s?.client_id_enc && s?.client_secret_enc && s?.api_key_enc ? [] : ['MoR credentials']),
      active_url: s?.environment === 'production' ? s?.base_url : s?.sandbox_url || s?.base_url,
    };
  }

  async getSettings(ctx: CatalogContext) {
    const { conn, company } = await this.open(ctx);
    return this.view(await this.settingsRow(conn, company));
  }

  /** Read and check an INSA certificate (and that the private key belongs to it). */
  private certificate(pem: string, keyPem?: string | null, passphrase?: string | null): { subject: string; expiresAt: string } {
    let x509: crypto.X509Certificate;
    try {
      x509 = new crypto.X509Certificate(pem);
    } catch {
      throw new BadRequestException('That is not a PEM certificate (-----BEGIN CERTIFICATE-----)');
    }
    if (keyPem) {
      let key: crypto.KeyObject;
      try {
        key = crypto.createPrivateKey(passphrase ? { key: keyPem, passphrase } : { key: keyPem });
      } catch {
        throw new BadRequestException('The private key could not be read (wrong format or passphrase)');
      }
      if (!x509.checkPrivateKey(key)) throw new BadRequestException('The private key does not belong to this certificate');
    }
    return { subject: x509.subject.replace(/\n/g, ', ').slice(0, 255), expiresAt: new Date(x509.validTo).toISOString() };
  }

  async updateSettings(ctx: CatalogContext, dto: UpdateEimsSettingsDto) {
    const { conn, company } = await this.open(ctx);
    const before = await this.settingsRow(conn, company);
    const own = before && (before.company_id ?? null) === company ? before : null;
    const row: Row = {};
    let enteredCert: { fields: Row; key: string | null; pass: string | null } | null = null;
    for (const c of [...CONNECTION_FIELDS, ...SELLER_FIELDS]) if ((dto as Row)[c] !== undefined) row[c] = blank((dto as Row)[c]);
    const lockedChange = SELLER_FIELDS.filter((c) => row[c] !== undefined && String(row[c] ?? '') !== String(own?.[c] ?? ''));
    if (own?.onboarding_state === 'locked' && lockedChange.length) {
      throw new BadRequestException('The seller identity is locked after onboarding; re-open onboarding to change it');
    }
    for (const [field, column] of Object.entries(SECRET_FIELDS)) {
      const v = (dto as Row)[field];
      if (v === undefined) continue;
      row[column] = v === null || v === '' ? null : this.secrets.encrypt(String(v));
    }
    if (dto.certificate_pem !== undefined) {
      if (!dto.certificate_pem) {
        Object.assign(row, { certificate_pem: null, certificate_subject: null, certificate_expires_at: null });
      } else {
        const key = dto.private_key_pem ?? this.secrets.decrypt(own?.private_key_enc);
        const pass = dto.key_passphrase ?? this.secrets.decrypt(own?.key_passphrase_enc);
        this.certificate(dto.certificate_pem, key, pass);
        // Every certificate in the file is read; the company's must belong to the key, be valid and (in production) be INSA's.
        const check = checkChain(dto.certificate_pem, { keyPem: key, passphrase: pass, tin: (own ?? before)?.seller_tin ?? null,
          systemNumber: (own ?? before)?.system_number ?? null, requireInsa: (dto.environment ?? (own ?? before)?.environment) === 'production' });
        if (check.problems.length || !check.leaf) throw new BadRequestException(`The certificate cannot be used: ${check.problems.join('; ')}`);
        enteredCert = { fields: installedFields(check.leaf, check.cas), key, pass };
        Object.assign(row, { certificate_pem: check.leaf.pem, certificate_subject: check.leaf.subjectText.slice(0, 255), certificate_expires_at: check.leaf.validTo });
      }
    }
    const guarded = this.guardedChanges(own, row);
    if (guarded.length) await this.useCredentialCode(conn, ctx, company, dto.verification_code, guarded);
    if (row.enabled === true && (own ?? before)?.onboarding_state !== 'locked') {
      throw new BadRequestException('Finish onboarding (lock the seller identity) before switching e-invoicing on');
    }
    const cols = Object.keys(row);
    if (!cols.length) return this.view(before);
    const actor = ctx.user?.sub ?? null;
    let saved: Row;
    if (own) {
      [saved] = await conn.query(
        `UPDATE eims_settings SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now()
          WHERE id = $${cols.length + 2} RETURNING *`,
        [...cols.map((c) => row[c]), actor, own.id],
      ).catch((e: unknown) => this.rethrow(e));
    } else {
      [saved] = await conn.query(
        `INSERT INTO eims_settings (company_id, ${cols.join(', ')}, created_by, updated_by)
         VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')}, $${cols.length + 2}, $${cols.length + 2}) RETURNING *`,
        [company, ...cols.map((c) => row[c]), actor],
      ).catch((e: unknown) => this.rethrow(e));
    }
    if (enteredCert && enteredCert.key) {
      // A key and certificate entered by hand become the certificate in use; the one before is kept as the backup.
      const f = enteredCert.fields;
      const cols2 = Object.keys(f);
      const [cert] = await conn.query(
        `INSERT INTO eims_certificates (status, origin, private_key_enc, key_passphrase_enc, subject_tin, subject_system, subject_org, company_id, created_by,
                installed_at, installed_by, ${cols2.join(', ')})
         VALUES ('pending', 'entered', $1, $2, $3, $4, $5, $6, $7, now(), $7, ${cols2.map((_, i) => `$${i + 8}`).join(', ')}) RETURNING id`,
        [this.secrets.encrypt(enteredCert.key), enteredCert.pass ? this.secrets.encrypt(enteredCert.pass) : null, saved.seller_tin ?? null,
          saved.system_number ?? null, saved.seller_legal_name ?? null, saved.company_id ?? null, actor, ...cols2.map((k) => f[k])],
      );
      await conn.transaction((m) => activateCertificate(m, saved, cert.id, actor));
      [saved] = await conn.query(`SELECT * FROM eims_settings WHERE id = $1`, [saved.id]);
    }
    this.mor.forget(this.key(ctx.tenantId, company));
    await this.audit(conn, { action: 'settings_changed', success: true, user_id: actor, company_id: company,
      message: `Changed: ${cols.map((c) => c.replace(/_enc$/, '')).join(', ')}` });
    return this.view(saved);
  }

  /** Credentials already saved that this change replaces or clears (a first-time entry needs no code). */
  guardedChanges(own: Row | null, row: Row): string[] {
    if (!own) return [];
    const out: string[] = [];
    for (const [field, column] of Object.entries(SECRET_FIELDS)) if (row[column] !== undefined && own[column]) out.push(field);
    if (row.certificate_pem !== undefined && own.certificate_pem && row.certificate_pem !== own.certificate_pem) out.push('certificate');
    for (const c of GUARDED_SETTINGS) {
      if (row[c] === undefined || own[c] === null || own[c] === undefined || own[c] === '') continue;
      if (String(row[c] ?? '') !== String(own[c])) out.push(c);
    }
    return out;
  }

  /** Sends a 6-digit code to the signed-in user's own email or phone, for changing MoR credentials. */
  async requestCredentialCode(ctx: CatalogContext, channel: 'email' | 'sms') {
    const { conn, company } = await this.open(ctx);
    const userId = ctx.user?.sub;
    if (!userId) throw new ForbiddenException('Sign in again');
    if (channel !== 'email' && channel !== 'sms') throw new BadRequestException('Choose email or SMS');
    const [u] = await conn.query(`SELECT email, phone FROM users WHERE id = $1`, [userId]);
    const to = channel === 'email' ? String(u?.email ?? '').trim() : String(u?.phone ?? '').trim();
    if (!to) throw new BadRequestException(channel === 'email' ? 'Your user account has no email address' : 'Your user account has no phone number');
    const [{ n }] = await conn.query(
      `SELECT count(*)::int AS n FROM eims_credential_codes WHERE user_id = $1 AND created_at > now() - interval '1 hour'`, [userId]);
    if (n >= CODES_PER_HOUR) throw new BadRequestException('Too many codes in the last hour; try again later');

    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const salt = crypto.randomBytes(16).toString('hex');
    const text = `Your Humanitas code for changing MoR e-invoicing credentials is ${code}. It works for ${CODE_MINUTES} minutes. If you did not ask for it, tell your administrator.`;
    let sent: { ok: boolean; reason?: string };
    if (channel === 'email') {
      if (!this.email) throw new BadRequestException('Email is not available');
      const r = await this.email.sendPlainChecked({ tenantSlug: String(ctx.user?.tenantSlug ?? ''), to, subject: 'Your code for changing MoR credentials', text });
      sent = { ok: r.sent, reason: r.reason };
    } else {
      if (!this.sms) throw new BadRequestException('SMS is not available');
      const r = await this.sms.send({ tenantId: ctx.tenantId, to, text, purpose: 'security_code', userId, companyId: company,
        logText: 'Security code for changing MoR credentials (code not stored)' });
      sent = { ok: r.status === 'sent', reason: r.error ?? undefined };
    }
    const sentTo = channel === 'email' ? maskEmail(to) : maskPhoneTail(to);
    await this.audit(conn, { action: 'credential_code_sent', success: sent.ok, user_id: userId, company_id: company,
      message: sent.ok ? `Code sent by ${channel} to ${sentTo}` : `Code not sent by ${channel}: ${sent.reason ?? 'unknown'}` });
    if (!sent.ok) throw new BadRequestException(`The code could not be sent: ${sent.reason ?? 'unknown error'}`);
    const [row] = await conn.query(
      `INSERT INTO eims_credential_codes (user_id, channel, sent_to, code_salt, code_hash, expires_at, company_id)
       VALUES ($1, $2, $3, $4, $5, now() + make_interval(mins => $6), $7) RETURNING expires_at`,
      [userId, channel, sentTo, salt, hashCode(salt, code), CODE_MINUTES, company],
    );
    return { channel, sent_to: sentTo, expires_at: row.expires_at };
  }

  /** Checks and uses up the latest code; throws "verification_required" when there is none or it is wrong. */
  private async useCredentialCode(conn: Conn, ctx: CatalogContext, company: string | null, code: string | undefined | null, changes: string[]) {
    const userId = ctx.user?.sub ?? null;
    const need = (message: string) =>
      new ForbiddenException({ statusCode: 403, error: 'Forbidden', code: 'verification_required', changes, message });
    const entered = String(code ?? '').replace(/\s/g, '');
    if (!entered) throw need(`Changing ${changes.join(', ')} needs a one-time code sent to your email or phone`);
    const [c] = await conn.query(
      `SELECT id, code_salt, code_hash, attempts, expires_at FROM eims_credential_codes
        WHERE user_id = $1 AND used_at IS NULL AND company_id IS NOT DISTINCT FROM $2 ORDER BY created_at DESC LIMIT 1`,
      [userId, company],
    );
    if (!c || new Date(c.expires_at) <= new Date() || c.attempts >= CODE_TRIES) throw need('The code has expired or was used; ask for a new one');
    const want = Buffer.from(String(c.code_hash), 'hex');
    const got = Buffer.from(hashCode(c.code_salt, entered), 'hex');
    if (!/^[0-9]{6}$/.test(entered) || want.length !== got.length || !crypto.timingSafeEqual(want, got)) {
      await conn.query(`UPDATE eims_credential_codes SET attempts = attempts + 1 WHERE id = $1`, [c.id]);
      await this.audit(conn, { action: 'credential_code_wrong', success: false, user_id: userId, company_id: company, message: 'Wrong code entered' });
      const left = CODE_TRIES - c.attempts - 1;
      throw need(left > 0 ? `That code is not right (${left} ${left === 1 ? 'try' : 'tries'} left)` : 'That code is not right; ask for a new one');
    }
    // Used once: a second save with the same code asks again.
    const used = await conn.query(`UPDATE eims_credential_codes SET used_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id`, [c.id]);
    if (!used.length) throw need('The code was already used; ask for a new one');
  }

  /** Finish onboarding: the seller identity is checked and locked (EIMS_REFERENCE.md §5.6). */
  async lock(ctx: CatalogContext) {
    const { conn, company } = await this.open(ctx);
    const s = await this.settingsRow(conn, company);
    const v = this.view(s);
    if (!s || v.missing_to_lock.length) throw new BadRequestException(`Fill in before locking: ${v.missing_to_lock.join(', ')}`);
    if (!/^[0-9]{10}$/.test(String(s.seller_tin))) throw new BadRequestException('The seller TIN has 10 digits');
    const [saved] = await conn.query(
      `UPDATE eims_settings SET onboarding_state = 'locked', locked_at = now(), locked_by = $1, updated_at = now() WHERE id = $2 RETURNING *`,
      [ctx.user?.sub ?? null, s.id],
    );
    await this.audit(conn, { action: 'onboarding_locked', success: true, user_id: ctx.user?.sub ?? null, company_id: s.company_id ?? null,
      message: `Seller ${s.seller_tin} ${s.seller_legal_name}, system ${s.system_number}` });
    return this.view(saved);
  }

  /** Re-open onboarding to correct the seller identity; e-invoicing pauses meanwhile. Audited with the reason. */
  async reopen(ctx: CatalogContext, reason: string) {
    if (!String(reason ?? '').trim()) throw new BadRequestException('Give the reason for re-opening onboarding');
    const { conn, company } = await this.open(ctx);
    const s = await this.settingsRow(conn, company);
    if (!s || s.onboarding_state !== 'locked') throw new BadRequestException('Onboarding is not locked');
    const [saved] = await conn.query(
      `UPDATE eims_settings SET onboarding_state = 'draft', enabled = false, locked_at = NULL, locked_by = NULL, updated_at = now() WHERE id = $1 RETURNING *`,
      [s.id],
    );
    await this.audit(conn, { action: 'onboarding_reopened', success: true, user_id: ctx.user?.sub ?? null, company_id: s.company_id ?? null,
      message: String(reason).trim().slice(0, 1000) });
    return this.view(saved);
  }

  /** Sign in to MoR with the saved credentials and say whether it worked. */
  async testConnection(ctx: CatalogContext) {
    const { conn, company } = await this.open(ctx);
    const s = await this.settingsRow(conn, company);
    if (!s) throw new BadRequestException('Save the e-invoicing settings first');
    const c = this.connection(ctx.tenantId, s);
    this.mor.forget(c.key);
    let ok = false;
    let message: string;
    const started = Date.now();
    try {
      await this.mor.login(c);
      ok = true;
      message = `Signed in to MoR (${s.environment})`;
    } catch (e) {
      message = e instanceof MorRefusedError ? morMessage(String(e.body?.code ?? ''), e.body?.status, e.message) : (e as Error).message;
    }
    await conn.query(`UPDATE eims_settings SET last_test_at = now(), last_test_ok = $1, last_test_message = $2 WHERE id = $3`, [ok, message.slice(0, 500), s.id]);
    await this.audit(conn, { action: 'test_connection', endpoint: '/auth/login', success: ok, message, user_id: ctx.user?.sub ?? null,
      company_id: s.company_id ?? null, duration_ms: Date.now() - started });
    return { ok, message };
  }

  /** Sign in to MoR as one system (a fresh token); the message says what MoR answered. */
  async signInAs(c: MorConnection): Promise<{ ok: boolean; message: string; ms: number }> {
    this.mor.forget(c.key);
    const started = Date.now();
    try {
      await this.mor.login(c);
      return { ok: true, message: `Signed in to MoR as system ${c.systemNumber}`, ms: Date.now() - started };
    } catch (e) {
      const message = e instanceof MorRefusedError ? morMessage(String(e.body?.code ?? ''), e.body?.status, e.message) : (e as Error).message;
      return { ok: false, message, ms: Date.now() - started };
    }
  }

  /** Drop the MoR token so the next call signs in again (a new certificate or credentials). */
  forgetToken(tenantId: string, companyId: string | null) {
    this.mor.forget(this.key(tenantId, companyId));
    this.mor.forgetStartingWith(`${this.key(tenantId, companyId)}#`);
  }

  // ── Source systems (per branch, POS terminal or device) ─────────────────────────────

  /**
   * The settings and connection for one MoR system number: the main one (E-invoicing settings) or
   * a source system of the company. Each system signs in on its own (MoR's token carries the
   * system number) and keeps its own counters.
   */
  async forNumber(conn: Queryable, ready: Ready, systemNumber: string | null | undefined): Promise<Ready> {
    const main = String(ready.s.system_number ?? '');
    if (!systemNumber || systemNumber.toUpperCase() === main.toUpperCase()) return ready;
    const [sys] = await conn.query(
      `SELECT system_number, system_type FROM eims_source_systems
        WHERE company_id IS NOT DISTINCT FROM $1 AND upper(system_number) = upper($2) LIMIT 1`,
      [ready.s.company_id ?? null, systemNumber],
    );
    // A number no longer listed (or never was) still goes out under itself: its counters are MoR's.
    const type = sys?.system_type ?? ready.s.system_type;
    const number = sys?.system_number ?? systemNumber;
    return {
      s: { ...ready.s, system_number: number, system_type: type },
      c: { ...ready.c, key: `${ready.c.key}#${number}`, systemNumber: number, systemType: type },
    };
  }

  /**
   * Which system a document goes out under: the one it was already numbered under, else the POS
   * terminal's system, else its branch's, else the main system.
   */
  async systemNumberFor(conn: Queryable, s: Row, inv: Row): Promise<string> {
    if (inv.eims_system_number) return String(inv.eims_system_number);
    const company = inv.company_id ?? null;
    if (inv.source_model === 'pos_order' && inv.source_id) {
      const [t] = await conn.query(
        `SELECT x.system_number FROM pos_order o JOIN eims_source_systems x ON x.pos_config_id = o.config_id AND x.is_active
          WHERE o.id = $1 AND x.company_id IS NOT DISTINCT FROM $2 LIMIT 1`,
        [inv.source_id, company],
      ).catch(() => []);
      if (t?.system_number) return String(t.system_number);
    }
    if (inv.branch_id) {
      const [b] = await conn.query(
        `SELECT system_number FROM eims_source_systems
          WHERE company_id IS NOT DISTINCT FROM $1 AND branch_id = $2 AND pos_config_id IS NULL AND is_active LIMIT 1`,
        [company, inv.branch_id],
      );
      if (b?.system_number) return String(b.system_number);
    }
    return String(s.system_number);
  }

  private key(tenantId: string, companyId: string | null) {
    return `${tenantId}:${companyId ?? 'default'}`;
  }

  /** Decrypted connection details, in memory only. */
  connection(tenantId: string, s: Row): MorConnection {
    const missing = ['client_id_enc', 'client_secret_enc', 'api_key_enc'].filter((k) => !s[k]);
    if (missing.length || !s.seller_tin) throw new BadRequestException('Enter the MoR client id, client secret, API key and seller TIN first');
    const signing = s.environment === 'production' || String((s.environment === 'production' ? s.base_url : s.sandbox_url || s.base_url) ?? '').startsWith('https://');
    if (signing && s.certificate_pem && s.certificate_expires_at && Date.parse(s.certificate_expires_at) <= Date.now()) {
      // MoR refuses an expired certificate (67003); nothing is sent until the renewed one is installed.
      throw new BadRequestException(`The INSA certificate expired on ${new Date(s.certificate_expires_at).toISOString().slice(0, 10)}: `
        + 'install the renewed certificate in E-invoicing settings, Certificates. Documents wait and are sent once it is');
    }
    return {
      key: this.key(tenantId, s.company_id ?? null),
      baseUrl: (s.environment === 'production' ? s.base_url : s.sandbox_url || s.base_url) || 'https://core.mor.gov.et',
      timeoutMs: Number(s.api_timeout_seconds ?? 15) * 1000,
      clientId: this.secrets.decrypt(s.client_id_enc) as string,
      clientSecret: this.secrets.decrypt(s.client_secret_enc) as string,
      apiKey: this.secrets.decrypt(s.api_key_enc) as string,
      tin: s.seller_tin,
      systemNumber: s.system_number, systemType: s.system_type, taxCenter: s.tax_center,
      privateKeyPem: this.secrets.decrypt(s.private_key_enc), passphrase: this.secrets.decrypt(s.key_passphrase_enc), certificatePem: s.certificate_pem,
    };
  }

  // ── Audit log ──────────────────────────────────────────────────────────────────

  /** Every exchange with MoR, secrets removed (EIMS_REFERENCE.md §5.7). */
  async audit(conn: Queryable, a: Row): Promise<void> {
    await conn.query(
      `INSERT INTO eims_audit_log (action, endpoint, invoice_id, payment_id, outbox_id, http_status, mor_status, mor_code, success, message, request,
                                   response, duration_ms, user_id, company_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [a.action, a.endpoint ?? null, a.invoice_id ?? null, a.payment_id ?? null, a.outbox_id ?? null, a.http_status ?? null, a.mor_status ?? null,
        a.mor_code ?? null, !!a.success, a.message ? String(a.message).slice(0, 1000) : null, a.request ? JSON.stringify(redact(a.request)) : null,
        a.response ? JSON.stringify(redact(a.response)) : null, a.duration_ms ?? null, a.user_id ?? null, a.company_id ?? null],
    ).catch((e: unknown) => this.logger.error(`E-invoicing audit log write failed: ${(e as Error).message}`));
  }

  async auditLog(ctx: CatalogContext, q: { invoice_id?: string; limit?: number; before?: string }) {
    const { conn, company } = await this.open(ctx);
    return conn.query(
      `SELECT id, action, endpoint, invoice_id, payment_id, http_status, mor_status, mor_code, success, message, duration_ms, user_id, created_at
         FROM eims_audit_log
        WHERE company_id IS NOT DISTINCT FROM $1 AND ($2::uuid IS NULL OR invoice_id = $2) AND ($3::timestamptz IS NULL OR created_at < $3)
        ORDER BY created_at DESC LIMIT $4`,
      [company, q.invoice_id ?? null, q.before ?? null, Math.min(q.limit ?? 50, 200)],
    );
  }

  /**
   * The e-invoicing log (Accounting -> E-invoicing log): every exchange with MoR and INSA, newest
   * first, with the document, the buyer and what was sent and received (secrets removed when stored).
   */
  async log(ctx: CatalogContext, q: EimsLogQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const f = companyFilter(scope, 'a', 1);
    const params: unknown[] = [f?.param ?? null, q.action ?? null, q.result ?? null, q.from ?? null, q.to ?? null, q.search ? `%${q.search.trim()}%` : null,
      q.document_type ?? null];
    const where = `WHERE ${f ? f.sql : '$1::uuid[] IS NULL'}
        AND ($7::text IS NULL OR (${DOCUMENT_KIND_SQL}) = $7)
        AND ($2::text IS NULL OR a.action = $2)
        AND ($3::text IS NULL OR a.success = ($3 = 'ok'))
        AND ($4::date IS NULL OR a.created_at >= $4::date)
        AND ($5::date IS NULL OR a.created_at < $5::date + 1)
        AND ($6::text IS NULL OR i.name ILIKE $6 OR i.irn ILIKE $6 OR i.customer_name ILIKE $6 OR i.customer_tin ILIKE $6 OR p.name ILIKE $6 OR p.rrn ILIKE $6
             OR a.message ILIKE $6 OR a.request::text ILIKE $6)`;
    const from = `FROM eims_audit_log a LEFT JOIN invoices i ON i.id = a.invoice_id LEFT JOIN invoice_payments p ON p.id = a.payment_id`;
    const limit = Math.min(q.limit ?? 50, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total ${from} ${where}`, params);
    const data: Row[] = await conn.query(
      `SELECT a.id, a.action, a.endpoint, a.invoice_id, a.payment_id, a.http_status, a.mor_status, a.mor_code, a.success, a.message, a.duration_ms,
              a.user_id, a.created_at, i.name AS invoice_name, i.document_type AS invoice_type, i.irn, i.customer_name, p.name AS payment_name, p.rrn,
              COALESCE(a.request #>> '{BuyerDetails,LegalName}', i.customer_name) AS buyer_name,
              COALESCE(a.request #>> '{BuyerDetails,Tin}', i.customer_tin) AS buyer_tin,
              (${DOCUMENT_KIND_SQL}) AS document_type,
              COALESCE(i.name, p.name, a.request ->> 'ReceiptNumber', a.request #>> '{0,DocumentDetails,DocumentNumber}') AS document_name,
              COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email) AS user_name,
              (a.request IS NOT NULL) AS has_request, (a.response IS NOT NULL) AS has_response
         ${from} LEFT JOIN users u ON u.id = a.user_id
         ${where}
        ORDER BY a.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    const actions: Row[] = await conn.query(
      `SELECT a.action, count(*)::int AS n FROM eims_audit_log a WHERE ${f ? f.sql : '$1::uuid[] IS NULL'} GROUP BY a.action ORDER BY a.action`, [f?.param ?? null]);
    const documentTypes: Row[] = await conn.query(
      `SELECT (${DOCUMENT_KIND_SQL}) AS document_type, count(*)::int AS n ${from} WHERE ${f ? f.sql : '$1::uuid[] IS NULL'} GROUP BY 1 ORDER BY 1`, [f?.param ?? null]);
    return { data, meta: { page, limit, total }, actions, document_types: documentTypes };
  }

  /**
   * The log as a file (Accounting -> E-invoicing log -> Export): the same filters, at most 5000
   * rows, with the request sent and the answer received (secrets removed). CSV cells are protected
   * against formulas; Excel cells keep at most 32,000 characters.
   */
  async logExport(ctx: CatalogContext, q: EimsLogQueryDto, format: 'csv' | 'xlsx'): Promise<{ body: Buffer | string; name: string; type: string }> {
    const rows: Row[] = [];
    for (let page = 1; page <= 25; page++) {
      const r = await this.log(ctx, { ...q, page, limit: 200 });
      rows.push(...r.data);
      if (r.data.length < 200) break;
    }
    const { conn } = await this.open(ctx);
    const payloads: Row[] = rows.length
      ? await conn.query(`SELECT id, request, response FROM eims_audit_log WHERE id = ANY($1::uuid[])`, [rows.map((r) => r.id)])
      : [];
    const byId = new Map(payloads.map((p) => [p.id, p]));
    const json = (v: unknown) => (v ? JSON.stringify(redact(v as Row)) : '');
    const DOC: Record<string, string> = { INV: 'Invoice', CRE: 'Credit note', DEB: 'Debit note', RCT: 'Sales receipt', WHT: 'Withholding receipt', CERT: 'INSA certificate', OTHER: 'Other' };
    const head = ['Date and time', 'Request', 'Document type', 'Document', 'Invoice', 'IRN', 'RRN', 'Customer', 'Customer TIN', 'Result', 'HTTP status', 'MoR status',
      'MoR code', 'Message', 'Endpoint', 'Duration (ms)', 'By', 'Request sent', 'Response received'];
    const lines = rows.map((r) => {
      const p = byId.get(r.id) ?? {};
      return [new Date(r.created_at).toISOString().replace('T', ' ').slice(0, 19), r.action, DOC[r.document_type] ?? r.document_type ?? '',
        r.document_type === 'RCT' ? r.payment_name ?? r.document_name : r.invoice_name ?? r.document_name, r.invoice_name, r.irn, r.rrn, r.buyer_name, r.buyer_tin,
        r.success ? 'OK' : 'Failed', r.http_status, r.mor_status, r.mor_code, r.message, r.endpoint, r.duration_ms, r.user_name ?? 'System', json(p.request), json(p.response)];
    });
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'csv') {
      const csv = [head, ...lines].map((l) => l.map(csvCell).join(',')).join('\r\n');
      return { body: `\uFEFF${csv}\r\n`, name: `e-invoicing-log-${stamp}.csv`, type: 'text/csv; charset=utf-8' };
    }
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('E-invoicing log');
    ws.addRow(head).font = { bold: true };
    const cell = (v: unknown) => {
      if (v === null || v === undefined) return '';
      if (typeof v === 'number') return v;
      const t = String(v);
      return (/^[=+\-@]/.test(t) ? `'${t}` : t).slice(0, 32000);
    };
    for (const l of lines) ws.addRow(l.map(cell));
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: head.length } };
    [19, 24, 18, 18, 18, 30, 30, 28, 14, 8, 8, 12, 10, 50, 26, 10, 18, 60, 60].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    return { body: Buffer.from(await wb.xlsx.writeBuffer()), name: `e-invoicing-log-${stamp}.xlsx`, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
  }

  /** One exchange with the exact request and response (as stored: signatures, tokens and keys removed). */
  async logEntry(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const f = companyFilter(scope, 'a', 2);
    const [a] = await conn.query(
      `SELECT a.*, i.name AS invoice_name, i.irn, i.customer_name, p.name AS payment_name, p.rrn, COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email) AS user_name,
              (${DOCUMENT_KIND_SQL}) AS document_type, COALESCE(i.name, p.name, a.request ->> 'ReceiptNumber') AS document_name
         FROM eims_audit_log a LEFT JOIN invoices i ON i.id = a.invoice_id LEFT JOIN invoice_payments p ON p.id = a.payment_id
         LEFT JOIN users u ON u.id = a.user_id
        WHERE a.id = $1 AND ${f ? f.sql : '$2::uuid[] IS NULL'}`,
      [id, f?.param ?? null],
    );
    if (!a) throw new NotFoundException('That log entry was not found');
    return { ...a, request: a.request ? redact(a.request) : null, response: a.response ? redact(a.response) : null };
  }

  /** The queue: what is waiting for MoR, what failed, and the counter chain. */
  async queue(ctx: CatalogContext) {
    const { conn, company } = await this.open(ctx);
    const [counts] = await conn.query(
      `SELECT count(*) FILTER (WHERE eims_status = 'ready')::int AS ready,
              count(*) FILTER (WHERE eims_status = 'refused')::int AS refused,
              count(*) FILTER (WHERE eims_status = 'queued')::int AS queued,
              count(*) FILTER (WHERE eims_status = 'failed')::int AS failed,
              count(*) FILTER (WHERE eims_status = 'registered')::int AS registered
         FROM invoices WHERE company_id IS NOT DISTINCT FROM $1 AND state <> 'draft'`,
      [company],
    );
    const waiting = await conn.query(
      `SELECT i.id, i.name, i.document_type, i.eims_status, i.eims_error_code, i.eims_error_message, i.posted_at, i.amount_total, i.customer_name,
              o.attempts, o.next_attempt_at, o.status AS outbox_status
         FROM invoices i
         LEFT JOIN LATERAL (SELECT attempts, next_attempt_at, status FROM eims_outbox x WHERE x.invoice_id = i.id AND x.kind = 'register'
                             ORDER BY x.created_at DESC LIMIT 1) o ON true
        WHERE i.company_id IS NOT DISTINCT FROM $1 AND i.eims_status IN ('ready', 'refused', 'queued', 'pending', 'failed')
        ORDER BY i.posted_at LIMIT 200`,
      [company],
    );
    const [chain] = await conn.query(`SELECT system_number, invoice_counter, receipt_counter, last_irn, updated_at FROM eims_chain_state
       WHERE company_id IS NOT DISTINCT FROM $1 ORDER BY updated_at DESC LIMIT 1`, [company]);
    return { counts, waiting, chain: chain ?? null };
  }

  // ── Registration ───────────────────────────────────────────────────────────────
  //
  // A document is sent to MoR the moment it is posted. It enters the WORM outbox only when MoR
  // itself fails: no answer (network, timeout, HTTP 5xx / 408 / 429) or an acceptance without an
  // IRN. Everything else — what MoR refuses, a refused sign-in, settings that are not ready, a
  // payload we cannot build — is shown to the user with MoR's code and detail, nothing is queued,
  // and the posting is rolled back so the document can be fixed. An IRN or QR is only ever MoR's.

  /**
   * Checks before a document is posted while e-invoicing is on: the reasons MoR would refuse it.
   * A credit note picks up the IRN of the invoice it corrects (registered since it was drafted).
   */
  /**
   * The recorded rate of a foreign currency to ETB on or before the document date (the company's
   * own rate first, then the shared one), for the exchange-rate check; null for ETB or no rate.
   */
  async fxReference(conn: Queryable, inv: Row): Promise<{ rate: number; date: string } | null> {
    const cur = String(inv.currency || 'ETB').toUpperCase();
    if (cur === 'ETB') return null;
    const date = dayText(inv.invoice_date ?? inv.date_order ?? inv.posted_at ?? null) || dayText(new Date());
    const [r] = await conn.query(
      `SELECT rate, rate_date::text AS rate_date, false AS inverse FROM currency_exchange_rates
        WHERE from_currency = $1 AND to_currency = 'ETB' AND rate_date <= $2::date AND rate_date > $2::date - 7
          AND (company_id IS NOT DISTINCT FROM $3 OR company_id IS NULL)
       UNION ALL
       SELECT 1 / rate, rate_date::text, true FROM currency_exchange_rates
        WHERE from_currency = 'ETB' AND to_currency = $1 AND rate_date <= $2::date AND rate_date > $2::date - 7
          AND (company_id IS NOT DISTINCT FROM $3 OR company_id IS NULL)
       ORDER BY rate_date DESC, inverse LIMIT 1`,
      [cur, date, inv.company_id ?? null],
    ).catch(() => []);
    return r ? { rate: Math.round(Number(r.rate) * 1e6) / 1e6, date: String(r.rate_date) } : null;
  }

  async beforePost(conn: Queryable, inv: Row): Promise<string[]> {
    const s = await this.active(conn, inv.company_id ?? null);
    if (!s) return [];
    if (inv.reversed_invoice_id) {
      await conn.query(`UPDATE invoices SET related_irn = (SELECT irn FROM invoices WHERE id = $1) WHERE id = $2 AND state = 'draft'`, [inv.reversed_invoice_id, inv.id]);
      const [o] = await conn.query(`SELECT irn, name FROM invoices WHERE id = $1`, [inv.reversed_invoice_id]);
      inv = { ...inv, related_irn: o?.irn ?? null, related_name: o?.name ?? null };
    }
    const lines = await conn.query(`SELECT * FROM invoice_lines WHERE invoice_id = $1 ORDER BY sequence, created_at`, [inv.id]);
    inv = { ...inv, fx_reference: await this.fxReference(conn, inv) };
    // Name the invoice and say what to do: send it to MoR first, then post the note.
    return registerProblems(inv, lines, s).map((p) => (/\(7021\)$/.test(p) && inv.related_name
      ? `${inv.related_name} is not registered with MoR yet: send it to MoR first, then post this note (7021)` : p));
  }

  /**
   * The company's e-invoicing settings and MoR connection when e-invoicing is on; null when it is
   * off. Settings that are not ready are our side's fault: a clear error, nothing posted or queued.
   */
  async ready(tenantId: string, conn: Queryable, companyId: string | null): Promise<Ready | null> {
    const s = await this.active(conn, companyId);
    if (!s) return null;
    try {
      return { s, c: this.connection(tenantId, s) };
    } catch (e) {
      throw new EimsRefusal('CONFIG', `E-invoicing is on but not ready: ${(e as Error).message}. Nothing was posted or queued; fix it in E-invoicing settings.`);
    }
  }

  /**
   * Register a posted document with MoR inside the posting transaction `m` (audit rows go through
   * `audit`, outside it, so a refusal stays in the exchange log after the rollback). Throws
   * EimsRefusal when MoR refuses or our side fails; returns 'queued' only when MoR did not answer
   * (or an earlier document is still in the WORM queue, so the counter chain waits for it).
   */
  async registerNow(audit: Queryable, m: Queryable, companyReady: Ready, invoiceId: string, cashier: string | null): Promise<RegisterOutcome | null> {
    const [inv] = await m.query(`SELECT * FROM invoices WHERE id = $1 FOR UPDATE`, [invoiceId]);
    if (!inv || inv.state !== 'posted' || inv.irn) return null;
    const sys = await this.forNumber(m, companyReady, await this.systemNumberFor(m, companyReady.s, inv));
    // The branch's own address, sub-TIN and contact go to MoR as SellerDetails.
    const s = this.withBranch(sys.s, await this.branchRow(m, inv.branch_id));
    const c = sys.c;
    if (cashier && !inv.cashier_name) {
      await m.query(`UPDATE invoices SET cashier_name = $1 WHERE id = $2`, [cashier.slice(0, 100), invoiceId]);
      inv.cashier_name = cashier.slice(0, 100);
    }
    const chain = await this.lockChain(m, s);
    const [waiting] = await m.query(
      `SELECT 1 AS w FROM eims_outbox WHERE company_id IS NOT DISTINCT FROM $1 AND status = 'pending'
       UNION ALL
       SELECT 1 FROM invoices WHERE company_id IS NOT DISTINCT FROM $1 AND state = 'posted' AND eims_status = 'queued' AND id <> $2
          AND (posted_at, created_at) < ($3::timestamptz, $4::timestamptz)
       LIMIT 1`,
      [inv.company_id ?? null, invoiceId, inv.posted_at ?? new Date(), inv.created_at ?? new Date()],
    );
    if (waiting) {
      const message = 'MoR did not answer for an earlier document, which is in the WORM queue; this one is sent right after it (the invoice counter chain keeps their order).';
      await m.query(`UPDATE invoices SET eims_status = 'queued', eims_error_code = 'WAIT', eims_error_message = $1 WHERE id = $2`, [message, invoiceId]);
      return { status: 'queued', irn: null, message };
    }
    const lines = await m.query(`SELECT * FROM invoice_lines WHERE invoice_id = $1 ORDER BY sequence, created_at`, [invoiceId]);
    if (inv.reversed_invoice_id && !inv.related_irn) {
      const [o] = await m.query(`SELECT irn FROM invoices WHERE id = $1`, [inv.reversed_invoice_id]);
      if (o?.irn) {
        await m.query(`UPDATE invoices SET related_irn = $1 WHERE id = $2`, [o.irn, invoiceId]);
        inv.related_irn = o.irn;
      }
    }
    inv.fx_reference = await this.fxReference(m, inv);
    const problems = registerProblems(inv, lines, s);
    if (problems.length) throw new EimsRefusal('LOCAL', `Not sent to MoR, which would refuse it: ${problems.join('; ')}`);
    const counter = Number(chain.invoice_counter) + 1;
    const documentDate = inv.posted_at ? new Date(inv.posted_at) : new Date();
    let payload: Row;
    try {
      payload = registerPayload({
        invoice: inv, lines, settings: s, counter, previousIrn: chain.last_irn ?? null, cashierName: inv.cashier_name ?? 'System', documentDate,
        paymentTerm: paymentTerm(dayText(inv.invoice_date), inv.due_date ? dayText(inv.due_date) : null),
      });
    } catch (e) {
      throw new EimsRefusal('LOCAL', `The MoR document could not be built: ${(e as Error).message}. Nothing was sent or queued.`);
    }
    await m.query(`UPDATE eims_chain_state SET invoice_counter = $1, updated_at = now() WHERE id = $2`, [counter, chain.id]);
    await m.query(
      `UPDATE invoices SET eims_status = 'pending', invoice_counter = $1, previous_irn = $2, eims_document_number = $3, eims_document_date = $4,
              eims_system_number = $5, eims_error_code = NULL, eims_error_message = NULL WHERE id = $6`,
      [counter, chain.last_irn ?? null, payload.DocumentDetails.DocumentNumber, documentDate, s.system_number, invoiceId],
    );
    const job: Job = { kind: 'register', endpoint: '/v1/register', invoice_id: invoiceId, payment_id: null, counter, payload,
      company_id: inv.company_id ?? null, branch_id: inv.branch_id ?? null, system_number: s.system_number ?? null };
    return this.sendNow(audit, m, c, s, job);
  }

  /** Send a payment's sales receipt (CRV) inside `m`; same rules as registerNow. */
  async receiptNow(audit: Queryable, m: Queryable, companyReady: Ready, paymentId: string): Promise<RegisterOutcome | null> {
    const [p] = await m.query(
      `SELECT p.*, i.irn, i.amount_total AS invoice_total, i.currency AS invoice_currency, i.exchange_rate AS invoice_exchange_rate,
              i.document_type AS invoice_document_type, i.eims_system_number AS invoice_system_number
         FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id WHERE p.id = $1 FOR UPDATE OF p`, [paymentId],
    );
    // A refund on a credit note never becomes a MoR sales receipt.
    if (!p || !p.irn || p.state !== 'posted' || p.rrn || p.invoice_document_type === 'CRE') return null;
    // The receipt goes out under the system that registered its invoice (its receipt counter).
    const { s, c } = await this.forNumber(m, companyReady, p.eims_system_number ?? p.invoice_system_number);
    await this.lockChain(m, s);
    const [chain] = await m.query(
      `UPDATE eims_chain_state SET receipt_counter = receipt_counter + 1, updated_at = now()
        WHERE company_id IS NOT DISTINCT FROM $1 AND system_number = $2 RETURNING receipt_counter`,
      [s.company_id ?? null, s.system_number],
    );
    const counter = Number(chain?.receipt_counter ?? 1);
    // Receipts of the same invoice MoR has (or is getting): with any, this one cannot be FULL.
    const [earlier] = await m.query(
      `SELECT count(*)::int AS n FROM invoice_payments
        WHERE invoice_id = $1 AND id <> $2 AND state = 'posted' AND (rrn IS NOT NULL OR eims_status IN ('pending', 'queued'))`,
      [p.invoice_id, paymentId],
    );
    let payload: Row;
    try {
      payload = receiptPayload({ payment: p, invoiceIrn: p.irn, invoiceTotal: p.invoice_total, currency: p.invoice_currency, exchangeRate: p.invoice_exchange_rate,
        counter, settings: s, date: new Date(), earlierReceipts: Number(earlier?.n ?? 0) });
    } catch (e) {
      throw new EimsRefusal('LOCAL', `The MoR receipt could not be built: ${(e as Error).message}. Nothing was sent or queued.`);
    }
    await m.query(`UPDATE invoice_payments SET receipt_counter = $1, eims_system_number = $2 WHERE id = $3`, [counter, s.system_number ?? null, paymentId]);
    const job: Job = { kind: 'receipt', endpoint: '/v1/receipt/sales', invoice_id: p.invoice_id, payment_id: paymentId, counter, payload,
      company_id: p.company_id ?? null, branch_id: p.branch_id ?? null, system_number: s.system_number ?? null };
    return this.sendNow(audit, m, c, s, job);
  }

  private async lockChain(m: Queryable, s: Row): Promise<Row> {
    await m.query(
      `INSERT INTO eims_chain_state (company_id, system_number) VALUES ($1, $2)
       ON CONFLICT (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), system_number) DO NOTHING`,
      [s.company_id ?? null, s.system_number],
    );
    const [chain] = await m.query(
      `SELECT * FROM eims_chain_state WHERE company_id IS NOT DISTINCT FROM $1 AND system_number = $2 FOR UPDATE`, [s.company_id ?? null, s.system_number],
    );
    return chain ?? { id: null, invoice_counter: 0, receipt_counter: 0, last_irn: null };
  }

  /** One direct send. MoR's own failure → WORM outbox; MoR's refusal or our fault → EimsRefusal. */
  private async sendNow(audit: Queryable, m: Queryable, c: MorConnection, s: Row, job: Job): Promise<RegisterOutcome> {
    const base = { action: job.kind, endpoint: job.endpoint, invoice_id: job.invoice_id, payment_id: job.payment_id, company_id: job.company_id, request: job.payload };
    let res: Awaited<ReturnType<MorClient['post']>>;
    try {
      res = await this.mor.post(c, job.endpoint, job.payload);
    } catch (e) {
      if (e instanceof MorUnreachableError) {
        await this.audit(audit, { ...base, success: false, mor_code: 'OFFLINE', message: e.message });
        return this.toOutbox(m, job, 'OFFLINE', e.message);
      }
      if (e instanceof MorRefusedError) {
        const msg = morMessage(e.body?.code != null ? String(e.body.code) : null, e.body?.status, e.message || `HTTP ${e.httpStatus}`);
        await this.audit(audit, { ...base, action: 'login', endpoint: '/auth/login', request: undefined, http_status: e.httpStatus,
          mor_status: e.body?.status ?? null, mor_code: e.body?.code ?? null, success: false, message: msg, response: e.body });
        throw new EimsRefusal(e.body?.code != null ? String(e.body.code) : 'AUTH',
          `MoR refused the sign-in, so nothing was sent or queued. ${msg}. Check the credentials and certificate in E-invoicing settings.`);
      }
      const msg = (e as Error).message;
      await this.audit(audit, { ...base, success: false, mor_code: 'LOCAL', message: msg });
      throw new EimsRefusal('LOCAL', `The document could not be sent to MoR (${msg}). Nothing was queued; nothing reached MoR.`);
    }
    const a = readAnswer(res.body);
    const refused = res.httpStatus >= 400 || !a.ok;
    const real = job.kind === 'register' ? a.irn : a.rrn;
    await this.audit(audit, { ...base, http_status: res.httpStatus, mor_status: a.status, mor_code: a.code, success: !refused && !!real,
      message: refused ? morMessage(a.code, a.status, a.message ?? `HTTP ${res.httpStatus}`) : real ? `${job.kind === 'register' ? 'IRN' : 'RRN'} ${real}`
        : `MoR accepted without returning an ${job.kind === 'register' ? 'IRN' : 'RRN'}`,
      response: res.body, duration_ms: res.durationMs });
    if (refused) throw new EimsRefusal(a.code ?? a.status ?? String(res.httpStatus), morMessage(a.code, a.status, a.message ?? `HTTP ${res.httpStatus}`));
    if (!real) {
      // MoR's fault: never invent a number. The exact document waits in the WORM queue and is asked again.
      return this.toOutbox(m, job, 'NO_IRN', `MoR accepted the document without returning an ${job.kind === 'register' ? 'IRN' : 'RRN'}`);
    }
    await this.markAccepted(m, s, job, a);
    return { status: 'registered', irn: real, message: null };
  }

  /** MoR did not answer: the exact payload goes to the WORM outbox (HMAC-signed) and is re-sent unchanged. */
  private async toOutbox(m: Queryable, job: Job, code: string, reason: string): Promise<RegisterOutcome> {
    await m.query(
      `INSERT INTO eims_outbox (kind, endpoint, invoice_id, payment_id, counter, payload, payload_hmac, company_id, branch_id, attempts,
                                next_attempt_at, last_error_code, last_error, system_number)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 1, now() + make_interval(mins => $10), $11, $12, $13)`,
      [job.kind, job.endpoint, job.invoice_id, job.payment_id ?? null, job.counter, JSON.stringify(job.payload), this.secrets.hmac(job.payload),
        job.company_id, job.branch_id, backoffMinutes(1), code, reason.slice(0, 500), job.system_number ?? null],
    );
    const message = `${reason}. It is kept unchanged in the WORM queue and sent again automatically.`.slice(0, 500);
    if (job.kind === 'register') {
      await m.query(`UPDATE invoices SET eims_status = 'queued', eims_error_code = $1, eims_error_message = $2 WHERE id = $3`, [code, message, job.invoice_id]);
    } else {
      await m.query(`UPDATE invoice_payments SET eims_status = 'pending', eims_error_code = $1, eims_error_message = $2 WHERE id = $3`, [code, message, job.payment_id]);
    }
    return { status: 'queued', irn: null, message };
  }

  /**
   * A payment against a registered invoice becomes ready to send (unless Store Credit, which never
   * gets a MoR receipt). Only POS payments (when auto_send_pos is on) are sent automatically.
   */
  async afterPayment(tenantId: string, conn: Conn, paymentId: string): Promise<void> {
    const [p] = await conn.query(
      `SELECT p.id, p.company_id, p.payment_mode, i.irn, i.eims_status, i.source_model, i.document_type, i.branch_id
         FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id WHERE p.id = $1`,
      [paymentId],
    );
    // Store credit never gets a MoR receipt; nor does a refund paid on a credit note (money out, not
    // a collection: the registered credit note is the correction).
    if (!p || p.payment_mode === 'Store Credit' || p.document_type === 'CRE') return;
    const s = await this.active(conn, p.company_id ?? null);
    if (!s) return;
    if (p.irn && p.eims_status === 'registered') {
      if (await this.autoSendFor(conn, s, p.branch_id, p.source_model)) {
        await conn.query(`UPDATE invoice_payments SET eims_status = 'pending' WHERE id = $1 AND eims_status = 'not_required' AND payment_mode <> 'Store Credit'`, [paymentId]);
        await this.process(tenantId, conn, p.company_id ?? null);
      } else {
        await conn.query(`UPDATE invoice_payments SET eims_status = 'ready' WHERE id = $1 AND eims_status = 'not_required' AND payment_mode <> 'Store Credit'`, [paymentId]);
      }
    }
  }

  /** Manually send one posted invoice or credit/debit note to MoR. */
  async sendInvoice(ctx: CatalogContext, invoiceId: string): Promise<RegisterOutcome> {
    const { conn, scope } = await this.open(ctx);
    const [inv] = await conn.query(`SELECT * FROM invoices WHERE id = $1`, [invoiceId]);
    if (!inv || !isVisible(scope, inv.company_id, inv.branch_id)) throw new NotFoundException('That invoice was not found');
    if (inv.state !== 'posted') throw new BadRequestException('Only a posted document can be sent to MoR');
    if (inv.irn || inv.eims_status === 'registered') throw new BadRequestException('This document is already registered with MoR');
    if (inv.eims_status === 'queued' || inv.eims_status === 'pending') {
      throw new BadRequestException('This document is already queued for MoR and will retry automatically');
    }
    if ((inv.document_type === 'CRE' || inv.document_type === 'DEB') && inv.reversed_invoice_id) {
      const [orig] = await conn.query(`SELECT irn, eims_status FROM invoices WHERE id = $1`, [inv.reversed_invoice_id]);
      if (!orig?.irn || orig.eims_status !== 'registered') {
        throw new BadRequestException('Send the original invoice to MoR before sending its credit or debit note');
      }
    }
    const ready = await this.ready(ctx.tenantId, conn, inv.company_id ?? null);
    if (!ready) throw new BadRequestException('E-invoicing is not switched on for this company');
    const [u] = ctx.user?.sub ? await conn.query(`SELECT full_name FROM users WHERE id = $1`, [ctx.user.sub]).catch(() => []) : [];
    const cashier = u?.full_name ? String(u.full_name) : null;
    try {
      const res = await conn.transaction((m: Queryable) => this.registerNow(conn, m, ready, invoiceId, cashier));
      return res ?? { status: 'registered', irn: inv.irn ?? null, message: null };
    } catch (e) {
      const code = e instanceof EimsRefusal ? e.morCode : 'LOCAL';
      const detail = e instanceof Error ? e.message : 'MoR refused the document';
      await conn.query(
        `UPDATE invoices SET eims_status = 'refused', eims_error_code = $1, eims_error_message = $2, updated_at = now() WHERE id = $3`,
        [code ? String(code).slice(0, 10) : null, detail.slice(0, 500), invoiceId],
      );
      throw e;
    }
  }

  /** Manually send one posted payment's MoR sales receipt (CRV). */
  async sendPayment(ctx: CatalogContext, paymentId: string): Promise<RegisterOutcome> {
    const { conn, scope } = await this.open(ctx);
    const [p] = await conn.query(
      `SELECT p.*, i.irn, i.eims_status AS invoice_eims_status, i.document_type
         FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id WHERE p.id = $1`,
      [paymentId],
    );
    if (!p || !isVisible(scope, p.company_id, p.branch_id)) throw new NotFoundException('That payment was not found');
    if (p.state !== 'posted') throw new BadRequestException('Only a posted payment can be sent to MoR');
    if (p.payment_mode === 'Store Credit') throw new BadRequestException('Store credit payments do not get a MoR sales receipt');
    if (p.document_type === 'CRE') {
      throw new BadRequestException('A refund paid on a credit note gets no MoR sales receipt: the registered credit note is the correction');
    }
    if (p.rrn || p.eims_status === 'registered') throw new BadRequestException('This payment receipt is already registered with MoR');
    if (p.eims_status === 'pending' || p.eims_status === 'queued') {
      throw new BadRequestException('This payment receipt is already queued for MoR and will retry automatically');
    }
    if (!p.irn || p.invoice_eims_status !== 'registered') {
      throw new BadRequestException('Send the invoice to MoR before sending its payment receipt');
    }
    const ready = await this.ready(ctx.tenantId, conn, p.company_id ?? null);
    if (!ready) throw new BadRequestException('E-invoicing is not switched on for this company');
    try {
      const res = await conn.transaction((m: Queryable) => this.receiptNow(conn, m, ready, paymentId));
      return res ?? { status: 'registered', irn: p.rrn ?? null, message: null };
    } catch (e) {
      const code = e instanceof EimsRefusal ? e.morCode : 'LOCAL';
      const detail = e instanceof Error ? e.message : 'MoR refused the receipt';
      await conn.query(
        `UPDATE invoice_payments SET eims_status = 'refused', eims_error_code = $1, eims_error_message = $2, updated_at = now() WHERE id = $3`,
        [code ? String(code).slice(0, 10) : null, detail.slice(0, 500), paymentId],
      );
      throw e;
    }
  }

  /**
   * Send a withholding receipt to MoR (POST /v1/receipt/withholding). The caller builds the payload
   * with withholdingReceiptPayload() and passes the ready state. Returns the parsed MoR answer.
   */
  async sendWithholdingReceipt(
    conn: Queryable,
    ready: Ready,
    payload: Row,
    meta: { certId: string; counter: number; companyId: string | null; branchId: string | null },
  ): Promise<{ ok: boolean; rrn: string | null; qr: string | null; code: string | null; status: string | null; message: string | null; httpStatus: number }> {
    const base = { action: 'withholding', endpoint: '/v1/receipt/withholding', invoice_id: null, company_id: meta.companyId, request: payload };
    const res = await this.mor.post(ready.c, '/v1/receipt/withholding', payload);
    const a = readAnswer(res.body);
    const refused = res.httpStatus >= 400 || !a.ok;
    await this.audit(conn, {
      ...base, http_status: res.httpStatus, mor_status: a.status, mor_code: a.code,
      success: !refused && !!a.rrn,
      message: refused ? morMessage(a.code, a.status, a.message ?? `HTTP ${res.httpStatus}`) : a.rrn ? `RRN ${a.rrn}` : 'MoR accepted without an RRN',
      response: res.body, duration_ms: res.durationMs,
    });
    return { ok: !refused, rrn: a.rrn ?? null, qr: a.qr ?? null, code: a.code ?? null, status: a.status ?? null, message: a.message ?? null, httpStatus: res.httpStatus };
  }

  /** Send selected invoices in posting order, stopping at the first refusal. */
  async sendBulk(ctx: CatalogContext, ids: string[]) {
    const unique = [...new Set(ids)];
    if (!unique.length) return { sent_count: 0, total: 0, sent_ids: [], stopped_at: null };
    const { conn, scope } = await this.open(ctx);
    const rows: Row[] = await conn.query(
      `SELECT id, name, company_id, branch_id FROM invoices
        WHERE id = ANY($1::uuid[]) AND state = 'posted' AND eims_status IN ('ready', 'refused', 'failed')
        ORDER BY posted_at ASC NULLS LAST, created_at ASC`,
      [unique],
    );
    const visible = rows.filter((r) => isVisible(scope, r.company_id, r.branch_id));
    const sentIds: string[] = [];
    for (const r of visible) {
      try {
        await this.sendInvoice(ctx, String(r.id));
        sentIds.push(String(r.id));
      } catch (e) {
        return {
          sent_count: sentIds.length,
          total: visible.length,
          sent_ids: sentIds,
          stopped_at: {
            id: String(r.id),
            name: String(r.name ?? r.id),
            code: e instanceof EimsRefusal ? e.morCode : null,
            message: e instanceof Error ? e.message : 'MoR refused the document',
          },
        };
      }
    }
    return { sent_count: sentIds.length, total: visible.length, sent_ids: sentIds, stopped_at: null };
  }

  /**
   * Work the company's queue: first a WORM outbox row that is due (MoR did not answer it before),
   * then documents waiting behind it in posting order, then pending receipts. Stops at the first
   * document MoR does not answer, so the counter chain stays in order.
   */
  async process(tenantId: string, conn: Conn, companyId: string | null): Promise<void> {
    const lockKey = this.key(tenantId, companyId);
    if (this.running.has(lockKey)) return;
    this.running.add(lockKey);
    try {
      const s = await this.active(conn, companyId);
      if (!s) return;
      let ready: Ready;
      try {
        ready = { s, c: this.connection(tenantId, s) };
      } catch (e) {
        const msg = `E-invoicing is not ready: ${(e as Error).message}. Fix it in E-invoicing settings; the waiting documents are sent then.`;
        this.logger.warn(`${lockKey}: ${msg}`);
        await conn.query(`UPDATE invoices SET eims_error_code = 'CONFIG', eims_error_message = $1 WHERE company_id IS NOT DISTINCT FROM $2 AND state = 'posted' AND eims_status = 'queued'`,
          [msg.slice(0, 500), companyId]);
        return;
      }
      for (let guard = 0; guard < 200; guard++) {
        const [due] = await conn.query(
          `SELECT * FROM eims_outbox WHERE company_id IS NOT DISTINCT FROM $1 AND status = 'pending' ORDER BY created_at LIMIT 1`, [companyId],
        );
        if (due) {
          if (new Date(due.next_attempt_at).getTime() > Date.now()) return;
          const forRow = await this.forNumber(conn, ready, due.system_number ?? (await this.outboxSystem(conn, due)));
          if (!(await this.deliver(conn, forRow.c, forRow.s, due))) return;
          continue;
        }
        const [next] = await conn.query(
          `SELECT id FROM invoices WHERE company_id IS NOT DISTINCT FROM $1 AND state = 'posted' AND eims_status = 'queued' ORDER BY posted_at, created_at LIMIT 1`,
          [companyId],
        );
        if (next) {
          if ((await this.attempt(conn, ready, 'register', next.id)) === 'queued') return;
          continue;
        }
        const [receipt] = await conn.query(
          `SELECT p.id FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id
            WHERE p.company_id IS NOT DISTINCT FROM $1 AND p.state = 'posted' AND p.eims_status = 'pending'
              AND p.payment_mode <> 'Store Credit' AND i.irn IS NOT NULL AND i.document_type <> 'CRE'
              AND NOT EXISTS (SELECT 1 FROM eims_outbox x WHERE x.payment_id = p.id AND x.status IN ('pending', 'sent'))
            ORDER BY p.created_at LIMIT 1`,
          [companyId],
        );
        if (receipt) {
          if ((await this.attempt(conn, ready, 'receipt', receipt.id)) === 'queued') return;
          continue;
        }
        return;
      }
    } finally {
      this.running.delete(lockKey);
    }
  }

  /** Send one waiting document in its own transaction; a refusal is stored on it (code and detail), never queued. */
  private async attempt(conn: Conn, ready: Ready, kind: 'register' | 'receipt', id: string): Promise<'done' | 'queued'> {
    try {
      const r = await conn.transaction((m: Queryable) => (kind === 'register' ? this.registerNow(conn, m, ready, id, null) : this.receiptNow(conn, m, ready, id)));
      return r?.status === 'queued' ? 'queued' : 'done';
    } catch (e) {
      const code = e instanceof EimsRefusal ? e.morCode : 'LOCAL';
      const detail = e instanceof EimsRefusal ? e.message : `The document could not be sent to MoR: ${(e as Error).message}`;
      const msg = kind === 'register' ? `${detail} Reset the invoice to draft, fix it and post it again.` : detail;
      await conn.query(`UPDATE ${kind === 'register' ? 'invoices' : 'invoice_payments'} SET eims_status = 'failed', eims_error_code = $1, eims_error_message = $2 WHERE id = $3`,
        [code ? String(code).slice(0, 10) : null, msg.slice(0, 500), id]);
      return 'done';
    }
  }

  /**
   * Re-send one WORM outbox row exactly as it was queued. True when MoR answered (accepted or
   * refused), false when it still did not (backoff, or given up after MAX_ATTEMPTS).
   */
  async deliver(conn: Conn, c: MorConnection, s: Row, row: Row): Promise<boolean> {
    const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
    if (!this.secrets.verify(payload, row.payload_hmac)) {
      await conn.query(`UPDATE eims_outbox SET status = 'dead', last_error_code = 'HMAC', last_error = $1, updated_at = now() WHERE id = $2`,
        ['The queued document was altered; it was not sent', row.id]);
      await this.markFailed(conn, row, 'HMAC', 'The queued document was altered after it was queued; it was not sent. Contact support.', s);
      await this.audit(conn, { action: row.kind, endpoint: row.endpoint, invoice_id: row.invoice_id, payment_id: row.payment_id, outbox_id: row.id,
        success: false, mor_code: 'HMAC', message: 'Integrity check failed', company_id: row.company_id });
      return true;
    }
    const attempts = Number(row.attempts) + 1;
    const base = { action: row.kind, endpoint: row.endpoint, invoice_id: row.invoice_id, payment_id: row.payment_id, outbox_id: row.id, company_id: row.company_id, request: payload };
    try {
      const res = await this.mor.post(c, row.endpoint, payload);
      const a = readAnswer(res.body);
      const refused = res.httpStatus >= 400 || !a.ok;
      const real = row.kind === 'register' ? a.irn : a.rrn;
      const message = refused ? morMessage(a.code, a.status, a.message ?? `HTTP ${res.httpStatus}`) : real ? `${row.kind === 'register' ? 'IRN' : 'RRN'} ${real}`
        : `MoR accepted without returning an ${row.kind === 'register' ? 'IRN' : 'RRN'}`;
      await this.audit(conn, { ...base, http_status: res.httpStatus, mor_status: a.status, mor_code: a.code, success: !refused && !!real,
        message, response: res.body, duration_ms: res.durationMs });
      if (refused) {
        await conn.query(
          `UPDATE eims_outbox SET status = 'failed', attempts = $1, last_error_code = $2, last_error = $3, response = $4, updated_at = now() WHERE id = $5`,
          [attempts, a.code, message.slice(0, 500), JSON.stringify(redact(res.body)), row.id],
        );
        await this.markFailed(conn, row, a.code ?? a.status, row.kind === 'register' ? `${message} Reset the invoice to draft, fix it and post it again.` : message, s);
        return true;
      }
      if (!real) {
        await this.retryLater(conn, row, attempts, 'NO_IRN', message);
        return false;
      }
      await conn.query(`UPDATE eims_outbox SET status = 'sent', attempts = $1, sent_at = now(), response = $2, updated_at = now() WHERE id = $3`,
        [attempts, JSON.stringify(redact(res.body)), row.id]);
      await this.markAccepted(conn, s, row, a);
      return true;
    } catch (e) {
      if (e instanceof MorRefusedError) {
        // Sign-in refused: the document already waits in the WORM queue (MoR failed it before); it stays, and the message says what to fix.
        const msg = morMessage(e.body?.code != null ? String(e.body.code) : null, e.body?.status, e.message);
        await this.audit(conn, { ...base, action: 'login', endpoint: '/auth/login', request: undefined, http_status: e.httpStatus, mor_code: e.body?.code ?? null,
          success: false, message: msg });
        await this.retryLater(conn, row, attempts, 'AUTH', `MoR refused the sign-in: ${msg}. Check E-invoicing settings`);
        return false;
      }
      const msg = e instanceof MorUnreachableError ? e.message : `Sending failed: ${(e as Error).message}`;
      await this.audit(conn, { ...base, success: false, message: msg });
      await this.retryLater(conn, row, attempts, e instanceof MorUnreachableError ? 'OFFLINE' : 'ERROR', msg);
      return false;
    }
  }

  private async retryLater(conn: Queryable, row: Row, attempts: number, code: string, msg: string) {
    if (attempts >= MAX_ATTEMPTS) {
      await conn.query(`UPDATE eims_outbox SET status = 'dead', attempts = $1, last_error_code = $2, last_error = $3, updated_at = now() WHERE id = $4`,
        [attempts, code, msg.slice(0, 500), row.id]);
      // The counter stays used: MoR may have received it. Retry re-sends the same document.
      if (row.kind === 'register') {
        await conn.query(`UPDATE invoices SET eims_status = 'failed', eims_error_code = $1, eims_error_message = $2 WHERE id = $3`,
          [code, `MoR did not answer after ${MAX_ATTEMPTS} tries (${msg}). Check the connection, then retry.`.slice(0, 500), row.invoice_id]);
      } else if (row.payment_id) {
        await conn.query(`UPDATE invoice_payments SET eims_status = 'failed', eims_error_code = $1, eims_error_message = $2 WHERE id = $3`,
          [code, msg.slice(0, 500), row.payment_id]);
      }
      return;
    }
    await conn.query(
      `UPDATE eims_outbox SET attempts = $1, next_attempt_at = now() + make_interval(mins => $2), last_error_code = $3, last_error = $4, updated_at = now()
        WHERE id = $5`,
      [attempts, backoffMinutes(attempts), code, msg.slice(0, 500), row.id],
    );
    if (row.kind === 'register') {
      await conn.query(`UPDATE invoices SET eims_status = 'queued', eims_error_code = $1, eims_error_message = $2 WHERE id = $3 AND eims_status IN ('pending', 'queued')`,
        [code, `In the WORM queue: ${msg}. Sent again automatically.`.slice(0, 500), row.invoice_id]);
    }
  }

  /** MoR refused a queued document: store its code and detail; a refused registration gives its counter back. */
  private async markFailed(conn: Queryable, row: Row, code: string | null, msg: string, s: Row) {
    if (row.kind === 'register') {
      await conn.query(`UPDATE invoices SET eims_status = 'failed', eims_error_code = $1, eims_error_message = $2 WHERE id = $3`,
        [code ? String(code).slice(0, 10) : null, msg.slice(0, 500), row.invoice_id]);
      await conn.query(
        `UPDATE eims_chain_state SET invoice_counter = invoice_counter - 1, updated_at = now()
          WHERE company_id IS NOT DISTINCT FROM $1 AND invoice_counter = $2 AND system_number = $3`,
        [row.company_id ?? null, row.counter, s.system_number],
      );
    } else if (row.payment_id) {
      await conn.query(`UPDATE invoice_payments SET eims_status = 'failed', eims_error_code = $1, eims_error_message = $2 WHERE id = $3`,
        [code ? String(code).slice(0, 10) : null, msg.slice(0, 500), row.payment_id]);
    }
  }

  /** Store what MoR returned. Only called with MoR's own IRN / RRN; the QR carries MoR's signed QR or that IRN. */
  private async markAccepted(conn: Queryable, s: Row, row: Row, a: ReturnType<typeof readAnswer>) {
    if (row.kind === 'register') {
      if (!a.irn) throw new Error('markAccepted without an IRN from MoR');
      await conn.query(
        `UPDATE invoices SET irn = $1, eims_status = 'registered', eims_ack_date = COALESCE($2::timestamptz, now()), eims_signed_qr = $3,
                eims_error_code = NULL, eims_error_message = NULL WHERE id = $4`,
        [a.irn, a.ackDate && !Number.isNaN(Date.parse(a.ackDate)) ? a.ackDate : null, a.qr ?? a.irn, row.invoice_id],
      );
      await conn.query(
        `UPDATE eims_chain_state SET last_irn = $1, updated_at = now() WHERE company_id IS NOT DISTINCT FROM $2 AND system_number = $3`,
        [a.irn, s.company_id ?? null, s.system_number],
      );
      // Payments made while it waited become ready to send (or pending for POS auto-send), except Store Credit.
      const [invRow] = await conn.query(`SELECT source_model, document_type, branch_id FROM invoices WHERE id = $1`, [row.invoice_id]);
      const nextPayStatus = (await this.autoSendFor(conn, s, invRow?.branch_id, invRow?.source_model)) ? 'pending' : 'ready';
      // Refunds paid on a credit note get no sales receipt.
      if (invRow?.document_type !== 'CRE') {
        await conn.query(
          `UPDATE invoice_payments SET eims_status = $2 WHERE invoice_id = $1 AND state = 'posted' AND eims_status = 'not_required' AND payment_mode <> 'Store Credit'`,
          [row.invoice_id, nextPayStatus],
        );
      }
    } else if (row.payment_id) {
      if (!a.rrn) throw new Error('markAccepted without an RRN from MoR');
      await conn.query(
        `UPDATE invoice_payments SET rrn = $1, eims_status = 'registered', eims_registered_at = now(), eims_error_code = NULL, eims_error_message = NULL WHERE id = $2`,
        [a.rrn, row.payment_id],
      );
      await conn.query(`UPDATE eims_chain_state SET last_rrn = $1 WHERE company_id IS NOT DISTINCT FROM $2 AND system_number = $3`,
        [a.rrn, s.company_id ?? null, s.system_number]);
    }
  }

  /**
   * Send again a document MoR did not answer (re-sent exactly as queued) or one that was refused
   * while it waited (checked again, new counter). Throws with MoR's code and detail if refused again.
   */
  async retry(ctx: CatalogContext, invoiceId: string) {
    const { conn, scope } = await this.open(ctx);
    const [inv] = await conn.query(`SELECT id, company_id, branch_id, eims_status, state FROM invoices WHERE id = $1`, [invoiceId]);
    if (!inv || !isVisible(scope, inv.company_id, inv.branch_id)) throw new NotFoundException('That invoice was not found');
    if (inv.state !== 'posted' || !['failed', 'queued'].includes(inv.eims_status)) throw new BadRequestException('Only a posted document waiting for or refused by MoR can be retried');
    const [dead] = await conn.query(`SELECT id FROM eims_outbox WHERE invoice_id = $1 AND kind = 'register' AND status = 'dead' ORDER BY created_at DESC LIMIT 1`, [invoiceId]);
    if (dead) {
      await conn.query(`UPDATE eims_outbox SET status = 'pending', next_attempt_at = now(), updated_at = now() WHERE id = $1`, [dead.id]);
      await conn.query(`UPDATE invoices SET eims_status = 'queued' WHERE id = $1`, [invoiceId]);
    } else {
      await conn.query(`UPDATE eims_outbox SET next_attempt_at = now(), updated_at = now() WHERE invoice_id = $1 AND status = 'pending'`, [invoiceId]);
      await conn.query(`UPDATE invoices SET eims_status = 'queued', eims_error_code = NULL, eims_error_message = NULL WHERE id = $1 AND eims_status = 'failed'`, [invoiceId]);
    }
    await this.process(ctx.tenantId, conn, inv.company_id ?? null);
    const [after] = await conn.query(`SELECT eims_status, irn, eims_error_code, eims_error_message FROM invoices WHERE id = $1`, [invoiceId]);
    if (after?.eims_status === 'failed') throw new EimsRefusal(after.eims_error_code ?? null, after.eims_error_message ?? 'MoR refused the document');
    return after;
  }

  /** The connection of the system that registered a document (cancel and verify go through it). */
  private async forInvoice(tenantId: string, conn: Queryable, inv: Row): Promise<Ready> {
    const s = await this.active(conn, inv.company_id ?? null);
    if (!s) throw new BadRequestException('E-invoicing is not switched on for this company');
    let number = inv.eims_system_number;
    if (number === undefined && inv.id) [{ eims_system_number: number } = { eims_system_number: null }] = await conn.query(`SELECT eims_system_number FROM invoices WHERE id = $1`, [inv.id]);
    return this.forNumber(conn, { s, c: this.connection(tenantId, s) }, number ?? null);
  }

  /** An outbox row queued before source systems: the system its document was numbered under. */
  private async outboxSystem(conn: Queryable, row: Row): Promise<string | null> {
    const [r] = row.kind === 'register'
      ? await conn.query(`SELECT eims_system_number AS n FROM invoices WHERE id = $1`, [row.invoice_id])
      : await conn.query(`SELECT eims_system_number AS n FROM invoice_payments WHERE id = $1`, [row.payment_id]);
    return r?.n ?? null;
  }

  /** Cancel a registered document at MoR (reason 1-4; 4 needs a remark). Throws when MoR refuses or is unreachable. */
  async cancelAtMor(tenantId: string, conn: Conn, inv: Row, reasonCode: number, remark: string | null, userId: string | null): Promise<void> {
    const { c } = await this.forInvoice(tenantId, conn, inv);
    const payload = cancelPayload(inv.irn, reasonCode, remark);
    const base = { action: 'cancel', endpoint: '/v1/cancel', invoice_id: inv.id, company_id: inv.company_id ?? null, request: payload, user_id: userId };
    try {
      const res = await this.mor.post(c, '/v1/cancel', payload);
      const a = readAnswer(res.body);
      const refused = res.httpStatus >= 400 || !a.ok;
      await this.audit(conn, { ...base, http_status: res.httpStatus, mor_status: a.status, mor_code: a.code, success: !refused,
        message: refused ? morMessage(a.code, a.status, a.message) : 'Cancelled at MoR', response: res.body, duration_ms: res.durationMs });
      if (refused) throw new BadRequestException(morMessage(a.code, a.status, a.message));
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
      const msg = e instanceof MorRefusedError ? morMessage(String(e.body?.code ?? ''), e.body?.status, e.message) : (e as Error).message;
      await this.audit(conn, { ...base, success: false, message: msg });
      throw new BadRequestException(`${msg}. The invoice was not cancelled; try again when MoR answers.`);
    }
  }

  /**
   * Cancels several registered documents of one company at MoR in one call (/v1/bulkCancel; MoR
   * enforces its own limits, 7002/7009). Returns the outcome per IRN; throws when MoR refuses the
   * whole request or does not answer (then nothing is cancelled here).
   */
  async cancelBulkAtMor(tenantId: string, conn: Conn, companyId: string | null, irns: string[], reasonCode: number, remark: string | null, userId: string | null,
    systemNumber: string | null = null) {
    const s0 = await this.active(conn, companyId);
    if (!s0) throw new BadRequestException('E-invoicing is not switched on for this company');
    const { c } = await this.forNumber(conn, { s: s0, c: this.connection(tenantId, s0) }, systemNumber);
    const payload = bulkCancelPayload(irns, reasonCode, remark);
    const base = { action: 'bulk_cancel', endpoint: '/v1/bulkCancel', invoice_id: null, company_id: companyId, request: payload, user_id: userId };
    try {
      const res = await this.mor.post(c, '/v1/bulkCancel', payload);
      const a = readAnswer(res.body);
      const refused = res.httpStatus >= 400 || (!a.ok && !Array.isArray(res.body?.body));
      const out = readBulkCancel(res.body, irns);
      const done = [...out.values()].filter((v) => v.ok).length;
      await this.audit(conn, { ...base, http_status: res.httpStatus, mor_status: a.status, mor_code: a.code, success: !refused && done > 0,
        message: refused ? morMessage(a.code, a.status, a.message) : `Cancelled ${done} of ${irns.length} at MoR`, response: res.body, duration_ms: res.durationMs });
      if (refused) throw new BadRequestException(morMessage(a.code, a.status, a.message));
      return out;
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
      const msg = e instanceof MorRefusedError ? morMessage(String(e.body?.code ?? ''), e.body?.status, e.message) : (e as Error).message;
      await this.audit(conn, { ...base, success: false, message: msg });
      throw new BadRequestException(`${msg}. Nothing was cancelled; try again when MoR answers.`);
    }
  }

  /**
   * A supplier's invoice issued to this company, as MoR holds it (/v1/verify), for a withholding
   * receipt. Goes through the company's own MoR connection; every call is in the exchange log.
   */
  async lookupVendorInvoice(conn: Queryable, ready: Ready, irn: string, meta: { companyId: string | null; userId: string | null }): Promise<VendorInvoice> {
    const payload = verifyPayload(irn);
    const base = { action: 'verify_vendor', endpoint: '/v1/verify', invoice_id: null, company_id: meta.companyId, request: payload, user_id: meta.userId };
    try {
      const res = await this.mor.post(ready.c, '/v1/verify', payload);
      const v = readVendorInvoice(res.body);
      await this.audit(conn, { ...base, http_status: res.httpStatus, mor_status: res.body?.statusCode != null ? String(res.body.statusCode) : null, mor_code: null,
        success: v.registered, message: v.registered ? `Supplier invoice ${v.document_number ?? ''} from ${v.seller.legal_name ?? v.seller.tin ?? '?'}` : v.message,
        response: res.body, duration_ms: res.durationMs });
      return v;
    } catch (e) {
      const msg = e instanceof MorRefusedError ? morMessage(String(e.body?.code ?? ''), e.body?.status, e.message) : (e as Error).message;
      await this.audit(conn, { ...base, success: false, message: msg });
      throw new BadRequestException(`${msg}. MoR could not be asked; try again later.`);
    }
  }

  /** Asks MoR what it holds for a document's IRN (/v1/verify) and compares it with ours. */
  async verifyAtMor(tenantId: string, conn: Conn, inv: Row, userId: string | null): Promise<VerifyResult> {
    const { c } = await this.forInvoice(tenantId, conn, inv);
    const payload = verifyPayload(inv.irn);
    const base = { action: 'verify', endpoint: '/v1/verify', invoice_id: inv.id, company_id: inv.company_id ?? null, request: payload, user_id: userId };
    try {
      const res = await this.mor.post(c, '/v1/verify', payload);
      const v = readVerify(res.body, inv);
      await this.audit(conn, { ...base, http_status: res.httpStatus, mor_status: res.body?.statusCode != null ? String(res.body.statusCode) : null, mor_code: null,
        success: v.registered, message: v.registered ? (v.differences.length ? `Registered; differs on ${v.differences.map((d) => d.field).join(', ')}` : 'Registered; matches') : v.message,
        response: res.body, duration_ms: res.durationMs });
      return v;
    } catch (e) {
      const msg = e instanceof MorRefusedError ? morMessage(String(e.body?.code ?? ''), e.body?.status, e.message) : (e as Error).message;
      await this.audit(conn, { ...base, success: false, message: msg });
      throw new BadRequestException(`${msg}. MoR could not be asked; try again later.`);
    }
  }

  /** Every minute (cron): send what is due for every company of the tenant. */
  async processTenant(tenantId: string): Promise<void> {
    const conn: Conn = await this.databaseService.getTenantConnectionById(tenantId);
    const companies: Row[] = await conn.query(
      `SELECT DISTINCT company_id FROM (
         SELECT company_id FROM eims_outbox WHERE status = 'pending' AND next_attempt_at <= now()
         UNION SELECT company_id FROM invoices WHERE state = 'posted' AND eims_status = 'queued'
         UNION SELECT company_id FROM invoice_payments WHERE state = 'posted' AND eims_status = 'pending' AND payment_mode <> 'Store Credit') x`,
    ).catch(() => []);
    for (const { company_id } of companies) {
      await this.process(tenantId, conn, company_id ?? null).catch((e: unknown) => this.logger.error(`E-invoicing queue failed for ${tenantId}: ${(e as Error).message}`));
    }
  }

  private rethrow(e: unknown): never {
    const err = e as { code?: string; message?: string };
    if (err?.code === '23514' && err.message && !err.message.startsWith('new row')) throw new BadRequestException(err.message);
    if (err?.code === '23514') throw new BadRequestException('A value is not in the format MoR expects (seller TIN: 10 digits)');
    throw e;
  }
}

/** Remove anything that looks like a secret or token before it is stored in the audit log. */
export function redact(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(redact);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, val]) =>
      [k, /secret|token|password|apikey|api_key|signature|certificate|privatekey|private_key/i.test(k) ? '***' : redact(val)]));
  }
  return v;
}
