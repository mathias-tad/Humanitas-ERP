import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { WithholdingCertificatesService } from './withholding-certificates.service';
import { ModuleHooksService, type HookConnection } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import {
  assertBranchAssignable, assertCompanyAssignable, companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible,
  resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';
import { formatNumber } from './invoicing.rules';
import {
  BILL_DOCUMENT_LABELS, BILL_PAYMENT_STATE_LABELS, BILL_STATE_LABELS, MATCH_STATE_LABELS, billCancelProblem, billCreditNoteProblem,
  billDaysOverdue, billDebitNoteProblem, billDueDate, billLineAmounts, billLinesProblem, billPaymentProblem, billPaymentState, billPostProblem,
  billResetProblem, billResidual, billTotals, computeWithholding, defaultBillTax,
  type BillDocumentType, type BillPaymentState, type BillState, type WithholdingRateInfo,
} from './vendor-bills.rules';
import type {
  BillDraftFromSource, CancelBillPaymentDto, CancelVendorBillDto, CreateVendorBillDto, CreateVendorCreditNoteDto, CreateVendorDebitNoteDto,
  ListVendorBillsQueryDto, PostVendorBillDto, RegisterBillPaymentDto, UpdateVendorBillDto, VendorBillLineDto,
} from './vendor-bills.dto';

type Row = Record<string, any>;

export const BILL_ENTITY = 'vendor_bill';
export type VendorBillChange = 'created' | 'updated' | 'posted' | 'reset' | 'cancelled' | 'deleted' | 'paid' | 'payment_cancelled';

const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);
const today = () => new Date().toISOString().slice(0, 10);
const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);

interface StoredBillLine {
  id?: string;
  display_type: 'section' | 'note' | null;
  product_id: string | null;
  product_type: string | null;
  name: string;
  uom_id: string | null;
  quantity: number;
  unit_price: number;
  discount_percent: number;
  tax_code: string | null;
  source_line_id: string | null;
  pre_tax_value: number;
  tax_amount: number;
  total: number;
}

/**
 * Vendor bills and their payments (featureslist §3 and §5; Odoo Accounting -> Vendors -> Bills),
 * in Invoicing so every financial record is in one place.
 *
 * A draft holds the vendor (snapshotted), the vendor's own invoice number and lines priced as the
 * vendor charges them (VAT 15% from a VAT-registered vendor, else turnover tax; changeable per
 * line). Posting gives it the company's next BILL number and fixes it; a posted bill without
 * payments can go back to draft or be cancelled. Payments are more than zero, never more than what
 * is left, and are cancelled, never edited.
 *
 * Modules built on Invoicing make drafts with `createFromSource` and follow them on the
 * `vendor_bill.changed` hook (Purchasing keeps its billed quantities); before a bill made from
 * their document is posted they check it on the `vendor_bill.post` veto (the 3-way match).
 * Invoicing never reads their tables.
 */
