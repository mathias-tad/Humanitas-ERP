import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { NotificationEmailService } from '../../notifications/notification-email.service';
import { NotificationsService } from '../../notifications/notifications.service';
import type { CatalogContext } from '../../../common/records/record-context';
import { defaultRecordCompany, resolveCompanyScope, type Queryable } from '../../../common/records/record-scope';
import { EimsSecrets } from './eims.secrets';
import { EimsService } from './eims.service';
import { activateCertificate, installedFields } from './certificate-store';
import { checkChain, daysLeft, expiryAlertDue } from './certificates';
import { csrProblems, generateKeyAndCsr, readCsr, subjectProblem } from './csr';
import {
  INSA_REQUEST_TYPE_LABELS, csrFileName, formFileName, insaDetailsProblem, insaEmail, requestFormPdf,
  type InsaRequestDetails, type InsaRequestType,
} from './insa-request';
import type { GenerateCertificateRequestDto, InstallCertificateDto, SendInsaRequestDto } from './eims.dto';
import { dayText } from '../../../common/dates/day-text';

type Row = Record<string, any>;
type Conn = Queryable & { transaction: <T>(fn: (m: Queryable) => Promise<T>) => Promise<T> };
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);

/** What the browser may see of a certificate: never the key. */
function certView(c: Row): Row {
  const days = daysLeft(c.expires_at);
  const { private_key_enc, key_passphrase_enc, ...rest } = c;
  return { ...rest, has_key: !!private_key_enc, has_passphrase: !!key_passphrase_enc, days_left: days, expired: days !== null && days < 0 };
}

/**
 * INSA certificates for e-invoicing (MoR certificate guideline, INSA ICA rules of December 2026):
 *
 *   1. Generate: an RSA 2048 key (stored encrypted, never shown again) and the request (CSR) with
 *      CN = TIN, serialNumber = system number, O, OU, C = ET and the contact email.
 *   2. Check: the request matches the key, the TIN and system number are right, the key is 2048 bits,
 *      no private key is in any file that leaves.
 *   3. Send to INSA: the CSR file and the request form as a PDF, attached separately, the request
 *      type in the subject; only from the email in the request (else the person gets the files).
 *   4. Install what INSA sends: every certificate in the file is read; the company's must be issued
 *      by INSA, belong to the key, carry the TIN and system number and be valid. It becomes the one in
 *      use; the one before is kept as a backup that can be used again while it is valid.
 *   5. Expiry: warnings 30, 14, 7 and 1 day before, then daily; sending to MoR stops once expired.
 */
