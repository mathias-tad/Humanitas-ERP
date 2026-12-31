import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  assertBranchAssignable, companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible,
  resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';
import { formatNumber } from './invoicing.rules';
import { EimsService, EimsRefusal } from './eims/eims.service';
import { withholdingProblems, withholdingReceiptPayload, type VendorInvoice } from './eims/mor.payload';
import { morMessage } from './eims/mor.errors';
import type {
  CancelCertificateDto, ConfirmCertificateDto, CreateWithholdingCertificateDto,
  ListWithholdingCertificatesQueryDto, UpdateWithholdingCertificateDto,
} from './withholding-certificates.dto';

type Row = Record<string, any>;
type Conn = Queryable & { transaction: <T>(fn: (m: Queryable) => Promise<T>) => Promise<T> };

export const WITHHOLDING_CERT_ENTITY = 'withholding_certificate';

const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);
const num = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Withholding tax certificates (EIMS_REFERENCE.md §3 / §6; AGENTS.md rule 28).
 *
 * When a buyer pays a B2B vendor bill, the buyer withholds 3% income tax (TWHT) from the payment
 * and submits a withholding receipt to MoR (POST /v1/receipt/withholding). MoR returns an RRN
 * and signed QR code.
 *
 * Only B2B transactions: the vendor must be VAT-registered (have a TIN). TOT2/TOT10 are turnover
 * tax for non-VAT-registered businesses — NOT withholdings. B2G uses 50% VAT withholding on the
 * invoice itself (a different mechanism).
 */