@Injectable()
export class VendorBillsService {
  private readonly logger = new Logger('VendorBillsService');

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly hooks: ModuleHooksService,
    private readonly certs: WithholdingCertificatesService,
  ) {}

  // ── Plumbing ───────────────────────────────────────────────────────────────────

  private async open(ctx: CatalogContext): Promise<{ conn: HookConnection; scope: CompanyScope }> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private async findBill(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [b] = await conn.query(`SELECT * FROM vendor_bills WHERE id = $1`, [id]);
    if (!b || !isVisible(scope, b.company_id, b.branch_id)) throw new NotFoundException('That vendor bill was not found');
    return b;
  }

  private label(b: Row) {
    return b.name ?? 'Draft bill';
  }

  private record(ctx: CatalogContext, id: string, eventType: 'created' | 'updated' | 'deleted' | 'stage_changed' | 'note', summary: string, payload?: Row) {
    return this.timeline.record(ctx.tenantId, {
      entityType: BILL_ENTITY, entityId: id, eventType, moduleKey: 'invoicing', summary, payload, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  private changed(ctx: CatalogContext, conn: HookConnection, b: Row, change: VendorBillChange) {
    return this.hooks.notify('vendor_bill.changed', {
      tenantId: ctx.tenantId, ctx, conn, billId: String(b.id), change, sourceModel: b.source_model ?? null, sourceId: b.source_id ?? null,
    });
  }

  /** The company's next number (BILL/2026/00001, BPAY/2026/00001). */
  async nextNumber(conn: Queryable, companyId: string | null, kind: 'BILL' | 'BPAY' | 'BBAT' | 'BCRE' | 'BDEB', date: string): Promise<string> {
    const year = Number(date.slice(0, 4));
    const [row] = await conn.query(
      `INSERT INTO invoice_sequences (kind, prefix, year, next_number, company_id)
       VALUES ($1::varchar, COALESCE((SELECT s.prefix FROM invoice_sequences s WHERE s.kind = $1::varchar AND s.company_id IS NULL AND s.year = 0 LIMIT 1), $1::varchar), $2, 2, $3::uuid)
       ON CONFLICT (kind, year, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET next_number = invoice_sequences.next_number + 1, updated_at = now()
       RETURNING prefix, next_number - 1 AS n`,
      [kind, year, companyId],
    );
    return formatNumber(String(row?.prefix ?? kind), year, Number(row?.n ?? 1));
  }

  private async vendor(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [c] = await conn.query(
      `SELECT id, name, legal_name, tin, vat_number, is_active, payment_terms_days, company_id FROM contacts WHERE id = $1`,
      [id],
    );
    if (!c || !isVisible(scope, c.company_id)) throw new NotFoundException('That vendor was not found');
    if (c.is_active === false) throw new BadRequestException(`${c.name} is archived; restore the contact first`);
    return c;
  }

  /** Lines ready to store: the product's name when no text is given, the vendor's default tax, the figures. */
  private async priceLines(conn: Queryable, vendor: Row, input: VendorBillLineDto[] | BillDraftFromSource['lines']): Promise<StoredBillLine[]> {
    const problem = billLinesProblem(input as Parameters<typeof billLinesProblem>[0]);
    if (problem) throw new BadRequestException(problem);
    const ids = [...new Set(input.map((l) => l.product_id).filter(Boolean))] as string[];
    const products: Row[] = ids.length
      ? await conn.query(`SELECT id, name, product_type, uom_id, is_active FROM products WHERE id = ANY($1::uuid[])`, [ids])
      : [];
    const byId = new Map(products.map((p) => [String(p.id), p]));
    return input.map((l) => {
      if (l.display_type) {
        return { id: (l as VendorBillLineDto).id, display_type: l.display_type, product_id: null, product_type: null, name: String(l.name ?? '').trim(), uom_id: null,
          quantity: 0, unit_price: 0, discount_percent: 0, tax_code: null, source_line_id: null, pre_tax_value: 0, tax_amount: 0, total: 0 };
      }
      const p = l.product_id ? byId.get(String(l.product_id)) : undefined;
      if (l.product_id && !p) throw new BadRequestException('A product on the bill was not found');
      const tax = l.tax_code || defaultBillTax(vendor.vat_number, p?.product_type);
      const quantity = Number(l.quantity);
      const unitPrice = Number(l.unit_price ?? 0);
      const discount = Number(l.discount_percent ?? 0);
      return {
        id: (l as VendorBillLineDto).id, display_type: null, product_id: l.product_id ?? null, product_type: p?.product_type ?? null,
        name: String(l.name ?? '').trim() || String(p?.name ?? ''),
        uom_id: (l as Row).uom_id ?? p?.uom_id ?? null, quantity, unit_price: unitPrice, discount_percent: discount, tax_code: tax,
        source_line_id: l.source_line_id ?? null, ...billLineAmounts(quantity, unitPrice, discount, tax),
      };
    });
  }

  private async writeLines(m: Queryable, bill: Row, lines: StoredBillLine[], withholding: number) {
    const keep = lines.filter((l) => l.id).map((l) => l.id);
    await m.query(`DELETE FROM vendor_bill_lines WHERE bill_id = $1 AND NOT (id = ANY($2::uuid[]))`, [bill.id, keep]);
    for (const [i, l] of lines.entries()) {
      const values = [bill.id, (i + 1) * 10, l.display_type, l.product_id, l.name, l.uom_id, l.quantity, l.unit_price, l.discount_percent,
        l.tax_code, l.pre_tax_value, l.tax_amount, l.total, l.source_line_id, bill.company_id ?? null, bill.branch_id ?? null];
      if (l.id) {
        await m.query(
          `UPDATE vendor_bill_lines SET sequence = $2, display_type = $3, product_id = $4, name = $5, uom_id = $6, quantity = $7, unit_price = $8,
                  discount_percent = $9, tax_code = $10, pre_tax_value = $11, tax_amount = $12, total = $13,
                  source_line_id = COALESCE($14, source_line_id), company_id = $15, branch_id = $16, updated_at = now()
            WHERE id = $17 AND bill_id = $1`,
          [...values, l.id],
        );
      } else {
        await m.query(
          `INSERT INTO vendor_bill_lines (bill_id, sequence, display_type, product_id, name, uom_id, quantity, unit_price, discount_percent,
                  tax_code, pre_tax_value, tax_amount, total, source_line_id, company_id, branch_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
          values,
        );
      }
    }
    const t = billTotals(lines, withholding);
    await m.query(
      `UPDATE vendor_bills SET amount_untaxed = $2, amount_tax = $3, amount_total = $4, amount_withholding = $5, amount_due = $6,
              amount_residual = $6, updated_at = now()
        WHERE id = $1`,
      [bill.id, t.amount_untaxed, t.amount_tax, t.amount_total, withholding, t.amount_due],
    );
  }

  private storedLines(conn: Queryable, billId: string): Promise<Row[]> {
    return conn.query(`SELECT * FROM vendor_bill_lines WHERE bill_id = $1 ORDER BY sequence, created_at`, [billId]);
  }

  private rethrow(e: unknown): never {
    const err = e as { code?: string; message?: string };
    if (err?.code === '23505') throw new ConflictException('That number is already used; try again');
    throw e;
  }

  // ── Reading ────────────────────────────────────────────────────────────────────

  async list(ctx: CatalogContext, q: ListVendorBillsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.state ?? null, q.payment_state ?? null, q.vendor_id ?? null, q.search ? `%${q.search.trim()}%` : null,
      q.from ?? null, q.to ?? null, q.source_model ?? null, q.source_id ?? null, q.document_type ?? null];
    const where = [
      '($1::text IS NULL OR b.state = $1)',
      '($2::text IS NULL OR b.payment_state = $2)',
      '($3::uuid IS NULL OR b.vendor_id = $3)',
      '($4::text IS NULL OR b.name ILIKE $4 OR b.vendor_name ILIKE $4 OR b.vendor_reference ILIKE $4 OR b.origin ILIKE $4)',
      '($5::date IS NULL OR b.bill_date >= $5)',
      '($6::date IS NULL OR b.bill_date <= $6)',
      '($7::text IS NULL OR b.source_model = $7)',
      '($8::uuid IS NULL OR b.source_id = $8)',
      '($9::text IS NULL OR b.document_type = $9)',
    ];
    if (q.filter === 'to_pay' || q.filter === 'overdue') where.push(`b.state = 'posted' AND b.payment_state IN ('not_paid', 'partial')`);
    if (q.filter === 'overdue') where.push('b.due_date < CURRENT_DATE');
    if (q.filter === 'exception') where.push(`b.state = 'posted' AND b.match_state = 'exception'`);
    const f = companyFilter(scope, 'b', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM vendor_bills b ${w}`, params);
    const data: Row[] = await conn.query(
      `SELECT b.id, b.name, b.document_type, b.state, b.payment_state, b.vendor_id, b.vendor_name, b.vendor_reference, b.bill_date, b.due_date, b.origin,
              b.source_model, b.source_id, b.currency, b.amount_untaxed, b.amount_tax, b.amount_total, b.amount_due, b.amount_residual,
              b.match_state, b.reversed_bill_id, b.reason, b.company_id, b.branch_id
         FROM vendor_bills b ${w}
        ORDER BY b.bill_date DESC, b.name DESC NULLS FIRST, b.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    const cf = companyFilter(scope, 'b', 1);
    const [counts] = await conn.query(
      `SELECT count(*) FILTER (WHERE state = 'draft')::int AS drafts,
              count(*) FILTER (WHERE state = 'posted' AND payment_state IN ('not_paid', 'partial'))::int AS to_pay,
              count(*) FILTER (WHERE state = 'posted' AND payment_state IN ('not_paid', 'partial') AND due_date < CURRENT_DATE)::int AS overdue,
              count(*) FILTER (WHERE state = 'posted' AND match_state = 'exception')::int AS exceptions,
              COALESCE(sum(amount_residual) FILTER (WHERE state = 'posted'), 0) AS payable,
              COALESCE(sum(amount_residual) FILTER (WHERE state = 'posted' AND due_date < CURRENT_DATE), 0) AS overdue_amount
         FROM vendor_bills b ${cf ? `WHERE ${cf.sql}` : ''}`,
      cf ? [cf.param] : [],
    );
    const d = today();
    return {
      data: data.map((r) => ({ ...r, days_overdue: r.state === 'posted' && r.payment_state !== 'paid' ? billDaysOverdue(day(r.due_date), d) : 0 })),
      meta: { page, limit, total },
      counts,
    };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    return this.detail(conn, await this.findBill(conn, scope, id));
  }

  private async detail(conn: Queryable, b: Row): Promise<Row> {
    const lines: Row[] = await conn.query(
      `SELECT l.*, p.name AS product_name, p.sku, p.product_type, u.name AS uom_name
         FROM vendor_bill_lines l
         LEFT JOIN products p ON p.id = l.product_id
         LEFT JOIN uoms u ON u.id = l.uom_id
        WHERE l.bill_id = $1 ORDER BY l.sequence, l.created_at`,
      [b.id],
    );
    const payments: Row[] = await conn.query(
      `SELECT id, name, state, payment_date, amount, payment_mode, reference, bank_name, account_number, memo, cancel_reason, created_at
         FROM vendor_bill_payments WHERE bill_id = $1 ORDER BY payment_date, created_at`,
      [b.id],
    );
    // Linked credit and debit notes (shown on the original bill's detail page).
    const linkedNotes: Row[] = await conn.query(
      `SELECT id, name, document_type, state, bill_date, amount_total, amount_residual, reason, created_at
         FROM vendor_bills WHERE reversed_bill_id = $1 ORDER BY created_at`,
      [b.id],
    );
    // When this is a note, fetch the original bill's name for display.
    let reversedBillName: string | null = null;
    if (b.reversed_bill_id) {
      const [orig] = await conn.query(`SELECT name FROM vendor_bills WHERE id = $1`, [b.reversed_bill_id]);
      reversedBillName = orig?.name ?? null;
    }
    let withholdingRate: Row | null = null;
    if (b.withholding_rate_id) {
      const [r] = await conn.query(`SELECT id, code, name, rate, goods_threshold, services_threshold, mor_type FROM withholding_tax_rates WHERE id = $1`, [b.withholding_rate_id]);
      withholdingRate = r ?? null;
    }
    const open = b.state === 'posted' && b.payment_state !== 'paid';
    return {
      ...b, lines, payments, linked_notes: linkedNotes, reversed_bill_name: reversedBillName, withholding_rate: withholdingRate,
      state_label: BILL_STATE_LABELS[b.state as BillState] ?? b.state,
      document_label: BILL_DOCUMENT_LABELS[b.document_type as BillDocumentType] ?? b.document_type,
      payment_state_label: BILL_PAYMENT_STATE_LABELS[b.payment_state as BillPaymentState] ?? b.payment_state,
      match_label: MATCH_STATE_LABELS[b.match_state] ?? b.match_state,
      days_overdue: open ? billDaysOverdue(day(b.due_date), today()) : 0,
    };
  }

  async timelineFor(ctx: CatalogContext, id: string, opts: { limit?: number; before?: string }) {
    const { conn, scope } = await this.open(ctx);
    await this.findBill(conn, scope, id);
    return this.timeline.list(ctx.tenantId, BILL_ENTITY, id, opts);
  }

  async exportCsv(ctx: CatalogContext, q: ListVendorBillsQueryDto): Promise<string> {
    const { data } = await this.list(ctx, { ...q, page: 1, limit: 200 });
    const head = ['Number', 'Vendor', 'Bill reference', 'Bill date', 'Due date', 'Source', 'Status', 'Payment', 'Untaxed', 'Tax', 'Total', 'To pay', 'Currency'];
    const rows = data.map((b: Row) => [b.name ?? 'Draft', b.vendor_name, b.vendor_reference ?? '', day(b.bill_date) ?? '', day(b.due_date) ?? '', b.origin ?? '',
      BILL_STATE_LABELS[b.state as BillState] ?? b.state, BILL_PAYMENT_STATE_LABELS[b.payment_state as BillPaymentState] ?? b.payment_state,
      b.amount_untaxed, b.amount_tax, b.amount_total, b.amount_residual, b.currency]);
    return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
  }

  // ── Writing ────────────────────────────────────────────────────────────────────

  async create(ctx: CatalogContext, dto: CreateVendorBillDto) {
    const { conn, scope } = await this.open(ctx);
    const vendor = await this.vendor(conn, scope, dto.vendor_id);
    if (dto.company_id) assertCompanyAssignable(scope, dto.company_id);
    if (dto.branch_id) assertBranchAssignable(scope, dto.branch_id);
    const priced = await this.priceLines(conn, vendor, dto.lines ?? []);
    const companyId = dto.company_id ?? defaultRecordCompany(scope) ?? null;
    const computed = await this.resolveWithholding(conn, dto.withholding_rate_id, companyId, priced);
    // An amount typed by hand wins over the rate (an override; the rate stays on the bill for reference).
    const withholding = dto.amount_withholding !== undefined ? Number(dto.amount_withholding) : computed.withholding;
    const rateId = computed.rateId;
    const bill = await this.insert(ctx, conn, vendor, {
      vendor_reference: blank(dto.vendor_reference) as string | null, bill_date: dto.bill_date ?? today(),
      payment_terms_days: dto.payment_terms_days ?? Number(vendor.payment_terms_days ?? 0), due_date: dto.due_date ?? null,
      withholding, withholdingRateId: rateId, notes: blank(dto.notes) as string | null, currency: 'ETB',
      company_id: companyId, branch_id: dto.branch_id ?? defaultRecordBranch(scope) ?? null,
      source_model: null, source_id: null, origin: null,
    }, priced);
    await this.record(ctx, bill.id, 'created', `Vendor bill drafted for ${vendor.name}`, { lines: priced.length });
    await this.changed(ctx, conn, bill, 'created');
    return this.get(ctx, bill.id);
  }

  /** A draft made by a module built on Invoicing from its own document (Purchasing: a purchase order). */
  async createFromSource(ctx: CatalogContext, src: BillDraftFromSource) {
    const { conn, scope } = await this.open(ctx);
    const vendor = await this.vendor(conn, scope, src.vendor_id);
    const priced = await this.priceLines(conn, vendor, src.lines);
    const bill = await this.insert(ctx, conn, vendor, {
      vendor_reference: blank(src.vendor_reference) as string | null, bill_date: today(),
      payment_terms_days: src.payment_terms_days ?? Number(vendor.payment_terms_days ?? 0), due_date: null, withholding: 0, withholdingRateId: null,
      notes: blank(src.notes) as string | null, currency: src.currency ?? 'ETB', company_id: src.company_id, branch_id: src.branch_id,
      source_model: src.source_model, source_id: src.source_id, origin: src.origin,
    }, priced);
    await this.record(ctx, bill.id, 'created', `Vendor bill drafted from ${src.origin}`, { lines: priced.length, source_id: src.source_id });
    await this.changed(ctx, conn, bill, 'created');
    return this.get(ctx, bill.id);
  }

  private async insert(
    ctx: CatalogContext, conn: HookConnection, vendor: Row,
    h: { vendor_reference: string | null; bill_date: string; payment_terms_days: number; due_date: string | null; withholding: number; withholdingRateId: string | null;
      notes: string | null; currency: string; company_id: string | null; branch_id: string | null; source_model: string | null; source_id: string | null; origin: string | null },
    lines: StoredBillLine[],
  ): Promise<Row> {
    const actor = ctx.user?.sub ?? null;
    const due = h.due_date ?? billDueDate(h.bill_date, h.payment_terms_days);
    return conn.transaction(async (m) => {
      const [b] = await m.query(
        `INSERT INTO vendor_bills (vendor_id, vendor_name, vendor_tin, vendor_vat_number, vendor_reference, bill_date, due_date, payment_terms_days,
                currency, source_model, source_id, origin, notes, match_state, withholding_rate_id, company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $18)
         RETURNING id, company_id, branch_id, source_model, source_id`,
        [vendor.id, vendor.legal_name || vendor.name, vendor.tin ?? null, vendor.vat_number ?? null, h.vendor_reference, h.bill_date, due,
          h.payment_terms_days, h.currency, h.source_model, h.source_id, h.origin, h.notes, h.source_id ? 'matched' : 'no_order',
          h.withholdingRateId, h.company_id, h.branch_id, actor],
      );
      await this.writeLines(m, b, lines, h.withholding);
      return b;
    });
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateVendorBillDto) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.findBill(conn, scope, id);
    if (b.state !== 'draft') throw new BadRequestException(`${this.label(b)} is ${BILL_STATE_LABELS[b.state as BillState]?.toLowerCase()}; reset it to draft to change it`);
    const vendor = await this.vendor(conn, scope, dto.vendor_id ?? b.vendor_id);
    const repriceLines = dto.lines !== undefined || (dto.vendor_id !== undefined && dto.vendor_id !== b.vendor_id);
    let priced: StoredBillLine[] | null = null;
    if (repriceLines) {
      const input = dto.lines ?? (await this.storedLines(conn, id)).map((l) => ({
        id: l.id, display_type: l.display_type ?? undefined, product_id: l.product_id ?? undefined, name: l.name, quantity: Number(l.quantity),
        unit_price: Number(l.unit_price), discount_percent: Number(l.discount_percent), tax_code: l.tax_code ?? undefined, source_line_id: l.source_line_id ?? undefined,
      }));
      priced = await this.priceLines(conn, vendor, input);
    }
    // Withholding: an amount typed by hand wins; else the bill's rate computes it again when the rate or
    // the lines change; else it stays as it was (bills without a rate keep the amount entered on them).
    const rateId = dto.withholding_rate_id !== undefined ? (dto.withholding_rate_id || null) : (b.withholding_rate_id ?? null);
    let withholding = Number(b.amount_withholding ?? 0);
    if (dto.amount_withholding !== undefined) withholding = Number(dto.amount_withholding);
    else if (rateId && (dto.withholding_rate_id !== undefined || repriceLines)) {
      withholding = (await this.resolveWithholding(conn, rateId, b.company_id, priced ?? await this.storedLinesWithProductType(conn, id))).withholding;
    } else if (dto.withholding_rate_id !== undefined && !rateId) withholding = 0;
    const withholdingChanged = dto.amount_withholding !== undefined || dto.withholding_rate_id !== undefined;
    const sets: string[] = [];
    const params: unknown[] = [id];
    const set = (c: string, v: unknown) => { params.push(v); sets.push(`${c} = $${params.length}`); };
    if (dto.vendor_id !== undefined && dto.vendor_id !== b.vendor_id) {
      set('vendor_id', vendor.id); set('vendor_name', vendor.legal_name || vendor.name); set('vendor_tin', vendor.tin ?? null);
      set('vendor_vat_number', vendor.vat_number ?? null);
    }
    if (dto.vendor_reference !== undefined) set('vendor_reference', blank(dto.vendor_reference));
    if (dto.notes !== undefined) set('notes', blank(dto.notes));
    const billDate = dto.bill_date ?? day(b.bill_date) ?? today();
    const terms = dto.payment_terms_days ?? Number(b.payment_terms_days ?? 0);
    if (dto.bill_date !== undefined) set('bill_date', dto.bill_date);
    if (dto.payment_terms_days !== undefined) set('payment_terms_days', dto.payment_terms_days);
    if (dto.due_date !== undefined) set('due_date', dto.due_date);
    else if (dto.bill_date !== undefined || dto.payment_terms_days !== undefined) set('due_date', billDueDate(billDate, terms));
    if (dto.withholding_rate_id !== undefined) set('withholding_rate_id', dto.withholding_rate_id || null);
    await conn.transaction(async (m) => {
      if (sets.length) {
        params.push(ctx.user?.sub ?? null);
        await m.query(`UPDATE vendor_bills SET ${sets.join(', ')}, updated_by = $${params.length}, updated_at = now() WHERE id = $1`, params);
      }
      if (priced) await this.writeLines(m, b, priced, withholding);
      else if (withholdingChanged) {
        const t = billTotals((await this.storedLines(m, id)) as Parameters<typeof billTotals>[0], withholding);
        await m.query(`UPDATE vendor_bills SET amount_withholding = $2, amount_due = $3, amount_residual = $3, updated_at = now() WHERE id = $1`,
          [id, withholding, t.amount_due]);
      }
    });
    const after = await this.findBill(conn, scope, id);
    await this.timeline.recordChanges(ctx.tenantId, {
      entityType: BILL_ENTITY, entityId: id, moduleKey: 'invoicing', before: b, after,
      fields: { vendor_name: 'Vendor', vendor_reference: 'Bill reference', bill_date: 'Bill date', due_date: 'Due date', payment_terms_days: 'Payment terms (days)',
        amount_withholding: 'Tax withheld', withholding_rate_id: 'Withholding rate', notes: 'Notes', amount_total: 'Total' },
      actorId: ctx.user?.sub, client: ctx.client,
    });
    await this.changed(ctx, conn, after, 'updated');
    return this.detail(conn, after);
  }

  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.findBill(conn, scope, id);
    if (b.state !== 'draft' || b.name) throw new BadRequestException('Only a draft that was never posted is deleted; cancel it instead');
    await conn.query(`DELETE FROM vendor_bills WHERE id = $1`, [id]);
    await this.record(ctx, id, 'deleted', 'Draft bill deleted');
    await this.changed(ctx, conn, b, 'deleted');
    return { id, deleted: true };
  }

  // ── State ──────────────────────────────────────────────────────────────────────

  /**
   * Post a draft: it gets the company's next BILL number (kept when it was posted before). A bill
   * made from another module's document is checked by that module first (Purchasing: the 3-way
   * match with the order and its receipts); differences block posting unless accepted.
   */
  async post(ctx: CatalogContext, id: string, dto: PostVendorBillDto = {}) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.findBill(conn, scope, id);
    const lines = await this.storedLines(conn, id);
    const problem = billPostProblem(b as Parameters<typeof billPostProblem>[0], lines.filter((l) => !l.display_type).length);
    if (problem) throw new BadRequestException(problem);
    // Duplicate vendor reference check applies to regular bills only (credit/debit notes share the reference of their original).
    if ((b.document_type ?? 'BILL') === 'BILL') {
      const [dup] = await conn.query(
        `SELECT name FROM vendor_bills WHERE vendor_id = $1 AND id <> $2 AND state = 'posted' AND document_type = 'BILL' AND lower(trim(vendor_reference)) = lower(trim($3)) LIMIT 1`,
        [b.vendor_id, id, b.vendor_reference],
      );
      if (dup) throw new BadRequestException(`${b.vendor_name}'s invoice ${b.vendor_reference} is already on ${dup.name}`);
    }
    const check = {
      tenantId: ctx.tenantId, ctx, conn, billId: String(b.id), sourceModel: b.source_model ?? null, sourceId: b.source_id ?? null,
      lines: lines.filter((l) => !l.display_type).map((l) => ({ id: String(l.id), name: String(l.name), product_id: l.product_id ?? null,
        source_line_id: l.source_line_id ?? null, quantity: Number(l.quantity), unit_price: Number(l.unit_price), discount_percent: Number(l.discount_percent) })),
      acceptDifferences: !!dto.accept_differences, differences: [] as string[],
    };
    const refusal = await this.hooks.veto('vendor_bill.post', check);
    if (refusal) throw new BadRequestException(refusal);
    const matchState = !b.source_id ? 'no_order' : check.differences.length ? 'exception' : 'matched';
    const note = check.differences.length ? check.differences.join('\n').slice(0, 1000) : null;
    const billDate = day(b.bill_date) ?? today();
    const docType = (b.document_type ?? 'BILL') as string;
    const seqKind: 'BILL' | 'BCRE' | 'BDEB' = docType === 'CRE' ? 'BCRE' : docType === 'DEB' ? 'BDEB' : 'BILL';
    try {
      await conn.transaction(async (m) => {
        const name = b.name ?? (await this.nextNumber(m, b.company_id ?? null, seqKind, billDate));
        await m.query(
          `UPDATE vendor_bills SET name = $2, state = 'posted', posted_at = now(), posted_by = $3, match_state = $4, match_note = $5,
                  due_date = COALESCE(due_date, $6::date), payment_state = $7, amount_residual = $8, updated_by = $3, updated_at = now()
            WHERE id = $1`,
          [id, name, ctx.user?.sub ?? null, matchState, note, billDueDate(billDate, Number(b.payment_terms_days ?? 0)),
            billPaymentState(b.amount_due, b.amount_paid), billResidual(b.amount_due, b.amount_paid)],
        );
        // A posted credit note settles what is still open on its bill; the rest stays on the note.
        if (docType === 'CRE' && b.reversed_bill_id) {
          const [orig] = await m.query(`SELECT id, amount_residual FROM vendor_bills WHERE id = $1 FOR UPDATE`, [b.reversed_bill_id]);
          const applied = orig
            ? Math.max(0, Math.min(Math.round(Number(b.amount_due ?? 0) * 100) / 100, Math.round(Number(orig.amount_residual ?? 0) * 100) / 100))
            : 0;
          const left = Math.round((Number(b.amount_due ?? 0) - applied) * 100) / 100;
          await m.query(
            `UPDATE vendor_bills SET amount_credit_applied = $2, amount_residual = $3, payment_state = $4 WHERE id = $1`,
            [id, applied, left, left <= 0 ? 'paid' : applied > 0 ? 'partial' : 'not_paid'],
          );
          if (orig) await this.refreshPaid(m, orig.id);
        }
      });
    } catch (e) {
      this.rethrow(e);
    }
    const after = await this.findBill(conn, scope, id);
    const docLabel = BILL_DOCUMENT_LABELS[(after.document_type ?? 'BILL') as BillDocumentType] ?? 'Bill';
    await this.record(ctx, id, 'stage_changed', `${docLabel} ${after.name} posted${matchState === 'exception' ? ' with accepted differences' : ''}`,
      note ? { differences: check.differences } : undefined);
    await this.changed(ctx, conn, after, 'posted');
    // When a note is posted, record it on the original bill's timeline too.
    if ((docType === 'CRE' || docType === 'DEB') && b.reversed_bill_id) {
      const kind = docType === 'DEB' ? 'Debit' : 'Credit';
      await this.record(ctx, b.reversed_bill_id, 'note', `${kind} note ${after.name} posted (${Number(after.amount_total ?? 0).toFixed(2)})`);
    }
    return this.detail(conn, after);
  }

  async resetToDraft(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.findBill(conn, scope, id);
    const problem = billResetProblem(b as Parameters<typeof billResetProblem>[0]);
    if (problem) throw new BadRequestException(problem);
    await conn.query(`UPDATE vendor_bills SET state = 'draft', posted_at = NULL, posted_by = NULL, updated_by = $2, updated_at = now() WHERE id = $1`,
      [id, ctx.user?.sub ?? null]);
    const after = await this.findBill(conn, scope, id);
    await this.record(ctx, id, 'stage_changed', `${this.label(b)} back to draft`);
    await this.changed(ctx, conn, after, 'reset');
    return this.detail(conn, after);
  }

  async cancel(ctx: CatalogContext, id: string, dto: CancelVendorBillDto = {}) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.findBill(conn, scope, id);
    const problem = billCancelProblem(b as Parameters<typeof billCancelProblem>[0]);
    if (problem) throw new BadRequestException(problem);
    if (b.state === 'posted' && b.document_type !== 'CRE') {
      const [n] = await conn.query(
        `SELECT count(*)::int AS n FROM vendor_bills WHERE reversed_bill_id = $1 AND document_type = 'CRE' AND state = 'posted'`, [id]);
      if (Number(n?.n ?? 0) > 0) throw new BadRequestException('Cancel the credit notes posted against this bill first');
    }
    await conn.transaction(async (m) => {
      await m.query(
        `UPDATE vendor_bills SET state = 'cancel', cancelled_at = now(), cancel_reason = $2, updated_by = $3, updated_at = now() WHERE id = $1`,
        [id, blank(dto.reason), ctx.user?.sub ?? null],
      );
      // A cancelled credit note no longer settles its bill.
      if (b.document_type === 'CRE' && b.reversed_bill_id) {
        await m.query(`UPDATE vendor_bills SET amount_credit_applied = 0 WHERE id = $1`, [id]);
        await this.refreshPaid(m, b.reversed_bill_id);
      }
    });
    const after = await this.findBill(conn, scope, id);
    await this.record(ctx, id, 'stage_changed', `${this.label(b)} cancelled${dto.reason ? `: ${dto.reason}` : ''}`);
    await this.changed(ctx, conn, after, 'cancelled');
    return this.detail(conn, after);
  }

  /** A cancelled bill back to draft. */
  async setDraft(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.findBill(conn, scope, id);
    if (b.state !== 'cancel') throw new BadRequestException('Only a cancelled bill goes back to draft this way');
    await conn.query(
      `UPDATE vendor_bills SET state = 'draft', cancelled_at = NULL, cancel_reason = NULL, posted_at = NULL, posted_by = NULL, updated_by = $2, updated_at = now()
        WHERE id = $1`,
      [id, ctx.user?.sub ?? null],
    );
    const after = await this.findBill(conn, scope, id);
    await this.record(ctx, id, 'stage_changed', `${this.label(b)} back to draft`);
    await this.changed(ctx, conn, after, 'reset');
    return this.detail(conn, after);
  }

  // ── Credit & Debit Notes ───────────────────────────────────────────────────────

  /**
   * Create a draft vendor credit note for a posted bill (return / price correction).
   * Copies the bill header via INSERT...SELECT with `document_type='CRE'` and
   * `reversed_bill_id` pointing at the original. Lines are copied in full (the
   * user edits quantities on the draft). On posting, the credit reduces the
   * original bill's `amount_residual`.
   */
  async creditNote(ctx: CatalogContext, id: string, dto: CreateVendorCreditNoteDto) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.findBill(conn, scope, id);
    const problem = billCreditNoteProblem(b as Parameters<typeof billCreditNoteProblem>[0], dto.reason);
    if (problem) throw new BadRequestException(problem);
    const actor = ctx.user?.sub ?? null;
    const reason = String(dto.reason).trim();
    const noteId = await conn.transaction(async (m) => {
      const [note] = await m.query(
        `INSERT INTO vendor_bills
           (document_type, vendor_id, vendor_name, vendor_tin, vendor_vat_number, vendor_reference, bill_date, due_date, payment_terms_days,
            currency, source_model, source_id, origin, reversed_bill_id, reason, match_state, withholding_rate_id,
            company_id, branch_id, created_by, updated_by)
         SELECT 'CRE', vendor_id, vendor_name, vendor_tin, vendor_vat_number, vendor_reference, $2::date, $2::date, 0,
                currency, source_model, source_id, name, id, $3, match_state, withholding_rate_id,
                company_id, branch_id, $4, $4
           FROM vendor_bills WHERE id = $1
         RETURNING id, company_id, branch_id`,
        [id, today(), reason, actor],
      );
      // Copy lines in full (user edits the draft to adjust quantities/prices for the reversal).
      await m.query(
        `INSERT INTO vendor_bill_lines
           (bill_id, sequence, display_type, product_id, name, uom_id, quantity, unit_price, discount_percent,
            tax_code, pre_tax_value, tax_amount, total, source_line_id, company_id, branch_id)
         SELECT $2, sequence, display_type, product_id, name, uom_id, quantity, unit_price, discount_percent,
                tax_code, pre_tax_value, tax_amount, total, source_line_id, company_id, branch_id
           FROM vendor_bill_lines WHERE bill_id = $1 ORDER BY sequence, created_at`,
        [id, note.id],
      );
      // Copy totals from the original.
      await m.query(
        `UPDATE vendor_bills SET amount_untaxed = o.amount_untaxed, amount_tax = o.amount_tax, amount_total = o.amount_total,
                amount_withholding = o.amount_withholding, amount_due = o.amount_due, amount_residual = o.amount_due
           FROM vendor_bills o WHERE vendor_bills.id = $1 AND o.id = $2`,
        [note.id, id],
      );
      return String(note.id);
    });
    await this.record(ctx, noteId, 'created', `Draft credit note for ${this.label(b)}: ${reason}`);
    await this.record(ctx, id, 'note', `Credit note drafted: ${reason}`);
    const noteRow = await this.findBill(conn, scope, noteId);
    await this.changed(ctx, conn, noteRow, 'created');
    return this.detail(conn, noteRow);
  }

  /**
   * Create a draft vendor debit note for a posted bill (additional charges from the vendor).
   * Copies the bill header with `document_type='DEB'` and `reversed_bill_id`. Lines are copied
   * at price 0 when `copy_lines` is set (user fills in the extra charges); otherwise it is empty.
   */
  async debitNote(ctx: CatalogContext, id: string, dto: CreateVendorDebitNoteDto) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.findBill(conn, scope, id);
    const problem = billDebitNoteProblem(b as Parameters<typeof billDebitNoteProblem>[0], dto.reason);
    if (problem) throw new BadRequestException(problem);
    const actor = ctx.user?.sub ?? null;
    const reason = String(dto.reason).trim();
    const billDate = today();
    const noteId = await conn.transaction(async (m) => {
      const [note] = await m.query(
        `INSERT INTO vendor_bills
           (document_type, vendor_id, vendor_name, vendor_tin, vendor_vat_number, vendor_reference, bill_date, due_date, payment_terms_days,
            currency, source_model, source_id, origin, reversed_bill_id, reason, match_state, withholding_rate_id,
            company_id, branch_id, created_by, updated_by)
         SELECT 'DEB', vendor_id, vendor_name, vendor_tin, vendor_vat_number, vendor_reference, $2::date, $5::date, payment_terms_days,
                currency, source_model, source_id, name, id, $3, match_state, NULL,
                company_id, branch_id, $4, $4
           FROM vendor_bills WHERE id = $1
         RETURNING id, company_id, branch_id`,
        [id, billDate, reason, actor, billDueDate(billDate, Number(b.payment_terms_days ?? 0))],
      );
      // Copy lines at price 0 when requested (user fills in extra charges on the draft).
      if (dto.copy_lines) {
        await m.query(
          `INSERT INTO vendor_bill_lines
             (bill_id, sequence, display_type, product_id, name, uom_id, quantity, unit_price, discount_percent,
              tax_code, pre_tax_value, tax_amount, total, source_line_id, company_id, branch_id)
           SELECT $2, sequence, display_type, product_id, name, uom_id, quantity, 0, 0,
                  tax_code, 0, 0, 0, NULL, company_id, branch_id
             FROM vendor_bill_lines WHERE bill_id = $1 ORDER BY sequence, created_at`,
          [id, note.id],
        );
      }
      return String(note.id);
    });
    await this.record(ctx, noteId, 'created', `Draft debit note for ${this.label(b)}: ${reason}`);
    await this.record(ctx, id, 'note', `Debit note drafted: ${reason}`);
    const noteRow = await this.findBill(conn, scope, noteId);
    await this.changed(ctx, conn, noteRow, 'created');
    return this.detail(conn, noteRow);
  }

  // ── Payments ───────────────────────────────────────────────────────────────────

  /**
   * What is still open on a bill: its total less payments and the posted credit notes settled
   * against it. A credit note's own open amount is what it has not settled (a refund to come, or
   * credit for another bill), so it is never shown as something to pay.
   */
  private async refreshPaid(m: Queryable, billId: string) {
    const [b] = await m.query(`SELECT amount_due, document_type, reversed_bill_id FROM vendor_bills WHERE id = $1`, [billId]);
    const [p] = await m.query(`SELECT COALESCE(sum(amount), 0) AS paid FROM vendor_bill_payments WHERE bill_id = $1 AND state = 'posted'`, [billId]);
    const paid = Number(p?.paid ?? 0);
    const [c] = await m.query(
      `SELECT COALESCE(sum(amount_credit_applied), 0) AS credited FROM vendor_bills
        WHERE reversed_bill_id = $1 AND document_type = 'CRE' AND state = 'posted'`,
      [billId],
    );
    const settled = paid + Number(c?.credited ?? 0);
    await m.query(
      `UPDATE vendor_bills SET amount_paid = $2, amount_residual = $3, payment_state = $4, updated_at = now() WHERE id = $1`,
      [billId, paid, billResidual(b.amount_due, settled), billPaymentState(b.amount_due, settled)],
    );
  }

  async registerPayment(ctx: CatalogContext, id: string, dto: RegisterBillPaymentDto) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.findBill(conn, scope, id);
    const problem = billPaymentProblem(dto.amount, b.amount_residual, b.state);
    if (problem) throw new BadRequestException(problem);
    let paid: { id: string; name: string } | null = null;
    try {
      await conn.transaction(async (m) => {
        paid = await this.insertPayment(m, ctx, b, dto, null);
      });
    } catch (e) {
      this.rethrow(e);
    }
    const certWarning = await this.afterPayment(ctx, conn, b, paid!, dto.amount);
    const detail = await this.detail(conn, await this.findBill(conn, scope, id));
    return certWarning ? { ...detail, warning: certWarning } : detail;
  }

  /** The bills a batch pays, checked as the person may see them (Payment batches). */
  async billsForPayment(ctx: CatalogContext, ids: string[]): Promise<{ conn: HookConnection; bills: Row[] }> {
    const { conn, scope } = await this.open(ctx);
    const bills: Row[] = [];
    for (const id of ids) bills.push(await this.findBill(conn, scope, id));
    return { conn, bills };
  }

  /**
   * Inside the caller's transaction: locks the bill, checks the amount against what is still due,
   * numbers the payment (BPAY) and stores it. A batch pays all its bills in one transaction.
   */
  async insertPayment(m: Queryable, ctx: CatalogContext, b: Row, dto: RegisterBillPaymentDto, batchId: string | null): Promise<{ id: string; name: string }> {
    const [locked] = await m.query(`SELECT amount_residual, state FROM vendor_bills WHERE id = $1 FOR UPDATE`, [b.id]);
    const again = billPaymentProblem(dto.amount, locked?.amount_residual ?? 0, locked?.state ?? b.state);
    if (again) throw new BadRequestException(b.name ? `${b.name}: ${again}` : again);
    const date = dto.payment_date ?? today();
    const name = await this.nextNumber(m, b.company_id ?? null, 'BPAY', date);
    const [pay] = await m.query(
      `INSERT INTO vendor_bill_payments (bill_id, name, payment_date, amount, payment_mode, reference, bank_name, account_number, memo,
              company_id, branch_id, created_by, batch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
      [b.id, name, date, dto.amount, dto.payment_mode ?? 'Local Bank Transfer', blank(dto.reference), blank(dto.bank_name), blank(dto.account_number),
        blank(dto.memo), b.company_id ?? null, b.branch_id ?? null, ctx.user?.sub ?? null, batchId],
    );
    await this.refreshPaid(m, b.id);
    return { id: pay?.id, name };
  }

  /** After the payment is saved: the withholding certificate (when tax was withheld), the timeline and the hook. Returns a warning, or null. */
  async afterPayment(ctx: CatalogContext, conn: HookConnection, b: Row, paid: { id: string; name: string }, amount: number | string): Promise<string | null> {
    let certWarning: string | null = null;
    const whtAmount = Number(b.amount_withholding ?? 0);
    const needsCert = whtAmount > 0 && !b.withholding_certificate_id && paid.id;
    if (needsCert) {
      try {
        const rate = await this.lookupWithholdingRate(conn as unknown as Queryable, b.withholding_rate_id, b.company_id);
        const cert = await this.certs.create(ctx, {
          vendor_bill_id: b.id,
          bill_payment_id: paid.id,
          invoice_irn: b.vendor_invoice_irn ?? '',
          withhold_type: rate.mor_type ?? 'TWHT',
          withhold_rate: rate.rate,
          pre_tax_amount: Number(b.amount_untaxed ?? b.amount_total ?? 0),
          withholding_amount: whtAmount,
        });
        await conn.query(`UPDATE vendor_bills SET withholding_certificate_id = $1 WHERE id = $2`, [cert.id, b.id]);
        this.logger.log(`Auto-created withholding certificate ${cert.certificate_number} for bill ${this.label(b)}`);
      } catch (e) {
        certWarning = `Withholding certificate could not be created: ${(e as Error).message}`;
        this.logger.warn(`${certWarning} (bill ${b.id}, payment ${paid.name})`);
      }
    }
    const [after] = await conn.query(`SELECT * FROM vendor_bills WHERE id = $1`, [b.id]);
    await this.record(ctx, b.id, 'note', `Payment ${paid.name} of ${Number(amount).toFixed(2)} ${b.currency} registered${whtAmount > 0 ? ` (withholding: ${whtAmount.toFixed(2)})` : ''}`);
    await this.changed(ctx, conn, after ?? b, 'paid');
    return certWarning;
  }

  // ── Withholding helpers ───────────────────────────────────────────────────────

  private async lookupWithholdingRate(conn: Queryable, rateId: string | null | undefined, companyId: string | null): Promise<WithholdingRateInfo & { mor_type: string; id: string | null }> {
    if (rateId) {
      const [r] = await conn.query(`SELECT id, rate, goods_threshold, services_threshold, mor_type FROM withholding_tax_rates WHERE id = $1 AND is_active = true`, [rateId]);
      if (r) return { id: r.id, rate: Number(r.rate), goods_threshold: Number(r.goods_threshold), services_threshold: Number(r.services_threshold), mor_type: String(r.mor_type ?? 'TWHT') };
    }
    const [def] = await conn.query(
      `SELECT id, rate, goods_threshold, services_threshold, mor_type FROM withholding_tax_rates WHERE is_default = true AND is_active = true AND company_id IS NOT DISTINCT FROM $1 LIMIT 1`,
      [companyId],
    );
    if (def) return { id: def.id, rate: Number(def.rate), goods_threshold: Number(def.goods_threshold), services_threshold: Number(def.services_threshold), mor_type: String(def.mor_type ?? 'TWHT') };
    const [any] = await conn.query(`SELECT id, rate, goods_threshold, services_threshold, mor_type FROM withholding_tax_rates WHERE is_default = true AND is_active = true LIMIT 1`);
    if (any) return { id: any.id, rate: Number(any.rate), goods_threshold: Number(any.goods_threshold), services_threshold: Number(any.services_threshold), mor_type: String(any.mor_type ?? 'TWHT') };
    return { id: null, rate: 3, goods_threshold: 20000, services_threshold: 10000, mor_type: 'TWHT' };
  }

  /** Resolve withholding for a bill: look up the rate then compute from goods/services thresholds. */
  private async resolveWithholding(
    conn: Queryable, rateId: string | null | undefined, companyId: string | null,
    lines: Array<{ display_type?: string | null; pre_tax_value: number | string; product_type?: string | null }>,
  ): Promise<{ withholding: number; rateId: string | null }> {
    if (!rateId) return { withholding: 0, rateId: null };
    const rate = await this.lookupWithholdingRate(conn, rateId, companyId);
    return { withholding: computeWithholding(rate, lines), rateId: rate.id };
  }

  /** Lines with product_type joined in, for threshold computation on update without repricing. */
  private async storedLinesWithProductType(conn: Queryable, billId: string): Promise<Array<{ display_type: string | null; pre_tax_value: number; product_type: string | null }>> {
    const rows: Row[] = await conn.query(
      `SELECT l.display_type, l.pre_tax_value, p.product_type
         FROM vendor_bill_lines l LEFT JOIN products p ON p.id = l.product_id
        WHERE l.bill_id = $1 ORDER BY l.sequence`,
      [billId],
    );
    return rows.map((r) => ({ display_type: r.display_type, pre_tax_value: Number(r.pre_tax_value), product_type: r.product_type ?? null }));
  }

  /** Inside the caller's transaction: cancels one posted payment and recomputes its bill (a batch cancels all of its payments at once). */
  async voidPayment(m: Queryable, paymentId: string, billId: string, reason: string | null) {
    await m.query(`UPDATE vendor_bill_payments SET state = 'cancel', cancelled_at = now(), cancel_reason = $2, updated_at = now() WHERE id = $1 AND state = 'posted'`,
      [paymentId, blank(reason)]);
    await this.refreshPaid(m, billId);
  }

  /** After payments were cancelled: the bill's timeline and the hook. */
  async afterPaymentCancelled(ctx: CatalogContext, conn: HookConnection, billId: string, paymentName: string, reason: string | null) {
    const [after] = await conn.query(`SELECT * FROM vendor_bills WHERE id = $1`, [billId]);
    await this.record(ctx, billId, 'note', `Payment ${paymentName} cancelled${reason ? `: ${reason}` : ''}`);
    if (after) await this.changed(ctx, conn, after, 'payment_cancelled');
  }

  async cancelPayment(ctx: CatalogContext, paymentId: string, dto: CancelBillPaymentDto = {}) {
    const { conn, scope } = await this.open(ctx);
    const [p] = await conn.query(`SELECT * FROM vendor_bill_payments WHERE id = $1`, [paymentId]);
    if (!p) throw new NotFoundException('That payment was not found');
    const b = await this.findBill(conn, scope, p.bill_id);
    if (p.state === 'cancel') throw new BadRequestException(`${p.name} is already cancelled`);
    await conn.transaction(async (m) => {
      await m.query(`UPDATE vendor_bill_payments SET state = 'cancel', cancelled_at = now(), cancel_reason = $2, updated_at = now() WHERE id = $1`,
        [paymentId, blank(dto.reason)]);
      await this.refreshPaid(m, b.id);
    });
    const after = await this.findBill(conn, scope, b.id);
    await this.record(ctx, b.id, 'note', `Payment ${p.name} cancelled${dto.reason ? `: ${dto.reason}` : ''}`);
    await this.changed(ctx, conn, after, 'payment_cancelled');
    return this.detail(conn, after);
  }
}
