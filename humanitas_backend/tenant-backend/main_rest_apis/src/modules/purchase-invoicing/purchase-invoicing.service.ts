import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { Queryable } from '../../common/records/record-scope';
import type { HookConnection, HookEvents } from '../../common/modules/module-hooks.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { PurchaseOrdersService } from '../purchasing/purchasing.service';
import { VendorBillsService } from '../invoicing/vendor-bills.service';
import { BILLING_LABELS, billingStatus, matchDifferences, toBill, type BillControl } from './purchase-invoicing.rules';

type Row = Record<string, any>;
export const PURCHASE_ORDER_SOURCE = 'purchase_order';

/**
 * The Purchasing <-> Invoicing bridge (featureslist §3 "3-way matching"; Odoo purchase bills).
 * Purchasing and Invoicing never import each other; this module, built on both, answers their hooks:
 *
 *  - Create bill on a purchase order: a draft vendor bill for what can be billed now (goods as
 *    received when the order has receipts, else as ordered; services as ordered), at the order's
 *    prices, discounts and taxes.
 *  - `vendor_bill.post` (veto): the 3-way match. Each line's price is checked against the order and
 *    each quantity against what arrived (with what other bills of the order already bill); a bill
 *    that differs is posted only when the person accepts the differences.
 *  - `vendor_bill.changed`: write the billed quantities back on the order lines.
 *  - `purchase.cancel` (veto): an order with posted bills cannot be cancelled; `purchase.cancelled`
 *    cancels its draft bills.
 */
@Injectable()
export class PurchaseInvoicingService {
  private readonly logger = new Logger(PurchaseInvoicingService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly orders: PurchaseOrdersService,
    private readonly bills: VendorBillsService,
  ) {}

  private async control(conn: Queryable, orderId: string): Promise<BillControl> {
    const [r] = await conn.query(`SELECT count(*)::int AS n FROM purchase_order_receipts WHERE purchase_order_id = $1`, [orderId]);
    return Number(r?.n ?? 0) > 0 ? 'received' : 'ordered';
  }

  private lines(conn: Queryable, orderId: string): Promise<Row[]> {
    return conn.query(
      `SELECT l.id, l.display_type, l.product_id, l.name, l.uom_id, l.quantity, l.qty_received, l.qty_billed, l.unit_price, l.discount_percent,
              l.tax_code, p.product_type
         FROM purchase_order_lines l LEFT JOIN products p ON p.id = l.product_id
        WHERE l.order_id = $1 ORDER BY l.sequence, l.created_at`,
      [orderId],
    );
  }

  /** Each line's billed quantity from the order's bills that are not cancelled (drafts count, so nothing is billed twice). */
  async refresh(conn: Queryable, orderId: string): Promise<void> {
    await conn.query(
      `UPDATE purchase_order_lines l SET qty_billed = COALESCE(x.qty, 0), updated_at = now()
         FROM (SELECT ol.id,
                      (SELECT sum(bl.quantity) FROM vendor_bill_lines bl JOIN vendor_bills b ON b.id = bl.bill_id
                        WHERE bl.source_line_id = ol.id AND b.state <> 'cancel' AND b.source_model = $2 AND b.source_id = $1) AS qty
                 FROM purchase_order_lines ol WHERE ol.order_id = $1 AND ol.display_type IS NULL) x
        WHERE l.id = x.id AND l.qty_billed IS DISTINCT FROM COALESCE(x.qty, 0)`,
      [orderId, PURCHASE_ORDER_SOURCE],
    );
  }

  // ── Hooks ──────────────────────────────────────────────────────────────────────

  async onBillChanged(conn: HookConnection, sourceModel: string | null, sourceId: string | null): Promise<void> {
    if (sourceModel === PURCHASE_ORDER_SOURCE && sourceId) await this.refresh(conn, sourceId);
  }