@Injectable()
export class WithholdingCertificatesService {
  private readonly logger = new Logger('WithholdingCertificatesService');

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly eims: EimsService,
  ) {}

  private async open(ctx: CatalogContext) {
    const conn: Conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private async findCert(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [c] = await conn.query(`SELECT * FROM withholding_certificates WHERE id = $1`, [id]);
    if (!c || !isVisible(scope, c.company_id, c.branch_id)) throw new NotFoundException('That withholding certificate was not found');
    return c;
  }

  private record(ctx: CatalogContext, id: string, eventType: 'created' | 'updated' | 'deleted' | 'stage_changed', summary: string, payload?: Row) {
    return this.timeline.record(ctx.tenantId, {
      entityType: WITHHOLDING_CERT_ENTITY, entityId: id, eventType, moduleKey: 'invoicing', summary, payload, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  private async nextNumber(conn: Queryable, companyId: string | null, date: string): Promise<string> {
    const year = Number(date.slice(0, 4));
    const [row] = await conn.query(
      `INSERT INTO invoice_sequences (kind, prefix, year, next_number, company_id)
       VALUES ('WHC', COALESCE((SELECT s.prefix FROM invoice_sequences s WHERE s.kind = 'WHC' AND s.company_id IS NULL AND s.year = 0 LIMIT 1), 'WHC'), $1, 2, $2)
       ON CONFLICT (kind, year, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET next_number = invoice_sequences.next_number + 1, updated_at = now()
       RETURNING prefix, next_number - 1 AS n`,
      [year, companyId],
    );
    return formatNumber(String(row?.prefix ?? 'WHC'), year, Number(row?.n ?? 1));
  }

  // ── List and detail ───────────────────────────────────────────────────────────

  async list(ctx: CatalogContext, q: ListWithholdingCertificatesQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const page = Math.max(1, q.page ?? 1);
    const limit = Math.min(200, Math.max(1, q.limit ?? 40));
    const offset = (page - 1) * limit;
    const params: any[] = [];
    const where: string[] = [];

    const f = companyFilter(scope, 'c', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }

    if (q.state) { params.push(q.state); where.push(`c.state = $${params.length}`); }
    if (q.eims_status) { params.push(q.eims_status); where.push(`c.eims_status = $${params.length}`); }
    if (q.vendor_bill_id) { params.push(q.vendor_bill_id); where.push(`c.vendor_bill_id = $${params.length}`); }
    if (q.vendor_id) { params.push(q.vendor_id); where.push(`c.vendor_id = $${params.length}`); }
    if (q.search) {
      params.push(`%${q.search}%`);
      where.push(`(c.certificate_number ILIKE $${params.length} OR c.vendor_name ILIKE $${params.length} OR c.vendor_tin ILIKE $${params.length})`);
    }

    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [[{ total }], data] = await Promise.all([
      conn.query(`SELECT count(*)::int AS total FROM withholding_certificates c ${clause}`, params),
      conn.query(
        `SELECT c.*, b.name AS bill_name
           FROM withholding_certificates c
           LEFT JOIN vendor_bills b ON b.id = c.vendor_bill_id
          ${clause}
          ORDER BY c.created_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      ),
    ]);

    return { data, meta: { page, limit, total } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const cert = await this.findCert(conn, scope, id);
    const [bill] = cert.vendor_bill_id
      ? await conn.query(`SELECT id, name, vendor_reference, amount_total, amount_withholding FROM vendor_bills WHERE id = $1`, [cert.vendor_bill_id])
      : [];
    // Sending to MoR needs the E-invoicing module; without it the certificate is kept here only.
    return { ...cert, bill: bill ?? null, einvoicing_subscribed: await this.eims.subscribed(conn) };
  }

  // ── Create ────────────────────────────────────────────────────────────────────

  // ── From the supplier's IRN (MoR /v1/verify) ─────────────────────────────────

  /**
   * What MoR holds for a supplier's invoice IRN, checked for a withholding receipt: registered,
   * issued to this company's TIN by a 10-digit-TIN seller, an invoice or debit note, and not
   * withheld already. Also finds the vendor and the posted bill it belongs to, and suggests the
   * type, rate, base and amount.
   */
  async lookupIrn(ctx: CatalogContext, irn: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.fromMor(ctx, conn, scope, defaultRecordCompany(scope), irn, null, false);
    if (!r) throw new BadRequestException('E-invoicing is not switched on for this company: MoR cannot be asked. Create the certificate from the vendor bill instead.');
    return r;
  }

  private async fromMor(ctx: CatalogContext, conn: Queryable, scope: CompanyScope, company: string | null, rawIrn: string, excludeId: string | null, strict: boolean) {
    const irn = String(rawIrn ?? '').trim();
    if (!/^[A-Za-z0-9]{16,100}$/.test(irn)) throw new BadRequestException('Enter the IRN printed on the supplier\'s invoice (letters and digits)');
    const ready = await this.eims.ready(ctx.tenantId, conn, company);
    if (!ready) return null;
    const inv: VendorInvoice = await this.eims.lookupVendorInvoice(conn, ready, irn, { companyId: company, userId: ctx.user?.sub ?? null });
    if (!inv.registered) throw new BadRequestException(`MoR does not have this invoice: ${inv.message}`);
    const ours = String(ready.s.seller_tin ?? '');
    if (!inv.buyer_tin) throw new BadRequestException('At MoR this invoice has no buyer TIN (a sale to a consumer): withholding applies only to invoices issued to your TIN');
    if (inv.buyer_tin !== ours) throw new BadRequestException(`This invoice was issued to TIN ${inv.buyer_tin}, not to this company (TIN ${ours})`);
    if (inv.document_type && !['INV', 'DEB'].includes(inv.document_type)) {
      throw new BadRequestException(`This IRN is a ${inv.document_type}, not an invoice or debit note: nothing is withheld on it`);
    }
    if (!inv.seller.tin || !/^[0-9]{10}$/.test(inv.seller.tin)) throw new BadRequestException('The seller has no 10-digit TIN at MoR: withholding is for B2B invoices only');
    const [dup] = await conn.query(
      `SELECT id, certificate_number FROM withholding_certificates
        WHERE invoice_irn = $1 AND state <> 'cancelled' AND company_id IS NOT DISTINCT FROM $2 AND ($3::uuid IS NULL OR id <> $3::uuid) LIMIT 1`,
      [irn, company, excludeId],
    );
    if (dup && strict) throw new BadRequestException(`Withholding certificate ${dup.certificate_number} already exists for this invoice; cancel it first to issue another`);
    const [vendor] = await conn.query(
      `SELECT id, name, tin, vat_number FROM contacts WHERE tin = $1 AND (company_id IS NULL OR company_id IS NOT DISTINCT FROM $2)
        ORDER BY COALESCE(is_vendor, false) DESC, created_at LIMIT 1`,
      [inv.seller.tin, company],
    ).catch(() => []);
    const [bill] = await conn.query(
      `SELECT id, name, state, vendor_id, vendor_reference, vendor_invoice_irn, amount_untaxed, amount_total, company_id, branch_id
         FROM vendor_bills
        WHERE state IN ('posted', 'paid') AND company_id IS NOT DISTINCT FROM $4
          AND (vendor_invoice_irn = $1 OR ($2::uuid IS NOT NULL AND vendor_id = $2::uuid AND vendor_reference = $3))
        ORDER BY (vendor_invoice_irn = $1) DESC NULLS LAST, created_at DESC LIMIT 1`,
      [irn, vendor?.id ?? null, inv.document_number, company],
    );
    const rate = await this.lookupDefaultRate(conn, company);
    return {
      invoice: inv,
      vendor: vendor ?? null,
      bill: bill && isVisible(scope, bill.company_id, bill.branch_id) ? bill : null,
      existing: dup ? { id: dup.id, certificate_number: dup.certificate_number } : null,
      suggested: {
        withhold_type: rate.mor_type, withhold_rate: rate.rate, withholding_rate_id: rate.id,
        pre_tax_amount: inv.pre_tax, withholding_amount: num(inv.pre_tax * rate.rate / 100),
        currency: inv.currency, exchange_rate: inv.exchange_rate,
      },
    };
  }

  // ── Create ────────────────────────────────────────────────────────────────────

  /**
   * From the supplier's IRN (MoR is asked for the invoice when e-invoicing is on; its seller,
   * amounts and currency are used, and the bill is found), or from a vendor bill.
   */
  async create(ctx: CatalogContext, dto: CreateWithholdingCertificateDto) {
    const { conn, scope } = await this.open(ctx);
    const irn = String(dto.invoice_irn ?? '').trim();

    let bill: Row | undefined;
    if (dto.vendor_bill_id) {
      [bill] = await conn.query(
        `SELECT b.*, c.name AS vendor_name, c.tin AS vendor_tin, c.vat_number AS vendor_vat_number,
                c.region AS vendor_region, c.city AS vendor_city
           FROM vendor_bills b
           LEFT JOIN contacts c ON c.id = b.vendor_id
          WHERE b.id = $1`,
        [dto.vendor_bill_id],
      );
      if (!bill || !isVisible(scope, bill.company_id, bill.branch_id)) {
        throw new NotFoundException('That vendor bill was not found');
      }
      if (bill.state !== 'posted' && bill.state !== 'paid') {
        throw new BadRequestException('Only a posted or paid vendor bill can have a withholding certificate');
      }
    }
    const company = bill?.company_id ?? defaultRecordCompany(scope);
    const mor = await this.fromMor(ctx, conn, scope, company, irn, null, true);
    if (!mor) {
      // E-invoicing off: MoR cannot be asked, so the certificate comes from a vendor bill.
      if (!bill) throw new BadRequestException('E-invoicing is not switched on for this company: create the certificate from the vendor bill');
      if (!irn) throw new BadRequestException('The seller\'s MoR invoice IRN is required');
      const [dup] = await conn.query(
        `SELECT certificate_number FROM withholding_certificates WHERE invoice_irn = $1 AND state <> 'cancelled' AND company_id IS NOT DISTINCT FROM $2 LIMIT 1`,
        [irn, company],
      );
      if (dup) throw new BadRequestException(`Withholding certificate ${dup.certificate_number} already exists for this invoice; cancel it first to issue another`);
    } else {
      if (bill && bill.vendor_tin && mor.invoice.seller.tin !== String(bill.vendor_tin)) {
        throw new BadRequestException(`This IRN is an invoice from TIN ${mor.invoice.seller.tin}, but the bill's vendor has TIN ${bill.vendor_tin}`);
      }
      if (!bill && mor.bill) {
        [bill] = await conn.query(
          `SELECT b.*, c.name AS vendor_name, c.tin AS vendor_tin, c.vat_number AS vendor_vat_number, c.region AS vendor_region, c.city AS vendor_city
             FROM vendor_bills b LEFT JOIN contacts c ON c.id = b.vendor_id WHERE b.id = $1`,
          [mor.bill.id],
        );
      }
    }
    const seller = mor?.invoice.seller;
    const vendorTin = seller?.tin ?? bill?.vendor_tin ?? null;
    if (!vendorTin || !/^[0-9]{10}$/.test(String(vendorTin))) {
      throw new BadRequestException('The vendor must have a 10-digit TIN for withholding (B2B only)');
    }

    const preTax = dto.pre_tax_amount ?? mor?.invoice.pre_tax ?? num(Number(bill?.amount_untaxed ?? bill?.amount_total ?? 0));
    if (mor && preTax > mor.invoice.pre_tax + 0.005) {
      throw new BadRequestException(`The withholding base cannot be more than the invoice's pre-tax value at MoR (${mor.invoice.pre_tax.toFixed(2)})`);
    }

    // Look up the applicable withholding rate from tenant settings (Proclamation 1395/2025).
    let resolvedRate = dto.withhold_rate;
    let resolvedType = dto.withhold_type;
    let resolvedRateId: string | null = null;
    if (resolvedRate === undefined || resolvedType === undefined) {
      const defaults = await this.lookupDefaultRate(conn, company);
      resolvedRate = resolvedRate ?? defaults.rate;
      resolvedType = resolvedType ?? defaults.mor_type;
      resolvedRateId = defaults.id;
    }

    const withholding = dto.withholding_amount ?? num(preTax * resolvedRate / 100);

    const actor = ctx.user?.sub ?? null;
    const branch = bill?.branch_id ?? defaultRecordBranch(scope);
    const certDate = dto.certificate_date || today();
    const certNumber = await this.nextNumber(conn, company, certDate);
    const vendorName = seller?.legal_name ?? bill?.vendor_name ?? mor?.vendor?.name ?? null;

    const [cert] = await conn.query(
      `INSERT INTO withholding_certificates
        (certificate_number, vendor_bill_id, bill_payment_id, vendor_id,
         vendor_name, vendor_tin, vendor_vat_number, vendor_region, vendor_city,
         invoice_irn, withhold_type, withhold_rate, pre_tax_amount, withholding_amount,
         withholding_rate_id,
         currency, reason, manual_receipt_number, certificate_date, notes,
         company_id, branch_id, created_by, updated_by,
         exchange_rate, mor_invoice, invoice_verified_at, invoice_document_number, invoice_document_date, invoice_total)
       VALUES ($1, $2, $3, $4,  $5, $6, $7, $8, $9,  $10, $11, $12, $13, $14,
               $15, $16, $17, $18, $19, $20,  $21, $22, $23, $23,
               $24, $25, CASE WHEN $25::jsonb IS NULL THEN NULL ELSE now() END, $26, $27, $28)
       RETURNING *`,
      [
        certNumber, bill?.id ?? null, dto.bill_payment_id ?? null, bill?.vendor_id ?? mor?.vendor?.id ?? null,
        vendorName, vendorTin, seller?.vat_number ?? bill?.vendor_vat_number ?? null, seller?.region ?? bill?.vendor_region ?? null, seller?.city ?? bill?.vendor_city ?? null,
        irn, resolvedType, resolvedRate, preTax, withholding,
        resolvedRateId,
        mor?.invoice.currency ?? bill?.currency ?? 'ETB', dto.reason ?? 'Income tax withholding on vendor payment', dto.manual_receipt_number ?? null,
        certDate, dto.notes ?? null,
        company, branch, actor,
        mor?.invoice.exchange_rate ?? Number(bill?.exchange_rate ?? 1) ?? 1,
        mor ? JSON.stringify(mor.invoice) : null, mor?.invoice.document_number ?? null, mor?.invoice.document_date ?? null, mor?.invoice.total ?? null,
      ],
    );
    // The bill keeps the supplier's IRN, so the next certificate and MoR checks find it.
    if (bill && !bill.vendor_invoice_irn) {
      await conn.query(`UPDATE vendor_bills SET vendor_invoice_irn = $1 WHERE id = $2 AND vendor_invoice_irn IS NULL`, [irn, bill.id]).catch(() => undefined);
    }

    this.record(ctx, cert.id, 'created', `Created withholding certificate ${certNumber} for ${vendorName ?? vendorTin}${mor ? ' (invoice checked at MoR)' : ''}`);
    return cert;
  }

  // ── Update (draft only) ───────────────────────────────────────────────────────

  async update(ctx: CatalogContext, id: string, dto: UpdateWithholdingCertificateDto) {
    const { conn, scope } = await this.open(ctx);
    const cert = await this.findCert(conn, scope, id);
    if (cert.state !== 'draft') throw new BadRequestException('Only a draft certificate can be edited');

    const fields: Row = {};
    if (dto.invoice_irn !== undefined) fields.invoice_irn = blank(dto.invoice_irn);
    if (fields.invoice_irn && fields.invoice_irn !== cert.invoice_irn) {
      // Another IRN: MoR is asked again (when e-invoicing is on), and the vendor must stay the same.
      const mor = await this.fromMor(ctx, conn, scope, cert.company_id ?? null, String(fields.invoice_irn), id, true);
      if (mor) {
        if (cert.vendor_tin && mor.invoice.seller.tin !== cert.vendor_tin) {
          throw new BadRequestException(`This IRN is an invoice from TIN ${mor.invoice.seller.tin}, not from this certificate's vendor (TIN ${cert.vendor_tin})`);
        }
        fields.mor_invoice = JSON.stringify(mor.invoice);
        fields.invoice_verified_at = new Date();
        fields.invoice_document_number = mor.invoice.document_number;
        fields.invoice_document_date = mor.invoice.document_date;
        fields.invoice_total = mor.invoice.total;
        fields.currency = mor.invoice.currency;
        if (mor.invoice.exchange_rate) fields.exchange_rate = mor.invoice.exchange_rate;
      }
    }
    if (dto.withhold_type !== undefined) fields.withhold_type = dto.withhold_type;
    if (dto.withhold_rate !== undefined) fields.withhold_rate = dto.withhold_rate;
    if (dto.pre_tax_amount !== undefined) fields.pre_tax_amount = dto.pre_tax_amount;
    if (dto.withholding_amount !== undefined) fields.withholding_amount = dto.withholding_amount;
    if (dto.reason !== undefined) fields.reason = blank(dto.reason);
    if (dto.manual_receipt_number !== undefined) fields.manual_receipt_number = blank(dto.manual_receipt_number);
    if (dto.certificate_date !== undefined) fields.certificate_date = dto.certificate_date;
    if (dto.notes !== undefined) fields.notes = blank(dto.notes);

    const cols = Object.keys(fields);
    if (!cols.length) return cert;

    fields.updated_by = ctx.user?.sub ?? null;
    fields.updated_at = new Date();
    const setCols = [...cols, 'updated_by', 'updated_at'];

    const [updated] = await conn.query(
      `UPDATE withholding_certificates SET ${setCols.map((c, i) => `${c} = $${i + 1}`).join(', ')} WHERE id = $${setCols.length + 1} RETURNING *`,
      [...setCols.map((c) => fields[c]), id],
    );
    this.record(ctx, id, 'updated', `Updated withholding certificate ${cert.certificate_number}`);
    return updated;
  }

  // ── Confirm ───────────────────────────────────────────────────────────────────

  async confirm(ctx: CatalogContext, id: string, dto: ConfirmCertificateDto) {
    const { conn, scope } = await this.open(ctx);
    const cert = await this.findCert(conn, scope, id);
    if (cert.state !== 'draft') throw new BadRequestException('Only a draft certificate can be confirmed');

    if (dto.invoice_irn) {
      await conn.query(`UPDATE withholding_certificates SET invoice_irn = $1 WHERE id = $2`, [dto.invoice_irn, id]);
      cert.invoice_irn = dto.invoice_irn;
    }

    if (!cert.invoice_irn) throw new BadRequestException('The seller\'s MoR invoice IRN is required before confirming');
    if (!cert.vendor_tin || !/^[0-9]{10}$/.test(cert.vendor_tin)) throw new BadRequestException('The vendor TIN must be 10 digits');
    if (num(cert.withholding_amount) <= 0) throw new BadRequestException('The withholding amount must be positive');

    const [updated] = await conn.query(
      `UPDATE withholding_certificates SET state = 'confirmed', eims_status = 'ready',
              updated_by = $1, updated_at = now() WHERE id = $2 RETURNING *`,
      [ctx.user?.sub ?? null, id],
    );
    this.record(ctx, id, 'stage_changed', `Confirmed withholding certificate ${cert.certificate_number}`);
    return updated;
  }

  // ── Send to MoR ───────────────────────────────────────────────────────────────

  async sendToMor(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const cert = await this.findCert(conn, scope, id);

    if (cert.state !== 'confirmed' && cert.state !== 'sent') {
      throw new BadRequestException('Confirm the certificate before sending it to MoR');
    }
    if (cert.rrn || cert.eims_status === 'registered') {
      throw new BadRequestException('This certificate is already registered with MoR');
    }

    const ready = await this.eims.ready(ctx.tenantId, conn, cert.company_id ?? null);
    if (!ready) throw new BadRequestException('E-invoicing is not switched on for this company');

    const problems = withholdingProblems(cert, ready.s);
    if (problems.length) throw new EimsRefusal('LOCAL', `Not sent to MoR: ${problems.join('; ')}`);

    // Lock the counter and increment inside one transaction so two certificates can never get the same number.
    const { counter, payload } = await (conn as Conn).transaction(async (m) => {
      const chain = await this.lockWithholdingCounter(m, ready.s);
      const c = Number(chain.withholding_counter) + 1;
      await m.query(`UPDATE eims_chain_state SET withholding_counter = $1, updated_at = now() WHERE id = $2`, [c, chain.id]);
      const certWithCounter = { ...cert, receipt_counter: c };
      let p: Row;
      try {
        p = withholdingReceiptPayload(certWithCounter, ready.s);
      } catch (e) {
        throw new EimsRefusal('LOCAL', `The MoR withholding receipt could not be built: ${(e as Error).message}`);
      }
      await m.query(
        `UPDATE withholding_certificates SET state = 'sent', eims_status = 'pending', receipt_counter = $1,
                eims_error_code = NULL, eims_error_message = NULL, updated_at = now() WHERE id = $2`,
        [c, id],
      );
      return { counter: c, payload: p };
    });

    try {
      const res = await this.eims.sendWithholdingReceipt(conn, ready, payload, {
        certId: id, counter, companyId: cert.company_id ?? null, branchId: cert.branch_id ?? null,
      });

      if (!res.ok) {
        const msg = morMessage(res.code, res.status, res.message ?? `HTTP ${res.httpStatus}`);
        await conn.query(
          `UPDATE withholding_certificates SET eims_status = 'refused', eims_error_code = $1, eims_error_message = $2, updated_at = now() WHERE id = $3`,
          [String(res.code ?? res.httpStatus).slice(0, 10), msg.slice(0, 500), id],
        );
        throw new EimsRefusal(res.code ?? String(res.httpStatus), msg);
      }

      if (!res.rrn) {
        await conn.query(
          `UPDATE withholding_certificates SET eims_status = 'queued', eims_error_code = 'NO_RRN',
                  eims_error_message = 'MoR accepted but did not return an RRN', updated_at = now() WHERE id = $1`,
          [id],
        );
        return { status: 'queued', rrn: null, message: 'MoR accepted but did not return an RRN; it is queued for retry.' };
      }

      await conn.query(
        `UPDATE withholding_certificates SET rrn = $1, qr_code = $2, eims_status = 'registered',
                eims_registered_at = now(), eims_error_code = NULL, eims_error_message = NULL, updated_at = now() WHERE id = $3`,
        [res.rrn, res.qr ?? res.rrn, id],
      );

      this.record(ctx, id, 'stage_changed', `Withholding certificate ${cert.certificate_number} registered with MoR (RRN: ${res.rrn})`);
      return { status: 'registered', rrn: res.rrn, message: null };
    } catch (e) {
      if (e instanceof EimsRefusal) throw e;
      const msg = (e as Error).message;
      await conn.query(
        `UPDATE withholding_certificates SET eims_status = 'failed', eims_error_code = 'ERROR',
                eims_error_message = $1, updated_at = now() WHERE id = $2`,
        [msg.slice(0, 500), id],
      );
      throw new BadRequestException(`Failed to send to MoR: ${msg}`);
    }
  }

  private async lockWithholdingCounter(conn: Queryable, s: Row): Promise<Row> {
    await conn.query(
      `INSERT INTO eims_chain_state (company_id, system_number, withholding_counter)
       VALUES ($1, $2, 0)
       ON CONFLICT (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), system_number) DO NOTHING`,
      [s.company_id ?? null, s.system_number],
    );
    const [chain] = await conn.query(
      `SELECT * FROM eims_chain_state WHERE company_id IS NOT DISTINCT FROM $1 AND system_number = $2 FOR UPDATE`,
      [s.company_id ?? null, s.system_number],
    );
    return chain ?? { id: null, withholding_counter: 0 };
  }

  // ── Cancel ────────────────────────────────────────────────────────────────────

  async cancel(ctx: CatalogContext, id: string, dto: CancelCertificateDto) {
    const { conn, scope } = await this.open(ctx);
    const cert = await this.findCert(conn, scope, id);
    if (cert.state === 'cancelled') throw new BadRequestException('This certificate is already cancelled');
    if (cert.rrn) throw new BadRequestException('A certificate registered with MoR cannot be cancelled');

    const [updated] = await conn.query(
      `UPDATE withholding_certificates SET state = 'cancelled', notes = COALESCE(notes || E'\n', '') || $1,
              updated_by = $2, updated_at = now() WHERE id = $3 RETURNING *`,
      [`Cancelled: ${dto.reason}`, ctx.user?.sub ?? null, id],
    );
    this.record(ctx, id, 'stage_changed', `Cancelled withholding certificate ${cert.certificate_number}: ${dto.reason}`);
    return updated;
  }

  // ── Delete (draft only) ───────────────────────────────────────────────────────

  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const cert = await this.findCert(conn, scope, id);
    if (cert.state !== 'draft') throw new BadRequestException('Only a draft certificate can be deleted');
    await conn.query(`DELETE FROM withholding_certificates WHERE id = $1`, [id]);
    this.record(ctx, id, 'deleted', `Deleted draft withholding certificate ${cert.certificate_number}`);
    return { deleted: true };
  }

  // ── Retry (refused/failed) ────────────────────────────────────────────────────

  async retry(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const cert = await this.findCert(conn, scope, id);
    if (!['refused', 'failed', 'queued'].includes(cert.eims_status)) {
      throw new BadRequestException('Only a refused, failed, or queued certificate can be retried');
    }
    await conn.query(
      `UPDATE withholding_certificates SET eims_status = 'ready', state = CASE WHEN state = 'sent' THEN 'confirmed' ELSE state END,
              eims_error_code = NULL, eims_error_message = NULL, updated_at = now() WHERE id = $1`,
      [id],
    );
    return this.sendToMor(ctx, id);
  }

  // ── Summary for vendor bill ───────────────────────────────────────────────────

  async forBill(ctx: CatalogContext, billId: string) {
    const { conn, scope } = await this.open(ctx);
    const [bill] = await conn.query(`SELECT id, company_id, branch_id FROM vendor_bills WHERE id = $1`, [billId]);
    if (!bill || !isVisible(scope, bill.company_id, bill.branch_id)) throw new NotFoundException('That vendor bill was not found');
    return conn.query(
      `SELECT id, certificate_number, state, eims_status, rrn, withhold_type, withhold_rate, pre_tax_amount, withholding_amount, certificate_date, created_at
         FROM withholding_certificates WHERE vendor_bill_id = $1 AND state <> 'cancelled'
        ORDER BY created_at DESC`,
      [billId],
    );
  }

  // ── Print data for vendor certificate ──────────────────────────────────────────

  async printData(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const cert = await this.findCert(conn, scope, id);

    const [bill] = cert.vendor_bill_id
      ? await conn.query(`SELECT id, name, vendor_reference, amount_total, amount_untaxed, amount_tax FROM vendor_bills WHERE id = $1`, [cert.vendor_bill_id])
      : [];

    const [seller] = await conn.query(
      `SELECT seller_tin, seller_legal_name, seller_vat_number, seller_region, seller_city FROM eims_settings WHERE company_id IS NOT DISTINCT FROM $1 LIMIT 1`,
      [cert.company_id],
    ).catch(() => [null]);

    return {
      certificate_number: cert.certificate_number,
      certificate_date: cert.certificate_date,
      state: cert.state,
      eims_status: cert.eims_status,
      rrn: cert.rrn ?? null,
      qr_code: cert.qr_code ?? null,
      buyer: {
        name: seller?.seller_legal_name ?? null,
        tin: seller?.seller_tin ?? null,
        vat_number: seller?.seller_vat_number ?? null,
        region: seller?.seller_region ?? null,
        city: seller?.seller_city ?? null,
      },
      vendor: {
        name: cert.vendor_name,
        tin: cert.vendor_tin,
        vat_number: cert.vendor_vat_number,
        region: cert.vendor_region,
        city: cert.vendor_city,
      },
      withholding: {
        type: cert.withhold_type,
        rate: cert.withhold_rate,
        pre_tax_amount: cert.pre_tax_amount,
        withholding_amount: cert.withholding_amount,
        currency: cert.currency,
      },
      invoice_irn: cert.invoice_irn,
      bill: bill ? {
        name: bill.name,
        vendor_reference: bill.vendor_reference,
        amount_total: bill.amount_total,
        amount_untaxed: bill.amount_untaxed,
        amount_tax: bill.amount_tax,
      } : null,
      reason: cert.reason,
      notes: cert.notes,
    };
  }

  // ── Withholding tax rate settings (Proclamation 1395/2025) ────────────────────

  /** List tenant-configurable withholding tax rates. */
  async listRates(ctx: CatalogContext) {
    const { conn } = await this.open(ctx);
    return conn.query(
      `SELECT * FROM withholding_tax_rates WHERE is_active = true ORDER BY is_default DESC, rate ASC`,
    );
  }

  /** Look up the default withholding rate for a company (or tenant-wide). */
  private async lookupDefaultRate(conn: Queryable, companyId: string | null): Promise<{ id: string | null; rate: number; mor_type: string }> {
    const [company] = await conn.query(
      `SELECT id, rate, mor_type FROM withholding_tax_rates WHERE is_default = true AND is_active = true AND company_id IS NOT DISTINCT FROM $1 LIMIT 1`,
      [companyId],
    );
    if (company) return { id: company.id, rate: Number(company.rate), mor_type: String(company.mor_type ?? 'TWHT') };
    const [any] = await conn.query(
      `SELECT id, rate, mor_type FROM withholding_tax_rates WHERE is_default = true AND is_active = true LIMIT 1`,
    );
    if (any) return { id: any.id, rate: Number(any.rate), mor_type: String(any.mor_type ?? 'TWHT') };
    return { id: null, rate: 3, mor_type: 'TWHT' };
  }
}
