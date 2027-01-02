import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService, type HookConnection } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import {
  assertBranchAssignable, assertCompanyAssignable, companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible,
  resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';
import { TaxClient } from './tax.client';
import { EimsService } from './eims/eims.service';
import {
  CANCEL_REASONS, DOCUMENT_LABELS, PAYMENT_MODES, PAYMENT_STATE_LABELS, STATE_LABELS, buyerSnapshot, cancelProblem, coverage, creditEverything, debitZeroLinesProblem, discountShare, fixedDiscountProblem, fixedDiscountValue, creditNoteProblem, creditableAmounts, creditableQuantities, debitNoteProblem,
  daysOverdue, defaultTransactionType, dueDate, formatNumber, invoiceAmounts, linesProblem, paymentProblem, paymentState, paymentTerm,
  buyerProblem, postProblem, resetProblem, residual, sellerIsGovernment, transactionTypeProblem,
  type DocumentType, type InvoiceState, type PaymentState, type TaxResult, type TransactionType,
} from './invoicing.rules';
import type {
  CancelInvoiceDto, CancelPaymentDto, CreateCreditNoteDto, CreateDebitNoteDto, CreateInvoiceDto, DraftFromSource, InvoiceLineDto, ListInvoicesQueryDto, ListPaymentsQueryDto,
  RegisterPaymentDto, UpdateInvoiceDto, UpdateInvoicingSettingsDto,
} from './invoicing.dto';
import { dayText } from '../../common/dates/day-text';

type Row = Record<string, any>;

export const ENTITY = { invoice: 'invoice', payment: 'invoice_payment', settings: 'invoicing_settings' } as const;
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);
const today = () => new Date().toISOString().slice(0, 10);
const n2 = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;

const HEADER = ['transaction_type', 'invoice_date', 'payment_terms_days', 'due_date', 'payment_mode', 'customer_reference', 'contract_number',
  'salesperson_id', 'notes', 'terms'] as const;
const LABELS: Record<string, string> = {
  transaction_type: 'Transaction type', invoice_date: 'Invoice date', payment_terms_days: 'Payment terms (days)', due_date: 'Due date',
  payment_mode: 'Payment mode', customer_reference: 'Customer reference', contract_number: 'Contract', salesperson_id: 'Salesperson',
  notes: 'Notes', terms: 'Terms and conditions', customer_name: 'Customer',
};

/** A line ready to store: the product snapshot, the price and, once taxed, its figures. */
interface StoredLine {
  display_type: 'section' | 'note' | null;
  product_id: string | null;
  name: string;
  item_code: string | null;
  invoice_description: string | null;
  uom_id: string | null;
  unit_code: string | null;
  nature_of_supply: string | null;
  harmonization_code: string | null;
  tax_code: string | null;
  excise_rate: number;
  quantity: number;
  unit_price: number;
  discount_percent: number;
  /** A fixed discount as typed (then discount_percent is only what it comes to, for display). */
  discount_fixed?: number | null;
  source_line_id: string | null;
  reversed_line_id?: string | null;
  /** A credit by amount: the goods stay with the customer (no units back for stock, returns or orders). */
  price_adjustment?: boolean;
  figures?: TaxResult['lines'][number];
}

export type InvoiceChange = 'created' | 'updated' | 'posted' | 'reset' | 'cancelled' | 'deleted' | 'paid' | 'payment_cancelled' | 'credited';

/** A receipt still to go to MoR: posted, not store credit (never sent), and waiting, refused or failed. */
export const PAYMENT_NOT_SENT_SQL = `p.state = 'posted' AND p.payment_mode <> 'Store Credit' AND p.eims_status IN ('ready', 'pending', 'queued', 'refused', 'failed')`;

/**
 * Customer invoices, credit notes and payments (featureslist §4 and §39; Odoo Invoicing).
 *
 * A draft holds a customer, lines with the product's MoR fields snapshotted (rule 28) and figures
 * from the one tax calculator (rule 8). Posting gives it the company's next number and fixes it;
 * from then on corrections are credit notes. Payments are MoR sales receipts (CRV): more than
 * zero, never more than what is due, and a payment is cancelled, never edited or deleted.
 *
 * Modules built on Invoicing make drafts from their documents with `createFromSource` and follow
 * them on the `invoice.changed` hook (Sales updates its order's invoiced quantities); Invoicing
 * never reads their tables. E-invoicing (MoR registration) plugs into `post` in the next step.
 */