  /** The 3-way match before a bill made from an order is posted. */
  async matchRefusal(payload: {
    conn: HookConnection; billId: string; sourceModel: string | null; sourceId: string | null; acceptDifferences: boolean; differences: string[];
    lines: { name: string; source_line_id: string | null; quantity: number; unit_price: number; discount_percent: number }[];
  }): Promise<string | null> {
    if (payload.sourceModel !== PURCHASE_ORDER_SOURCE || !payload.sourceId) return null;
    const diffs = await this.differences(payload.conn, payload.sourceId, payload.billId, payload.lines);
    payload.differences.push(...diffs);
    if (!diffs.length || payload.acceptDifferences) return null;
    return `This bill differs from its purchase order: ${diffs.join('; ')}. Post it anyway to accept the differences.`;
  }

  private async differences(conn: Queryable, orderId: string, billId: string, billLines: Parameters<typeof matchDifferences>[0]): Promise<string[]> {
    const [o] = await conn.query(`SELECT name FROM purchase_orders WHERE id = $1`, [orderId]);
    const control = await this.control(conn, orderId);
    const rows: Row[] = await conn.query(
      `SELECT l.id, l.display_type, l.name, l.quantity, l.qty_received, l.qty_billed, l.unit_price, l.discount_percent, p.product_type,
              COALESCE((SELECT sum(bl.quantity) FROM vendor_bill_lines bl JOIN vendor_bills b ON b.id = bl.bill_id
                         WHERE bl.source_line_id = l.id AND b.state <> 'cancel' AND b.id <> $2), 0) AS billed_elsewhere
         FROM purchase_order_lines l LEFT JOIN products p ON p.id = l.product_id
        WHERE l.order_id = $1 AND l.display_type IS NULL`,
      [orderId, billId],
    );
    return matchDifferences(billLines, rows as Parameters<typeof matchDifferences>[1], control, String(o?.name ?? 'the order'));
  }

  async cancelRefusal(conn: Queryable, orderId: string): Promise<string | null> {
    const posted: Row[] = await conn.query(
      `SELECT name FROM vendor_bills WHERE source_model = $1 AND source_id = $2 AND state = 'posted' ORDER BY name`,
      [PURCHASE_ORDER_SOURCE, orderId],
    );
    if (!posted.length) return null;
    return `This order is billed (${posted.map((b) => b.name).join(', ')}); cancel or reset its bills before cancelling the order`;
  }

  /**
   * A purchase return was completed: draft a vendor credit note from the order's latest posted bill,
   * through Invoicing (its numbering, taxes and the link to the bill), with the quantities sent back
   * at the bill's prices. Stored on the return; without a posted bill there is nothing to credit yet
   * (the order's received quantity already went down, so its next bill is smaller).
   */
  async onReturnCompleted(p: HookEvents['purchase.return.completed']): Promise<void> {
    const { ctx, conn, ret } = p;
    if (!ret.order_id) return;
    const [bill] = await conn.query(
      `SELECT id FROM vendor_bills WHERE source_model = $1 AND source_id = $2 AND document_type = 'BILL' AND state = 'posted'
        ORDER BY bill_date DESC, created_at DESC LIMIT 1`,
      [PURCHASE_ORDER_SOURCE, ret.order_id],
    );
    if (!bill) return;
    const billLines: Row[] = await conn.query(
      `SELECT product_id, name, uom_id, quantity, unit_price, discount_percent, tax_code, source_line_id
         FROM vendor_bill_lines WHERE bill_id = $1 AND display_type IS NULL ORDER BY sequence, created_at`,
      [bill.id],
    );
    const wanted = new Map<string, number>();
    for (const l of p.lines) if (l.product_id && l.quantity > 0) wanted.set(l.product_id, (wanted.get(l.product_id) ?? 0) + l.quantity);
    const lines: Row[] = [];
    for (const bl of billLines) {
      const left = wanted.get(String(bl.product_id)) ?? 0;
      if (left <= 0) continue;
      const qty = Math.min(left, Number(bl.quantity));
      wanted.set(String(bl.product_id), left - qty);
      lines.push({ product_id: bl.product_id, name: bl.name, uom_id: bl.uom_id ?? undefined, quantity: qty, unit_price: Number(bl.unit_price),
        discount_percent: Number(bl.discount_percent ?? 0), tax_code: bl.tax_code ?? undefined, source_line_id: bl.source_line_id ?? undefined });
    }
    if (!lines.length) return;
    const note = (await this.bills.creditNote(ctx, bill.id, { reason: `Return ${ret.name}${ret.reason ? `: ${ret.reason}` : ''}` })) as Row;
    await this.bills.update(ctx, note.id, { lines } as never);
    await conn.query(`UPDATE purchase_returns SET credit_note_id = $2 WHERE id = $1`, [ret.id, note.id]);
  }

