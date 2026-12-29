import { BadRequestException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService, type HookConnection } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { isVisible, resolveCompanyScope, type Queryable } from '../../common/records/record-scope';
import { InvoicesService } from '../invoicing/invoices.service';
import { VIEW_ALL_SALES_ORDERS } from './sales.permissions';
import { INVOICE_STATUS_LABELS, downPaymentAmount, downPaymentDeduction, invoiceProblem, invoiceStatus, toInvoice } from './sales.rules';
import type { CreateDownPaymentDto, CreateOrderInvoiceDto } from './sales.dto';
import type { DraftFromSource } from '../invoicing/invoicing.dto';

type Row = Record<string, any>;
/** An order line as stored, with its product type. */
type OrderLineRow = Row & { id: string; display_type: string | null; product_type: string | null; quantity: string | number; qty_delivered: string | number; qty_invoiced: string | number };
const ADMIN_ROLES = ['owner', 'admin', 'administrator'];
export const SALE_ORDER_SOURCE = 'sale_order';

/**
 * Invoicing a sales order (featureslist §4; Odoo "Create invoice"). Sales builds on Invoicing
 * (module map, rule 30): it hands Invoicing a draft made from the order's lines, with the prices,
 * discounts and MoR snapshot the order already holds, and follows its invoices on the
 * `invoice.changed` hook to keep each line's qty_invoiced. Invoicing never reads sales tables.
 *
 *   - What can be invoiced: the ordered quantity, or the delivered one (invoice policy), less
 *     what is already on invoices and credit notes that are not cancelled.
 *   - An order with posted invoices cannot be cancelled (credit them first); cancelling an order
 *     cancels its draft invoices.
 */