@Injectable()
export class InvoicesService {
  private readonly logger = new Logger('InvoicesService');

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly taxes: TaxClient,
    private readonly hooks: ModuleHooksService,
    @Optional() private readonly eims?: EimsService,
  ) {}

  /** The person's name as MoR's CashierName. */
  private async userName(conn: Queryable, id: string | null | undefined): Promise<string | null> {
    if (!id) return null;
    const [u] = await conn.query(`SELECT full_name FROM users WHERE id = $1`, [id]).catch(() => []);
    return u?.full_name ? String(u.full_name) : null;
  }

  // ── Plumbing ───────────────────────────────────────────────────────────────────

  async open(ctx: CatalogContext): Promise<{ conn: HookConnection; scope: CompanyScope }> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private async findInvoice(conn: Queryable, scope: CompanyScope, id: string, lock = false): Promise<Row> {
    const [inv] = await conn.query(`SELECT * FROM invoices WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
    if (!inv || !isVisible(scope, inv.company_id, inv.branch_id)) throw new NotFoundException('That invoice was not found');
    return inv;
  }

  private label(inv: Row) {
    return inv.name ?? `Draft ${DOCUMENT_LABELS[inv.document_type as DocumentType]?.toLowerCase() ?? 'invoice'}`;
  }

  private record(ctx: CatalogContext, id: string, eventType: 'created' | 'updated' | 'deleted' | 'stage_changed' | 'note', summary: string, payload?: Row) {
    return this.timeline.record(ctx.tenantId, {
      entityType: ENTITY.invoice, entityId: id, eventType, moduleKey: 'invoicing', summary, payload, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  private async changed(ctx: CatalogContext, conn: HookConnection, inv: Row, change: InvoiceChange) {
    await this.hooks.notify('invoice.changed', {
      tenantId: ctx.tenantId, ctx, conn, invoiceId: String(inv.id), documentType: inv.document_type, change,
      sourceModel: inv.source_model ?? null, sourceId: inv.source_id ?? null,
    });
  }

  /** The company's next number for a kind of document and year (INV/2026/00001). */
  private async nextNumber(conn: Queryable, companyId: string | null, kind: 'INV' | 'CRE' | 'DEB' | 'PAY', day: string): Promise<string> {
    const year = Number(day.slice(0, 4));
    const fallback = { INV: 'INV', CRE: 'RINV', DEB: 'DINV', PAY: 'PAY' }[kind];
    const [row] = await conn.query(
      `INSERT INTO invoice_sequences (kind, prefix, year, next_number, company_id)
       -- Explicit casts: $1 is both a value and a comparison, which PostgreSQL 16 refuses untyped.
       VALUES ($1::varchar, COALESCE((SELECT s.prefix FROM invoice_sequences s WHERE s.kind = $1::varchar AND s.company_id IS NULL AND s.year = 0 LIMIT 1), $4::varchar), $2::int, 2, $3::uuid)
       ON CONFLICT (kind, year, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET next_number = invoice_sequences.next_number + 1, updated_at = now()
       RETURNING prefix, next_number - 1 AS n`,
      [kind, year, companyId, fallback],
    );
    return formatNumber(String(row?.prefix ?? fallback), year, Number(row?.n ?? 1));
  }

  /** Invoicing settings for a company: its own row, else the shared row, else the defaults. */
  async settingsFor(conn: Queryable, companyId: string | null): Promise<Row> {
    let s: Row | undefined;
    if (companyId) s = (await conn.query(`SELECT * FROM invoicing_settings WHERE company_id = $1 LIMIT 1`, [companyId]))[0];
    if (!s) s = (await conn.query(`SELECT * FROM invoicing_settings WHERE company_id IS NULL LIMIT 1`))[0];
    return s ?? { default_payment_mode: 'CASH', default_terms: null, payment_instructions: null };
  }

  private async customer(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [c] = await conn.query(
      `SELECT id, name, legal_name, tin, vat_number, phone, mobile, email, region, city, subcity, woreda, sub_tin, zone, kebele, house_number,
              is_customer, is_active, payment_terms_days, company_id
         FROM contacts WHERE id = $1`,
      [id],
    );
    if (!c || !isVisible(scope, c.company_id)) throw new NotFoundException('That customer was not found');
    if (c.is_active === false) throw new BadRequestException(`${c.name} is archived; restore the contact first`);
    return c;
  }

  private async buyer(conn: Queryable, c: Row) {
    const codes: Row[] = await conn.query(`SELECT code, name FROM eims_codes WHERE list_name = 'region'`).catch(() => []);
    return buyerSnapshot(c, codes.map((x) => ({ code: String(x.code), name: String(x.name) })));
  }

  private async checkUser(conn: Queryable, id: string | null | undefined): Promise<string | null> {
    if (!id) return null;
    const [u] = await conn.query(`SELECT id, full_name FROM users WHERE id = $1 AND COALESCE(is_active, true)`, [id]);
    if (!u) throw new BadRequestException('That salesperson is not an active user');
    return u.full_name ? String(u.full_name).slice(0, 100) : null;
  }

  // ── Lines and taxes ────────────────────────────────────────────────────────────

  /** Snapshot each product's invoice fields; a line without a price takes the product's sales price. */
  private async snapshotLines(conn: Queryable, scope: CompanyScope, lines: InvoiceLineDto[]): Promise<StoredLine[]> {
    const withPrices = lines.map((l) => l);
    const ids = [...new Set(lines.filter((l) => !l.display_type && l.product_id).map((l) => l.product_id as string))];
    const products: Row[] = ids.length ? await conn.query(
      `SELECT p.id, p.name, p.has_variants, p.is_active, p.can_be_sold, p.company_id, p.branch_id, p.item_code, p.sales_price,
              p.tax_code, COALESCE(p.excise_rate, c.excise_rate, 0) AS excise_rate, COALESCE(p.invoice_description, p.name) AS invoice_description,
              p.nature_of_supply, p.harmonization_code, p.uom_id, u.mor_code
         FROM products p
         LEFT JOIN product_categories c ON c.id = p.category_id
         LEFT JOIN uoms u ON u.id = p.uom_id
        WHERE p.id = ANY($1::uuid[])`,
      [ids],
    ) : [];
    const byId = new Map(products.map((p) => [String(p.id), p]));
    for (const l of withPrices) {
      if (!l.display_type && (l.unit_price === undefined || l.unit_price === null)) {
        const p = byId.get(String(l.product_id));
        if (p) l.unit_price = Math.round(Number(p.sales_price ?? 0) * 100) / 100;
      }
    }
    const problem = linesProblem(withPrices);
    if (problem) throw new BadRequestException(problem);
    return withPrices.map((l, i) => {
      if (l.display_type) {
        return { display_type: l.display_type, product_id: null, name: String(l.name ?? '').trim(), item_code: null, invoice_description: null,
          uom_id: null, unit_code: null, nature_of_supply: null, harmonization_code: null, tax_code: null, excise_rate: 0, quantity: 0,
          unit_price: 0, discount_percent: 0, source_line_id: null };
      }
      const p = byId.get(String(l.product_id));
      if (!p || !isVisible(scope, p.company_id, p.branch_id)) throw new BadRequestException(`Line ${i + 1}: that product was not found in your company or branch`);
      if (p.has_variants) throw new BadRequestException(`Line ${i + 1}: "${p.name}" has variants; choose one of them`);
      if (p.is_active === false) throw new BadRequestException(`Line ${i + 1}: "${p.name}" is archived`);
      const text = String(l.name ?? '').trim() || String(p.invoice_description ?? p.name);
      const discountProblem = fixedDiscountProblem(l.discount_amount, l.discount_percent, Number(l.quantity), Number(l.unit_price), i + 1);
      if (discountProblem) throw new BadRequestException(discountProblem);
      const fixed = fixedDiscountValue(l.discount_amount);
      return {
        display_type: null, product_id: String(p.id), name: text, item_code: p.item_code ?? null, invoice_description: text.slice(0, 100),
        uom_id: p.uom_id ?? null, unit_code: p.mor_code ?? null, nature_of_supply: p.nature_of_supply ?? null,
        harmonization_code: p.harmonization_code ?? null, tax_code: String(p.tax_code ?? 'VAT15'), excise_rate: Number(p.excise_rate ?? 0),
        quantity: Number(l.quantity), unit_price: Number(l.unit_price),
        discount_percent: fixed === null ? Number(l.discount_percent ?? 0) : discountShare(fixed, Number(l.quantity), Number(l.unit_price)),
        discount_fixed: fixed, source_line_id: null,
      };
    });
  }

  /** Taxes and totals from the calculation service; null when it cannot be reached. */
  private async tax(ctx: CatalogContext, transactionType: TransactionType, lines: StoredLine[]): Promise<TaxResult | null> {
    const products = lines.filter((l) => !l.display_type);
    try {
      const res = await this.taxes.calculate(ctx.tenantId, transactionType, products.map((l) => ({
        quantity: l.quantity, unit_price: l.unit_price, excise_rate: l.excise_rate, tax_code: l.tax_code as string,
        // A fixed discount goes to the engine as the amount typed (exact cents); else the percent.
        ...(l.discount_fixed !== null && l.discount_fixed !== undefined && Number(l.discount_fixed) > 0
          ? { discount_percent: 0, discount_amount: Number(l.discount_fixed) } : { discount_percent: l.discount_percent }),
      })));
      products.forEach((l, i) => { l.figures = res.lines[i]; });
      return res;
    } catch (e) {
      if (e instanceof ServiceUnavailableException) return null;
      throw e;
    }
  }

  /** The buyer's address fields MoR and the printed invoice use. */
  private async writeAddress(m: Queryable, invoiceId: string, b: Row) {
    await m.query(
      `UPDATE invoices SET customer_sub_tin = $1, customer_zone = $2, customer_kebele = $3, customer_house_number = $4 WHERE id = $5`,
      [b.customer_sub_tin ?? null, b.customer_zone ?? null, b.customer_kebele ?? null, b.customer_house_number ?? null, invoiceId],
    );
  }

  private async writeLines(m: Queryable, invoiceId: string, lines: StoredLine[]) {
    await m.query(`DELETE FROM invoice_lines WHERE invoice_id = $1`, [invoiceId]);
    for (const [i, l] of lines.entries()) {
      const f = l.figures;
      await m.query(
        `INSERT INTO invoice_lines
           (invoice_id, sequence, display_type, product_id, name, item_code, invoice_description, uom_id, unit_code, nature_of_supply,
            harmonization_code, tax_code, excise_rate, quantity, unit_price, discount_percent,
            line_total, discount_amount, excise_amount, pre_tax_value, tax_amount, total, source_line_id, reversed_line_id, price_adjustment, discount_fixed)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26)`,
        [invoiceId, (i + 1) * 10, l.display_type, l.product_id, l.name, l.item_code, l.invoice_description, l.uom_id, l.unit_code,
          l.nature_of_supply, l.harmonization_code, l.tax_code, l.excise_rate, l.quantity, l.unit_price, l.discount_percent,
          f?.line_total ?? 0, f?.discount_amount ?? 0, f?.excise_amount ?? 0, f?.pre_tax_value ?? 0, f?.tax_amount ?? 0, f?.total ?? 0,
          l.source_line_id ?? null, l.reversed_line_id ?? null, !!l.price_adjustment,
          l.discount_fixed !== null && l.discount_fixed !== undefined && Number(l.discount_fixed) > 0 ? Number(l.discount_fixed) : null],
      );
    }
  }

  private async writeTotals(m: Queryable, invoiceId: string, res: TaxResult | null, actor: string | null) {
    if (!res) {
      await m.query(`UPDATE invoices SET totals_stale = true, updated_by = $1, updated_at = now() WHERE id = $2`, [actor, invoiceId]);
      return;
    }
    const a = invoiceAmounts(res.totals);
    await m.query(
      `UPDATE invoices SET amount_total_lines = $1, amount_discount = $2, amount_excise = $3, amount_untaxed = $4, amount_tax = $5,
              amount_total = $6, amount_vat_withheld = $7, amount_income_withholding = $8, amount_due = $9,
              amount_residual = GREATEST(0, $9::numeric - amount_paid - amount_credited), totals_stale = false, updated_by = $10, updated_at = now()
        WHERE id = $11`,
      [a.amount_total_lines, a.amount_discount, a.amount_excise, a.amount_untaxed, a.amount_tax, a.amount_total, a.amount_vat_withheld,
        a.amount_income_withholding, a.amount_due, actor, invoiceId],
    );
  }

  private async storedLines(conn: Queryable, invoiceId: string): Promise<Row[]> {
    return conn.query(`SELECT * FROM invoice_lines WHERE invoice_id = $1 ORDER BY sequence, created_at`, [invoiceId]);
  }

  /** Stored lines as they are (snapshot kept), for taxing again. */
  private asStored(rows: Row[]): StoredLine[] {
    return rows.map((l) => ({
      display_type: l.display_type ?? null, product_id: l.product_id ?? null, name: l.name, item_code: l.item_code ?? null,
      invoice_description: l.invoice_description ?? null, uom_id: l.uom_id ?? null, unit_code: l.unit_code ?? null,
      nature_of_supply: l.nature_of_supply ?? null, harmonization_code: l.harmonization_code ?? null, tax_code: l.tax_code ?? null,
      excise_rate: Number(l.excise_rate ?? 0), quantity: Number(l.quantity ?? 0), unit_price: Number(l.unit_price ?? 0),
      discount_percent: Number(l.discount_percent ?? 0), source_line_id: l.source_line_id ?? null, reversed_line_id: l.reversed_line_id ?? null,
      price_adjustment: !!l.price_adjustment,
      discount_fixed: l.discount_fixed === null || l.discount_fixed === undefined ? null : Number(l.discount_fixed),
    }));
  }

  /**
   * Lines a person sent for a draft: an existing line keeps its snapshot and source (a line made
   * from an order keeps pointing at it) when its product is unchanged; new lines are snapshotted.
   */
  private async mergeLines(conn: Queryable, scope: CompanyScope, sent: InvoiceLineDto[], existing: Row[]): Promise<StoredLine[]> {
    const before = new Map(existing.map((l) => [String(l.id), l]));
    const fresh = await this.snapshotLines(conn, scope, sent.map((l) => ({ ...l })));
    return fresh.map((l, i) => {
      const old = sent[i].id ? before.get(sent[i].id as string) : undefined;
      if (!old || l.display_type || old.product_id !== l.product_id) return l;
      return { ...this.asStored([old])[0], name: l.name, invoice_description: l.invoice_description, quantity: l.quantity,
        unit_price: l.unit_price, discount_percent: l.discount_percent, discount_fixed: l.discount_fixed ?? null };
    });
  }

  private async refigure(ctx: CatalogContext, conn: HookConnection, inv: Row): Promise<boolean> {
    const lines = this.asStored(await this.storedLines(conn, inv.id));
    const res = await this.tax(ctx, inv.transaction_type, lines);
    await conn.transaction(async (m: Queryable) => {
      await this.writeLines(m, inv.id, lines);
      await this.writeTotals(m, inv.id, res, ctx.user?.sub ?? null);
    });
    return !!res;
  }

  /** Recompute what is still owed and the payment state of a posted document. */
  private async settle(m: Queryable, id: string) {
    const [inv] = await m.query(`SELECT document_type, amount_due, amount_paid, amount_credited FROM invoices WHERE id = $1`, [id]);
    if (!inv) return;
    const state: PaymentState = paymentState(inv as never);
    await m.query(
      `UPDATE invoices SET amount_residual = $1, payment_state = $2, updated_at = now() WHERE id = $3`,
      [residual(inv.amount_due, inv.amount_paid, inv.amount_credited), state, id],
    );
  }

  /**
   * The early-payment discount an open invoice still allows on a day: the payment term with the
   * invoice's days (Accounting -> Payment terms, the company's own first) and a discount, paid by
   * invoice date + discount days. The discount is on what the invoice is for (amount due); it is only
   * given when the payment settles all the rest. Null when there is none.
   */
  async earlyDiscount(conn: Queryable, inv: Row, day: string): Promise<{ percent: number; until: string; amount: number } | null> {
    if (inv.document_type === 'CRE' || inv.state !== 'posted' || Number(inv.amount_paid ?? 0) > 0) return null;
    const [t] = await conn.query(
      `SELECT discount_percent::float AS percent, ($2::date + discount_days)::text AS until
         FROM account_payment_terms
        WHERE is_active AND due_days = $1 AND discount_percent > 0 AND discount_days > 0
          AND (company_id IS NULL OR company_id IS NOT DISTINCT FROM $3)
        ORDER BY (company_id IS NULL), discount_percent DESC LIMIT 1`,
      [Number(inv.payment_terms_days ?? 0), dayText(inv.invoice_date), inv.company_id ?? null],
    ).catch(() => []);
    if (!t || day > String(t.until)) return null;
    const amount = n2((Number(inv.amount_due ?? 0) * Number(t.percent)) / 100);
    return amount > 0 ? { percent: Number(t.percent), until: String(t.until), amount } : null;
  }

  // ── Read ───────────────────────────────────────────────────────────────────────

  async list(ctx: CatalogContext, q: ListInvoicesQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.state ?? null, q.document_type ?? null, q.payment_state ?? null, q.customer_id ?? null,
      q.search ? `%${q.search.trim()}%` : null, q.from ?? null, q.to ?? null, q.source_model ?? null, q.source_id ?? null];
    const where = [
      '($1::text IS NULL OR i.state = $1)',
      '($2::text IS NULL OR i.document_type = $2)',
      '($3::text IS NULL OR i.payment_state = $3)',
      '($4::uuid IS NULL OR i.customer_id = $4)',
      '($5::text IS NULL OR i.name ILIKE $5 OR i.customer_name ILIKE $5 OR i.origin ILIKE $5 OR i.customer_reference ILIKE $5 OR i.irn ILIKE $5)',
      '($6::date IS NULL OR i.invoice_date >= $6)',
      '($7::date IS NULL OR i.invoice_date <= $7)',
      '($8::text IS NULL OR i.source_model = $8)',
      '($9::uuid IS NULL OR i.source_id = $9)',
    ];
    if (q.filter === 'to_pay' || q.filter === 'overdue') where.push(`i.state = 'posted' AND i.payment_state IN ('not_paid', 'partial')`);
    if (q.filter === 'overdue') where.push('i.due_date < CURRENT_DATE');
    if (q.filter === 'waiting_mor') where.push(`i.state = 'posted' AND i.eims_status IN ('ready', 'refused')`);
    const f = companyFilter(scope, 'i', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM invoices i ${w}`, params);
    const data = await conn.query(
      `SELECT i.id, i.name, i.document_type, i.state, i.payment_state, i.customer_id, i.customer_name, i.invoice_date, i.due_date, i.origin,
              i.source_model, i.source_id, i.currency, i.amount_untaxed, i.amount_tax, i.amount_total, i.amount_due, i.amount_residual,
              i.amount_paid, i.amount_credited, i.eims_status, i.irn, i.totals_stale, i.company_id, i.branch_id, i.salesperson_name, i.reversed_invoice_id
         FROM invoices i ${w}
        ORDER BY i.invoice_date DESC, i.name DESC NULLS FIRST, i.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    // Tab counts and what is owed, within the person's companies and branches.
    const cf = companyFilter(scope, 'i', 1);
    const [counts] = await conn.query(
      `SELECT count(*) FILTER (WHERE state = 'draft')::int AS drafts,
              count(*) FILTER (WHERE state = 'posted' AND payment_state IN ('not_paid', 'partial'))::int AS to_pay,
              count(*) FILTER (WHERE state = 'posted' AND payment_state IN ('not_paid', 'partial') AND due_date < CURRENT_DATE)::int AS overdue,
              count(*) FILTER (WHERE state = 'posted' AND eims_status IN ('ready', 'refused'))::int AS waiting_mor,
              COALESCE(sum(amount_residual) FILTER (WHERE state = 'posted' AND document_type <> 'CRE'), 0) AS receivable,
              COALESCE(sum(amount_residual) FILTER (WHERE state = 'posted' AND document_type <> 'CRE' AND due_date < CURRENT_DATE), 0) AS overdue_amount
         FROM invoices i ${cf ? `WHERE ${cf.sql}` : ''}`,
      cf ? [cf.param] : [],
    );
    const day = today();
    return {
      data: (data as Row[]).map((r) => ({ ...r, days_overdue: r.state === 'posted' && ['not_paid', 'partial'].includes(r.payment_state) ? daysOverdue(r.due_date, day) : 0 })),
      meta: { page, limit, total }, counts,
      // The list offers the MoR tab and bulk sending only with the E-invoicing module.
      einvoicing_subscribed: this.eims ? await this.eims.subscribed(conn) : false,
    };
  }

  /** Every customer payment (receipt), newest first, within the person's companies and branches. */
  async listPayments(ctx: CatalogContext, q: ListPaymentsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.state ?? null, q.payment_mode ?? null, q.customer_id ?? null, q.invoice_id ?? null,
      q.search ? `%${q.search.trim()}%` : null, q.from ?? null, q.to ?? null];
    const where = [
      '($1::text IS NULL OR p.state = $1)',
      '($2::text IS NULL OR p.payment_mode = $2)',
      '($3::uuid IS NULL OR i.customer_id = $3)',
      '($4::uuid IS NULL OR p.invoice_id = $4)',
      `($5::text IS NULL OR p.name ILIKE $5 OR i.name ILIKE $5 OR i.customer_name ILIKE $5 OR p.transaction_number ILIKE $5
         OR p.cheque_number ILIKE $5 OR p.rrn ILIKE $5 OR p.memo ILIKE $5)`,
      '($6::date IS NULL OR p.payment_date >= $6)',
      '($7::date IS NULL OR p.payment_date <= $7)',
    ];
    if (q.mor === 'sent') where.push(`p.eims_status = 'registered'`);
    if (q.mor === 'not_sent') where.push(PAYMENT_NOT_SENT_SQL);
    if (q.mor === 'failed') where.push(`p.state = 'posted' AND p.eims_status IN ('refused', 'failed')`);
    const f = companyFilter(scope, 'p', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const from = 'FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id';
    const [sums] = await conn.query(
      `SELECT count(*)::int AS total, COALESCE(sum(p.amount) FILTER (WHERE p.state = 'posted'), 0) AS received ${from} ${w}`, params,
    );
    const data: Row[] = await conn.query(
      `SELECT p.id, p.name, p.state, p.payment_date::text AS payment_date, p.amount, p.currency, p.payment_mode, p.transaction_number,
              p.cheque_number, p.bank_name, p.memo, p.coverage, p.remaining_amount, p.eims_status, p.rrn, p.eims_error_message,
              p.cancelled_at, p.cancel_reason, p.company_id, p.branch_id, p.created_at,
              p.invoice_id, i.name AS invoice_name, i.document_type, i.customer_id, i.customer_name, i.irn AS invoice_irn
         ${from} ${w}
        ORDER BY p.payment_date DESC, p.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    const cf = companyFilter(scope, 'p', 1);
    const [counts] = await conn.query(
      `SELECT count(*) FILTER (WHERE p.state = 'posted')::int AS posted,
              count(*) FILTER (WHERE p.state = 'cancelled')::int AS cancelled,
              count(*) FILTER (WHERE ${PAYMENT_NOT_SENT_SQL})::int AS mor_not_sent,
              COALESCE(sum(p.amount) FILTER (WHERE p.state = 'posted' AND p.payment_date >= date_trunc('month', CURRENT_DATE)), 0) AS received_this_month
         FROM invoice_payments p ${cf ? `WHERE ${cf.sql}` : ''}`,
      cf ? [cf.param] : [],
    );
    return {
      data,
      meta: { page, limit, total: sums.total }, received: sums.received, counts,
      einvoicing_subscribed: this.eims ? await this.eims.subscribed(conn) : false,
    };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    let inv = await this.findInvoice(conn, scope, id);
    if (inv.totals_stale && inv.state === 'draft') {
      if (await this.refigure(ctx, conn, inv)) inv = await this.findInvoice(conn, scope, id);
    }
    return this.detail(conn, inv);
  }

  async detail(conn: Queryable, inv: Row) {
    const lines = await conn.query(
      `SELECT l.*, p.name AS product_name, p.sku, p.product_type, u.name AS uom_name
         FROM invoice_lines l
         LEFT JOIN products p ON p.id = l.product_id
         LEFT JOIN uoms u ON u.id = l.uom_id
        WHERE l.invoice_id = $1 ORDER BY l.sequence, l.created_at`,
      [inv.id],
    );
    const payments = await conn.query(
      `SELECT p.id, p.name, p.state, p.payment_date, p.amount, p.discount_amount, p.currency, p.payment_mode, p.transaction_number, p.cheque_number, p.bank_name, p.collector_name, p.memo,
              p.balance_before, p.remaining_amount, p.coverage, p.eims_status, p.rrn, p.eims_error_code, p.eims_error_message, p.cancelled_at, p.cancel_reason,
              fx.rate AS payment_exchange_rate
         FROM invoice_payments p
         LEFT JOIN LATERAL (
           SELECT r.rate FROM currency_exchange_rates r
            WHERE r.from_currency = p.currency AND r.to_currency = 'ETB'
              AND r.rate_date <= p.payment_date
            ORDER BY r.rate_date DESC LIMIT 1
         ) fx ON p.currency <> 'ETB'
        WHERE p.invoice_id = $1 ORDER BY p.payment_date, p.created_at`,
      [inv.id],
    );
    const notes = await conn.query(
      `SELECT id, name, document_type, state, invoice_date, amount_total, amount_credited, reason, eims_status, irn
         FROM invoices WHERE reversed_invoice_id = $1 ORDER BY created_at`,
      [inv.id],
    );
    const [extra] = await conn.query(
      `SELECT r.name AS reversed_invoice_name, r.irn AS reversed_invoice_irn, c.phone AS contact_phone, c.email AS contact_email,
              u.full_name AS created_by_name
         FROM (SELECT 1) one
         LEFT JOIN invoices r ON r.id = $1
         LEFT JOIN contacts c ON c.id = $2
         LEFT JOIN users u ON u.id = $3`,
      [inv.reversed_invoice_id ?? null, inv.customer_id, inv.created_by ?? null],
    );
    const day = today();
    const open = inv.state === 'posted' && ['not_paid', 'partial'].includes(inv.payment_state);
    // Whether the tenant has the E-invoicing module, and whether it is on for this company now
    // (switched on, onboarding locked): the page offers "Send to MoR" or says why it cannot.
    const einvoicingSubscribed = this.eims ? await this.eims.subscribed(conn) : false;
    const einvoicingActive = einvoicingSubscribed && this.eims ? !!(await this.eims.active(conn, inv.company_id ?? null)) : false;
    // A cancellation at MoR waiting for a second person's approval.
    const [pendingCancel] = inv.irn
      ? await conn.query(`SELECT id, number, created_at FROM eims_cancel_requests WHERE state = 'pending' AND $1 = ANY(invoice_ids) LIMIT 1`, [inv.id]).catch(() => [])
      : [];
    return {
      ...inv, ...(extra ?? {}), lines, payments, credit_notes: notes,
      pending_cancel_request: pendingCancel ?? null,
      einvoicing_subscribed: einvoicingSubscribed, einvoicing_active: einvoicingActive,
      state_label: STATE_LABELS[inv.state as InvoiceState], document_label: DOCUMENT_LABELS[inv.document_type as DocumentType],
      payment_state_label: PAYMENT_STATE_LABELS[inv.payment_state as PaymentState],
      payment_term: paymentTerm(dayText(inv.invoice_date ?? day), inv.due_date ? dayText(inv.due_date) : null),
      days_overdue: open ? daysOverdue(inv.due_date, day) : 0,
      // What Register payment offers today: pay this and the rest is the early-payment discount.
      early_discount: open ? await this.earlyDiscount(conn, inv, day) : null,
    };
  }

  async timelineFor(ctx: CatalogContext, id: string, opts: { limit?: number; before?: string }) {
    const { conn, scope } = await this.open(ctx);
    await this.findInvoice(conn, scope, id);
    return this.timeline.list(ctx.tenantId, ENTITY.invoice, id, opts);
  }

  // ── Write ──────────────────────────────────────────────────────────────────────

  async create(ctx: CatalogContext, dto: CreateInvoiceDto) {
    const { conn, scope } = await this.open(ctx);
    const customer = await this.customer(conn, scope, dto.customer_id);
    const salespersonName = await this.checkUser(conn, dto.salesperson_id ?? ctx.user?.sub ?? null).catch(() => null);
    const company = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, company);
    const branch = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branch);
    const settings = await this.settingsFor(conn, company ?? null);
    const transactionType = (dto.transaction_type ?? defaultTransactionType(customer, await sellerIsGovernment(conn, company ?? null))) as TransactionType;
    const lines = await this.snapshotLines(conn, scope, dto.lines ?? []);
    const res = await this.tax(ctx, transactionType, lines);
    const day = dto.invoice_date?.slice(0, 10) ?? today();
    const terms = dto.payment_terms_days ?? Number(customer.payment_terms_days ?? 0);
    const buyer = await this.buyer(conn, customer);
    const actor = ctx.user?.sub ?? null;
    const id = await conn.transaction(async (m: Queryable) => {
      const [inv] = await m.query(
        `INSERT INTO invoices
           (document_type, transaction_type, customer_id, customer_name, customer_tin, customer_vat_number, customer_region_code, customer_city,
            customer_subcity, customer_wereda, customer_phone, customer_email, currency, invoice_date, due_date, payment_terms_days, payment_mode,
            customer_reference, contract_number, salesperson_id, salesperson_name, notes, terms, company_id, branch_id, created_by, updated_by)
         VALUES ('INV', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'ETB', $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $24)
         RETURNING id`,
        [transactionType, customer.id, buyer.customer_name, buyer.customer_tin, buyer.customer_vat_number, buyer.customer_region_code,
          buyer.customer_city, buyer.customer_subcity, buyer.customer_wereda, buyer.customer_phone, buyer.customer_email, day,
          dto.due_date ?? dueDate(day, terms), terms, dto.payment_mode ?? settings.default_payment_mode ?? 'CASH', blank(dto.customer_reference),
          blank(dto.contract_number), dto.salesperson_id ?? actor, salespersonName, blank(dto.notes), blank(dto.terms) ?? settings.default_terms ?? null,
          company ?? null, branch ?? null, actor],
      );
      await this.writeAddress(m, inv.id, buyer);
      await this.writeLines(m, inv.id, lines);
      await this.writeTotals(m, inv.id, res, actor);
      if (!customer.is_customer) await m.query(`UPDATE contacts SET is_customer = true, updated_at = now() WHERE id = $1`, [customer.id]);
      return String(inv.id);
    });
    await this.record(ctx, id, 'created', `Draft invoice created for ${customer.name}`, { lines: lines.length });
    return this.get(ctx, id);
  }

  /**
   * A draft invoice from another module's document (Sales: an order). The lines come with their
   * snapshot and prices from that document; only the taxes are computed here.
   */
  async createFromSource(ctx: CatalogContext, src: DraftFromSource) {
    const { conn, scope } = await this.open(ctx);
    const customer = await this.customer(conn, scope, src.customer_id);
    const settings = await this.settingsFor(conn, src.company_id);
    const lines: StoredLine[] = src.lines.map((l) => ({ ...l, reversed_line_id: null }));
    const products = lines.filter((l) => !l.display_type);
    if (!products.length) throw new BadRequestException('There is nothing to invoice');
    const res = await this.tax(ctx, src.transaction_type, lines);
    const day = today();
    const buyer = await this.buyer(conn, customer);
    const salespersonName = await this.checkUser(conn, src.salesperson_id).catch(() => null);
    const actor = ctx.user?.sub ?? null;
    const id = await conn.transaction(async (m: Queryable) => {
      const [inv] = await m.query(
        `INSERT INTO invoices
           (document_type, transaction_type, customer_id, customer_name, customer_tin, customer_vat_number, customer_region_code, customer_city,
            customer_subcity, customer_wereda, customer_phone, customer_email, currency, invoice_date, due_date, payment_terms_days, payment_mode,
            source_model, source_id, origin, customer_reference, salesperson_id, salesperson_name, notes, terms, company_id, branch_id,
            created_by, updated_by)
         VALUES ('INV', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25,
                 $26, $27, $27)
         RETURNING id`,
        [src.transaction_type, customer.id, buyer.customer_name, buyer.customer_tin, buyer.customer_vat_number, buyer.customer_region_code,
          buyer.customer_city, buyer.customer_subcity, buyer.customer_wereda, buyer.customer_phone, buyer.customer_email, src.currency || 'ETB',
          day, dueDate(day, src.payment_terms_days), src.payment_terms_days, (src.payment_mode && (PAYMENT_MODES as readonly string[]).includes(src.payment_mode) ? src.payment_mode : settings.default_payment_mode ?? 'CASH'), src.source_model, src.source_id,
          src.origin.slice(0, 100), src.customer_reference, src.salesperson_id, salespersonName, src.notes, src.terms ?? settings.default_terms ?? null,
          src.company_id, src.branch_id, actor],
      );
      await this.writeAddress(m, inv.id, buyer);
      await this.writeLines(m, inv.id, lines);
      await this.writeTotals(m, inv.id, res, actor);
      return String(inv.id);
    });
    await this.record(ctx, id, 'created', `Draft invoice created from ${src.origin}`, { lines: products.length, source: src.source_model });
    const inv = await this.findInvoice(conn, scope, id);
    await this.changed(ctx, conn, inv, 'created');
    return this.detail(conn, inv);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateInvoiceDto) {
    const { conn, scope } = await this.open(ctx);
    const before = await this.findInvoice(conn, scope, id);
    if (before.state !== 'draft') {
      throw new BadRequestException(`${this.label(before)} is ${before.state === 'posted' ? 'posted; reset it to draft or issue a credit note' : 'cancelled'}`);
    }
    const row: Row = {};
    for (const c of HEADER) if ((dto as Row)[c] !== undefined) row[c] = blank((dto as Row)[c]);
    if (row.salesperson_id !== undefined) row.salesperson_name = await this.checkUser(conn, row.salesperson_id);
    // The customer's details are taken again on every save of a draft (the seller may just have filled
    // in its TIN or address on the page); a new customer also brings its default transaction type.
    if (dto.customer_id && (dto.customer_id !== before.customer_id || before.document_type === 'INV')) {
      const changed = dto.customer_id !== before.customer_id;
      if (changed && before.document_type !== 'INV') throw new BadRequestException(`A ${before.document_type === 'DEB' ? 'debit' : 'credit'} note keeps the customer of its invoice`);
      const customer = await this.customer(conn, scope, dto.customer_id);
      Object.assign(row, { customer_id: customer.id, ...(await this.buyer(conn, customer)) });
      if (changed && dto.transaction_type === undefined) row.transaction_type = defaultTransactionType(customer, await sellerIsGovernment(conn, before.company_id ?? null));
    }
    const day = dayText(row.invoice_date ?? before.invoice_date ?? today());
    if ((row.invoice_date !== undefined || row.payment_terms_days !== undefined) && dto.due_date === undefined) {
      row.due_date = dueDate(day, Number(row.payment_terms_days ?? before.payment_terms_days ?? 0));
    }
    if (row.due_date && dayText(row.due_date) < day) throw new BadRequestException('The due date cannot be before the invoice date');
    const merged = { ...before, ...row };
    let lines: StoredLine[] | null = null;
    let res: TaxResult | null = null;
    if (dto.lines !== undefined || (row.transaction_type !== undefined && row.transaction_type !== before.transaction_type)) {
      const stored = await this.storedLines(conn, id);
      if (dto.lines !== undefined && before.document_type === 'CRE') {
        throw new BadRequestException('Change what a credit note takes back by cancelling it and creating another from the invoice');
      }
      lines = dto.lines !== undefined ? await this.mergeLines(conn, scope, dto.lines, stored) : this.asStored(stored);
      res = await this.tax(ctx, merged.transaction_type, lines);
    }
    const cols = Object.keys(row);
    await conn.transaction(async (m: Queryable) => {
      if (cols.length) {
        await m.query(
          `UPDATE invoices SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now()
            WHERE id = $${cols.length + 2}`,
          [...cols.map((c) => row[c]), ctx.user?.sub ?? null, id],
        );
      }
      if (lines) {
        await this.writeLines(m, id, lines);
        await this.writeTotals(m, id, res, ctx.user?.sub ?? null);
      }
    });
    const after = await this.findInvoice(conn, scope, id);
    await this.timeline.recordChanges(ctx.tenantId, {
      entityType: ENTITY.invoice, entityId: id, moduleKey: 'invoicing', before, after, fields: LABELS, actorId: ctx.user?.sub, client: ctx.client,
    });
    if (lines) {
      await this.record(ctx, id, 'updated', `Lines of ${this.label(after)} updated (${lines.filter((l) => !l.display_type).length} products)`);
      await this.changed(ctx, conn, after, 'updated');
    }
    return this.detail(conn, after);
  }

  /** Only a draft that never had a number can be deleted (the trigger refuses the rest). */
  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const inv = await this.findInvoice(conn, scope, id);
    if (inv.state !== 'draft' || inv.name) {
      throw new BadRequestException('Only a draft that was never posted can be deleted; cancel it instead');
    }
    await conn.query(`DELETE FROM invoices WHERE id = $1`, [id]);
    await this.record(ctx, id, 'deleted', `${this.label(inv)} deleted`);
    await this.changed(ctx, conn, inv, 'deleted');
    return { id, deleted: true };
  }

  // ── State ──────────────────────────────────────────────────────────────────────

  /**
   * Post a draft: it gets the company's next number (kept if it had one before a reset) and its
   * due date, and what the customer owes is opened. A credit note settles its invoice at once.
   */
  async post(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    let inv = await this.findInvoice(conn, scope, id);
    if (inv.totals_stale && inv.state === 'draft') {
      if (!(await this.refigure(ctx, conn, inv))) {
        throw new ServiceUnavailableException('The tax calculator is not reachable, so this invoice has no taxes yet; try again in a moment');
      }
      inv = await this.findInvoice(conn, scope, id);
    }
    // A draft invoice takes the customer's details as they are now, so whatever the seller just
    // filled in on the page (TIN, region, city…) is what gets posted. A credit note keeps its invoice's.
    if (inv.state === 'draft' && inv.document_type === 'INV' && inv.customer_id) {
      const snap = await this.buyer(conn, await this.customer(conn, scope, inv.customer_id));
      const cols = Object.keys(snap);
      await conn.query(
        `UPDATE invoices SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')} WHERE id = $${cols.length + 1} AND state = 'draft'`,
        [...cols.map((c) => (snap as Row)[c]), id],
      );
      inv = { ...inv, ...snap };
    }
    const [{ n }] = await conn.query(`SELECT count(*)::int AS n FROM invoice_lines WHERE invoice_id = $1 AND display_type IS NULL`, [id]);
    const zeroLines: { name: string }[] = inv.document_type === 'DEB'
      ? await conn.query(`SELECT name FROM invoice_lines WHERE invoice_id = $1 AND display_type IS NULL AND (unit_price <= 0 OR quantity <= 0) ORDER BY sequence`, [id])
      : [];
    const problem = postProblem(inv as never, n)
      ?? debitZeroLinesProblem(inv.document_type, zeroLines.map((l) => l.name))
      ?? transactionTypeProblem(inv.transaction_type, await sellerIsGovernment(conn, inv.company_id ?? null), inv.customer_tin)
      ?? buyerProblem(inv.transaction_type, inv);
    if (problem) throw new BadRequestException(problem);
    // With e-invoicing on, what MoR would refuse is refused here, before the document gets a number.
    const morProblems = this.eims ? await this.eims.beforePost(conn, inv) : [];
    if (morProblems.length) throw new BadRequestException(`MoR would refuse this document: ${morProblems.join('; ')}`);
    // E-invoicing settings that are not ready stop the posting here (our side: nothing posted, nothing queued).
    const morReady = this.eims ? await this.eims.ready(ctx.tenantId, conn, inv.company_id ?? null) : null;
    const cashier = morReady ? await this.userName(conn, ctx.user?.sub) : null;
    const actor = ctx.user?.sub ?? null;
    const name = await conn.transaction(async (m: Queryable) => {
      const locked = await this.findInvoice(m, scope, id, true);
      if (locked.state !== 'draft') throw new ConflictException('Someone else just posted or cancelled this invoice');
      const day = dayText(locked.invoice_date ?? today());
      const number = locked.name ?? await this.nextNumber(m, locked.company_id ?? null, locked.document_type, day);
      await m.query(
        `UPDATE invoices SET name = $1, state = 'posted', posted_at = now(), posted_by = $2, cancelled_at = NULL, cancel_reason = NULL,
                due_date = COALESCE(due_date, $3::date), updated_by = $2, updated_at = now()
          WHERE id = $4`,
        [number, actor, dueDate(day, Number(locked.payment_terms_days ?? 0)), id],
      );
      if (locked.document_type === 'CRE' && locked.reversed_invoice_id) {
        const [orig] = await m.query(`SELECT id, amount_residual FROM invoices WHERE id = $1 FOR UPDATE`, [locked.reversed_invoice_id]);
        const applied = Math.min(n2(locked.amount_due), n2(orig?.amount_residual));
        if (orig && applied > 0) {
          await m.query(`UPDATE invoices SET amount_credited = amount_credited + $1, updated_at = now() WHERE id = $2`, [applied, orig.id]);
          await m.query(`UPDATE invoices SET amount_credited = $1 WHERE id = $2`, [applied, id]);
          await this.settle(m, orig.id);
        }
      }
      await this.settle(m, id);
      // Only POS documents (when auto_send_pos is on) are sent at posting; all other documents wait as 'ready'.
      if (morReady) {
        if (await this.eims!.autoSendFor(m, morReady.s, locked.branch_id, locked.source_model)) {
          await this.eims!.registerNow(conn, m, morReady, id, cashier);
        } else {
          await m.query(
            `UPDATE invoices SET eims_status = 'ready', eims_error_code = NULL, eims_error_message = NULL WHERE id = $1`,
            [id],
          );
        }
      }
      return number;
    }).catch((e: unknown) => this.rethrow(e));
    const posted = await this.findInvoice(conn, scope, id);
    await this.record(ctx, id, 'stage_changed', `${DOCUMENT_LABELS[posted.document_type as DocumentType]} ${name} posted`, { amount_total: posted.amount_total });
    await this.changed(ctx, conn, posted, 'posted');
    if (morReady && posted.irn) {
      await this.record(ctx, id, 'note', `Registered with MoR, IRN ${posted.irn}`);
    } else if (morReady && posted.eims_status === 'queued') {
      await this.record(ctx, id, 'note', `MoR did not answer; kept in the WORM queue and sent again automatically`);
    }
    if ((posted.document_type === 'CRE' || posted.document_type === 'DEB') && posted.reversed_invoice_id) {
      const orig = await this.findInvoice(conn, scope, posted.reversed_invoice_id);
      const kind = posted.document_type === 'DEB' ? 'Debit' : 'Credit';
      await this.record(ctx, orig.id, 'note', `${kind} note ${name} posted (${n2(posted.amount_total).toFixed(2)})`);
    }
    return this.get(ctx, id);
  }

  /** Undo what a credit note settled on its invoice (before it is reset or cancelled). */
  private async unapplyCredit(m: Queryable, inv: Row) {
    if (inv.document_type !== 'CRE' || !inv.reversed_invoice_id || n2(inv.amount_credited) <= 0) return;
    await m.query(`UPDATE invoices SET amount_credited = GREATEST(0, amount_credited - $1), updated_at = now() WHERE id = $2`,
      [n2(inv.amount_credited), inv.reversed_invoice_id]);
    await m.query(`UPDATE invoices SET amount_credited = 0 WHERE id = $1`, [inv.id]);
    await this.settle(m, inv.reversed_invoice_id);
  }

  async resetToDraft(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const inv = await this.findInvoice(conn, scope, id);
    const problem = resetProblem(inv as never) ?? await this.debitNotesProblem(conn, inv);
    if (problem) throw new BadRequestException(problem);
    await conn.transaction(async (m: Queryable) => {
      await this.unapplyCredit(m, inv);
      await m.query(
        // A document never sent to MoR (ready) or refused by it goes back to not sent; posting again checks it again.
        `UPDATE invoices SET state = 'draft', posted_at = NULL, posted_by = NULL, payment_state = 'not_paid', updated_by = $1, updated_at = now(),
                eims_status = CASE WHEN eims_status IN ('ready', 'refused') THEN 'not_required' ELSE eims_status END,
                eims_error_code = CASE WHEN eims_status IN ('ready', 'refused') THEN NULL ELSE eims_error_code END,
                eims_error_message = CASE WHEN eims_status IN ('ready', 'refused') THEN NULL ELSE eims_error_message END
          WHERE id = $2`,
        [ctx.user?.sub ?? null, id],
      );
      await this.settle(m, id);
    });
    await this.record(ctx, id, 'stage_changed', `${inv.name} reset to draft`);
    await this.changed(ctx, conn, inv, 'reset');
    return this.get(ctx, id);
  }

  async cancel(ctx: CatalogContext, id: string, dto: CancelInvoiceDto = {}) {
    const { conn, scope } = await this.open(ctx);
    const inv = await this.findInvoice(conn, scope, id);
    const problem = cancelProblem(inv as never) ?? (inv.state === 'posted' ? await this.debitNotesProblem(conn, inv) : null);
    if (problem) throw new BadRequestException(problem);
    await conn.transaction(async (m: Queryable) => {
      await this.unapplyCredit(m, inv);
      await m.query(
        // A cancelled document that was never sent leaves the "waiting for MoR" list.
        `UPDATE invoices SET state = 'cancel', cancelled_at = now(), cancel_reason = $1, amount_residual = 0, updated_by = $2, updated_at = now(),
                eims_status = CASE WHEN eims_status IN ('ready', 'refused') THEN 'not_required' ELSE eims_status END
          WHERE id = $3`,
        [blank(dto.reason), ctx.user?.sub ?? null, id],
      );
    });
    await this.record(ctx, id, 'stage_changed', `${this.label(inv)} cancelled${dto.reason ? `: ${dto.reason}` : ''}`);
    await this.changed(ctx, conn, inv, 'cancelled');
    return this.get(ctx, id);
  }

  /**
   * A draft credit note against a posted invoice (Odoo "Credit note"; MoR CRE with the invoice as
   * RelatedDocument). It copies the invoice's lines, prices and snapshot; quantities default to
   * everything still creditable. A line can instead be credited by an amount before VAT (a price
   * adjustment): one unit of the product at that price, "Price adjustment: …", the product's VAT
   * added, no units back. Per line, all credit notes together never exceed its value before VAT.
   */
  async creditNote(ctx: CatalogContext, id: string, dto: CreateCreditNoteDto) {
    const { conn, scope } = await this.open(ctx);
    const inv = await this.findInvoice(conn, scope, id);
    const lines = await this.storedLines(conn, id);
    const credited: Row[] = await conn.query(
      `SELECT l.reversed_line_id, l.quantity, l.pre_tax_value, l.line_total, l.price_adjustment
         FROM invoice_lines l JOIN invoices c ON c.id = l.invoice_id
        WHERE c.reversed_invoice_id = $1 AND c.document_type = 'CRE' AND c.state <> 'cancel'`,
      [id],
    );
    const left = creditableQuantities(lines as never, credited as never);
    const amountsLeft = creditableAmounts(lines as never, credited as never);
    const byId = new Map(lines.map((l: Row) => [String(l.id), l]));
    const wantedLines = dto.lines ?? creditEverything(lines as never, left, amountsLeft);
    const problem = creditNoteProblem(inv as never, wantedLines, left, dto.reason, { left: amountsLeft, lines: byId as never });
    if (problem) throw new BadRequestException(problem);
    const stored = this.asStored(lines);
    const noteLines: StoredLine[] = [];
    lines.forEach((orig: Row, i: number) => {
      if (orig.display_type) return;
      const w = wantedLines.find((x) => x.line_id === String(orig.id));
      if (!w) return;
      const base = { ...stored[i], reversed_line_id: String(orig.id) };
      if (w.amount !== undefined && w.amount !== null && Number(w.amount) > 0) {
        // Price adjustment: one unit of the product at the amount, its VAT added; no units back.
        noteLines.push({ ...base, quantity: 1, unit_price: Math.round(Number(w.amount) * 100) / 100, discount_percent: 0, discount_fixed: null,
          name: `Price adjustment: ${orig.product_name ?? orig.name ?? ''}`.trim().slice(0, 500), source_line_id: null, price_adjustment: true });
      } else if (Number(w.quantity ?? 0) > 0) {
        // A fixed discount follows the units credited (3 of 10 units: 3/10 of it).
        const fixed = base.discount_fixed ? Math.round((Number(base.discount_fixed) * Number(w.quantity) / Math.max(Number(orig.quantity) || 1, 1e-9)) * 100) / 100 : null;
        noteLines.push({ ...base, quantity: Number(w.quantity), discount_fixed: fixed, price_adjustment: false });
      }
    });
    const res = await this.tax(ctx, inv.transaction_type, noteLines);
    const actor = ctx.user?.sub ?? null;
    const day = dto.invoice_date?.slice(0, 10) ?? today();
    const noteId = await conn.transaction(async (m: Queryable) => {
      const [note] = await m.query(
        `INSERT INTO invoices
           (document_type, transaction_type, customer_id, customer_name, customer_tin, customer_vat_number, customer_id_type, customer_id_number,
            customer_region_code, customer_city, customer_subcity, customer_wereda, customer_phone, customer_email, currency, exchange_rate,
            invoice_date, due_date, payment_terms_days, payment_mode, source_model, source_id, origin, reversed_invoice_id, reason, related_irn,
            customer_reference, contract_number, salesperson_id, salesperson_name, company_id, branch_id, created_by, updated_by,
            customer_sub_tin, customer_zone, customer_kebele, customer_house_number)
         SELECT 'CRE', transaction_type, customer_id, customer_name, customer_tin, customer_vat_number, customer_id_type, customer_id_number,
                customer_region_code, customer_city, customer_subcity, customer_wereda, customer_phone, customer_email, currency, exchange_rate,
                $2::date, $2::date, 0, payment_mode, source_model, source_id, name, id, $3, irn,
                customer_reference, contract_number, salesperson_id, salesperson_name, company_id, branch_id, $4, $4,
                customer_sub_tin, customer_zone, customer_kebele, customer_house_number
           FROM invoices WHERE id = $1
         RETURNING id`,
        [id, day, String(dto.reason).trim(), actor],
      );
      await this.writeLines(m, note.id, noteLines);
      await this.writeTotals(m, note.id, res, actor);
      return String(note.id);
    });
    await this.record(ctx, noteId, 'created', `Draft credit note for ${inv.name}: ${String(dto.reason).trim()}`);
    await this.record(ctx, id, 'note', `Credit note drafted: ${String(dto.reason).trim()}`);
    const note = await this.findInvoice(conn, scope, noteId);
    await this.changed(ctx, conn, note, 'credited');
    return this.detail(conn, note);
  }

  /** An invoice with debit notes (not cancelled) stays as it is: they refer to it. */
  private async debitNotesProblem(conn: Queryable, inv: Row): Promise<string | null> {
    if (inv.document_type !== 'INV') return null;
    const [r] = await conn.query(
      `SELECT count(*)::int AS n FROM invoices WHERE reversed_invoice_id = $1 AND document_type = 'DEB' AND state <> 'cancel'`, [inv.id],
    );
    return Number(r?.n ?? 0) > 0 ? 'This invoice has debit notes; cancel them first' : null;
  }

  /**
   * A draft debit note for a posted invoice: the same buyer, currency and terms, the reason (MoR
   * prints it) and the invoice's IRN as RelatedDocument. It charges more at any payment stage, so it
   * is a new amount to collect with its own payments and MoR receipts. With copy_lines it starts
   * from the invoice's lines (quantities and prices to edit on the draft); otherwise it is empty.
   */
  async debitNote(ctx: CatalogContext, id: string, dto: CreateDebitNoteDto) {
    const { conn, scope } = await this.open(ctx);
    const inv = await this.findInvoice(conn, scope, id);
    const problem = debitNoteProblem(inv as never, dto.reason);
    if (problem) throw new BadRequestException(problem);
    // Copied lines start at price 0: only the extra is typed in, and lines not charged more on are removed.
    const lines: StoredLine[] = dto.copy_lines ? this.asStored(await this.storedLines(conn, id)).map((l) => ({ ...l, unit_price: 0, discount_percent: 0, discount_fixed: null, reversed_line_id: null, source_line_id: null })) : [];
    const res = lines.length ? await this.tax(ctx, inv.transaction_type, lines) : null;
    const actor = ctx.user?.sub ?? null;
    const day = dto.invoice_date?.slice(0, 10) ?? today();
    const terms = Number(inv.payment_terms_days ?? 0);
    const noteId = await conn.transaction(async (m: Queryable) => {
      const [note] = await m.query(
        `INSERT INTO invoices
           (document_type, transaction_type, customer_id, customer_name, customer_tin, customer_vat_number, customer_id_type, customer_id_number,
            customer_region_code, customer_city, customer_subcity, customer_wereda, customer_phone, customer_email, currency, exchange_rate,
            invoice_date, due_date, payment_terms_days, payment_mode, source_model, source_id, origin, reversed_invoice_id, reason, related_irn,
            customer_reference, contract_number, salesperson_id, salesperson_name, company_id, branch_id, created_by, updated_by,
            customer_sub_tin, customer_zone, customer_kebele, customer_house_number)
         SELECT 'DEB', transaction_type, customer_id, customer_name, customer_tin, customer_vat_number, customer_id_type, customer_id_number,
                customer_region_code, customer_city, customer_subcity, customer_wereda, customer_phone, customer_email, currency, exchange_rate,
                $2::date, $5::date, payment_terms_days, payment_mode, source_model, source_id, name, id, $3, irn,
                customer_reference, contract_number, salesperson_id, salesperson_name, company_id, branch_id, $4, $4,
                customer_sub_tin, customer_zone, customer_kebele, customer_house_number
           FROM invoices WHERE id = $1
         RETURNING id`,
        [id, day, String(dto.reason).trim(), actor, dueDate(day, terms)],
      );
      if (lines.length) {
        await this.writeLines(m, note.id, lines);
        await this.writeTotals(m, note.id, res, actor);
      }
      return String(note.id);
    });
    await this.record(ctx, noteId, 'created', `Draft debit note for ${inv.name}: ${String(dto.reason).trim()}`);
    await this.record(ctx, id, 'note', `Debit note drafted: ${String(dto.reason).trim()}`);
    const note = await this.findInvoice(conn, scope, noteId);
    await this.changed(ctx, conn, note, 'created');
    return this.detail(conn, note);
  }

  // ── Payments ───────────────────────────────────────────────────────────────────

  /** A payment against a posted document (MoR sales receipt; on a credit note: a refund). */
  async registerPayment(ctx: CatalogContext, id: string, dto: RegisterPaymentDto) {
    const { conn, scope } = await this.open(ctx);
    await this.findInvoice(conn, scope, id);
    const actor = ctx.user?.sub ?? null;
    const paymentId = await conn.transaction(async (m: Queryable) => {
      const inv = await this.findInvoice(m, scope, id, true);
      const day = dto.payment_date?.slice(0, 10) ?? today();
      if (day < dayText(inv.invoice_date)) throw new BadRequestException('A payment cannot be dated before its invoice');
      const discount = n2(dto.discount_amount ?? 0);
      if (discount > 0) {
        const allowed = await this.earlyDiscount(m, inv, day);
        if (!allowed) throw new BadRequestException('No early-payment discount applies to this invoice on that date');
        if (discount > allowed.amount + 0.001) throw new BadRequestException(`The early-payment discount is at most ${allowed.amount.toFixed(2)} (${allowed.percent}%)`);
        if (Math.abs(n2(Number(dto.amount) + discount) - n2(inv.amount_residual)) > 0.001) {
          throw new BadRequestException(`With the discount, the payment settles the rest: pay ${n2(n2(inv.amount_residual) - discount).toFixed(2)}`);
        }
      }
      const problem = paymentProblem(dto.amount, n2(n2(inv.amount_residual) - discount), inv.state);
      if (problem) throw new BadRequestException(problem);
      const amount = n2(dto.amount);
      const mode = dto.payment_mode ?? inv.payment_mode ?? 'CASH';
      if (discount > 0 && mode === 'Store Credit') throw new BadRequestException('An early-payment discount is for a payment, not store credit');
      const before = n2(inv.amount_residual);
      const remaining = n2(before - amount - discount);
      if (mode === 'Store Credit') {
        await m.query(
          `SELECT pg_advisory_xact_lock(hashtext('store_credit:' || $1 || ':' || COALESCE($2::text, '')))`,
          [inv.customer_id, inv.company_id ?? null],
        );
        if (inv.document_type !== 'CRE') {
          const [bal] = await m.query(
            `SELECT COALESCE(SUM(sc.amount), 0)::float8 AS balance
               FROM customer_store_credits sc
              WHERE sc.customer_id = $1 AND sc.company_id IS NOT DISTINCT FROM $2`,
            [inv.customer_id, inv.company_id ?? null],
          );
          if (n2(Number(bal?.balance ?? 0)) < amount) {
            throw new BadRequestException(`Insufficient store credit balance (${n2(Number(bal?.balance ?? 0)).toFixed(2)} available)`);
          }
        }
      }
      const rawMemo = blank(dto.memo);
      const memoText = mode === 'Store Credit'
        ? (rawMemo ? `${rawMemo} (applied from store credit; no MoR receipt)` : 'applied from store credit; no MoR receipt')
        : rawMemo;
      const name = await this.nextNumber(m, inv.company_id ?? null, 'PAY', day);
      const [p] = await m.query(
        `INSERT INTO invoice_payments
           (name, invoice_id, payment_date, amount, currency, payment_mode, transaction_number, cheque_number, bank_name, account_number,
            collector_name, memo, balance_before, remaining_amount, coverage, company_id, branch_id, created_by, updated_by, discount_amount)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $18, $19)
         RETURNING id`,
        [name, id, day, amount, inv.currency, mode, blank(dto.transaction_number), blank(dto.cheque_number),
          blank(dto.bank_name), blank(dto.account_number), blank(dto.collector_name), memoText, before, Math.max(0, remaining),
          coverage(remaining), inv.company_id ?? null, inv.branch_id ?? null, actor, discount],
      );
      if (mode === 'Store Credit') {
        const delta = inv.document_type === 'CRE' ? amount : -amount;
        const sourceType = inv.document_type === 'CRE' ? 'credit_note' : 'invoice_payment';
        await m.query(
          `INSERT INTO customer_store_credits (customer_id, amount, source_type, source_id, reference, note, company_id, branch_id, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [inv.customer_id, delta, sourceType, p.id, blank(dto.transaction_number) ?? name, blank(dto.memo), inv.company_id ?? null, inv.branch_id ?? null, actor],
        );
      }
      // The discount is settled with the payment: it counts as paid, and the bridge books it as an expense.
      await m.query(`UPDATE invoices SET amount_paid = amount_paid + $1, updated_by = $2, updated_at = now() WHERE id = $3`, [n2(amount + discount), actor, id]);
      await this.settle(m, id);
      return String(p.id);
    }).catch((e: unknown) => this.rethrow(e));
    const inv = await this.findInvoice(conn, scope, id);
    const [p] = await conn.query(`SELECT name, amount, payment_mode FROM invoice_payments WHERE id = $1`, [paymentId]);
    const noteSuffix = p.payment_mode === 'Store Credit' ? ' — applied from store credit; no MoR receipt' : '';
    await this.record(ctx, id, 'note', `Payment ${p.name} of ${n2(p.amount).toFixed(2)} ${inv.currency} registered (${p.payment_mode}); ${PAYMENT_STATE_LABELS[inv.payment_state as PaymentState]}${noteSuffix}`);
    await this.changed(ctx, conn, inv, 'paid');
    if (this.eims) {
      await this.eims.afterPayment(ctx.tenantId, conn, paymentId)
        .catch((e: unknown) => this.logger.error(`E-invoicing receipt for ${p.name} failed: ${(e as Error).message}`));
    }
    return this.get(ctx, id);
  }

  async cancelPayment(ctx: CatalogContext, paymentId: string, dto: CancelPaymentDto = {}) {
    const { conn, scope } = await this.open(ctx);
    const [p] = await conn.query(`SELECT * FROM invoice_payments WHERE id = $1`, [paymentId]);
    if (!p || !isVisible(scope, p.company_id, p.branch_id)) throw new NotFoundException('That payment was not found');
    if (p.state === 'cancelled') throw new BadRequestException('This payment is already cancelled');
    if (p.rrn) throw new BadRequestException(`Payment ${p.name} has a MoR receipt (RRN ${p.rrn}) and cannot be cancelled`);
    await conn.transaction(async (m: Queryable) => {
      const [cancelled] = await m.query(
        `UPDATE invoice_payments SET state = 'cancelled', cancelled_at = now(), cancel_reason = $1, updated_by = $2, updated_at = now()
          WHERE id = $3 AND state = 'posted' RETURNING id`,
        [blank(dto.reason), ctx.user?.sub ?? null, paymentId],
      );
      if (!cancelled) throw new ConflictException('This payment was already cancelled');
      if (p.payment_mode === 'Store Credit') {
        const [invRow] = await m.query(`SELECT document_type, customer_id, company_id, branch_id FROM invoices WHERE id = $1`, [p.invoice_id]);
        await m.query(
          `SELECT pg_advisory_xact_lock(hashtext('store_credit:' || $1 || ':' || COALESCE($2::text, '')))`,
          [invRow.customer_id, invRow.company_id ?? null],
        );
        const amt = n2(p.amount);
        const delta = invRow.document_type === 'CRE' ? -amt : amt;
        if (delta < 0) {
          const [bal] = await m.query(
            `SELECT COALESCE(SUM(sc.amount), 0)::float8 AS balance
               FROM customer_store_credits sc
              WHERE sc.customer_id = $1 AND sc.company_id IS NOT DISTINCT FROM $2`,
            [invRow.customer_id, invRow.company_id ?? null],
          );
          if (n2(Number(bal?.balance ?? 0)) + delta < -1e-6) {
            throw new BadRequestException('Cannot cancel store credit refund: customer has already spent the credit');
          }
        }
        await m.query(
          `INSERT INTO customer_store_credits (customer_id, amount, source_type, source_id, reference, note, company_id, branch_id, created_by)
           VALUES ($1, $2, 'payment_cancelled', $3, $4, $5, $6, $7, $8)`,
          [invRow.customer_id, delta, p.id, p.name, blank(dto.reason) ?? `Cancelled ${p.name}`, invRow.company_id ?? null, invRow.branch_id ?? null, ctx.user?.sub ?? null],
        );
      }
      await m.query(`UPDATE invoices SET amount_paid = GREATEST(0, amount_paid - $1), updated_at = now() WHERE id = $2`, [n2(Number(p.amount) + Number(p.discount_amount ?? 0)), p.invoice_id]);
      await this.settle(m, p.invoice_id);
    });
    const inv = await this.findInvoice(conn, scope, p.invoice_id);
    await this.record(ctx, inv.id, 'note', `Payment ${p.name} of ${n2(p.amount).toFixed(2)} cancelled${dto.reason ? `: ${dto.reason}` : ''}`);
    await this.changed(ctx, conn, inv, 'payment_cancelled');
    return this.get(ctx, inv.id);
  }

  /**
   * Cancel a document MoR registered (MoR reason 1-4; 4 needs a remark). Refused while it has
   * payments (MoR blocks cancelling once a receipt exists) or credit notes that are not cancelled.
   */
  /** Why a document cannot be cancelled at MoR, or null. */
  private async morCancelProblem(conn: Queryable, inv: Row): Promise<string | null> {
    if (!inv.irn || inv.eims_status !== 'registered') return 'Only a document registered with MoR is cancelled at MoR';
    const [{ n: payments }] = await conn.query(`SELECT count(*)::int AS n FROM invoice_payments WHERE invoice_id = $1 AND state = 'posted'`, [inv.id]);
    if (payments) return 'This invoice has payments; MoR does not cancel an invoice with a receipt. Issue a credit note instead';
    const [{ n: notes }] = await conn.query(`SELECT count(*)::int AS n FROM invoices WHERE reversed_invoice_id = $1 AND state <> 'cancel'`, [inv.id]);
    if (notes) return 'This invoice has credit notes; cancel them first';
    return null;
  }

  /** After MoR cancelled it: the document is cancelled here too, with MoR's reason. */
  private async markCancelledAtMor(ctx: CatalogContext, conn: HookConnection, inv: Row, reasonCode: number, remark: string | null | undefined) {
    const reason = `MoR reason ${reasonCode} (${CANCEL_REASONS[reasonCode]})${remark ? `: ${remark}` : ''}`;
    await conn.transaction(async (m: Queryable) => {
      await this.unapplyCredit(m, inv);
      await m.query(
        `UPDATE invoices SET state = 'cancel', eims_status = 'cancelled', eims_cancel_reason_code = $1, eims_cancel_remark = $2, eims_cancelled_at = now(),
                cancelled_at = now(), cancel_reason = $3, amount_residual = 0, updated_by = $4, updated_at = now()
          WHERE id = $5`,
        [reasonCode, blank(remark), reason.slice(0, 500), ctx.user?.sub ?? null, inv.id],
      );
    });
    await this.record(ctx, inv.id, 'stage_changed', `${inv.name} cancelled at MoR: ${reason}`);
    await this.changed(ctx, conn, inv, 'cancelled');
  }

  async cancelAtMor(ctx: CatalogContext, id: string, reasonCode: number, remark?: string) {
    const { conn, scope } = await this.open(ctx);
    const inv = await this.findInvoice(conn, scope, id);
    if (reasonCode === 4 && !String(remark ?? '').trim()) throw new BadRequestException('Reason 4 (other) needs a remark');
    const problem = await this.morCancelProblem(conn, inv);
    if (problem) throw new BadRequestException(problem);
    if (!this.eims) throw new BadRequestException('E-invoicing is not available');
    // The company asks for a second person: the cancellation waits for approval.
    if (await this.cancelNeedsApproval(conn, inv.company_id ?? null)) {
      await this.requestCancellation(ctx, [id], reasonCode, remark);
      return this.get(ctx, id);
    }
    await this.eims.cancelAtMor(ctx.tenantId, conn as never, inv, reasonCode, remark ?? null, ctx.user?.sub ?? null);
    await this.markCancelledAtMor(ctx, conn, inv, reasonCode, remark);
    return this.get(ctx, id);
  }

  /**
   * Cancels several registered documents at MoR with one reason (/v1/bulkCancel, one call per
   * company and MoR system). Documents that cannot be cancelled are skipped with the reason; the rest are
   * cancelled here only when MoR confirms each one.
   */
  async cancelAtMorBulk(ctx: CatalogContext, ids: string[], reasonCode: number, remark?: string, opts: { approved?: boolean } = {}) {
    if (reasonCode === 4 && !String(remark ?? '').trim()) throw new BadRequestException('Reason 4 (other) needs a remark');
    if (!this.eims) throw new BadRequestException('E-invoicing is not available');
    const { conn, scope } = await this.open(ctx);
    if (!opts.approved) {
      // Documents of companies that ask for a second person become cancellation requests.
      const companies = new Set<string | null>();
      const visible: string[] = [];
      for (const id of [...new Set(ids)]) {
        try { const inv = await this.findInvoice(conn, scope, id); companies.add(inv.company_id ?? null); visible.push(id); } catch { /* reported below */ }
      }
      const needs = new Map<string | null, boolean>();
      for (const c of companies) needs.set(c, await this.cancelNeedsApproval(conn, c));
      if ([...needs.values()].some(Boolean)) {
        if (companies.size > 1) throw new BadRequestException('Cancel the documents of one company at a time (this company needs approval for cancellations)');
        const request = await this.requestCancellation(ctx, visible, reasonCode, remark);
        return { cancelled: [] as string[], failed: [] as { id: string; name: string; message: string }[], requested: request };
      }
    }
    const cancelled: string[] = [];
    const failed: { id: string; name: string; message: string }[] = [];
    const byCompany = new Map<string, Row[]>();
    for (const id of [...new Set(ids)]) {
      let inv: Row;
      try { inv = await this.findInvoice(conn, scope, id); } catch { failed.push({ id, name: id, message: 'Not found' }); continue; }
      const problem = await this.morCancelProblem(conn, inv);
      if (problem) { failed.push({ id, name: inv.name ?? id, message: problem }); continue; }
      // One call per company and MoR system (each system signs in under its own number).
      const key = `${inv.company_id ?? ''}|${inv.eims_system_number ?? ''}`;
      byCompany.set(key, [...(byCompany.get(key) ?? []), inv]);
    }
    for (const [key, invs] of byCompany) {
      const [company, systemNumber] = key.split('|');
      let answer: Map<string, { ok: boolean; message: string }>;
      try {
        answer = await this.eims.cancelBulkAtMor(ctx.tenantId, conn as never, company || null, invs.map((i) => String(i.irn)), reasonCode, remark ?? null,
          ctx.user?.sub ?? null, systemNumber || null);
      } catch (e) {
        for (const inv of invs) failed.push({ id: inv.id, name: inv.name, message: (e as Error).message });
        continue;
      }
      for (const inv of invs) {
        const a = answer.get(String(inv.irn));
        if (!a?.ok) { failed.push({ id: inv.id, name: inv.name, message: a?.message ?? 'MoR did not cancel it' }); continue; }
        await this.markCancelledAtMor(ctx, conn, inv, reasonCode, remark);
        cancelled.push(inv.name);
      }
    }
    return { cancelled, failed };
  }

  // ── Cancellation approval (a second person) ────────────────────────────────────

  /** Whether this company asks a second person to approve cancellations at MoR. */
  private async cancelNeedsApproval(conn: Queryable, companyId: string | null): Promise<boolean> {
    const s = this.eims ? await this.eims.settingsRow(conn, companyId) : null;
    return s?.cancel_approval === true;
  }

  /**
   * Asks for one or more registered documents (one company) to be cancelled at MoR. Each must be
   * cancellable now and not already waiting in another request; a second person approves it.
   */
  async requestCancellation(ctx: CatalogContext, ids: string[], reasonCode: number, remark?: string) {
    if (reasonCode === 4 && !String(remark ?? '').trim()) throw new BadRequestException('Reason 4 (other) needs a remark');
    const { conn, scope } = await this.open(ctx);
    const invs: Row[] = [];
    for (const id of [...new Set(ids)]) {
      const inv = await this.findInvoice(conn, scope, id);
      const problem = await this.morCancelProblem(conn, inv);
      if (problem) throw new BadRequestException(`${inv.name}: ${problem}`);
      invs.push(inv);
    }
    if (!invs.length) throw new BadRequestException('Choose the documents to cancel');
    if (new Set(invs.map((i) => i.company_id ?? null)).size > 1) throw new BadRequestException('A cancellation request is for the documents of one company');
    const [busy] = await conn.query(
      `SELECT number FROM eims_cancel_requests WHERE state = 'pending' AND invoice_ids && $1::uuid[] LIMIT 1`, [invs.map((i) => i.id)],
    );
    if (busy) throw new BadRequestException(`Some of these documents are already waiting for approval in ${busy.number}`);
    const branches = new Set(invs.map((i) => i.branch_id ?? null));
    const [{ n }] = await conn.query(`SELECT count(*)::int + 1 AS n FROM eims_cancel_requests`);
    const number = `CXR/${new Date().getFullYear()}/${String(n).padStart(5, '0')}`;
    const [req] = await conn.query(
      `INSERT INTO eims_cancel_requests (number, invoice_ids, reason_code, remark, requested_by, company_id, branch_id)
       VALUES ($1, $2::uuid[], $3, $4, $5, $6, $7) RETURNING *`,
      [number, invs.map((i) => i.id), reasonCode, blank(remark), ctx.user?.sub ?? null, invs[0].company_id ?? null, branches.size === 1 ? [...branches][0] : null],
    );
    for (const inv of invs) await this.record(ctx, inv.id, 'note', `Cancellation at MoR requested (${number}, reason ${reasonCode}: ${CANCEL_REASONS[reasonCode]}); waiting for approval`);
    return req;
  }

  /** Cancellation requests the user can see, newest first, with their documents. */
  async cancellationRequests(ctx: CatalogContext, q: { state?: string } = {}) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.state || null];
    const f = companyFilter(scope, 'r', 2);
    if (f) params.push(f.param);
    const rows: Row[] = await conn.query(
      `SELECT r.*, ru.full_name AS requested_by_name, du.full_name AS decided_by_name,
              (SELECT json_agg(json_build_object('id', i.id, 'name', i.name, 'customer_name', i.customer_name, 'amount_total', i.amount_total,
                                                 'currency', i.currency, 'irn', i.irn, 'state', i.state, 'eims_status', i.eims_status) ORDER BY i.name)
                 FROM invoices i WHERE i.id = ANY(r.invoice_ids)) AS documents
         FROM eims_cancel_requests r
         LEFT JOIN users ru ON ru.id = r.requested_by LEFT JOIN users du ON du.id = r.decided_by
        WHERE ($1::text IS NULL OR r.state = $1)${f ? ` AND ${f.sql}` : ''}
        ORDER BY (r.state = 'pending') DESC, r.created_at DESC LIMIT 200`,
      params,
    );
    return rows.map((r) => ({ ...r, reason_label: CANCEL_REASONS[Number(r.reason_code)] ?? null }));
  }

  private async openRequest(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [r] = await conn.query(`SELECT * FROM eims_cancel_requests WHERE id = $1 FOR UPDATE`, [id]);
    if (!r || !isVisible(scope, r.company_id, r.branch_id)) throw new NotFoundException('That cancellation request was not found');
    if (r.state !== 'pending') throw new BadRequestException(`This request is already ${r.state}`);
    return r;
  }

  /**
   * A second person approves: the documents are cancelled at MoR now (one bulk call), and the
   * request keeps MoR's answer per document. The person who asked cannot approve their own request.
   */
  async approveCancellation(ctx: CatalogContext, id: string, note?: string) {
    const { conn, scope } = await this.open(ctx);
    const actor = ctx.user?.sub ?? null;
    // Claim the request first, so two approvers never cancel twice.
    const r = await conn.transaction(async (m: Queryable) => {
      const row = await this.openRequest(m, scope, id);
      if (row.requested_by && row.requested_by === actor) throw new ForbiddenException('Another person must approve your own cancellation request');
      await m.query(`UPDATE eims_cancel_requests SET state = 'approved', decided_by = $2, decided_at = now(), decision_note = $3, updated_at = now() WHERE id = $1`,
        [id, actor, blank(note)]);
      return row;
    });
    let result: { cancelled: string[]; failed: { id: string; name: string; message: string }[] };
    try {
      result = await this.cancelAtMorBulk(ctx, r.invoice_ids as string[], Number(r.reason_code), r.remark ?? undefined, { approved: true });
    } catch (e) {
      result = { cancelled: [], failed: (r.invoice_ids as string[]).map((d) => ({ id: d, name: d, message: (e as Error).message })) };
    }
    const state = result.failed.length === 0 ? 'done' : result.cancelled.length ? 'partly_done' : 'failed';
    await conn.query(`UPDATE eims_cancel_requests SET state = $2, result = $3, updated_at = now() WHERE id = $1`, [id, state, JSON.stringify(result)]);
    for (const d of r.invoice_ids as string[]) await this.record(ctx, d, 'note', `Cancellation request ${r.number} approved`);
    return { ...result, state, number: r.number };
  }

  /** The approver says no; the documents stay registered. */
  async rejectCancellation(ctx: CatalogContext, id: string, note?: string) {
    const { conn, scope } = await this.open(ctx);
    const actor = ctx.user?.sub ?? null;
    const r = await conn.transaction(async (m: Queryable) => {
      const row = await this.openRequest(m, scope, id);
      await m.query(`UPDATE eims_cancel_requests SET state = 'rejected', decided_by = $2, decided_at = now(), decision_note = $3, updated_at = now() WHERE id = $1`,
        [id, actor, blank(note)]);
      return row;
    });
    for (const d of r.invoice_ids as string[]) await this.record(ctx, d, 'note', `Cancellation request ${r.number} rejected${note ? `: ${note}` : ''}`);
    return { state: 'rejected', number: r.number };
  }

  /** The person who asked takes it back before it is decided. */
  async withdrawCancellation(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const actor = ctx.user?.sub ?? null;
    const r = await conn.transaction(async (m: Queryable) => {
      const row = await this.openRequest(m, scope, id);
      if (row.requested_by !== actor) throw new ForbiddenException('Only the person who asked can withdraw this request');
      await m.query(`UPDATE eims_cancel_requests SET state = 'withdrawn', decided_by = $2, decided_at = now(), updated_at = now() WHERE id = $1`, [id, actor]);
      return row;
    });
    for (const d of r.invoice_ids as string[]) await this.record(ctx, d, 'note', `Cancellation request ${r.number} withdrawn`);
    return { state: 'withdrawn', number: r.number };
  }

  /** What MoR holds for a registered document's IRN, compared with ours. */
  async verifyAtMor(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const inv = await this.findInvoice(conn, scope, id);
    if (!inv.irn) throw new BadRequestException('This document has no IRN yet: send it to MoR first');
    if (!this.eims) throw new BadRequestException('E-invoicing is not available');
    const result = await this.eims.verifyAtMor(ctx.tenantId, conn as never, inv, ctx.user?.sub ?? null);
    await this.record(ctx, id, 'note', result.registered
      ? (result.differences.length ? `Checked with MoR: registered, but MoR differs on ${result.differences.map((d) => d.field).join(', ')}` : 'Checked with MoR: registered and matching')
      : `Checked with MoR: ${result.message}`);
    return result;
  }

  /** Re-send a document MoR refused (after it was fixed) or did not answer. */
  async retryEinvoice(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    await this.findInvoice(conn, scope, id);
    if (!this.eims) throw new BadRequestException('E-invoicing is not available');
    await this.eims.retry(ctx, id);
    return this.get(ctx, id);
  }

  /** Manually send a posted invoice or credit/debit note to MoR. */
  async sendEinvoice(ctx: CatalogContext, id: string) {
    if (!this.eims) throw new BadRequestException('E-invoicing is not available');
    const out = await this.eims.sendInvoice(ctx, id);
    if (out.status === 'registered' && out.irn) {
      await this.record(ctx, id, 'note', `Registered with MoR, IRN ${out.irn}`);
    } else if (out.status === 'queued') {
      await this.record(ctx, id, 'note', `MoR did not answer; kept in the WORM queue and sent again automatically`);
    }
    return this.get(ctx, id);
  }

  /** Manually send selected invoices to MoR in posting order, stopping at first refusal. */
  async sendEinvoiceBulk(ctx: CatalogContext, ids: string[]) {
    if (!this.eims) throw new BadRequestException('E-invoicing is not available');
    return this.eims.sendBulk(ctx, ids);
  }

  /** Manually send a payment's MoR sales receipt (CRV). */
  async sendPaymentEinvoice(ctx: CatalogContext, paymentId: string) {
    if (!this.eims) throw new BadRequestException('E-invoicing is not available');
    const out = await this.eims.sendPayment(ctx, paymentId);
    const { conn, scope } = await this.open(ctx);
    const [p] = await conn.query(`SELECT invoice_id, name, rrn FROM invoice_payments WHERE id = $1`, [paymentId]);
    if (p && out.status === 'registered') {
      await this.record(ctx, p.invoice_id, 'note', `Payment ${p.name} registered with MoR${p.rrn ? `, RRN ${p.rrn}` : ''}`);
    }
    return p ? this.get(ctx, p.invoice_id) : out;
  }

  /**
   * Everything the printed invoice shows (the MoR layout): the document, its lines, the seller as
   * onboarded for e-invoicing (else the company), the system number and the payments.
   */
  async printData(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const inv = await this.findInvoice(conn, scope, id);
    const detail = await this.detail(conn, inv);
    return { ...detail, seller: await this.seller(conn, inv.company_id ?? null), settings: await this.settingsFor(conn, inv.company_id ?? null) };
  }

  /** A payment as the printed receipt voucher (CRV) shows it. */
  async paymentPrintData(ctx: CatalogContext, paymentId: string) {
    const { conn, scope } = await this.open(ctx);
    const [p] = await conn.query(`SELECT * FROM invoice_payments WHERE id = $1`, [paymentId]);
    if (!p || !isVisible(scope, p.company_id, p.branch_id)) throw new NotFoundException('That payment was not found');
    const inv = await this.findInvoice(conn, scope, p.invoice_id);
    const [{ paid }] = await conn.query(
      `SELECT COALESCE(sum(amount), 0) AS paid FROM invoice_payments WHERE invoice_id = $1 AND state = 'posted' AND created_at < $2`, [inv.id, p.created_at],
    );
    return { payment: { ...p, previously_paid: paid }, invoice: await this.detail(conn, inv), seller: await this.seller(conn, inv.company_id ?? null) };
  }

  /**
   * Print data for a public document link (no signed-in user: the link itself is the permission).
   * Null when the record no longer exists or was never posted.
   */
  async printForLink(conn: Queryable, kind: 'invoice' | 'payment', id: string): Promise<Row | null> {
    if (kind === 'invoice') {
      const [inv] = await conn.query(`SELECT * FROM invoices WHERE id = $1 AND state <> 'draft'`, [id]);
      if (!inv) return null;
      return { ...(await this.detail(conn, inv)), seller: await this.seller(conn, inv.company_id ?? null), settings: { payment_instructions: (await this.settingsFor(conn, inv.company_id ?? null)).payment_instructions ?? null } };
    }
    const [p] = await conn.query(`SELECT * FROM invoice_payments WHERE id = $1`, [id]);
    if (!p) return null;
    const [inv] = await conn.query(`SELECT * FROM invoices WHERE id = $1`, [p.invoice_id]);
    if (!inv) return null;
    const [{ paid }] = await conn.query(
      `SELECT COALESCE(sum(amount), 0) AS paid FROM invoice_payments WHERE invoice_id = $1 AND state = 'posted' AND created_at < $2`, [inv.id, p.created_at],
    );
    return { payment: { ...p, previously_paid: paid }, invoice: await this.detail(conn, inv), seller: await this.seller(conn, inv.company_id ?? null) };
  }

  /** The seller block for other modules' printouts (Sales quotations and orders). */
  async sellerFor(conn: Queryable, companyId: string | null) {
    return this.seller(conn, companyId);
  }

  /** The seller block: e-invoicing onboarding when there is one, else the company record. */
  private async seller(conn: Queryable, companyId: string | null) {
    const s = this.eims ? await this.eims.settingsRow(conn, companyId) : null;
    const [c] = companyId ? await conn.query(`SELECT * FROM companies WHERE id = $1`, [companyId]).catch(() => []) : [];
    return {
      legal_name: s?.seller_legal_name ?? c?.legal_name ?? c?.name ?? null,
      trade_name: s?.seller_trade_name ?? null,
      tin: s?.seller_tin ?? c?.tin ?? null,
      sub_tin: s?.seller_sub_tin ?? null,
      vat_number: s?.seller_vat_number ?? c?.vat_number ?? null,
      vat_registered_on: s?.seller_vat_registered_on ?? null,
      region: s?.seller_region ?? null,
      city: s?.seller_city ?? c?.city ?? null,
      zone: s?.seller_zone ?? null,
      subcity: s?.seller_subcity ?? null,
      wereda: s?.seller_wereda ?? null,
      kebele: s?.seller_kebele ?? null,
      house_number: s?.seller_house_number ?? null,
      phone: s?.seller_phone ?? c?.phone ?? null,
      email: s?.seller_email ?? c?.email ?? null,
      system_number: s?.system_number ?? null,
      einvoicing: !!(s?.enabled && s?.onboarding_state === 'locked') && (this.eims ? await this.eims.subscribed(conn) : false),
      logo_url: c?.logo_url ?? null,
    };
  }

  async exportCsv(ctx: CatalogContext, q: ListInvoicesQueryDto): Promise<string> {
    const { data } = await this.list(ctx, { ...q, page: 1, limit: 200 });
    const head = ['Number', 'Type', 'Status', 'Payment', 'Date', 'Due', 'Customer', 'Source', 'Untaxed', 'Taxes', 'Total', 'Due amount', 'Currency', 'IRN'];
    const body = (data as Row[]).map((r) => [r.name ?? 'Draft', DOCUMENT_LABELS[r.document_type as DocumentType] ?? r.document_type,
      STATE_LABELS[r.state as InvoiceState] ?? r.state, PAYMENT_STATE_LABELS[r.payment_state as PaymentState] ?? r.payment_state,
      dayText(r.invoice_date), dayText(r.due_date), r.customer_name, r.origin ?? '', r.amount_untaxed,
      r.amount_tax, r.amount_total, r.amount_residual, r.currency, r.irn ?? ''].map(csvCell).join(','));
    return [head.map(csvCell).join(','), ...body].join('\n');
  }

  // ── Settings ───────────────────────────────────────────────────────────────────

  async getSettings(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    return this.settingsFor(conn, defaultRecordCompany(scope));
  }

  async updateSettings(ctx: CatalogContext, dto: UpdateInvoicingSettingsDto) {
    const { conn, scope } = await this.open(ctx);
    const company = defaultRecordCompany(scope);
    const before = await this.settingsFor(conn, company);
    const row: Row = {};
    for (const c of ['default_payment_mode', 'default_terms', 'payment_instructions'] as const) if ((dto as Row)[c] !== undefined) row[c] = blank((dto as Row)[c]);
    if (dto.discount_entry !== undefined) row.discount_entry = dto.discount_entry;
    if (!Object.keys(row).length) return before;
    const pick = (c: string) => (row[c] !== undefined ? row[c] : before[c] ?? null);
    const [saved] = await conn.query(
      `INSERT INTO invoicing_settings (company_id, default_payment_mode, default_terms, payment_instructions, discount_entry, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $6, $5, $5)
       ON CONFLICT (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET default_payment_mode = EXCLUDED.default_payment_mode, default_terms = EXCLUDED.default_terms,
                     payment_instructions = EXCLUDED.payment_instructions, discount_entry = EXCLUDED.discount_entry,
                     updated_by = EXCLUDED.updated_by, updated_at = now()
       RETURNING *`,
      [company, pick('default_payment_mode') ?? 'CASH', pick('default_terms'), pick('payment_instructions'), ctx.user?.sub ?? null, pick('discount_entry') ?? 'percent'],
    );
    await this.timeline.recordChanges(ctx.tenantId, {
      entityType: ENTITY.settings, entityId: String(saved.id), moduleKey: 'invoicing', before, after: saved,
      fields: { default_payment_mode: 'Default payment mode', default_terms: 'Default terms', payment_instructions: 'Payment instructions', discount_entry: 'Line discounts typed as' },
      actorId: ctx.user?.sub, client: ctx.client,
    });
    return saved;
  }

  async getCustomerStoreCredit(ctx: CatalogContext, customerId: string) {
    const { conn, scope } = await this.open(ctx);
    const [c] = await conn.query(`SELECT id, company_id, branch_id FROM contacts WHERE id = $1`, [customerId]);
    if (!c || !isVisible(scope, c.company_id, c.branch_id)) throw new NotFoundException('That customer was not found');
    const params: unknown[] = [customerId];
    const where = ['sc.customer_id = $1'];
    const f = companyFilter(scope, 'sc', 2);
    if (f) { params.push(f.param); where.push(f.sql); }
    const [sum] = await conn.query(
      `SELECT COALESCE(SUM(sc.amount), 0)::float8 AS balance FROM customer_store_credits sc WHERE ${where.join(' AND ')}`,
      params,
    );
    const entries = await conn.query(
      `SELECT sc.id, sc.amount::float8 AS amount, sc.source_type, sc.source_id, sc.reference, sc.note, sc.created_at
       FROM customer_store_credits sc
       WHERE ${where.join(' AND ')}
       ORDER BY sc.created_at DESC
       LIMIT 50`,
      params,
    );
    return { customer_id: customerId, balance: n2(Number(sum?.balance ?? 0)), entries };
  }

  private rethrow(e: unknown): never {
    const err = e as { code?: string; constraint?: string; message?: string };
    if (err?.code === '23505' && (err.constraint === 'uq_invoices_name' || err.constraint === 'uq_invoice_payments_name')) {
      throw new ConflictException('Another document already has this number; try again');
    }
    // The legal-document triggers explain themselves (registered, posted, payments never deleted).
    if (err?.code === '23514' && err.message && !err.message.startsWith('new row')) throw new BadRequestException(err.message);
    throw e;
  }
}