  async onCancelled(ctx: CatalogContext, conn: HookConnection, orderId: string): Promise<void> {
    const drafts: Row[] = await conn.query(
      `SELECT id FROM vendor_bills WHERE source_model = $1 AND source_id = $2 AND state = 'draft'`, [PURCHASE_ORDER_SOURCE, orderId],
    );
    for (const d of drafts) {
      try {
        await this.bills.cancel(ctx, String(d.id), { reason: 'Purchase order cancelled' });
      } catch (e) {
        this.logger.warn(`could not cancel a draft bill of a cancelled purchase order: ${(e as Error).message}`);
      }
    }
    await this.refresh(conn, orderId);
  }

  // ── Endpoints ──────────────────────────────────────────────────────────────────

  /** The order's bills, its billing status and what can still be billed. */
  async forOrder(ctx: CatalogContext, orderId: string) {
    const order = (await this.orders.get(ctx, orderId)) as Row;
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const control = await this.control(conn, orderId);
    const lines = await this.lines(conn, orderId);
    const bills: Row[] = await conn.query(
      `SELECT b.id, b.name, b.state, b.payment_state, b.vendor_reference, b.bill_date, b.due_date, b.amount_total, b.amount_residual, b.match_state, b.currency,
              b.amount_withholding, b.vendor_invoice_irn,
              -- The bill's withholding certificate (the MoR withholding receipt), if any.
              w.id AS withholding_id, w.certificate_number AS withholding_number, w.state AS withholding_state,
              w.eims_status AS withholding_eims_status, w.withholding_amount AS withholding_certificate_amount
         FROM vendor_bills b
         LEFT JOIN LATERAL (
           SELECT id, certificate_number, state, eims_status, withholding_amount FROM withholding_certificates
            WHERE vendor_bill_id = b.id AND state <> 'cancelled' ORDER BY created_at DESC LIMIT 1
         ) w ON true
        WHERE b.source_model = $1 AND b.source_id = $2 ORDER BY b.created_at`,
      [PURCHASE_ORDER_SOURCE, orderId],
    );
    const status = billingStatus(order.state, lines as Parameters<typeof billingStatus>[1], control);
    const live = bills.filter((b) => b.state === 'posted');
    const sum = (f: (b: Row) => number) => Math.round(live.reduce((s, b) => s + f(b), 0) * 100) / 100;
    return {
      control,
      billing_status: status,
      billing_label: BILLING_LABELS[status],
      amount_billed: sum((b) => Number(b.amount_total)),
      amount_to_pay: sum((b) => Number(b.amount_residual)),
      has_draft: bills.some((b) => b.state === 'draft'),
      bills,
      lines: lines.filter((l) => !l.display_type).map((l) => ({
        line_id: l.id, product_id: l.product_id, name: l.name, quantity: Number(l.quantity), qty_received: Number(l.qty_received),
        qty_billed: Number(l.qty_billed), to_bill: toBill(l as Parameters<typeof toBill>[0], control), product_type: l.product_type ?? null,
      })),
    };
  }

