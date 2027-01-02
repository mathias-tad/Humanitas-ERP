import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService, type HookConnection } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import {
  assertBranchAssignable, assertCompanyAssignable, companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible,
  resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';
import { PriceListsService } from '../products/price-lists.service';
import { customerListId } from '../products/price-list-customers.service';
import { SalesTaxClient } from './sales-tax.client';
import { InvoicesService } from '../invoicing/invoices.service';
import { buyerProblem, regionCode, sellerIsGovernment } from '../invoicing/invoicing.rules';
import { ORDER_PERMISSIONS, VIEW_ALL_SALES_ORDERS, VIEW_SALES_MARGINS } from './sales.permissions';
import { SalesTemplatesService } from './sales-templates.service';
import {
  INVOICE_STATUS_LABELS, STATE_LABELS,
  changesPrice, creditProblem, defaultTransactionType, lineMargin, optionsProblem, orderMargin, templateToOrder, deliveryStatus, invoiceStatus, invoiceText, isQuotation, linesProblem,
  orderAmounts, orderDocumentTitle, overdueProblem, statesOfKind, transitionProblem, validityDate,
  type OrderState, type OverdueInfo, type TaxResult, type TransactionType,
} from './sales.rules';
import type {
  CancelOrderDto, ConfirmOrderDto, CreateOrderDto, ListOrdersQueryDto, OrderLineDto, OrderOptionDto, PreviewOrderDto, UpdateOrderDto, UpdateSalesSettingsDto,
} from './sales.dto';
import { dayText } from '../../common/dates/day-text';

type Row = Record<string, any>;
/** The company scope plus whose orders: null = everyone's, else only this user's. */
type SalesScope = CompanyScope & { mine: string | null };

export const ENTITY = { order: 'sale_order', settings: 'sales_settings' } as const;
const ADMIN_ROLES = ['owner', 'admin', 'administrator'];
/**
 * An order's invoice status, read live from its lines (Odoo's invoice_status): To invoice when a
 * line has something to bill under the order's policy, Fully invoiced when every line is billed.
 */
const INVOICE_STATUS_SQL = `(CASE WHEN o.state NOT IN ('sale', 'done') THEN 'no'
  WHEN EXISTS (SELECT 1 FROM sales_order_lines il LEFT JOIN products ip ON ip.id = il.product_id
                WHERE il.order_id = o.id AND il.display_type IS NULL
                  AND (CASE WHEN o.invoice_policy = 'delivery' AND COALESCE(ip.product_type, 'goods') <> 'service' THEN il.qty_delivered ELSE il.quantity END) > il.qty_invoiced)
    THEN 'to_invoice'
  WHEN NOT EXISTS (SELECT 1 FROM sales_order_lines il WHERE il.order_id = o.id AND il.display_type IS NULL AND il.qty_invoiced < il.quantity)
    THEN 'invoiced'
  ELSE 'no' END)`;
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);
const today = () => new Date().toISOString().slice(0, 10);

/** Header columns a person may change, and which of them still change after confirmation. */
const HEADER = ['transaction_type', 'price_list_id', 'validity_date', 'commitment_date', 'salesperson_id', 'customer_reference', 'origin',
  'payment_terms_days', 'invoice_policy', 'notes', 'terms'] as const;
const AFTER_CONFIRM = ['commitment_date', 'salesperson_id', 'customer_reference', 'origin', 'invoice_policy', 'notes', 'terms'] as const;
const LABELS: Record<string, string> = {
  transaction_type: 'Transaction type', price_list_id: 'Price list', validity_date: 'Expiry', commitment_date: 'Delivery date',
  salesperson_id: 'Salesperson', customer_reference: 'Customer reference', origin: 'Source', payment_terms_days: 'Payment terms (days)',
  invoice_policy: 'Invoicing policy', notes: 'Notes', terms: 'Terms and conditions', customer_name: 'Customer',
};

/** A priced line, ready to store. */
interface PricedLine {
  display_type: 'section' | 'note' | null;
  product_id: string | null;
  product_type?: string | null;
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
  price_source: 'rule' | 'base' | 'manual';
  discount_percent: number;
  figures?: TaxResult['lines'][number];
}

/**
 * Quotations and sales orders (featureslist §4; Odoo Sales -> Orders, and more).
 *
 * Prices come from the customer's price list (Products, rule 30); taxes from the calculation
 * service in MoR's order (rules 8 and 28). Lines snapshot the product's invoice fields. When the
 * tax engine is down an order is still saved, marked `totals_stale`, and cannot be sent or
 * confirmed until its figures are in. Deliveries are not Sales' business: a confirmed order is
 * announced on the module hooks (`sale.confirmed`) and the Sales-Inventory bridge answers.
 *
 * Scope (rule 16): orders belong to a company and branch; salespeople without
 * view_all_sales_orders see only the orders they sell or created.
 */
