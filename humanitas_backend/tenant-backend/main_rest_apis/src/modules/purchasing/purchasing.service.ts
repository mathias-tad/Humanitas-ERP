import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService, type HookConnection } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import {
  assertBranchAssignable, assertCompanyAssignable, companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible,
  resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';
import { PURCHASE_PERMISSIONS, VIEW_ALL_PURCHASE_ORDERS } from './purchasing.permissions';
import {
  PURCHASE_STATE_LABELS, RECEIPT_LABELS, addDays, defaultPurchaseTax, formatOrderName, groupNeedsByVendor, isConfirmed, isRfq, lineAmounts,
  linesProblem, needsApproval, orderTotals, pickVendorPrice, purchaseActions, receiptStatus, type PurchaseTaxCode, type VendorPrice,
} from './purchasing.rules';
import type {
  CancelPurchaseOrderDto, CreatePurchaseOrderDto, ListPurchaseOrdersQueryDto, PurchaseLineDto, UpdatePurchaseOrderDto, UpdatePurchaseSettingsDto,
  ReplenishmentNeedDto,
} from './purchasing.dto';
import { dayText } from '../../common/dates/day-text';

type Row = Record<string, any>;
/** The company scope plus whose orders: null = everyone's, else only this buyer's. */
type PurchaseScope = CompanyScope & { mine: string | null };

export const ENTITY = { order: 'purchase_order', settings: 'purchase_settings' } as const;
const ADMIN_ROLES = ['owner', 'admin', 'administrator'];
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);
const today = () => new Date().toISOString().slice(0, 10);
const HEADER = ['vendor_reference', 'buyer_id', 'warehouse_id', 'date_planned', 'origin', 'payment_terms_days', 'notes', 'terms'] as const;
/** Header fields that still change after confirmation (the vendor and prices do not). */
const AFTER_CONFIRM = ['vendor_reference', 'buyer_id', 'date_planned', 'notes', 'terms'] as const;

/** A priced line, ready to store. */
interface PricedLine {
  id?: string;
  display_type: 'section' | 'note' | null;
  product_id: string | null;
  product_type: string | null;
  name: string;
  vendor_product_code: string | null;
  uom_id: string | null;
  quantity: number;
  unit_price: number;
  price_source: 'vendor' | 'cost' | 'manual';
  discount_percent: number;
  tax_code: PurchaseTaxCode | null;
  pre_tax_value: number;
  tax_amount: number;
  total: number;
  date_planned: string | null;
}

/**
 * Requests for quotation and purchase orders (featureslist §3; Odoo Purchase).
 *
 * Prices come from the vendor price list (product_vendor_prices: minimum quantity, validity, lead
 * time), else the product's cost; the tax is what the vendor charges (VAT 15% from a VAT-registered
 * vendor, turnover tax otherwise; changeable per line). Receipts are not Purchasing's business: a
 * confirmed order is announced on the module hooks (`purchase.confirmed`) and the Purchasing <->
 * Inventory bridge creates the receipt. Vendor bills are posted in Accounting.
 *
 * Scope (rule 16): orders belong to a company and branch; buyers without view_all_purchase_orders
 * see only the orders they buy or created. Orders worth at least the company's approval amount wait
 * for approve_purchase_orders.
 */