  /** A draft vendor bill for what can be billed now, at the order's prices. */
  async createBill(ctx: CatalogContext, orderId: string, vendorReference?: string) {
    const order = (await this.orders.get(ctx, orderId)) as Row;
    if (!['purchase', 'done'].includes(order.state)) throw new BadRequestException('Confirm the request first; only purchase orders are billed');
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const [draft] = await conn.query(
      `SELECT name, id FROM vendor_bills WHERE source_model = $1 AND source_id = $2 AND state = 'draft' LIMIT 1`, [PURCHASE_ORDER_SOURCE, orderId],
    );
    if (draft) throw new BadRequestException('This order already has a draft bill; post or delete it first');
    const control = await this.control(conn, orderId);
    const lines = (await this.lines(conn, orderId)).filter((l) => !l.display_type);
    const chosen = lines.map((l) => ({ l, qty: toBill(l as Parameters<typeof toBill>[0], control) })).filter((x) => x.qty > 0);
    if (!chosen.length) {
      throw new BadRequestException(control === 'received' ? 'Nothing to bill yet: bill the goods once they are received' : 'Everything on this order is billed');
    }
    const bill = await this.bills.createFromSource(ctx, {
      vendor_id: order.vendor_id, vendor_reference: vendorReference ?? order.vendor_reference ?? null,
      payment_terms_days: Number(order.payment_terms_days ?? 0), currency: order.currency ?? 'ETB', notes: null,
      company_id: order.company_id ?? null, branch_id: order.branch_id ?? null,
      source_model: PURCHASE_ORDER_SOURCE, source_id: orderId, origin: order.name,
      lines: chosen.map(({ l, qty }) => ({
        display_type: null, product_id: l.product_id ?? null, name: l.name, uom_id: l.uom_id ?? null, quantity: qty, unit_price: Number(l.unit_price),
        discount_percent: Number(l.discount_percent ?? 0), tax_code: l.tax_code ?? null, source_line_id: l.id,
      })),
    });
    await this.timeline.record(ctx.tenantId, {
      entityType: 'purchase_order', entityId: orderId, eventType: 'note', moduleKey: 'purchasing',
      summary: `Draft vendor bill created (${chosen.length} line${chosen.length === 1 ? '' : 's'}, ${Number(bill.amount_total).toFixed(2)} ${bill.currency})`,
      payload: { bill_id: bill.id }, actorId: ctx.user?.sub, client: ctx.client,
    });
    return bill;
  }

  /** The 3-way match of a bill as it stands, for its page (drafts: what posting would say). */
  async matchForBill(ctx: CatalogContext, billId: string) {
    const bill = (await this.bills.get(ctx, billId)) as Row;
    if (bill.source_model !== PURCHASE_ORDER_SOURCE || !bill.source_id) return { order: null, differences: [], lines: [] };
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const [o] = await conn.query(`SELECT id, name, state FROM purchase_orders WHERE id = $1`, [bill.source_id]);
    const billLines = (bill.lines as Row[]).filter((l) => !l.display_type).map((l) => ({
      name: String(l.name), source_line_id: l.source_line_id ?? null, quantity: Number(l.quantity), unit_price: Number(l.unit_price),
      discount_percent: Number(l.discount_percent),
    }));
    const differences = o ? await this.differences(conn, String(o.id), billId, billLines) : [];
    const control = o ? await this.control(conn, String(o.id)) : 'ordered';
    const orderLines = o ? await this.lines(conn, String(o.id)) : [];
    const byId = new Map(orderLines.map((l) => [String(l.id), l]));
    return {
      order: o ? { id: o.id, name: o.name, state: o.state } : null,
      control,
      differences,
      lines: billLines.map((b) => {
        const l = b.source_line_id ? byId.get(String(b.source_line_id)) : undefined;
        return {
          name: b.name, billed: b.quantity, bill_price: b.unit_price,
          ordered: l ? Number(l.quantity) : null, received: l ? Number(l.qty_received) : null,
          order_price: l ? Number(l.unit_price) : null, product_type: l?.product_type ?? null,
        };
      }),
    };
  }
}