@Injectable()
export class SalesInvoicingService implements OnModuleInit {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly invoices: InvoicesService,
    private readonly hooks: ModuleHooksService,
  ) {}

  onModuleInit(): void {
    this.hooks.on('invoice.changed', 'sales', async ({ conn, sourceModel, sourceId }) => {
      if (sourceModel === SALE_ORDER_SOURCE && sourceId) await this.refresh(conn, sourceId);
    });
    this.hooks.onVeto('sale.cancel', 'sales_invoicing', ({ conn, orderId }) => this.cancelRefusal(conn, orderId));
    this.hooks.on('sale.cancelled', 'sales_invoicing', ({ ctx, conn, orderId }) => this.onCancelled(ctx, conn, orderId));
  }

  private can(ctx: CatalogContext, permission: string): boolean {
    const user = ctx.user;
    if (!user) return false;
    if (ADMIN_ROLES.includes(String(user.role ?? '').toLowerCase())) return true;
    const perms = user.permissions ?? [];
    return perms.includes('*') || perms.includes(permission);
  }

  private async order(ctx: CatalogContext, id: string): Promise<{ conn: HookConnection; o: Row }> {
    const conn: HookConnection = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const [o] = await conn.query(`SELECT * FROM sales_orders WHERE id = $1`, [id]);
    const mine = this.can(ctx, VIEW_ALL_SALES_ORDERS) ? null : ctx.user?.sub ?? null;
    if (!o || !isVisible(scope, o.company_id, o.branch_id) || (mine && o.salesperson_id !== mine && o.created_by !== mine)) {
      throw new NotFoundException('That sales order was not found');
    }
    return { conn, o };
  }

  private lines(conn: Queryable, orderId: string): Promise<OrderLineRow[]> {
    return conn.query(
      `SELECT l.*, p.product_type FROM sales_order_lines l LEFT JOIN products p ON p.id = l.product_id
        WHERE l.order_id = $1 ORDER BY l.sequence, l.created_at`,
      [orderId],
    );
  }

  /**
   * Each line's invoiced quantity from the invoices and credit notes made from the order that are
   * not cancelled (drafts count, as in Odoo, so nothing is billed twice). Debit notes charge more
   * money, not more goods, so they do not change invoiced quantities.
   */
  async refresh(conn: Queryable, orderId: string): Promise<void> {
    await conn.query(
      `UPDATE sales_order_lines l SET qty_invoiced = COALESCE(x.qty, 0), updated_at = now()
         FROM (SELECT ol.id,
                      (SELECT sum(CASE WHEN i.document_type = 'CRE' THEN -il.quantity ELSE il.quantity END)
                         FROM invoice_lines il JOIN invoices i ON i.id = il.invoice_id
                        WHERE il.source_line_id = ol.id AND i.state <> 'cancel' AND i.document_type <> 'DEB'
                          AND i.source_model = $2 AND i.source_id = $1) AS qty
                 FROM sales_order_lines ol WHERE ol.order_id = $1 AND ol.display_type IS NULL) x
        WHERE l.id = x.id AND l.qty_invoiced IS DISTINCT FROM COALESCE(x.qty, 0)`,
      [orderId, SALE_ORDER_SOURCE],
    );
  }

  /** The order's invoices and credit notes, its invoice status and what can still be invoiced. */
  async forOrder(ctx: CatalogContext, id: string) {
    const { conn, o } = await this.order(ctx, id);
    const invoices: Row[] = await conn.query(
      `SELECT id, name, document_type, state, payment_state, invoice_date, due_date, amount_total, amount_due, amount_paid, amount_residual,
              eims_status, irn
         FROM invoices WHERE source_model = $1 AND source_id = $2 ORDER BY created_at`,
      [SALE_ORDER_SOURCE, id],
    );
    const lines = await this.lines(conn, id);
    const status = invoiceStatus(o.state, o.invoice_policy, lines);
    const live = invoices.filter((i) => i.state === 'posted');
    const sign = (i: Row) => (i.document_type === 'CRE' ? -1 : 1);
    const sum = (f: (i: Row) => number) => Math.round(live.reduce((s, i) => s + f(i), 0) * 100) / 100;
    const dps = await this.downPaymentsFor(conn, id);
    const dpTotal = downPaymentDeduction(dps.map((dp) => ({ dp_amount: Number(dp.dp_amount), invoice_state: dp.invoice_state })));

    return {
      invoice_policy: o.invoice_policy,
      invoice_status: status,
      invoice_status_label: INVOICE_STATUS_LABELS[status],
      amount_invoiced: sum((i) => sign(i) * Number(i.amount_total)),
      amount_paid: sum((i) => (i.document_type === 'CRE' ? 0 : Number(i.amount_paid))),
      amount_due: sum((i) => sign(i) * Number(i.amount_residual)),
      invoices,
      lines: lines.filter((l) => !l.display_type).map((l) => ({
        line_id: l.id, product_id: l.product_id, name: l.name, quantity: Number(l.quantity), qty_delivered: Number(l.qty_delivered),
        qty_invoiced: Number(l.qty_invoiced), to_invoice: toInvoice(l, o.invoice_policy), unit_price: Number(l.unit_price),
      })),
      down_payments: dps.map((dp) => ({
        id: dp.id, invoice_id: dp.invoice_id, invoice_name: dp.invoice_name, dp_type: dp.dp_type,
        dp_value: Number(dp.dp_value), dp_amount: Number(dp.dp_amount), invoice_state: dp.invoice_state,
        payment_state: dp.payment_state, amount_paid: Number(dp.amount_paid ?? 0),
      })),
      down_payment_total: dpTotal,
    };
  }

  /**
   * A draft invoice for what can be invoiced now (or the quantities the person chose). Prices,
   * discounts and the MoR snapshot come from the order; the person reviews and posts it.
   */
  async createInvoice(ctx: CatalogContext, id: string, dto: CreateOrderInvoiceDto = {}) {
    const { conn, o } = await this.order(ctx, id);
    const lines = await this.lines(conn, id);
    const products = lines.filter((l) => !l.display_type);
    const wanted = dto.lines?.length
      ? dto.lines.map((w) => ({ line: products.find((l) => l.id === w.line_id), qty: Number(w.quantity) }))
      : products.map((l) => ({ line: l, qty: toInvoice(l, o.invoice_policy) })).filter((w) => w.qty > 0);
    if (wanted.some((w) => !w.line)) throw new BadRequestException('A line to invoice is not on this order');
    const chosen = wanted.filter((w) => w.qty > 0) as { line: OrderLineRow; qty: number }[];
    const problem = invoiceProblem(o.state, chosen.map((w) => ({ qty: w.qty, left: Math.max(0, toInvoice(w.line, o.invoice_policy)) })));
    if (problem) throw new BadRequestException(problem);
    const invoiceLines: DraftFromSource['lines'] = chosen.map(({ line: l, qty }) => ({
      display_type: null as null, product_id: l.product_id, name: l.name, item_code: l.item_code ?? null, invoice_description: l.invoice_description ?? null,
      uom_id: l.uom_id ?? null, unit_code: l.unit_code ?? null, nature_of_supply: l.nature_of_supply ?? null,
      harmonization_code: l.harmonization_code ?? null, tax_code: l.tax_code, excise_rate: Number(l.excise_rate ?? 0), quantity: qty,
      unit_price: Number(l.unit_price), discount_percent: Number(l.discount_percent ?? 0), source_line_id: l.id,
    }));

    if (dto.deduct_down_payments) {
      const deductions = await this.deductionLines(conn, id);
      invoiceLines.push(...deductions);
    }

    const invoice = await this.invoices.createFromSource(ctx, {
      customer_id: o.customer_id, transaction_type: o.transaction_type, currency: o.currency, payment_terms_days: Number(o.payment_terms_days ?? 0),
      customer_reference: o.customer_reference ?? null, salesperson_id: o.salesperson_id ?? null, notes: null, terms: o.terms ?? null,
      company_id: o.company_id ?? null, branch_id: o.branch_id ?? null, source_model: SALE_ORDER_SOURCE, source_id: id, origin: o.name,
      lines: invoiceLines,
    });
    await this.timeline.record(ctx.tenantId, {
      entityType: 'sale_order', entityId: id, eventType: 'note', moduleKey: 'sales',
      summary: `Draft invoice created (${chosen.length} line${chosen.length === 1 ? '' : 's'}, ${Number(invoice.amount_total).toFixed(2)} ${o.currency})`,
      payload: { invoice_id: invoice.id }, actorId: ctx.user?.sub, client: ctx.client,
    });
    return invoice;
  }

  /**
   * Invoice what a delivery made invoiceable (featureslist §4 "Automated invoice generation upon
   * shipment"; Sales Settings): a draft, or a posted invoice when the company asks for it. Nothing
   * happens while the order already has a draft invoice waiting (no duplicates) or when nothing is
   * left to invoice. Posting that fails (e.g. the e-invoicing service) leaves the draft and notes why.
   */
  async invoiceAfterDelivery(ctx: CatalogContext, conn: Queryable, orderId: string, mode: 'draft' | 'post'): Promise<Row | null> {
    const [draft] = await conn.query(
      `SELECT id FROM invoices WHERE source_model = $1 AND source_id = $2 AND state = 'draft' LIMIT 1`, [SALE_ORDER_SOURCE, orderId],
    );
    if (draft) return null;
    const lines = await this.lines(conn, orderId);
    const [o] = await conn.query(`SELECT state, invoice_policy FROM sales_orders WHERE id = $1`, [orderId]);
    if (!o || !['sale', 'done'].includes(o.state)) return null;
    if (!lines.filter((l) => !l.display_type).some((l) => toInvoice(l, o.invoice_policy) > 0)) return null;
    const invoice = await this.createInvoice(ctx, orderId);
    if (mode === 'post') {
      try {
        return await this.invoices.post(ctx, String(invoice.id));
      } catch (e) {
        await this.timeline.record(ctx.tenantId, {
          entityType: 'sale_order', entityId: orderId, eventType: 'note', moduleKey: 'sales',
          summary: `The invoice made after delivery could not be posted and stays a draft: ${(e as Error).message}`,
          payload: { invoice_id: invoice.id }, actorId: ctx.user?.sub, client: ctx.client,
        });
      }
    }
    return invoice;
  }

  /** An order whose invoices are posted cannot be cancelled: credit them first. */
  async cancelRefusal(conn: Queryable, orderId: string): Promise<string | null> {
    const posted: Row[] = await conn.query(
      `SELECT name FROM invoices i WHERE i.source_model = $1 AND i.source_id = $2 AND i.state = 'posted' AND i.document_type = 'INV'
          AND i.payment_state <> 'reversed' ORDER BY i.name`,
      [SALE_ORDER_SOURCE, orderId],
    );
    if (!posted.length) return null;
    return `This order is invoiced (${posted.map((p) => p.name).join(', ')}); issue credit notes for its invoices before cancelling it`;
  }

  /** Cancelling an order cancels its draft invoices. */
  async onCancelled(ctx: CatalogContext, conn: HookConnection, orderId: string): Promise<void> {
    const drafts: Row[] = await conn.query(
      `SELECT id FROM invoices WHERE source_model = $1 AND source_id = $2 AND state = 'draft'`, [SALE_ORDER_SOURCE, orderId],
    );
    for (const d of drafts) await this.invoices.cancel(ctx, String(d.id), { reason: 'Sales order cancelled' });
    await this.refresh(conn, orderId);
  }

  // ── Down payments (featureslist §4) ────────────────────────────────────────────

  /** Already-paid down payments on an order (posted invoices with a down payment link). */
  async downPaymentsFor(conn: Queryable, orderId: string): Promise<Row[]> {
    return conn.query(
      `SELECT dp.id, dp.invoice_id, dp.dp_type, dp.dp_value, dp.dp_amount, dp.product_id,
              i.name AS invoice_name, i.state AS invoice_state, i.payment_state, i.amount_total, i.amount_paid
         FROM sales_order_down_payments dp
         JOIN invoices i ON i.id = dp.invoice_id
        WHERE dp.order_id = $1
        ORDER BY dp.created_at`,
      [orderId],
    );
  }

  /**
   * Create a down payment invoice for a confirmed order: a single-line invoice for the
   * fixed amount or percentage of the order total, linked in sales_order_down_payments.
   */
  async createDownPayment(ctx: CatalogContext, id: string, dto: CreateDownPaymentDto) {
    const { conn, o } = await this.order(ctx, id);
    if (!['sale', 'done'].includes(o.state)) {
      throw new BadRequestException('Only a confirmed sales order can have a down payment');
    }
    const result = downPaymentAmount({ dp_type: dto.dp_type, dp_value: dto.dp_value, order_total: Number(o.amount_total) });
    if ('error' in result) throw new BadRequestException(result.error);
    const { amount } = result;

    const existing = await this.downPaymentsFor(conn, id);
    const alreadyPaid = downPaymentDeduction(existing.map((dp) => ({
      dp_amount: Number(dp.dp_amount), invoice_state: dp.invoice_state,
    })));
    if (alreadyPaid + amount > Number(o.amount_total) + 0.01) {
      throw new BadRequestException(
        `Down payments already total ${alreadyPaid.toFixed(2)}; adding ${amount.toFixed(2)} would exceed the order total of ${Number(o.amount_total).toFixed(2)}`,
      );
    }

    const label = dto.dp_type === 'percentage'
      ? `Down payment: ${dto.dp_value}% of ${o.name}`
      : `Down payment: ${amount.toFixed(2)} on ${o.name}`;

    const invoice = await this.invoices.createFromSource(ctx, {
      customer_id: o.customer_id, transaction_type: o.transaction_type, currency: o.currency,
      payment_terms_days: 0, customer_reference: o.customer_reference ?? null,
      salesperson_id: o.salesperson_id ?? null, notes: null, terms: null,
      company_id: o.company_id ?? null, branch_id: o.branch_id ?? null,
      source_model: SALE_ORDER_SOURCE, source_id: id, origin: o.name,
      lines: [{
        display_type: null, product_id: dto.product_id ?? null, name: label,
        item_code: null, invoice_description: label.slice(0, 100),
        uom_id: null, unit_code: null, nature_of_supply: null, harmonization_code: null,
        tax_code: 'VAT15', excise_rate: 0, quantity: 1, unit_price: amount,
        discount_percent: 0, source_line_id: null,
      }],
    });

    await conn.query(
      `INSERT INTO sales_order_down_payments (order_id, invoice_id, dp_type, dp_value, dp_amount, product_id, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, invoice.id, dto.dp_type, dto.dp_value, amount, dto.product_id ?? null,
        o.company_id ?? null, o.branch_id ?? null, ctx.user?.sub ?? null],
    );

    await conn.query(
      `UPDATE invoice_lines SET is_downpayment = true WHERE invoice_id = $1`, [invoice.id],
    );

    await this.timeline.record(ctx.tenantId, {
      entityType: 'sale_order', entityId: id, eventType: 'note', moduleKey: 'sales',
      summary: label, payload: { invoice_id: invoice.id, dp_type: dto.dp_type, dp_value: dto.dp_value, dp_amount: amount },
      actorId: ctx.user?.sub, client: ctx.client,
    });

    return { ...invoice, down_payment: { dp_type: dto.dp_type, dp_value: dto.dp_value, dp_amount: amount } };
  }

  /**
   * Build deduction lines for posted down payments: negative lines that subtract what was
   * already invoiced as advance. Called by createInvoice when deduct_down_payments is true.
   */
  private async deductionLines(conn: Queryable, orderId: string): Promise<{
    display_type: null; product_id: string | null; name: string;
    item_code: null; invoice_description: string; uom_id: null; unit_code: null;
    nature_of_supply: null; harmonization_code: null; tax_code: string;
    excise_rate: number; quantity: number; unit_price: number; discount_percent: number;
    source_line_id: null;
  }[]> {
    const dps = await this.downPaymentsFor(conn, orderId);
    const posted = dps.filter((dp) => dp.invoice_state === 'posted');
    if (!posted.length) return [];
    return posted.map((dp) => ({
      display_type: null as null, product_id: dp.product_id ?? null,
      name: `Less down payment: ${dp.invoice_name}`,
      item_code: null as null, invoice_description: `Less down payment: ${dp.invoice_name}`.slice(0, 100),
      uom_id: null as null, unit_code: null as null,
      nature_of_supply: null as null, harmonization_code: null as null,
      tax_code: 'VAT15', excise_rate: 0, quantity: 1,
      unit_price: -Math.abs(Number(dp.dp_amount)),
      discount_percent: 0, source_line_id: null as null,
    }));
  }
}