@Injectable()
export class EimsCertificatesService {
  private readonly logger = new Logger('EimsCertificates');

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly secrets: EimsSecrets,
    private readonly eims: EimsService,
    private readonly email: NotificationEmailService,
    private readonly notifications: NotificationsService,
  ) {}

  private async open(ctx: CatalogContext): Promise<{ conn: Conn; company: string | null }> {
    const conn: Conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, company: defaultRecordCompany(scope) };
  }

  private async settings(conn: Queryable, company: string | null): Promise<Row> {
    const s = await this.eims.settingsRow(conn, company);
    if (!s) throw new BadRequestException('Save the e-invoicing settings (seller identity) first');
    return s;
  }

  private async find(conn: Queryable, s: Row, id: string): Promise<Row> {
    const [c] = await conn.query(`SELECT * FROM eims_certificates WHERE id = $1 AND company_id IS NOT DISTINCT FROM $2`, [id, s.company_id ?? null]);
    if (!c) throw new NotFoundException('That certificate was not found');
    return c;
  }

  private details(s: Row, c: Row | null, requestType: InsaRequestType): InsaRequestDetails {
    return {
      requestType,
      tin: c?.subject_tin ?? s.seller_tin,
      systemNumber: c?.subject_system ?? s.system_number,
      systemType: s.system_type ?? 'ERP',
      organization: c?.subject_org ?? s.seller_legal_name,
      department: c?.subject_unit ?? s.csr_department ?? s.seller_legal_name,
      contactName: s.csr_contact_name ?? '',
      contactEmail: c?.contact_email ?? s.csr_contact_email ?? '',
      contactPhone: s.csr_contact_phone ?? s.seller_phone ?? null,
      contactAddress: s.csr_contact_address ?? [s.seller_subcity, s.seller_city].filter(Boolean).join(', ') ?? null,
      softwareSupplier: s.software_supplier ?? null,
      currentSerial: c?.certificate_serial ?? null,
      date: new Date(),
    };
  }

  /** The certificates, the request details and where mail goes out from. */
  async overview(ctx: CatalogContext) {
    const { conn, company } = await this.open(ctx);
    const s = await this.eims.settingsRow(conn, company);
    const certs: Row[] = s ? await conn.query(
      `SELECT * FROM eims_certificates WHERE company_id IS NOT DISTINCT FROM $1
        ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'pending' THEN 1 WHEN 'backup' THEN 2 ELSE 3 END, created_at DESC`,
      [s.company_id ?? null],
    ) : [];
    const requests: Row[] = s ? await conn.query(
      `SELECT r.*, c.subject_tin, c.subject_system FROM eims_insa_requests r JOIN eims_certificates c ON c.id = r.certificate_id
        WHERE r.company_id IS NOT DISTINCT FROM $1 ORDER BY r.created_at DESC LIMIT 50`,
      [s.company_id ?? null],
    ) : [];
    const sender = await this.email.senderAddress(ctx.user?.tenantSlug ?? '');
    const contact = s?.csr_contact_email ?? null;
    return {
      request_details: {
        tin: s?.seller_tin ?? null, system_number: s?.system_number ?? null, system_type: s?.system_type ?? null, organization: s?.seller_legal_name ?? null,
        department: s?.csr_department ?? null, contact_name: s?.csr_contact_name ?? null, contact_email: contact, contact_phone: s?.csr_contact_phone ?? null,
        contact_address: s?.csr_contact_address ?? null, software_supplier: s?.software_supplier ?? null, insa_email: s?.insa_email ?? 'ica@insa.gov.et',
      },
      sender: { ...sender, matches_contact: !!contact && sender.address.toLowerCase() === contact.toLowerCase() },
      certificates: certs.map((c) => (c.status === 'pending' && c.csr_pem ? { ...certView(c), checks: this.checks(c) } : certView(c))),
      requests,
    };
  }

  /** A new key and request (pending until INSA's certificate is installed). */
  async generate(ctx: CatalogContext, dto: GenerateCertificateRequestDto) {
    const { conn, company } = await this.open(ctx);
    const s = await this.settings(conn, company);
    const subject = {
      tin: String(s.seller_tin ?? ''), systemNumber: String(s.system_number ?? ''),
      organization: (blank(dto.organization) as string) ?? s.seller_legal_name ?? '', department: (blank(dto.department) as string) ?? s.seller_legal_name ?? '',
      email: String(dto.contact_email ?? '').trim(),
    };
    const problem = subjectProblem(subject) ?? insaDetailsProblem({ ...this.details(s, null, dto.request_type ?? 'new'), contactName: dto.contact_name ?? '',
      contactEmail: subject.email, contactPhone: dto.contact_phone ?? null });
    if (problem) throw new BadRequestException(problem);
    const { keyPem, csrPem } = generateKeyAndCsr(subject);
    const checks = csrProblems(csrPem, keyPem, subject);
    if (checks.length) throw new BadRequestException(`The request could not be made correctly: ${checks.join('; ')}`);
    const user = ctx.user?.sub ?? null;
    let id = '';
    await conn.transaction(async (m) => {
      await m.query(
        `UPDATE eims_settings SET csr_contact_name = $2, csr_contact_email = $3, csr_contact_phone = $4, csr_contact_address = $5, csr_department = $6,
                software_supplier = COALESCE($7, software_supplier), insa_email = COALESCE($8, insa_email), updated_by = $9, updated_at = now() WHERE id = $1`,
        [s.id, blank(dto.contact_name), subject.email, blank(dto.contact_phone), blank(dto.contact_address), subject.department,
          blank(dto.software_supplier), blank(dto.insa_email), user],
      );
      // A request nobody installed a certificate for is replaced, never used.
      await m.query(`UPDATE eims_certificates SET status = 'retired', retired_at = now(), note = 'Replaced by a newer request', updated_at = now()
                      WHERE company_id IS NOT DISTINCT FROM $1 AND status = 'pending'`, [s.company_id ?? null]);
      const [row] = await m.query(
        `INSERT INTO eims_certificates (status, origin, private_key_enc, key_bits, csr_pem, subject_tin, subject_system, subject_org, subject_unit,
                contact_email, request_type, company_id, created_by)
         VALUES ('pending', 'generated', $1, 2048, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [this.secrets.encrypt(keyPem), csrPem, subject.tin, subject.systemNumber, subject.organization, subject.department, subject.email,
          dto.request_type ?? 'new', s.company_id ?? null, user],
      );
      id = row.id;
    });
    await this.eims.audit(conn, { action: 'csr_generated', success: true, user_id: user, company_id: s.company_id ?? null,
      message: `Key and request generated: CN=${subject.tin}, serialNumber=${subject.systemNumber}, O=${subject.organization}, OU=${subject.department}, email ${subject.email}` });
    return this.one(conn, s, id);
  }

  private async one(conn: Queryable, s: Row, id: string): Promise<Row> {
    const c = await this.find(conn, s, id);
    return { ...certView(c), checks: c.csr_pem ? this.checks(c) : [] };
  }

  private checks(c: Row): string[] {
    const key = this.secrets.decrypt(c.private_key_enc);
    return csrProblems(c.csr_pem, key, { tin: c.subject_tin, systemNumber: c.subject_system, email: c.contact_email });
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, company } = await this.open(ctx);
    return this.one(conn, await this.settings(conn, company), id);
  }

  /** The request file (public: holds no secret). */
  async csrFile(ctx: CatalogContext, id: string): Promise<{ name: string; content: string }> {
    const { conn, company } = await this.open(ctx);
    const s = await this.settings(conn, company);
    const c = await this.find(conn, s, id);
    if (!c.csr_pem) throw new BadRequestException('This certificate has no request file (it was entered by hand)');
    return { name: csrFileName(c.subject_tin, c.subject_system), content: c.csr_pem };
  }

  async requestForm(ctx: CatalogContext, id: string, type?: InsaRequestType): Promise<{ name: string; pdf: Buffer }> {
    const { conn, company } = await this.open(ctx);
    const s = await this.settings(conn, company);
    const c = await this.find(conn, s, id);
    const d = this.details(s, c, type ?? c.request_type);
    return { name: formFileName(d.tin, d.systemNumber), pdf: await requestFormPdf(d) };
  }

  /**
   * Emails INSA: the request file and the form as separate attachments, the request type in the
   * subject, from the request's email. When the mail server sends from another address, nothing is
   * sent: the person gets the files and the text to send themselves (INSA rejects other senders).
   */
  async sendToInsa(ctx: CatalogContext, id: string, dto: SendInsaRequestDto) {
    const { conn, company } = await this.open(ctx);
    const s = await this.settings(conn, company);
    const c = await this.find(conn, s, id);
    const type: InsaRequestType = dto.request_type ?? c.request_type;
    if (type === 'revocation') {
      if (!c.certificate_serial) throw new BadRequestException('Only an installed certificate can be revoked');
    } else {
      if (c.status !== 'pending' || !c.csr_pem) throw new BadRequestException('Only a request waiting for its certificate is sent to INSA; generate a new request');
      const problems = this.checks(c);
      if (problems.length) throw new BadRequestException(`The request cannot go to INSA: ${problems.join('; ')}`);
    }
    const d = this.details(s, c, type);
    const detailProblem = insaDetailsProblem(d);
    if (detailProblem) throw new BadRequestException(detailProblem);
    const { subject, text } = insaEmail(d);
    const pdf = await requestFormPdf(d);
    const to = s.insa_email || 'ica@insa.gov.et';
    const attachments = [
      { filename: formFileName(d.tin, d.systemNumber), content: pdf, contentType: 'application/pdf' },
      ...(type === 'revocation' ? [] : [{ filename: csrFileName(d.tin, d.systemNumber), content: c.csr_pem as string, contentType: 'application/pkcs10' }]),
    ];
    const result = await this.email.sendPlainChecked({
      tenantSlug: ctx.user?.tenantSlug ?? '', to, subject, text, attachments, requireFrom: d.contactEmail, replyTo: d.contactEmail,
    });
    const status = result.sent ? 'sent' : /must come from|not set up/.test(result.reason ?? '') ? 'prepared' : 'failed';
    const [req] = await conn.query(
      `INSERT INTO eims_insa_requests (certificate_id, request_type, status, sent_to, sent_from, subject, error, user_id, company_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [c.id, type, status, to, result.from, subject.slice(0, 255), result.reason?.slice(0, 500) ?? null, ctx.user?.sub ?? null, s.company_id ?? null],
    );
    await this.eims.audit(conn, { action: 'insa_request', success: result.sent, user_id: ctx.user?.sub ?? null, company_id: s.company_id ?? null,
      message: result.sent ? `${INSA_REQUEST_TYPE_LABELS[type]} sent to ${to} from ${result.from}` : `${INSA_REQUEST_TYPE_LABELS[type]} not sent: ${result.reason}` });
    return { request: req, sent: result.sent, reason: result.reason ?? null, to, from: result.from, subject, text, attachments: attachments.map((a) => a.filename) };
  }

  /** Installs what INSA sent for a request (or for a key entered by hand) and puts it in use. */
  async install(ctx: CatalogContext, id: string, dto: InstallCertificateDto): Promise<Row> {
    const { conn, company } = await this.open(ctx);
    const s = await this.settings(conn, company);
    const c = await this.find(conn, s, id);
    if (c.status === 'retired') throw new BadRequestException('This request was replaced by a newer one: install the certificate on the newer request');
    const key = this.secrets.decrypt(c.private_key_enc);
    const pass = this.secrets.decrypt(c.key_passphrase_enc);
    const check = checkChain(dto.certificate_pem, { keyPem: key, passphrase: pass, tin: s.seller_tin, systemNumber: s.system_number,
      requireInsa: s.environment === 'production' });
    if (check.problems.length || !check.leaf) throw new BadRequestException(`The certificate cannot be used: ${check.problems.join('; ')}`);
    const user = ctx.user?.sub ?? null;
    const fields = installedFields(check.leaf, check.cas);
    await conn.transaction(async (m) => {
      const cols = Object.keys(fields);
      await m.query(
        `UPDATE eims_certificates SET ${cols.map((k, i) => `${k} = $${i + 2}`).join(', ')}, installed_at = now(), installed_by = $${cols.length + 2}, updated_at = now()
          WHERE id = $1`,
        [c.id, ...cols.map((k) => fields[k]), user],
      );
      await activateCertificate(m, s, c.id, user);
    });
    await this.eims.audit(conn, { action: 'certificate_installed', success: true, user_id: user, company_id: s.company_id ?? null,
      message: `Certificate ${fields.certificate_serial} installed and in use, valid until ${dayText(fields.expires_at)}${check.notes.length ? `. ${check.notes.join(' ')}` : ''}` });
    this.eims.forgetToken(ctx.tenantId, s.company_id ?? null);
    return { ...(await this.one(conn, s, c.id)), notes: check.notes };
  }

  /** Puts a backup certificate back in use (while it is valid). */
  async activate(ctx: CatalogContext, id: string) {
    const { conn, company } = await this.open(ctx);
    const s = await this.settings(conn, company);
    const c = await this.find(conn, s, id);
    if (c.status === 'active') throw new BadRequestException('This certificate is already in use');
    if (c.status !== 'backup' && c.status !== 'retired') throw new BadRequestException('Install the certificate INSA sent first');
    if (!c.certificate_pem || !c.private_key_enc) throw new BadRequestException('This certificate has no key and certificate to use');
    const check = checkChain(`${c.certificate_pem}${c.chain_pem ?? ''}`, { keyPem: this.secrets.decrypt(c.private_key_enc), passphrase: this.secrets.decrypt(c.key_passphrase_enc),
      tin: s.seller_tin, systemNumber: s.system_number, requireInsa: s.environment === 'production' });
    if (check.problems.length) throw new BadRequestException(`It cannot be used again: ${check.problems.join('; ')}`);
    const user = ctx.user?.sub ?? null;
    await conn.transaction((m) => activateCertificate(m, s, c.id, user));
    await this.eims.audit(conn, { action: 'certificate_switched', success: true, user_id: user, company_id: s.company_id ?? null,
      message: `Switched back to certificate ${c.certificate_serial}, valid until ${new Date(c.expires_at).toISOString().slice(0, 10)}` });
    this.eims.forgetToken(ctx.tenantId, s.company_id ?? null);
    return this.one(conn, s, c.id);
  }

  /**
   * Daily: warns the people who manage e-invoicing before the certificate in use expires (30, 14, 7
   * and 1 day before) and every day once it has expired, in the app and by email.
   */
  async checkExpiry(tenantId: string, tenantSlug: string): Promise<number> {
    const conn: Conn = await this.databaseService.getTenantConnectionById(tenantId);
    const rows: Row[] = await conn.query(
      `SELECT c.*, to_char(c.alerted_expired_on, 'YYYY-MM-DD') AS alerted_expired_day, s.seller_legal_name, s.seller_tin, s.system_number, s.enabled
         FROM eims_certificates c JOIN eims_settings s ON s.certificate_id = c.id
        WHERE c.status = 'active' AND c.expires_at IS NOT NULL`,
    ).catch(() => []);
    if (!rows.length) return 0;
    const today = new Date().toISOString().slice(0, 10);
    const people: Row[] = await conn.query(
      `SELECT u.id, u.email FROM users u JOIN roles r ON r.id = u.role_id
        WHERE COALESCE(u.is_active, true) AND (r.name IN ('Administrator', 'Admin') OR r.permissions @> '["manage_einvoicing"]'::jsonb) LIMIT 20`,
    ).catch(() => []);
    let sent = 0;
    for (const c of rows) {
      const days = daysLeft(c.expires_at);
      const due = expiryAlertDue(days, c.alerted_threshold ?? null, c.alerted_expired_day ?? null, today);
      if (due === null) continue;
      const expiresOn = new Date(c.expires_at).toISOString().slice(0, 10);
      const title = due === 'expired'
        ? `E-invoicing certificate expired on ${expiresOn}`
        : `E-invoicing certificate expires in ${days} day${days === 1 ? '' : 's'}`;
      const message = due === 'expired'
        ? `Nothing can be sent to MoR until the renewed INSA certificate is installed. Documents wait and are sent once it is.`
        : `The INSA certificate of ${c.seller_legal_name} (TIN ${c.seller_tin}, system ${c.system_number}) expires on ${expiresOn}. Request the renewal now.`;
      for (const p of people) {
        await this.notifications.createNotification(tenantId, p.id, { type: 'eims_certificate_expiry', referenceId: c.id, title, message,
          priority: due === 'expired' || due <= 7 ? 'urgent' : 'normal', deep_link: '/settings/e-invoicing?tab=certificates' }).catch(() => undefined);
        if (p.email) {
          await this.email.sendEmailChecked({ tenantSlug, tenantId, to: p.email, subject: title, templateName: 'eims-certificate-expiry',
            context: { title, message, company: c.seller_legal_name, tin: c.seller_tin, systemNumber: c.system_number, expiresOn } });
        }
      }
      await conn.query(
        due === 'expired'
          ? `UPDATE eims_certificates SET alerted_expired_on = $2::date, updated_at = now() WHERE id = $1`
          : `UPDATE eims_certificates SET alerted_threshold = $2::int, updated_at = now() WHERE id = $1`,
        [c.id, due === 'expired' ? today : due],
      );
      sent++;
      this.logger.log(`${tenantSlug}: ${title}`);
    }
    return sent;
  }

  /** The request file read back (subject, email, key), for the screen. */
  describeCsr(csrPem: string) {
    const i = readCsr(csrPem);
    return { subject: i.subject, emails: i.emails, key_bits: i.keyBits, signature_algorithm: i.signatureAlgorithm, signature_valid: i.signatureValid };
  }
}