@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly hooks: ModuleHooksService,
  ) {}

  // ── Plumbing ───────────────────────────────────────────────────────────────────

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const company = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const scope: PurchaseScope = { ...company, mine: this.can(ctx, VIEW_ALL_PURCHASE_ORDERS) ? null : ctx.user?.sub ?? null };
    return { conn, scope };
  }

  /** Owners, Administrators and '*' hold every permission. */
  can(ctx: CatalogContext, permission: string): boolean {
    const user = ctx.user;
    if (!user) return false;
    if (ADMIN_ROLES.includes(String(user.role ?? '').toLowerCase())) return true;
    const perms = user.permissions ?? [];
    return perms.includes('*') || perms.includes(permission);
  }

  private async findOrder(conn: Queryable, scope: PurchaseScope, id: string): Promise<Row> {
    const [o] = await conn.query(`SELECT * FROM purchase_orders WHERE id = $1`, [id]);
    if (!o || !isVisible(scope, o.company_id, o.branch_id) || (scope.mine && o.buyer_id !== scope.mine && o.created_by !== scope.mine)) {
      throw new NotFoundException('That request for quotation or purchase order was not found');
    }
    return o;
  }

  private record(ctx: CatalogContext, id: string, eventType: 'created' | 'updated' | 'deleted' | 'stage_changed' | 'note', summary: string, payload?: Row) {
    return this.timeline.record(ctx.tenantId, {
      entityType: ENTITY.order, entityId: id, eventType, moduleKey: 'purchasing', summary, payload, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  private async nextNumber(conn: Queryable, companyId: string | null): Promise<string> {
    const [row] = await conn.query(
      `INSERT INTO purchase_sequences (kind, prefix, next_number, company_id)
       VALUES ('order', COALESCE((SELECT s.prefix FROM purchase_sequences s WHERE s.kind = 'order' AND s.company_id IS NULL LIMIT 1), 'P'), 2, $1)
       ON CONFLICT (kind, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET next_number = purchase_sequences.next_number + 1, updated_at = now()
       RETURNING prefix, next_number - 1 AS n`,
      [companyId],
    );
    return formatOrderName(String(row?.prefix ?? 'P').trim(), Number(row?.n ?? 1));
  }

  /** Purchase settings for a company: its own row, else the shared row, else the defaults. */
  async settingsFor(conn: Queryable, companyId: string | null): Promise<Row> {
    let s: Row | undefined;
    if (companyId) s = (await conn.query(`SELECT * FROM purchase_settings WHERE company_id = $1 LIMIT 1`, [companyId]))[0];
    if (!s) s = (await conn.query(`SELECT * FROM purchase_settings WHERE company_id IS NULL LIMIT 1`))[0];
    return s ?? { approval_amount: null, default_lead_days: 7, lock_received_orders: false, default_terms: null };
  }

  private async vendor(conn: Queryable, scope: PurchaseScope, id: string): Promise<Row> {
    const [c] = await conn.query(
      `SELECT id, name, legal_name, tin, vat_number, is_vendor, is_active, payment_terms_days, company_id FROM contacts WHERE id = $1`,
      [id],
    );
    if (!c || !isVisible(scope, c.company_id)) throw new NotFoundException('That vendor was not found');
    if (c.is_active === false) throw new BadRequestException(`${c.name} is archived; restore the contact first`);
    return c;
  }

  private async checkUser(conn: Queryable, id: string | null | undefined) {
    if (!id) return;
    const [u] = await conn.query(`SELECT id FROM users WHERE id = $1 AND COALESCE(is_active, true)`, [id]);
    if (!u) throw new BadRequestException('That buyer is not an active user');
  }

  private async checkWarehouse(conn: Queryable, scope: PurchaseScope, id: string | null | undefined) {
    if (!id) return;
    const [w] = await conn.query(`SELECT id, company_id, branch_id FROM inventory_warehouses WHERE id = $1 AND COALESCE(is_active, true)`, [id]);
    if (!w || !isVisible(scope, w.company_id, w.branch_id)) throw new BadRequestException('That warehouse was not found in your company or branch');
  }

  // ── Pricing ────────────────────────────────────────────────────────────────────

  /** The vendor price rows of these products (any vendor), visible in the scope. */
  async vendorPrices(conn: Queryable, scope: CompanyScope, productIds: string[]): Promise<VendorPrice[]> {
    if (!productIds.length) return [];
    const params: unknown[] = [productIds];
    const where = ['vp.product_id = ANY($1::uuid[])'];
    const f = companyFilter(scope, 'vp', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const rows: Row[] = await conn.query(
      `SELECT vp.* FROM product_vendor_prices vp JOIN contacts c ON c.id = vp.vendor_id
        WHERE ${where.join(' AND ')} AND COALESCE(c.is_active, true) ORDER BY vp.product_id, vp.sequence, vp.min_quantity DESC`,
      params,
    );
    return rows.map((r) => ({ ...r, id: String(r.id), vendor_id: String(r.vendor_id), product_id: String(r.product_id), sequence: Number(r.sequence) })) as VendorPrice[];
  }

  /**
   * Price the lines: a typed price stays (manual), else the vendor price list for the quantity,
   * else the product's cost. The vendor's code and name fill an empty description; the lead time
   * fills an empty planned date.
   */
  private async priceLines(conn: Queryable, scope: PurchaseScope, vendor: Row, lines: PurchaseLineDto[], existing: Row[] = [],
    leadDays = 7): Promise<PricedLine[]> {
    const problem = linesProblem(lines);
    if (problem) throw new BadRequestException(problem);
    const ids = [...new Set(lines.filter((l) => !l.display_type && l.product_id).map((l) => String(l.product_id)))];
    const products: Row[] = ids.length ? await conn.query(`SELECT * FROM products WHERE id = ANY($1::uuid[])`, [ids]) : [];
    const byId = new Map(products.map((p) => [String(p.id), p]));
    const vendorRows = await this.vendorPrices(conn, scope, ids);
    const before = new Map(existing.map((l) => [String(l.id), l]));
    const onDay = today();
    return lines.map((l, i) => {
      const keep = l.id && before.has(l.id) ? l.id : undefined;
      if (l.display_type) {
        return { ...(keep ? { id: keep } : {}), display_type: l.display_type, product_id: null, product_type: null, name: String(l.name ?? '').trim(),
          vendor_product_code: null, uom_id: null, quantity: 0, unit_price: 0, price_source: 'manual', discount_percent: 0, tax_code: null,
          pre_tax_value: 0, tax_amount: 0, total: 0, date_planned: null };
      }
      const p = byId.get(String(l.product_id));
      if (!p || !isVisible(scope, p.company_id, p.branch_id)) throw new BadRequestException(`Line ${i + 1}: that product was not found in your company or branch`);
      if (p.has_variants) throw new BadRequestException(`Line ${i + 1}: "${p.name}" has variants; choose one of them`);
      if (p.is_active === false) throw new BadRequestException(`Line ${i + 1}: "${p.name}" is archived`);
      if (p.can_be_purchased === false) throw new BadRequestException(`Line ${i + 1}: "${p.name}" is not bought (turn on "Can be purchased" on the product)`);
      const quantity = Number(l.quantity);
      const vp = pickVendorPrice(vendorRows, String(vendor.id), String(p.id), quantity, onDay);
      const typed = l.unit_price !== undefined && l.unit_price !== null;
      const unitPrice = typed ? Number(l.unit_price) : vp ? Number(vp.price) : Number(p.cost_price ?? 0);
      const source: PricedLine['price_source'] = typed ? 'manual' : vp ? 'vendor' : 'cost';
      const tax = (l.tax_code ?? defaultPurchaseTax(vendor.vat_number, p.product_type)) as PurchaseTaxCode;
      const discount = Number(l.discount_percent ?? (vp ? 0 : 0));
      const name = String(l.name ?? '').trim() || String(vp?.vendor_product_name ?? '').trim() || String(p.name);
      const amounts = lineAmounts(quantity, unitPrice, discount, tax);
      return {
        ...(keep ? { id: keep } : {}), display_type: null, product_id: String(p.id), product_type: p.product_type ?? null, name,
        vendor_product_code: vp?.vendor_product_code ?? null, uom_id: p.purchase_uom_id ?? p.uom_id ?? null,
        quantity, unit_price: unitPrice, price_source: source, discount_percent: discount, tax_code: tax, ...amounts,
        date_planned: l.date_planned ?? addDays(onDay, vp ? Number(vp.lead_days) : leadDays),
      };
    });
  }

  private async writeLines(m: Queryable, orderId: string, lines: PricedLine[]) {
    const keep = lines.filter((l) => l.id).map((l) => l.id);
    await m.query(`DELETE FROM purchase_order_lines WHERE order_id = $1 AND NOT (id = ANY($2::uuid[]))`, [orderId, keep]);
    for (const [i, l] of lines.entries()) {
      const values = [orderId, (i + 1) * 10, l.display_type, l.product_id, l.name, l.vendor_product_code, l.uom_id, l.quantity, l.unit_price,
        l.price_source, l.discount_percent, l.tax_code, l.pre_tax_value, l.tax_amount, l.total, l.date_planned];
      if (l.id) {
        await m.query(
          `UPDATE purchase_order_lines SET sequence = $2, display_type = $3, product_id = $4, name = $5, vendor_product_code = $6, uom_id = $7,
                  quantity = $8, unit_price = $9, price_source = $10, discount_percent = $11, tax_code = $12, pre_tax_value = $13,
                  tax_amount = $14, total = $15, date_planned = $16, updated_at = now()
            WHERE id = $17 AND order_id = $1`,
          [...values, l.id],
        );
      } else {
        await m.query(
          `INSERT INTO purchase_order_lines (order_id, sequence, display_type, product_id, name, vendor_product_code, uom_id, quantity, unit_price,
                  price_source, discount_percent, tax_code, pre_tax_value, tax_amount, total, date_planned)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
          values,
        );
      }
    }
    const totals = orderTotals(lines);
    const planned = lines.filter((l) => l.date_planned).map((l) => String(l.date_planned)).sort()[0] ?? null;
    await m.query(
      `UPDATE purchase_orders SET amount_untaxed = $2, amount_tax = $3, amount_total = $4, date_planned = COALESCE($5::date, date_planned), updated_at = now() WHERE id = $1`,
      [orderId, totals.amount_untaxed, totals.amount_tax, totals.amount_total, planned],
    );
  }

  private async storedLines(conn: Queryable, orderId: string): Promise<Row[]> {
    return conn.query(`SELECT * FROM purchase_order_lines WHERE order_id = $1 ORDER BY sequence, created_at`, [orderId]);
  }

  private asInput(lines: Row[]): PurchaseLineDto[] {
    return lines.map((l) => (l.display_type
      ? { id: l.id, display_type: l.display_type, name: l.name }
      : { id: l.id, product_id: l.product_id, name: l.name, quantity: Number(l.quantity),
        ...(l.price_source === 'manual' ? { unit_price: Number(l.unit_price) } : {}),
        discount_percent: Number(l.discount_percent), tax_code: l.tax_code,
        ...(l.date_planned ? { date_planned: (l.date_planned instanceof Date ? l.date_planned.toISOString() : String(l.date_planned)).slice(0, 10) } : {}) }));
  }

  // ── Reading ────────────────────────────────────────────────────────────────────

  async list(ctx: CatalogContext, q: ListPurchaseOrdersQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const states = q.state ? [q.state] : q.kind === 'rfqs' ? ['draft', 'sent', 'to_approve'] : q.kind === 'orders' ? ['purchase', 'done'] : null;
    const RECEIPT_SQL = `(SELECT CASE WHEN count(*) FILTER (WHERE COALESCE(p.product_type, 'goods') <> 'service') = 0 THEN 'none'
                           WHEN COALESCE(sum(l.qty_received), 0) = 0 THEN 'nothing'
                           WHEN bool_and(l.qty_received >= l.quantity) FILTER (WHERE COALESCE(p.product_type, 'goods') <> 'service') THEN 'full'
                           ELSE 'partial' END
                 FROM purchase_order_lines l LEFT JOIN products p ON p.id = l.product_id
                WHERE l.order_id = o.id AND l.display_type IS NULL)`;
    const params: unknown[] = [states, q.vendor_id ?? null, q.search ? `%${q.search.trim()}%` : null, q.from ?? null, q.to ?? null, q.receipt_status ?? null];
    const where = [
      '($1::text[] IS NULL OR o.state = ANY($1::text[]))',
      '($2::uuid IS NULL OR o.vendor_id = $2)',
      '($3::text IS NULL OR o.name ILIKE $3 OR o.vendor_name ILIKE $3 OR o.vendor_reference ILIKE $3 OR o.origin ILIKE $3)',
      '($4::date IS NULL OR o.order_date::date >= $4)',
      '($5::date IS NULL OR o.order_date::date <= $5)',
      `($6::text IS NULL OR ${RECEIPT_SQL} = $6 OR ($6 = 'to_receive' AND ${RECEIPT_SQL} IN ('nothing', 'partial')))`,
    ];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (scope.mine) { const n = params.push(scope.mine); where.push(`(o.buyer_id = $${n} OR o.created_by = $${n})`); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM purchase_orders o ${w}`, params);
    const data = await conn.query(
      `SELECT o.id, o.name, o.state, o.vendor_id, o.vendor_name, o.vendor_reference, o.order_date, o.date_planned, o.confirmed_at,
              o.buyer_id, u.full_name AS buyer_name, o.currency, o.amount_untaxed, o.amount_tax, o.amount_total, o.origin,
              o.company_id, o.branch_id, ${RECEIPT_SQL} AS receipt_status
         FROM purchase_orders o LEFT JOIN users u ON u.id = o.buyer_id
         ${w}
        ORDER BY o.order_date DESC, o.name DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    const countParams = [null, ...params.slice(1, 5), null, ...params.slice(6)];
    const [counts] = await conn.query(
      `SELECT count(*) FILTER (WHERE state IN ('draft', 'sent', 'to_approve'))::int AS rfqs,
              count(*) FILTER (WHERE state = 'to_approve')::int AS to_approve,
              count(*) FILTER (WHERE state IN ('purchase', 'done'))::int AS orders,
              count(*) FILTER (WHERE state IN ('purchase', 'done') AND ${RECEIPT_SQL} IN ('nothing', 'partial'))::int AS to_receive,
              COALESCE(sum(amount_total) FILTER (WHERE state IN ('purchase', 'done')), 0) AS orders_total
         FROM purchase_orders o ${w}`,
      countParams,
    );
    return { data, meta: { page, limit, total }, counts };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    return this.detail(ctx, conn, await this.findOrder(conn, scope, id));
  }

  private async detail(ctx: CatalogContext, conn: Queryable, o: Row) {
    const lines: Row[] = await conn.query(
      `SELECT l.*, p.name AS product_name, p.sku, p.product_type, u.name AS uom_name
         FROM purchase_order_lines l
         LEFT JOIN products p ON p.id = l.product_id
         LEFT JOIN uoms u ON u.id = l.uom_id
        WHERE l.order_id = $1 ORDER BY l.sequence, l.created_at`,
      [o.id],
    );
    const [extra] = await conn.query(
      `SELECT u.full_name AS buyer_name, w.name AS warehouse_name, c.phone AS vendor_phone, c.email AS vendor_email, c.city AS vendor_city,
              c.region AS vendor_region, ap.full_name AS approved_by_name
         FROM (SELECT 1) one
         LEFT JOIN users u ON u.id = $1
         LEFT JOIN inventory_warehouses w ON w.id = $2
         LEFT JOIN contacts c ON c.id = $3
         LEFT JOIN users ap ON ap.id = $4`,
      [o.buyer_id ?? null, o.warehouse_id ?? null, o.vendor_id, o.approved_by ?? null],
    );
    const settings = await this.settingsFor(conn, o.company_id ?? null);
    const approval = needsApproval(o.amount_untaxed, settings.approval_amount);
    const receipt = receiptStatus(lines as Parameters<typeof receiptStatus>[0]);
    return {
      ...o, ...(extra ?? {}), lines, state_label: PURCHASE_STATE_LABELS[o.state as keyof typeof PURCHASE_STATE_LABELS] ?? o.state,
      receipt_status: receipt, receipt_label: RECEIPT_LABELS[receipt], needs_approval: approval,
      actions: purchaseActions(o.state, (p) => this.can(ctx, p), { needsApproval: approval }),
    };
  }

  /** The order's history (rule 23): who did what, when. */
  async timelineFor(ctx: CatalogContext, id: string, opts: { limit?: number; before?: string }) {
    const { conn, scope } = await this.open(ctx);
    await this.findOrder(conn, scope, id);
    return this.timeline.list(ctx.tenantId, ENTITY.order, id, opts);
  }

  /** Everything the printable request / purchase order (A4) shows: order, lines, buyer company. */
  async printData(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    const detail = await this.detail(ctx, conn, o);
    const [c] = o.company_id ? await conn.query(`SELECT * FROM companies WHERE id = $1`, [o.company_id]) : [null];
    const [v] = await conn.query(
      `SELECT city, subcity, zone, woreda, kebele, house_number, region FROM contacts WHERE id = $1`, [o.vendor_id],
    ).catch(() => [null]);
    return {
      ...detail,
      // The buying company, in the same shape as the seller block of the other printouts.
      buyer: {
        legal_name: c?.legal_name ?? c?.name ?? null, trade_name: null, tin: c?.tin ?? null, sub_tin: null, vat_number: c?.vat_number ?? null,
        vat_registered_on: null, region: c?.region ?? null, city: c?.city ?? null, zone: null, subcity: c?.subcity ?? null, wereda: c?.woreda ?? null,
        kebele: null, house_number: null, phone: c?.phone ?? null, email: c?.email ?? null, system_number: null, einvoicing: false, logo_url: c?.logo_url ?? null,
      },
      vendor_address: v ?? null,
      document_title: isConfirmed(o.state) || (o.state === 'cancel' && o.confirmed_at)
        ? { am: 'የግዢ ትዕዛዝ', en: 'Purchase Order' } : { am: 'የዋጋ መጠየቂያ', en: 'Request for Quotation' },
    };
  }

  async exportCsv(ctx: CatalogContext, q: ListPurchaseOrdersQueryDto): Promise<string> {
    const { data } = await this.list(ctx, { ...q, page: 1, limit: 200 });
    const head = ['Number', 'Vendor', 'Vendor reference', 'Order date', 'Expected', 'State', 'Receipt', 'Untaxed', 'Tax', 'Total', 'Currency', 'Buyer'];
    const rows = (data as Row[]).map((o) => [o.name, o.vendor_name, o.vendor_reference, dayText(o.order_date),
      o.date_planned ? dayText(o.date_planned) : '', PURCHASE_STATE_LABELS[o.state as keyof typeof PURCHASE_STATE_LABELS] ?? o.state,
      o.receipt_status, o.amount_untaxed, o.amount_tax, o.amount_total, o.currency, o.buyer_name ?? '']);
    return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
  }

  // ── Writing ────────────────────────────────────────────────────────────────────

  async create(ctx: CatalogContext, dto: CreatePurchaseOrderDto) {
    const { conn, scope } = await this.open(ctx);
    const vendor = await this.vendor(conn, scope, dto.vendor_id);
    if (dto.company_id) assertCompanyAssignable(scope, dto.company_id);
    if (dto.branch_id) assertBranchAssignable(scope, dto.branch_id);
    await this.checkUser(conn, dto.buyer_id);
    await this.checkWarehouse(conn, scope, dto.warehouse_id);
    const company = dto.company_id ?? defaultRecordCompany(scope) ?? null;
    const settings = await this.settingsFor(conn, company);
    const priced = await this.priceLines(conn, scope, vendor, dto.lines ?? [], [], Number(settings.default_lead_days ?? 7));
    const actor = ctx.user?.sub ?? null;
    let created: Row;
    try {
      created = await conn.transaction(async (m: Queryable) => {
        const name = await this.nextNumber(m, company);
        const [o] = await m.query(
          `INSERT INTO purchase_orders (name, vendor_id, vendor_name, vendor_tin, vendor_vat_number, vendor_reference, buyer_id, warehouse_id,
                  date_planned, origin, payment_terms_days, notes, terms, company_id, branch_id, created_by, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $16)
           RETURNING id, name`,
          [name, vendor.id, vendor.legal_name || vendor.name, vendor.tin ?? null, vendor.vat_number ?? null, blank(dto.vendor_reference),
            dto.buyer_id ?? actor, dto.warehouse_id ?? null, dto.date_planned ?? null, blank(dto.origin),
            dto.payment_terms_days ?? Number(vendor.payment_terms_days ?? 0), blank(dto.notes), blank(dto.terms) ?? settings.default_terms ?? null,
            company, dto.branch_id ?? defaultRecordBranch(scope), actor],
        );
        await this.writeLines(m, o.id, priced);
        return o;
      });
    } catch (e) {
      this.rethrow(e);
    }
    await this.record(ctx, created.id, 'created', `Request for quotation ${created.name} created for ${vendor.name}`, { lines: priced.length });
    return this.get(ctx, created.id);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdatePurchaseOrderDto) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    if (o.state === 'cancel') throw new BadRequestException(`${o.name} is cancelled; set it back to a request first`);
    if (o.state === 'done') throw new BadRequestException(`${o.name} is locked; unlock it to change it`);
    const rfq = isRfq(o.state) || o.state === 'to_approve';
    if (!rfq) {
      const locked = [...HEADER.filter((c) => !(AFTER_CONFIRM as readonly string[]).includes(c)), 'vendor_id', 'lines']
        .filter((c) => (dto as Row)[c] !== undefined);
      if (locked.length) throw new BadRequestException(`${o.name} is confirmed; its vendor, lines, warehouse and terms of payment stay as they are`);
    }
    const vendor = await this.vendor(conn, scope, dto.vendor_id ?? o.vendor_id);
    if (dto.buyer_id !== undefined) await this.checkUser(conn, dto.buyer_id);
    if (dto.warehouse_id !== undefined) await this.checkWarehouse(conn, scope, dto.warehouse_id);
    const settings = await this.settingsFor(conn, o.company_id ?? null);
    const reprice = rfq && (dto.lines !== undefined || (dto.vendor_id !== undefined && dto.vendor_id !== o.vendor_id));
    let priced: PricedLine[] | null = null;
    if (reprice) {
      const stored = await this.storedLines(conn, id);
      priced = await this.priceLines(conn, scope, vendor, dto.lines ?? this.asInput(stored), stored, Number(settings.default_lead_days ?? 7));
    }
    const sets: string[] = [];
    const params: unknown[] = [id];
    for (const c of HEADER) {
      if ((dto as Row)[c] === undefined) continue;
      params.push(blank((dto as Row)[c]));
      sets.push(`${c} = $${params.length}`);
    }
    if (dto.vendor_id !== undefined && dto.vendor_id !== o.vendor_id) {
      for (const [c, v] of [['vendor_id', vendor.id], ['vendor_name', vendor.legal_name || vendor.name], ['vendor_tin', vendor.tin ?? null], ['vendor_vat_number', vendor.vat_number ?? null]] as const) {
        params.push(v);
        sets.push(`${c} = $${params.length}`);
      }
    }
    // A changed request goes back to "to approve" only through Confirm again.
    if (o.state === 'to_approve' && priced) sets.push(`state = 'draft'`);
    await conn.transaction(async (m: Queryable) => {
      if (sets.length) {
        params.push(ctx.user?.sub ?? null);
        await m.query(`UPDATE purchase_orders SET ${sets.join(', ')}, updated_by = $${params.length}, updated_at = now() WHERE id = $1`, params);
      }
      if (priced) await this.writeLines(m, id, priced);
    });
    const after = await this.findOrder(conn, scope, id);
    await this.timeline.recordChanges(ctx.tenantId, {
      entityType: ENTITY.order, entityId: id, moduleKey: 'purchasing', before: o, after,
      fields: { vendor_name: 'Vendor', vendor_reference: 'Vendor reference', buyer_id: 'Buyer', warehouse_id: 'Receive in', date_planned: 'Expected',
        origin: 'Source', payment_terms_days: 'Payment terms (days)', notes: 'Notes', terms: 'Terms', amount_total: 'Total' },
      actorId: ctx.user?.sub, client: ctx.client,
    });
    if (priced) await this.record(ctx, id, 'updated', `Lines of ${after.name} updated (${priced.filter((l) => !l.display_type).length} products)`);
    return this.detail(ctx, conn, after);
  }

  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    if (!['draft', 'cancel'].includes(o.state)) throw new BadRequestException(`Only requests for quotation and cancelled orders are deleted; cancel ${o.name} first`);
    await conn.query(`DELETE FROM purchase_orders WHERE id = $1`, [id]);
    await this.record(ctx, id, 'deleted', `${o.name} deleted`);
    return { id, deleted: true };
  }

  async duplicate(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    const lines = this.asInput(await this.storedLines(conn, id)).map(({ id: _id, date_planned: _d, ...l }) => l);
    return this.create(ctx, {
      vendor_id: o.vendor_id, vendor_reference: undefined, buyer_id: ctx.user?.sub, warehouse_id: o.warehouse_id ?? undefined,
      origin: o.name, payment_terms_days: o.payment_terms_days, notes: o.notes ?? undefined, terms: o.terms ?? undefined, lines,
    });
  }

  // ── State ──────────────────────────────────────────────────────────────────────

  private async setState(conn: Queryable, id: string, state: string, actor: string | null) {
    await conn.query(`UPDATE purchase_orders SET state = $2, updated_by = $3, updated_at = now() WHERE id = $1`, [id, state, actor]);
  }

  async send(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    if (!isRfq(o.state)) throw new BadRequestException(`${o.name} is not a request for quotation`);
    const lines = await this.storedLines(conn, id);
    if (!lines.some((l) => !l.display_type)) throw new BadRequestException('Add at least one product before sending the request');
    await this.setState(conn, id, 'sent', ctx.user?.sub ?? null);
    await this.record(ctx, id, 'stage_changed', `${o.name} marked as sent to ${o.vendor_name}`);
    return this.get(ctx, id);
  }

  /**
   * Confirm a request: it becomes a purchase order and the receipt is created (bridge). Orders at or
   * above the approval amount go to "to approve" unless the person may approve them.
   */
  async confirm(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    if (!isRfq(o.state) && o.state !== 'to_approve') throw new BadRequestException(`${o.name} is already ${PURCHASE_STATE_LABELS[o.state as keyof typeof PURCHASE_STATE_LABELS] ?? o.state}`);
    const lines = await this.storedLines(conn, id);
    if (!lines.some((l) => !l.display_type)) throw new BadRequestException('Add at least one product before confirming');
    const settings = await this.settingsFor(conn, o.company_id ?? null);
    const mayApprove = this.can(ctx, PURCHASE_PERMISSIONS.approve);
    if (needsApproval(o.amount_untaxed, settings.approval_amount) && !mayApprove) {
      if (o.state === 'to_approve') throw new ForbiddenException(`${o.name} waits for someone who may approve purchase orders`);
      await this.setState(conn, id, 'to_approve', ctx.user?.sub ?? null);
      await this.record(ctx, id, 'stage_changed', `${o.name} waits for approval (${o.amount_untaxed} ${o.currency} untaxed is at or above ${settings.approval_amount})`);
      return this.get(ctx, id);
    }
    return this.doConfirm(ctx, conn, o, lines, mayApprove && o.state === 'to_approve');
  }

  /** Approve an order waiting for approval (approve_purchase_orders): it is confirmed. */
  async approve(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    if (o.state !== 'to_approve') throw new BadRequestException(`${o.name} is not waiting for approval`);
    return this.doConfirm(ctx, conn, o, await this.storedLines(conn, id), true);
  }

  private async doConfirm(ctx: CatalogContext, conn: HookConnection, o: Row, lines: Row[], approved: boolean) {
    const actor = ctx.user?.sub ?? null;
    await conn.query(
      `UPDATE purchase_orders SET state = 'purchase', confirmed_at = now(), updated_by = $2, updated_at = now()
              ${approved ? ', approved_by = $2, approved_at = now()' : ''}
        WHERE id = $1`,
      [o.id, actor],
    );
    await this.record(ctx, o.id, 'stage_changed', `${o.name} confirmed as a purchase order${approved ? ' (approved)' : ''}`);
    const products: Row[] = await conn.query(`SELECT id, product_type FROM products WHERE id = ANY($1::uuid[])`,
      [[...new Set(lines.filter((l) => l.product_id).map((l) => l.product_id))]]);
    const types = new Map(products.map((p) => [String(p.id), p.product_type ?? null]));
    await this.hooks.notify('purchase.confirmed', {
      tenantId: ctx.tenantId, ctx, conn,
      order: { id: o.id, name: o.name, vendor_id: o.vendor_id, vendor_name: o.vendor_name, date_planned: o.date_planned ? dayText(o.date_planned) : null,
        warehouse_id: o.warehouse_id ?? null, company_id: o.company_id ?? null, branch_id: o.branch_id ?? null },
      lines: lines.filter((l) => !l.display_type).map((l) => ({ id: l.id, product_id: l.product_id, name: l.name, quantity: Number(l.quantity),
        qty_received: Number(l.qty_received), unit_price: Number(l.unit_price), discount_percent: Number(l.discount_percent),
        product_type: types.get(String(l.product_id)) ?? null })),
    });
    return this.get(ctx, o.id);
  }

  async cancel(ctx: CatalogContext, id: string, dto: CancelPurchaseOrderDto = {}) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    if (['cancel', 'done'].includes(o.state)) throw new BadRequestException(`${o.name} is ${o.state === 'done' ? 'locked' : 'already cancelled'}`);
    const refusal = await this.hooks.veto('purchase.cancel', { tenantId: ctx.tenantId, conn, orderId: o.id, orderName: o.name });
    if (refusal) throw new BadRequestException(refusal);
    await conn.query(`UPDATE purchase_orders SET state = 'cancel', cancel_reason = $2, updated_by = $3, updated_at = now() WHERE id = $1`,
      [id, blank(dto.reason), ctx.user?.sub ?? null]);
    await this.record(ctx, id, 'stage_changed', `${o.name} cancelled${dto.reason ? `: ${dto.reason}` : ''}`);
    await this.hooks.notify('purchase.cancelled', { tenantId: ctx.tenantId, ctx, conn, orderId: o.id, orderName: o.name });
    return this.get(ctx, id);
  }

  /** A cancelled order back to a request for quotation. */
  async setDraft(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    if (o.state !== 'cancel') throw new BadRequestException(`${o.name} is not cancelled`);
    await conn.query(`UPDATE purchase_orders SET state = 'draft', confirmed_at = NULL, approved_by = NULL, approved_at = NULL, cancel_reason = NULL,
                             updated_by = $2, updated_at = now() WHERE id = $1`, [id, ctx.user?.sub ?? null]);
    await this.record(ctx, id, 'stage_changed', `${o.name} set back to a request for quotation`);
    return this.get(ctx, id);
  }

  async lock(ctx: CatalogContext, id: string, locked: boolean) {
    const { conn, scope } = await this.open(ctx);
    const o = await this.findOrder(conn, scope, id);
    if (locked && o.state !== 'purchase') throw new BadRequestException('Only confirmed purchase orders are locked');
    if (!locked && o.state !== 'done') throw new BadRequestException(`${o.name} is not locked`);
    await this.setState(conn, id, locked ? 'done' : 'purchase', ctx.user?.sub ?? null);
    await this.record(ctx, id, 'stage_changed', `${o.name} ${locked ? 'locked' : 'unlocked'}`);
    return this.get(ctx, id);
  }

  /** The bridge locks a fully received order when the company asks for it. */
  async lockIfReceived(ctx: CatalogContext, conn: Queryable, orderId: string) {
    const [o] = await conn.query(`SELECT id, name, state, company_id FROM purchase_orders WHERE id = $1`, [orderId]);
    if (!o || o.state !== 'purchase') return;
    const settings = await this.settingsFor(conn, o.company_id ?? null);
    if (!settings.lock_received_orders) return;
    const lines: Row[] = await conn.query(
      `SELECT l.display_type, l.quantity, l.qty_received, p.product_type FROM purchase_order_lines l LEFT JOIN products p ON p.id = l.product_id WHERE l.order_id = $1`,
      [orderId],
    );
    if (receiptStatus(lines as Parameters<typeof receiptStatus>[0]) !== 'full') return;
    await conn.query(`UPDATE purchase_orders SET state = 'done', updated_at = now() WHERE id = $1`, [orderId]);
    await this.record(ctx, orderId, 'stage_changed', `${o.name} fully received and locked`);
  }

  // ── From replenishment ─────────────────────────────────────────────────────────

  /**
   * One request for quotation per preferred vendor (and warehouse) for what replenishment says is
   * needed (featureslist §2 "Replenishment report with one-click RFQ creation"). Products without
   * a vendor price are named so someone can add one.
   */
  async rfqsFromNeeds(ctx: CatalogContext, needs: ReplenishmentNeedDto[]) {
    const { conn, scope } = await this.open(ctx);
    const rows = await this.vendorPrices(conn, scope, [...new Set(needs.map((n) => n.product_id))]);
    const { groups, withoutVendor } = groupNeedsByVendor(needs, rows, today());
    const created: { id: string; name: string; vendor_name: string; lines: number }[] = [];
    for (const g of groups) {
      const o = await this.create(ctx, {
        vendor_id: g.vendor_id, warehouse_id: g.warehouse_id ?? undefined, origin: 'Replenishment',
        lines: g.lines.map((l) => ({ product_id: l.product_id, quantity: l.quantity })),
      }) as Row;
      created.push({ id: o.id, name: o.name, vendor_name: o.vendor_name, lines: g.lines.length });
    }
    const names: Row[] = withoutVendor.length ? await conn.query(`SELECT id, name FROM products WHERE id = ANY($1::uuid[])`, [withoutVendor]) : [];
    return { created, without_vendor: names.map((n) => ({ product_id: n.id, name: n.name })) };
  }

  // ── Settings ───────────────────────────────────────────────────────────────────

  async getSettings(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    return this.settingsFor(conn, defaultRecordCompany(scope));
  }

  async updateSettings(ctx: CatalogContext, dto: UpdatePurchaseSettingsDto) {
    const { conn, scope } = await this.open(ctx);
    const company = defaultRecordCompany(scope);
    const before = await this.settingsFor(conn, company);
    const next = {
      approval_amount: dto.approval_amount !== undefined ? dto.approval_amount : before.approval_amount ?? null,
      default_lead_days: dto.default_lead_days ?? before.default_lead_days ?? 7,
      lock_received_orders: dto.lock_received_orders ?? before.lock_received_orders ?? false,
      default_terms: dto.default_terms !== undefined ? blank(dto.default_terms) : before.default_terms ?? null,
    };
    const [saved] = await conn.query(
      `INSERT INTO purchase_settings (company_id, approval_amount, default_lead_days, lock_received_orders, default_terms, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $6)
       ON CONFLICT (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET approval_amount = EXCLUDED.approval_amount, default_lead_days = EXCLUDED.default_lead_days,
                     lock_received_orders = EXCLUDED.lock_received_orders, default_terms = EXCLUDED.default_terms,
                     updated_by = EXCLUDED.updated_by, updated_at = now()
       RETURNING *`,
      [company, next.approval_amount, next.default_lead_days, next.lock_received_orders, next.default_terms, ctx.user?.sub ?? null],
    );
    await this.timeline.recordChanges(ctx.tenantId, {
      entityType: ENTITY.settings, entityId: String(saved.id), moduleKey: 'purchasing', before, after: saved,
      fields: { approval_amount: 'Approval from (untaxed)', default_lead_days: 'Default lead time (days)', lock_received_orders: 'Lock received orders', default_terms: 'Default terms' },
      actorId: ctx.user?.sub, client: ctx.client,
    });
    return saved;
  }

  private rethrow(e: unknown): never {
    const err = e as { code?: string; constraint?: string };
    if (err?.code === '23505' && err.constraint === 'uq_purchase_orders_name') throw new ConflictException('Another order already has this number; try again');
    throw e;
  }
}