@Injectable()
export class SalesOrdersService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly prices: PriceListsService,
    private readonly taxes: SalesTaxClient,
    private readonly hooks: ModuleHooksService,
    private readonly invoices: InvoicesService,
    @Optional() private readonly templates?: SalesTemplatesService,
  ) {}

  // ── Plumbing ───────────────────────────────────────────────────────────────────

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const company = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const scope: SalesScope = { ...company, mine: this.can(ctx, VIEW_ALL_SALES_ORDERS) ? null : ctx.user?.sub ?? null };
    return { conn, scope };
  }

  /** Owners, Administrators and '*' hold every permission. */
  private can(ctx: CatalogContext, permission: string): boolean {
    const user = ctx.user;
    if (!user) return false;
    if (ADMIN_ROLES.includes(String(user.role ?? '').toLowerCase())) return true;
    const perms = user.permissions ?? [];
    return perms.includes('*') || perms.includes(permission);
  }

  private async findOrder(conn: Queryable, scope: SalesScope, id: string): Promise<Row> {
    const [o] = await conn.query(`SELECT * FROM sales_orders WHERE id = $1`, [id]);
    if (!o || !isVisible(scope, o.company_id, o.branch_id) || (scope.mine && o.salesperson_id !== scope.mine && o.created_by !== scope.mine)) {
      throw new NotFoundException('That quotation or order was not found');
    }
    return o;
  }

  private record(ctx: CatalogContext, id: string, eventType: 'created' | 'updated' | 'deleted' | 'stage_changed' | 'note', summary: string, payload?: Row) {
    return this.timeline.record(ctx.tenantId, {
      entityType: ENTITY.order, entityId: id, eventType, moduleKey: 'sales', summary, payload, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  private async nextNumber(conn: Queryable, companyId: string | null): Promise<string> {
    const [row] = await conn.query(
      `INSERT INTO sales_sequences (kind, prefix, next_number, company_id)
       VALUES ('order', COALESCE((SELECT s.prefix FROM sales_sequences s WHERE s.kind = 'order' AND s.company_id IS NULL LIMIT 1), 'S'), 2, $1)
       ON CONFLICT (kind, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET next_number = sales_sequences.next_number + 1, updated_at = now()
       RETURNING prefix, next_number - 1 AS n`,
      [companyId],
    );
    const prefix = String(row?.prefix ?? 'S').trim();
    return `${prefix}${String(Number(row?.n ?? 1)).padStart(5, '0')}`;
  }

  /** Sales settings for a company: its own row, else the shared row, else the defaults. */
  async settingsFor(conn: Queryable, companyId: string | null): Promise<Row> {
    let s: Row | undefined;
    if (companyId) s = (await conn.query(`SELECT * FROM sales_settings WHERE company_id = $1 LIMIT 1`, [companyId]))[0];
    if (!s) s = (await conn.query(`SELECT * FROM sales_settings WHERE company_id IS NULL LIMIT 1`))[0];
    return s ?? { quotation_validity_days: 30, credit_limit_check: 'warn', lock_confirmed_orders: false, default_terms: null, invoice_policy: 'order',
      overdue_check: 'off', overdue_grace_days: 0, invoice_on_delivery: 'off', return_window_days: 0, return_approval_required: true };
  }

  /**
   * A customer's overdue invoices (Sales builds on Invoicing): posted, not fully paid, due more than
   * the grace days ago; credit notes do not count.
   */
  async overdueFor(conn: Queryable, customerId: string, companyId: string | null, graceDays: number): Promise<OverdueInfo> {
    const [r] = await conn.query(
      `SELECT count(*)::int AS count, COALESCE(sum(amount_residual), 0) AS amount, min(due_date) AS oldest
         FROM invoices
        WHERE customer_id = $1 AND state = 'posted' AND document_type <> 'CRE' AND payment_state IN ('not_paid', 'partial')
          AND amount_residual > 0 AND due_date < CURRENT_DATE - $2::int
          AND ($3::uuid IS NULL OR company_id IS NULL OR company_id = $3)`,
      [customerId, Math.max(0, Math.floor(Number(graceDays) || 0)), companyId],
    );
    const oldest = r?.oldest ? (r.oldest instanceof Date ? r.oldest.toISOString() : String(r.oldest)).slice(0, 10) : null;
    const days = oldest ? Math.max(0, Math.floor((Date.now() - new Date(`${oldest}T00:00:00Z`).getTime()) / 86_400_000)) : 0;
    return { count: Number(r?.count ?? 0), amount: Math.round(Number(r?.amount ?? 0) * 100) / 100, oldest_due_date: oldest, days };
  }

  /**
   * Whether an order's goods may ship (the Sales <-> Inventory bridge asks before a delivery is
   * marked done): when the company blocks dispatch to customers with overdue invoices, a refusal,
   * unless this person may override it. Returns null to let it go.
   */
  async dispatchRefusal(ctx: CatalogContext, conn: Queryable, orderId: string): Promise<string | null> {
    const [o] = await conn.query(`SELECT id, name, customer_id, company_id FROM sales_orders WHERE id = $1`, [orderId]);
    if (!o) return null;
    const settings = await this.settingsFor(conn, o.company_id ?? null);
    if (settings.overdue_check !== 'block') return null;
    const problem = overdueProblem(await this.overdueFor(conn, o.customer_id, o.company_id ?? null, Number(settings.overdue_grace_days ?? 0)));
    if (!problem) return null;
    if (this.can(ctx, ORDER_PERMISSIONS.overrideOverdue)) {
      await this.timeline.record(ctx.tenantId, {
        entityType: ENTITY.order, entityId: o.id, eventType: 'note', moduleKey: 'sales',
        summary: `Shipped despite overdue invoices: ${problem}`, actorId: ctx.user?.sub, client: ctx.client,
      });
      return null;
    }
    return `${problem}; the goods of ${o.name} cannot ship until they are paid. Ask someone who may ship to customers with overdue invoices.`;
  }

  private async customer(conn: Queryable, scope: SalesScope, id: string): Promise<Row> {
    const [c] = await conn.query(
      `SELECT id, name, legal_name, tin, vat_number, is_customer, is_active, credit_limit, payment_terms_days, company_id, region, city
         FROM contacts WHERE id = $1`,
      [id],
    );
    if (!c || !isVisible(scope, c.company_id)) throw new NotFoundException('That customer was not found');
    if (c.is_active === false) throw new BadRequestException(`${c.name} is archived; restore the contact first`);
    return c;
  }

  private async checkUser(conn: Queryable, id: string | null | undefined) {
    if (!id) return;
    const [u] = await conn.query(`SELECT id FROM users WHERE id = $1 AND COALESCE(is_active, true)`, [id]);
    if (!u) throw new BadRequestException('That salesperson is not an active user');
  }

  // ── Pricing and taxes ──────────────────────────────────────────────────────────

  /**
   * Price the lines on the order's price list and snapshot each product's invoice fields. A typed
   * price or a discount needs change_sales_prices, unless the line already had it.
   */
  private async priceLines(
    ctx: CatalogContext, conn: Queryable, scope: SalesScope,
    header: { price_list_id: string; customer_id: string | null; day: string },
    lines: OrderLineDto[], existing: Row[] = [],
  ): Promise<PricedLine[]> {
    const problem = linesProblem(lines);
    if (problem) throw new BadRequestException(problem);
    const ids = [...new Set(lines.filter((l) => !l.display_type && l.product_id).map((l) => l.product_id as string))];
    const products: Row[] = ids.length ? await conn.query(
      `SELECT p.id, p.name, p.product_type, p.has_variants, p.is_active, p.can_be_sold, p.company_id, p.branch_id, p.item_code,
              p.tax_code, COALESCE(p.excise_rate, c.excise_rate, 0) AS excise_rate, COALESCE(p.invoice_description, p.name) AS invoice_description,
              p.nature_of_supply, p.harmonization_code, p.uom_id, u.mor_code
         FROM products p
         LEFT JOIN product_categories c ON c.id = p.category_id
         LEFT JOIN uoms u ON u.id = p.uom_id
        WHERE p.id = ANY($1::uuid[])`,
      [ids],
    ) : [];
    const byId = new Map(products.map((p) => [String(p.id), p]));
    const before = new Map(existing.map((l) => [String(l.id), l]));
    const mayChangePrices = this.can(ctx, ORDER_PERMISSIONS.changePrices);
    const out: PricedLine[] = [];
    for (const [i, l] of lines.entries()) {
      if (l.display_type) {
        out.push({ display_type: l.display_type, product_id: null, name: String(l.name ?? '').trim(), item_code: null, invoice_description: null,
          uom_id: null, unit_code: null, nature_of_supply: null, harmonization_code: null, tax_code: null, excise_rate: 0, quantity: 0,
          unit_price: 0, price_source: 'base', discount_percent: 0 });
        continue;
      }
      const p = byId.get(String(l.product_id));
      if (!p || !isVisible(scope, p.company_id, p.branch_id)) throw new BadRequestException(`Line ${i + 1}: that product was not found in your company or branch`);
      if (p.has_variants) throw new BadRequestException(`Line ${i + 1}: "${p.name}" has variants; choose one of them`);
      if (p.is_active === false) throw new BadRequestException(`Line ${i + 1}: "${p.name}" is archived`);
      if (p.can_be_sold === false) throw new BadRequestException(`Line ${i + 1}: "${p.name}" is not sold (Can be sold is off)`);
      const quantity = Number(l.quantity);
      const listed = await this.prices.price(ctx, {
        product_id: String(p.id), price_list_id: header.price_list_id, customer_id: header.customer_id ?? undefined, quantity, date: header.day,
      } as never);
      if (listed.quantity_problem) throw new BadRequestException(`Line ${i + 1}: ${listed.quantity_problem}`);
      const old = l.id ? before.get(l.id) : undefined;
      const typed = l.unit_price !== undefined && l.unit_price !== null;
      const unitPrice = typed ? Number(l.unit_price) : listed.price;
      const discount = Number(l.discount_percent ?? 0);
      const unchanged = old && Number(old.unit_price) === unitPrice && Number(old.discount_percent) === discount && old.product_id === l.product_id;
      if (changesPrice(l, listed.price) && !unchanged && !mayChangePrices) {
        throw new ForbiddenException(`Line ${i + 1}: you may not change prices or give discounts (change_sales_prices); remove the price to use the list price`);
      }
      out.push({
        display_type: null,
        product_id: String(p.id),
        product_type: p.product_type,
        name: String(l.name ?? '').trim() || String(p.invoice_description ?? p.name),
        item_code: p.item_code ?? null,
        invoice_description: invoiceText(String(l.name ?? '').trim() || String(p.invoice_description ?? p.name)),
        uom_id: p.uom_id ?? null,
        unit_code: p.mor_code ?? null,
        nature_of_supply: p.nature_of_supply ?? null,
        harmonization_code: p.harmonization_code ?? null,
        tax_code: String(p.tax_code ?? 'VAT15'),
        excise_rate: Number(p.excise_rate ?? 0),
        quantity,
        unit_price: Math.round(unitPrice * 100) / 100,
        price_source: typed && Math.abs(unitPrice - listed.price) >= 0.005 ? 'manual' : (unchanged && old?.price_source === 'manual' ? 'manual' : listed.source),
        discount_percent: discount,
      });
    }
    return out;
  }

  /** Taxes and totals from the calculation service; null when it cannot be reached. */
  private async tax(ctx: CatalogContext, transactionType: TransactionType, lines: PricedLine[]): Promise<TaxResult | null> {
    const products = lines.filter((l) => !l.display_type);
    try {
      const res = await this.taxes.calculate(ctx.tenantId, transactionType, products.map((l) => ({
        quantity: l.quantity, unit_price: l.unit_price, discount_percent: l.discount_percent, excise_rate: l.excise_rate, tax_code: l.tax_code as string,
      })));
      products.forEach((l, i) => { l.figures = res.lines[i]; });
      return res;
    } catch (e) {
      if (e instanceof ServiceUnavailableException) return null;
      throw e;
    }
  }

  private async writeLines(m: Queryable, orderId: string, lines: PricedLine[]) {
    await m.query(`DELETE FROM sales_order_lines WHERE order_id = $1`, [orderId]);
    for (const [i, l] of lines.entries()) {
      const f = l.figures;
      await m.query(
        `INSERT INTO sales_order_lines
           (order_id, sequence, display_type, product_id, name, item_code, invoice_description, uom_id, unit_code, nature_of_supply,
            harmonization_code, tax_code, excise_rate, quantity, unit_price, price_source, discount_percent,
            line_total, discount_amount, excise_amount, pre_tax_value, tax_amount, total)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)`,
        [orderId, (i + 1) * 10, l.display_type, l.product_id, l.name, l.item_code, l.invoice_description, l.uom_id, l.unit_code,
          l.nature_of_supply, l.harmonization_code, l.tax_code, l.excise_rate, l.quantity, l.unit_price, l.price_source, l.discount_percent,
          f?.line_total ?? 0, f?.discount_amount ?? 0, f?.excise_amount ?? 0, f?.pre_tax_value ?? 0, f?.tax_amount ?? 0, f?.total ?? 0],
      );
    }
  }

  private async writeTotals(m: Queryable, orderId: string, res: TaxResult | null, actor: string | null) {
    if (!res) {
      await m.query(`UPDATE sales_orders SET totals_stale = true, updated_by = $1, updated_at = now() WHERE id = $2`, [actor, orderId]);
      return;
    }
    const a = orderAmounts(res.totals);
    await m.query(
      `UPDATE sales_orders SET amount_total_lines = $1, amount_discount = $2, amount_excise = $3, amount_untaxed = $4, amount_tax = $5,
              amount_total = $6, amount_vat_withheld = $7, amount_income_withholding = $8, totals_stale = false, updated_by = $9, updated_at = now()
        WHERE id = $10`,
      [a.amount_total_lines, a.amount_discount, a.amount_excise, a.amount_untaxed, a.amount_tax, a.amount_total, a.amount_vat_withheld,
        a.amount_income_withholding, actor, orderId],
    );
  }

  private async storedLines(conn: Queryable, orderId: string): Promise<Row[]> {
    return conn.query(`SELECT * FROM sales_order_lines WHERE order_id = $1 ORDER BY sequence, created_at`, [orderId]);
  }

  /** The stored lines as the person would send them (to price again after a header change). */
  private asInput(lines: Row[]): OrderLineDto[] {
    return lines.map((l) => (l.display_type
      ? { id: l.id, display_type: l.display_type, name: l.name }
      : { id: l.id, product_id: l.product_id, name: l.name, quantity: Number(l.quantity),
          ...(l.price_source === 'manual' ? { unit_price: Number(l.unit_price) } : {}), discount_percent: Number(l.discount_percent) }));
  }

  // ── Optional products and margins (featureslist §4) ───────────────────────────

  /** Price optional products like lines (same price list and price rules); they stay outside the totals. */
  private async priceOptions(
    ctx: CatalogContext, conn: Queryable, scope: SalesScope, header: { price_list_id: string; customer_id: string | null; day: string },
    options: OrderOptionDto[], existing: Row[] = [],
  ): Promise<PricedLine[]> {
    const problem = optionsProblem(options);
    if (problem) throw new BadRequestException(problem);
    if (!options.length) return [];
    try {
      return await this.priceLines(ctx, conn, scope, header,
        options.map((o) => ({ id: o.id, product_id: o.product_id, name: o.name, quantity: Number(o.quantity ?? 1), unit_price: o.unit_price, discount_percent: o.discount_percent })),
        existing);
    } catch (e) {
      // Name the optional product, not "line", in the message.
      if (e instanceof BadRequestException || e instanceof ForbiddenException) {
        const msg = (e as Error).message.replace(/^Line (\d+):/, 'Optional product $1:');
        throw e instanceof ForbiddenException ? new ForbiddenException(msg) : new BadRequestException(msg);
      }
      throw e;
    }
  }

  private async writeOptions(m: Queryable, orderId: string, options: PricedLine[]) {
    await m.query(`DELETE FROM sales_order_options WHERE order_id = $1`, [orderId]);
    for (const [i, o] of options.entries()) {
      await m.query(
        `INSERT INTO sales_order_options (order_id, sequence, product_id, name, quantity, unit_price, price_source, discount_percent)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [orderId, (i + 1) * 10, o.product_id, o.name, o.quantity, o.unit_price, o.price_source, o.discount_percent],
      );
    }
  }

  private async storedOptions(conn: Queryable, orderId: string): Promise<Row[]> {
    return conn.query(`SELECT * FROM sales_order_options WHERE order_id = $1 ORDER BY sequence, created_at`, [orderId]);
  }

  private optionsAsInput(options: Row[]): OrderOptionDto[] {
    return options.map((o) => ({ id: o.id, product_id: o.product_id, name: o.name, quantity: Number(o.quantity),
      ...(o.price_source === 'manual' ? { unit_price: Number(o.unit_price) } : {}), discount_percent: Number(o.discount_percent) }));
  }

  /** Cost, margin and margin % per product line and for the order, from the products' cost. */
  private async withMargins(conn: Queryable, lines: Row[]): Promise<{ lines: Row[]; margin: ReturnType<typeof orderMargin> }> {
    const ids = [...new Set(lines.filter((l) => !l.display_type && l.product_id).map((l) => String(l.product_id)))];
    const costs: Row[] = ids.length ? await conn.query(`SELECT id, cost_price FROM products WHERE id = ANY($1::uuid[])`, [ids]) : [];
    const byId = new Map(costs.map((c) => [String(c.id), c.cost_price]));
    const out: Row[] = lines.map((l: Row) => ({
      ...l, margin: l.display_type || !l.product_id ? null : lineMargin(l.pre_tax_value ?? 0, byId.get(String(l.product_id)), l.quantity),
    }));
    return { lines: out, margin: orderMargin(out.filter((l) => !l.display_type)) };
  }

  /** Price and tax an order's stored lines again (after a header change, or when its figures are stale). */
  private async refigure(ctx: CatalogContext, conn: HookConnection, scope: SalesScope, o: Row): Promise<boolean> {
    const stored = await this.storedLines(conn, o.id);
    const priced = await this.priceLines(ctx, conn, scope, { price_list_id: o.price_list_id, customer_id: o.customer_id, day: today() },
      this.asInput(stored), stored);
    const res = await this.tax(ctx, o.transaction_type, priced);
    await conn.transaction(async (m: Queryable) => {
      await this.writeLines(m, o.id, priced);
      await this.writeTotals(m, o.id, res, ctx.user?.sub ?? null);
    });
    return !!res;
  }

  private async priceListFor(ctx: CatalogContext, conn: Queryable, customerId: string, wanted?: string | null): Promise<{ id: string; currency: string }> {
    const id = wanted ?? (await customerListId(conn, customerId)) ?? (await this.prices.getDefault(ctx)).id;
    const [list] = await conn.query(`SELECT id, currency, is_active FROM price_lists WHERE id = $1`, [id]);
    if (!list) throw new BadRequestException('That price list was not found');
    if (list.is_active === false) throw new BadRequestException('That price list is archived');
    return { id: String(list.id), currency: String(list.currency ?? 'ETB').trim() };
  }

  // ── Read ───────────────────────────────────────────────────────────────────────

  async list(ctx: CatalogContext, q: ListOrdersQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const states = q.state ? [q.state] : statesOfKind(q.kind);
    const params: unknown[] = [states, q.customer_id ?? null, q.salesperson_id ?? null, q.search ? `%${q.search.trim()}%` : null, q.from ?? null, q.to ?? null,
      q.invoice_status ?? null];
    const where = [
      '($1::text[] IS NULL OR o.state = ANY($1::text[]))',
      '($2::uuid IS NULL OR o.customer_id = $2)',
      '($3::uuid IS NULL OR o.salesperson_id = $3)',
      '($4::text IS NULL OR o.name ILIKE $4 OR o.customer_name ILIKE $4 OR o.customer_reference ILIKE $4 OR o.origin ILIKE $4)',
      '($5::date IS NULL OR o.order_date::date >= $5)',
      '($6::date IS NULL OR o.order_date::date <= $6)',
      `($7::text IS NULL OR ${INVOICE_STATUS_SQL} = $7)`,
    ];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (scope.mine) { const n = params.push(scope.mine); where.push(`(o.salesperson_id = $${n} OR o.created_by = $${n})`); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM sales_orders o ${w}`, params);
    const data = await conn.query(
      `SELECT o.id, o.name, o.state, o.customer_id, o.customer_name, o.order_date, o.validity_date, o.commitment_date, o.confirmed_at,
              o.salesperson_id, u.full_name AS salesperson_name, o.currency, o.amount_untaxed, o.amount_tax, o.amount_total, o.totals_stale,
              o.customer_reference, o.company_id, o.branch_id, o.invoice_policy, ${INVOICE_STATUS_SQL} AS invoice_status,
              (SELECT CASE WHEN count(*) FILTER (WHERE COALESCE(p.product_type, 'goods') <> 'service') = 0 THEN 'none'
                           WHEN COALESCE(sum(l.qty_delivered), 0) = 0 THEN 'nothing'
                           WHEN bool_and(l.qty_delivered >= l.quantity) FILTER (WHERE COALESCE(p.product_type, 'goods') <> 'service') THEN 'full'
                           ELSE 'partial' END
                 FROM sales_order_lines l LEFT JOIN products p ON p.id = l.product_id
                WHERE l.order_id = o.id AND l.display_type IS NULL) AS delivery_status
         FROM sales_orders o LEFT JOIN users u ON u.id = o.salesperson_id
         ${w}
        ORDER BY o.order_date DESC, o.name DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    // Tab counts within everything else that is filtered (customer, salesperson, search, dates, scope).
    const countParams = [null, ...params.slice(1, 6), null, ...params.slice(7)];
    const [counts] = await conn.query(
      `SELECT count(*) FILTER (WHERE state IN ('draft', 'sent'))::int AS quotations,
              count(*) FILTER (WHERE state IN ('sale', 'done'))::int AS orders,
              count(*) FILTER (WHERE state = 'cancel')::int AS cancelled,
              count(*) FILTER (WHERE ${INVOICE_STATUS_SQL} = 'to_invoice')::int AS to_invoice,
              COALESCE(sum(amount_total) FILTER (WHERE state IN ('sale', 'done')), 0) AS orders_total
         FROM sales_orders o ${w}`,
      countParams,
    );
    return { data, meta: { page, limit, total }, counts };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    let o = await this.findOrder(conn, scope, id);
    // Figures the tax engine could not compute earlier are tried again on every open.
    if (o.totals_stale && isQuotation(o.state)) {
      if (await this.refigure(ctx, conn, scope, o)) o = await this.findOrder(conn, scope, id);
    }
    return this.detail(conn, o, this.can(ctx, VIEW_SALES_MARGINS));
  }

  /** Everything the printable quotation / sales order (A4) shows: order, lines, seller and title. */
  async printData(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    let o = await this.findOrder(conn, scope, id);
    if (o.totals_stale && isQuotation(o.state)) {
      if (await this.refigure(ctx, conn, scope, o)) o = await this.findOrder(conn, scope, id);
    }
    const detail = await this.detail(conn, o);
    const seller = await this.invoices.sellerFor(conn, o.company_id ?? null);
    return { ...detail, seller, document_title: orderDocumentTitle(o.state, o.confirmed_at) };
  }

  private async detail(conn: Queryable, o: Row, margins = false) {
    let lines: Row[] = await conn.query(
      `SELECT l.*, p.name AS product_name, p.sku, p.product_type, u.name AS uom_name
         FROM sales_order_lines l
         LEFT JOIN products p ON p.id = l.product_id
         LEFT JOIN uoms u ON u.id = l.uom_id
        WHERE l.order_id = $1 ORDER BY l.sequence, l.created_at`,
      [o.id],
    );
    const [extra] = await conn.query(
      `SELECT u.full_name AS salesperson_name, pl.name AS price_list_name, c.credit_limit, c.phone AS customer_phone, c.email AS customer_email,
              c.region AS customer_region, c.city AS customer_city, c.subcity AS customer_subcity, c.woreda AS customer_woreda,
              c.kebele AS customer_kebele, c.house_number AS customer_house_number, c.zone AS customer_zone
         FROM (SELECT 1) one
         LEFT JOIN users u ON u.id = $1
         LEFT JOIN price_lists pl ON pl.id = $2
         LEFT JOIN contacts c ON c.id = $3`,
      [o.salesperson_id ?? null, o.price_list_id ?? null, o.customer_id],
    );
    const invoicing = invoiceStatus(o.state, o.invoice_policy, lines as never);
    const options = await conn.query(
      `SELECT op.id, op.product_id, op.name, op.quantity, op.unit_price, op.price_source, op.discount_percent, p.name AS product_name, p.sku, u.name AS uom_name
         FROM sales_order_options op
         LEFT JOIN products p ON p.id = op.product_id
         LEFT JOIN uoms u ON u.id = p.uom_id
        WHERE op.order_id = $1 ORDER BY op.sequence, op.created_at`,
      [o.id],
    );
    let margin: ReturnType<typeof orderMargin> | null = null;
    if (margins) {
      const m = await this.withMargins(conn, lines);
      lines = m.lines;
      margin = m.margin;
    }
    // Overdue invoices of the customer, shown on the order (and, when the company blocks, stopping the dispatch).
    const settings = await this.settingsFor(conn, o.company_id ?? null);
    const overdue = settings.overdue_check && settings.overdue_check !== 'off'
      ? await this.overdueFor(conn, o.customer_id, o.company_id ?? null, Number(settings.overdue_grace_days ?? 0)) : null;
    const smartButtons = await this.smartButtons(conn, o);

    return {
      ...o, ...(extra ?? {}), lines, options, ...(margins ? { margin } : {}), delivery_status: deliveryStatus(lines as never), state_label: STATE_LABELS[o.state as OrderState],
      invoice_status: invoicing, invoice_status_label: INVOICE_STATUS_LABELS[invoicing],
      overdue: overdue && overdue.count > 0 ? { ...overdue, check: settings.overdue_check } : null,
      smart_buttons: smartButtons,
    };
  }

  /** The order's history: every change, state move, delivery and note (featureslist §30). */
  async timelineFor(ctx: CatalogContext, id: string, opts: { limit?: number; before?: string }) {
    const { conn, scope } = await this.open(ctx);
    await this.findOrder(conn, scope, id);
    return this.timeline.list(ctx.tenantId, ENTITY.order, id, opts);
  }

  /** Price and tax lines without saving: the form's live totals. */
  async preview(ctx: CatalogContext, dto: PreviewOrderDto) {
    const { conn, scope } = await this.open(ctx);
    const customer = dto.customer_id ? await this.customer(conn, scope, dto.customer_id) : null;
    const list = customer ? await this.priceListFor(ctx, conn, customer.id, dto.price_list_id) : { id: dto.price_list_id ?? (await this.prices.getDefault(ctx)).id, currency: 'ETB' };
    const priced = await this.priceLines(ctx, conn, scope, { price_list_id: list.id, customer_id: customer?.id ?? null, day: today() }, dto.lines);
    const gov = await sellerIsGovernment(conn, defaultRecordCompany(scope) ?? null);
    const transactionType = (dto.transaction_type ?? defaultTransactionType(customer ?? {}, gov)) as TransactionType;
    const res = await this.tax(ctx, transactionType, priced);
    const lines: Row[] = priced.map((l) => ({ ...l, ...(l.figures ?? {}) }));
    if (this.can(ctx, VIEW_SALES_MARGINS)) {
      const m = await this.withMargins(conn, lines);
      return { price_list_id: list.id, currency: list.currency, transaction_type: transactionType, totals_stale: !res,
        lines: m.lines, totals: res?.totals ?? null, margin: m.margin };
    }
    return {
      price_list_id: list.id, currency: list.currency, transaction_type: transactionType, totals_stale: !res,
      lines, totals: res?.totals ?? null,
    };
  }

  // ── Write ──────────────────────────────────────────────────────────────────────

  async create(ctx: CatalogContext, dto: CreateOrderDto) {
    const { conn, scope } = await this.open(ctx);
    const customer = await this.customer(conn, scope, dto.customer_id);
    // A template fills what the person did not send: lines, optional products, validity, notes and terms.
    let template: Row | null = null;
    if (dto.template_id) {
      if (!this.templates) throw new BadRequestException('Quotation templates are not available');
      template = await this.templates.find(conn, scope, dto.template_id);
      if (template.is_active === false) throw new BadRequestException(`The template ${template.name} is archived`);
      const fill = templateToOrder(template.lines);
      dto = {
        ...dto,
        lines: dto.lines ?? fill.lines,
        options: dto.options ?? fill.options,
        notes: dto.notes ?? template.notes ?? undefined,
        terms: dto.terms ?? template.terms ?? undefined,
        validity_date: dto.validity_date ?? (template.validity_days != null ? validityDate(today(), Number(template.validity_days)) ?? undefined : undefined),
      };
    }
    await this.checkUser(conn, dto.salesperson_id);
    const company = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, company);
    const branch = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branch);
    const list = await this.priceListFor(ctx, conn, customer.id, dto.price_list_id);
    const settings = await this.settingsFor(conn, company ?? null);
    const transactionType = (dto.transaction_type ?? defaultTransactionType(customer, await sellerIsGovernment(conn, company ?? null))) as TransactionType;
    const priced = await this.priceLines(ctx, conn, scope, { price_list_id: list.id, customer_id: customer.id, day: today() }, dto.lines ?? []);
    const pricedOptions = await this.priceOptions(ctx, conn, scope, { price_list_id: list.id, customer_id: customer.id, day: today() }, dto.options ?? []);
    const res = await this.tax(ctx, transactionType, priced);
    const actor = ctx.user?.sub ?? null;
    const created = await conn.transaction(async (m: Queryable) => {
      const name = await this.nextNumber(m, company ?? null);
      const [o] = await m.query(
        `INSERT INTO sales_orders
           (name, customer_id, customer_name, customer_tin, customer_vat_number, transaction_type, price_list_id, currency, validity_date,
            commitment_date, salesperson_id, customer_reference, origin, payment_terms_days, notes, terms, company_id, branch_id,
            created_by, updated_by, invoice_policy, template_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $19, $20, $21)
         RETURNING id, name`,
        [name, customer.id, customer.legal_name || customer.name, customer.tin ?? null, customer.vat_number ?? null, transactionType, list.id,
          list.currency, dto.validity_date ?? validityDate(today(), Number(settings.quotation_validity_days ?? 30)),
          dto.commitment_date ?? null, dto.salesperson_id ?? actor, blank(dto.customer_reference), blank(dto.origin),
          dto.payment_terms_days ?? Number(customer.payment_terms_days ?? 0), blank(dto.notes), blank(dto.terms) ?? settings.default_terms ?? null,
          company ?? null, branch ?? null, actor, dto.invoice_policy ?? settings.invoice_policy ?? 'order', template?.id ?? null],
      );
      await this.writeLines(m, o.id, priced);
      await this.writeOptions(m, o.id, pricedOptions);
      await this.writeTotals(m, o.id, res, actor);
      // Selling to a contact makes it a customer (Odoo does the same).
      if (!customer.is_customer) await m.query(`UPDATE contacts SET is_customer = true, updated_at = now() WHERE id = $1`, [customer.id]);
      return o as { id: string; name: string };
    }).catch((e: unknown) => this.rethrow(e));
    await this.record(ctx, created.id, 'created', `Quotation ${created.name} created for ${customer.name}${template ? ` from the template ${template.name}` : ''}`,
      { lines: priced.length, options: pricedOptions.length });
    return this.get(ctx, created.id);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateOrderDto) {
    const { conn, scope } = await this.open(ctx);
    const before = await this.findOrder(conn, scope, id);
    if (before.state === 'done') throw new BadRequestException(`${before.name} is locked; unlock it to change it`);
    if (before.state === 'cancel') throw new BadRequestException(`${before.name} is cancelled; set it back to quotation to change it`);
    const quotation = isQuotation(before.state);
    if (!quotation) {
      const locked = [...HEADER.filter((c) => !(AFTER_CONFIRM as readonly string[]).includes(c)), 'customer_id', 'lines', 'options']
        .filter((c) => (dto as Row)[c] !== undefined);
      if (locked.length) {
        throw new BadRequestException(`A confirmed order keeps its customer, prices and lines (${locked.join(', ')}); cancel it and set it back to quotation to change them`);
      }
    }
    await this.checkUser(conn, dto.salesperson_id);
    const row: Row = {};
    for (const c of HEADER) if ((dto as Row)[c] !== undefined) row[c] = blank((dto as Row)[c]);
    let customer: Row | null = null;
    // The customer's name, TIN and VAT number are taken again on every save (the seller may just have
    // filled them in on the page); a new customer also brings its price list and transaction type.
    if (dto.customer_id) {
      const changed = dto.customer_id !== before.customer_id;
      customer = await this.customer(conn, scope, dto.customer_id);
      Object.assign(row, { customer_id: customer.id, customer_name: customer.legal_name || customer.name, customer_tin: customer.tin ?? null,
        customer_vat_number: customer.vat_number ?? null });
      if (changed && dto.price_list_id === undefined) row.price_list_id = (await this.priceListFor(ctx, conn, customer.id)).id;
      if (changed && dto.transaction_type === undefined) row.transaction_type = defaultTransactionType(customer, await sellerIsGovernment(conn, before.company_id ?? null));
    }
    if (row.price_list_id !== undefined && row.price_list_id !== before.price_list_id) {
      const list = await this.priceListFor(ctx, conn, String(row.customer_id ?? before.customer_id), row.price_list_id);
      row.currency = list.currency;
    }
    const merged = { ...before, ...row };
    const reprice = quotation && (dto.lines !== undefined || ['customer_id', 'price_list_id', 'transaction_type'].some((c) => row[c] !== undefined && row[c] !== before[c]));
    let priced: PricedLine[] | null = null;
    let pricedOptions: PricedLine[] | null = null;
    let res: TaxResult | null = null;
    const header = { price_list_id: merged.price_list_id, customer_id: merged.customer_id, day: today() };
    if (reprice) {
      const stored = await this.storedLines(conn, id);
      priced = await this.priceLines(ctx, conn, scope, header, dto.lines ?? this.asInput(stored), stored);
      res = await this.tax(ctx, merged.transaction_type, priced);
    }
    if (quotation && (reprice || dto.options !== undefined)) {
      const storedOpts = await this.storedOptions(conn, id);
      pricedOptions = await this.priceOptions(ctx, conn, scope, header, dto.options ?? this.optionsAsInput(storedOpts), storedOpts);
    }
    const cols = Object.keys(row);
    await conn.transaction(async (m: Queryable) => {
      if (cols.length) {
        await m.query(
          `UPDATE sales_orders SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now()
            WHERE id = $${cols.length + 2}`,
          [...cols.map((c) => row[c]), ctx.user?.sub ?? null, id],
        );
      }
      if (priced) {
        await this.writeLines(m, id, priced);
        await this.writeTotals(m, id, res, ctx.user?.sub ?? null);
      }
      if (pricedOptions) await this.writeOptions(m, id, pricedOptions);
    });
    const after = await this.findOrder(conn, scope, id);
    await this.timeline.recordChanges(ctx.tenantId, {
      entityType: ENTITY.order, entityId: id, moduleKey: 'sales', before, after, fields: LABELS, actorId: ctx.user?.sub, client: ctx.client,
    });
    if (priced) await this.record(ctx, id, 'updated', `Lines of ${after.name} updated (${priced.filter((l) => !l.display_type).length} products)`);
    if (!quotation && (cols.length || priced)) {
      await conn.query(`UPDATE sales_orders SET revision = revision + 1, revised_at = now() WHERE id = $1`, [id]);
    }
    return this.detail(conn, after, this.can(ctx, VIEW_SALES_MARGINS));
  }

  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    if (!['draft', 'cancel'].includes(o.state) || o.confirmed_at) {
      throw new BadRequestException('Only a quotation that was never confirmed can be deleted; cancel an order instead');
    }
    await conn.query(`DELETE FROM sales_orders WHERE id = $1`, [id]);
    await this.record(ctx, id, 'deleted', `Quotation ${o.name} deleted`);
    return { id, deleted: true };
  }

  async duplicate(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    const lines = this.asInput(await this.storedLines(conn, id)).map(({ id: _id, ...l }) => l);
    const options = this.optionsAsInput(await this.storedOptions(conn, id)).map(({ id: _id, ...op }) => op);
    // Someone who may not change prices gets list prices on the copy.
    const keepPrices = this.can(ctx, ORDER_PERMISSIONS.changePrices);
    const copy = await this.create(ctx, {
      customer_id: o.customer_id, transaction_type: o.transaction_type, price_list_id: o.price_list_id, customer_reference: o.customer_reference ?? undefined,
      origin: o.name, payment_terms_days: o.payment_terms_days, notes: o.notes ?? undefined, terms: o.terms ?? undefined,
      company_id: o.company_id ?? undefined, branch_id: o.branch_id ?? undefined,
      lines: lines.map((l) => (keepPrices ? l : { ...l, unit_price: undefined, discount_percent: 0 })),
      options: options.map((op) => (keepPrices ? op : { ...op, unit_price: undefined, discount_percent: 0 })),
    });
    await this.record(ctx, id, 'note', `Copied to ${copy.name}`);
    return copy;
  }

  /** The customer takes an optional product: it becomes a line of the quotation and the totals change. */
  async addOption(ctx: CatalogContext, id: string, optionId: string) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    if (!isQuotation(o.state)) throw new BadRequestException(`${o.name} is confirmed; optional products are added while it is a quotation`);
    const options = await this.storedOptions(conn, id);
    const chosen = options.find((x) => String(x.id) === optionId);
    if (!chosen) throw new NotFoundException('That optional product is not on this quotation');
    const lines = this.asInput(await this.storedLines(conn, id));
    const [taken] = this.optionsAsInput([chosen]);
    const { id: _id, ...line } = taken;
    const result = await this.update(ctx, id, {
      lines: [...lines, line],
      options: this.optionsAsInput(options.filter((x) => String(x.id) !== optionId)),
    });
    await this.record(ctx, id, 'note', `Optional product ${chosen.name} added to ${o.name}`);
    return result;
  }

  // ── State ──────────────────────────────────────────────────────────────────────

  private async move(ctx: CatalogContext, conn: Queryable, o: Row, to: OrderState, extra: Row = {}) {
    const problem = transitionProblem(o.state, to);
    if (problem) throw new BadRequestException(problem);
    const cols = Object.keys(extra);
    await conn.query(
      `UPDATE sales_orders SET state = $1${cols.map((c, i) => `, ${c} = $${i + 2}`).join('')}, updated_by = $${cols.length + 2}, updated_at = now()
        WHERE id = $${cols.length + 3}`,
      [to, ...cols.map((c) => extra[c]), ctx.user?.sub ?? null, o.id],
    );
  }

  /** Figures must be in before a quotation goes out or is confirmed. */
  private async ensureFigures(ctx: CatalogContext, conn: HookConnection, scope: SalesScope, o: Row) {
    if (!o.totals_stale) return;
    if (!(await this.refigure(ctx, conn, scope, o))) {
      throw new ServiceUnavailableException('The tax calculator is not reachable, so this order has no taxes yet; try again in a moment');
    }
  }

  async send(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    await this.ensureFigures(ctx, conn, scope, o);
    await this.hasProductLine(conn, o);
    await this.move(ctx, conn, o, 'sent');
    await this.record(ctx, id, 'stage_changed', `Quotation ${o.name} marked as sent`);
    return this.get(ctx, id);
  }

  private async hasProductLine(conn: Queryable, o: Row) {
    const [{ n }] = await conn.query(`SELECT count(*)::int AS n FROM sales_order_lines WHERE order_id = $1 AND display_type IS NULL`, [o.id]);
    if (!n) throw new BadRequestException(`${o.name} has no product lines`);
  }

  /**
   * Quotation -> sales order. Checks the lines, the figures and the customer's credit limit, then
   * announces the order (`sale.confirmed`): the Sales-Inventory bridge creates its delivery.
   */
  async confirm(ctx: CatalogContext, id: string, dto: ConfirmOrderDto = {}) {
    const { conn, scope } = await this.open(ctx);
    let o = await this.findOrder(conn, scope, id);
    const problem = transitionProblem(o.state, 'sale');
    if (problem) throw new BadRequestException(problem);
    // A discount asked for on the quotation's CRM deal must be decided first (CRM discount approvals).
    // A rejected discount is never applied, so the quotation can then be confirmed without it.
    if (o.crm_opportunity_id) {
      const [approval]: Row[] = await conn.query(
        `SELECT status FROM approval_requests WHERE entity_type = 'crm_opportunity' AND entity_id = $1 AND workflow_type = 'sales_discount'
          ORDER BY created_at DESC LIMIT 1`,
        [o.crm_opportunity_id],
      ).catch(() => []);
      if (approval?.status === 'pending') throw new BadRequestException('A discount on this deal is waiting for approval; confirm the quotation once it is approved or rejected');
    }
    await this.hasProductLine(conn, o);
    await this.ensureFigures(ctx, conn, scope, o);
    o = await this.findOrder(conn, scope, id);
    const customer = await this.customer(conn, scope, o.customer_id);
    // What the order's transaction type needs from the buyer (TIN, region, city): the seller fills it in on the order.
    const regions: Row[] = await conn.query(`SELECT code, name FROM eims_codes WHERE list_name = 'region'`).catch(() => []);
    const buyer = buyerProblem(o.transaction_type, {
      customer_name: customer.legal_name || customer.name, customer_tin: customer.tin ?? null, customer_city: customer.city ?? null,
      customer_region_code: regionCode(customer.region, regions.map((r) => ({ code: String(r.code), name: String(r.name) }))),
    });
    if (buyer) throw new BadRequestException(buyer);
    const settings = await this.settingsFor(conn, o.company_id ?? null);
    const warnings: string[] = [];
    if (settings.credit_limit_check !== 'off') {
      const [{ open }] = await conn.query(
        `SELECT COALESCE(sum(amount_total), 0) AS open FROM sales_orders WHERE customer_id = $1 AND state = 'sale' AND id <> $2`,
        [o.customer_id, o.id],
      );
      const credit = creditProblem(customer.credit_limit, Number(open), Number(o.amount_total));
      if (credit && settings.credit_limit_check === 'block' && !(dto.override_credit_limit && this.can(ctx, ORDER_PERMISSIONS.overrideCredit))) {
        throw new BadRequestException(`${credit}. ${this.can(ctx, ORDER_PERMISSIONS.overrideCredit) ? 'Confirm with "Override credit limit" to go ahead.' : 'Ask someone who may override the credit limit.'}`);
      }
      if (credit) warnings.push(credit);
    }
    const lock = settings.lock_confirmed_orders === true;
    await conn.transaction(async (m: Queryable) => {
      await this.move(ctx, m, o, 'sale', { confirmed_at: new Date().toISOString(), order_date: new Date().toISOString() });
      if (lock) await m.query(`UPDATE sales_orders SET state = 'done' WHERE id = $1`, [id]);
    });
    await this.record(ctx, id, 'stage_changed', `Quotation ${o.name} confirmed as a sales order${warnings.length ? ` (${warnings[0]})` : ''}`, { amount_total: o.amount_total });
    const confirmed = await this.findOrder(conn, scope, id);
    const lines: Row[] = await conn.query(
      `SELECT l.id, l.product_id, l.name, l.quantity, l.qty_delivered, l.uom_id, p.product_type
         FROM sales_order_lines l JOIN products p ON p.id = l.product_id
        WHERE l.order_id = $1 AND l.display_type IS NULL ORDER BY l.sequence`,
      [id],
    );
    await this.hooks.notify('sale.confirmed', {
      tenantId: ctx.tenantId, ctx, conn,
      order: { id, name: confirmed.name, customer_id: confirmed.customer_id, customer_name: confirmed.customer_name, commitment_date: confirmed.commitment_date ?? null,
        company_id: confirmed.company_id ?? null, branch_id: confirmed.branch_id ?? null },
      lines: lines.map((l) => ({ id: l.id, product_id: l.product_id, name: l.name, quantity: Number(l.quantity), qty_delivered: Number(l.qty_delivered), product_type: l.product_type })),
    });
    return { ...(await this.get(ctx, id)), warnings };
  }

  async cancel(ctx: CatalogContext, id: string, dto: CancelOrderDto = {}) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    const problem = transitionProblem(o.state, 'cancel');
    if (problem) throw new BadRequestException(problem);
    // A module built on Sales may refuse (the bridge: goods already delivered).
    const refusal = await this.hooks.veto('sale.cancel', { tenantId: ctx.tenantId, conn, orderId: id, orderName: o.name });
    if (refusal) throw new BadRequestException(refusal);
    await this.move(ctx, conn, o, 'cancel', { cancel_reason: blank(dto.reason) });
    await this.record(ctx, id, 'stage_changed', `${o.name} cancelled${dto.reason ? `: ${dto.reason}` : ''}`);
    await this.hooks.notify('sale.cancelled', { tenantId: ctx.tenantId, ctx, conn, orderId: id, orderName: o.name });
    return this.get(ctx, id);
  }

  /** A cancelled order back to quotation, to change and confirm it again. */
  async setToQuotation(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    await this.move(ctx, conn, o, 'draft', { confirmed_at: null, cancel_reason: null });
    await this.record(ctx, id, 'stage_changed', `${o.name} set back to quotation`);
    return this.get(ctx, id);
  }

  async lock(ctx: CatalogContext, id: string, locked: boolean) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    await this.move(ctx, conn, o, locked ? 'done' : 'sale');
    await this.record(ctx, id, 'stage_changed', `${o.name} ${locked ? 'locked' : 'unlocked'}`);
    return this.get(ctx, id);
  }

  async exportCsv(ctx: CatalogContext, q: ListOrdersQueryDto): Promise<string> {
    const { data } = await this.list(ctx, { ...q, page: 1, limit: 200 });
    const head = ['Number', 'Status', 'Date', 'Customer', 'Salesperson', 'Customer reference', 'Untaxed', 'Taxes', 'Total', 'Currency', 'Delivery', 'Invoice'];
    const body = (data as Row[]).map((r) => [r.name, STATE_LABELS[r.state as OrderState] ?? r.state, dayText(r.order_date), r.customer_name,
      r.salesperson_name ?? '', r.customer_reference ?? '', r.amount_untaxed, r.amount_tax, r.amount_total, r.currency, r.delivery_status ?? '',
      INVOICE_STATUS_LABELS[r.invoice_status as keyof typeof INVOICE_STATUS_LABELS] ?? '']
      .map(csvCell).join(','));
    return [head.map(csvCell).join(','), ...body].join('\n');
  }

  // ── Settings ───────────────────────────────────────────────────────────────────

  async getSettings(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    return this.settingsFor(conn, defaultRecordCompany(scope));
  }

  async updateSettings(ctx: CatalogContext, dto: UpdateSalesSettingsDto) {
    const { conn, scope } = await this.open(ctx);
    const company = defaultRecordCompany(scope);
    const before = await this.settingsFor(conn, company);
    const row: Row = {};
    for (const c of ['quotation_validity_days', 'credit_limit_check', 'lock_confirmed_orders', 'default_terms', 'invoice_policy', 'overdue_check', 'overdue_grace_days', 'invoice_on_delivery', 'return_window_days', 'return_approval_required'] as const) {
      if ((dto as Row)[c] !== undefined) row[c] = blank((dto as Row)[c]);
    }
    const cols = Object.keys(row);
    if (!cols.length) return before;
    // A company that changes a setting gets its own row (the shared row stays for the others).
    const [saved] = await conn.query(
      `INSERT INTO sales_settings (company_id, quotation_validity_days, credit_limit_check, lock_confirmed_orders, default_terms, created_by, updated_by,
                                   invoice_policy, overdue_check, overdue_grace_days, invoice_on_delivery, return_window_days, return_approval_required)
       VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET ${cols.map((c) => `${c} = EXCLUDED.${c}`).join(', ')}, updated_by = EXCLUDED.updated_by, updated_at = now()
       RETURNING *`,
      [company, row.quotation_validity_days ?? before.quotation_validity_days, row.credit_limit_check ?? before.credit_limit_check,
        row.lock_confirmed_orders ?? before.lock_confirmed_orders, row.default_terms !== undefined ? row.default_terms : before.default_terms ?? null,
        ctx.user?.sub ?? null, row.invoice_policy ?? before.invoice_policy ?? 'order',
        row.overdue_check ?? before.overdue_check ?? 'off', row.overdue_grace_days ?? before.overdue_grace_days ?? 0,
        row.invoice_on_delivery ?? before.invoice_on_delivery ?? 'off',
        row.return_window_days ?? before.return_window_days ?? 0,
        row.return_approval_required !== undefined ? Boolean(row.return_approval_required) : Boolean(before.return_approval_required ?? true)],
    );
    await this.timeline.recordChanges(ctx.tenantId, {
      entityType: ENTITY.settings, entityId: String(saved.id), moduleKey: 'sales', before, after: saved,
      fields: { quotation_validity_days: 'Quotation validity (days)', credit_limit_check: 'Credit limit check', lock_confirmed_orders: 'Lock confirmed orders', default_terms: 'Default terms',
        invoice_policy: 'Invoicing policy', overdue_check: 'Overdue invoices check before shipping', overdue_grace_days: 'Overdue grace days', invoice_on_delivery: 'Invoice on shipment',
        return_window_days: 'Return window (days)', return_approval_required: 'Approval required for returns' },
      actorId: ctx.user?.sub, client: ctx.client,
    });
    return saved;
  }

  /** Smart button counts for an order: deliveries, invoices, payments and calls (featureslist §29). */
  private async smartButtons(conn: Queryable, o: Row): Promise<{
    deliveries: number; invoices: number; credit_notes: number; payments: number; down_payments: number;
  }> {
    const [counts] = await conn.query(
      `SELECT
        (SELECT count(*)::int FROM sale_order_deliveries d JOIN inventory_transfers t ON t.id = d.transfer_id WHERE d.sale_order_id = $1) AS deliveries,
        (SELECT count(*)::int FROM invoices i WHERE i.source_model = 'sale_order' AND i.source_id = $1 AND i.document_type = 'INV' AND i.state <> 'cancel') AS invoices,
        (SELECT count(*)::int FROM invoices i WHERE i.source_model = 'sale_order' AND i.source_id = $1 AND i.document_type = 'CRE' AND i.state <> 'cancel') AS credit_notes,
        (SELECT count(*)::int FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id WHERE i.source_model = 'sale_order' AND i.source_id = $1 AND p.state = 'posted') AS payments,
        (SELECT count(*)::int FROM sales_order_down_payments dp WHERE dp.order_id = $1) AS down_payments`,
      [o.id],
    ).catch(() => [{}]);
    return {
      deliveries: Number(counts?.deliveries ?? 0),
      invoices: Number(counts?.invoices ?? 0),
      credit_notes: Number(counts?.credit_notes ?? 0),
      payments: Number(counts?.payments ?? 0),
      down_payments: Number(counts?.down_payments ?? 0),
    };
  }

  private rethrow(e: unknown): never {
    const err = e as { code?: string; constraint?: string };
    if (err?.code === '23505' && err.constraint === 'uq_sales_orders_name') throw new ConflictException('Another order already has this number; try again');
    throw e;
  }
}
