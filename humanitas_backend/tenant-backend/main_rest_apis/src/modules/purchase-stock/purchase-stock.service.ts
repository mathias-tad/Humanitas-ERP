import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { Queryable } from '../../common/records/record-scope';
import type { HookConnection, HookEvents } from '../../common/modules/module-hooks.service';
import { TransfersService } from '../inventory/transfers.service';
import { PurchaseOrdersService } from '../purchasing/purchasing.service';
import { allocateReceived, isConfirmed, remainingReceipts } from '../purchasing/purchasing.rules';

type Row = Record<string, any>;
const isOpen = (state: string) => !['done', 'cancelled'].includes(state);
interface GoodsLine { id: string; product_id: string; quantity: number; qty_received: number; product_type: string | null; unit_cost: number }

/**
 * The Purchasing <-> Inventory bridge (featureslist §3 "Goods Receipt Notes"; Odoo purchase_stock).
 * Purchasing and Inventory never import each other; this module, built on both, answers their hooks:
 *
 *  - `purchase.confirmed`: create the receipt into the order's warehouse (else the company's first),
 *    for the goods lines, each at the order's price after discount so stock is valued at what it cost.
 *  - `inventory.transfer.done`: a receipt (or a return to the vendor) of an order is done: write the
 *    received quantities back and, when part has not arrived, create a backorder receipt for the rest.
 *  - `purchase.cancel` (veto): an order whose goods arrived cannot be cancelled.
 *  - `purchase.cancelled`: cancel its open receipts.
 */
@Injectable()
export class PurchaseStockService {
  private readonly logger = new Logger(PurchaseStockService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly transfers: TransfersService,
    private readonly orders: PurchaseOrdersService,
  ) {}

  private note(ctx: CatalogContext, orderId: string, summary: string, payload?: Row) {
    return this.timeline.record(ctx.tenantId, {
      entityType: 'purchase_order', entityId: orderId, eventType: 'note', moduleKey: 'purchasing', summary, payload, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  /** Where an order is received: its own warehouse, else the first active one of its company (its branch first). */
  async warehouseFor(conn: Queryable, order: Row): Promise<Row | null> {
    if (order.warehouse_id) {
      const [w] = await conn.query(`SELECT id, name FROM inventory_warehouses WHERE id = $1 AND COALESCE(is_active, true)`, [order.warehouse_id]);
      if (w) return w;
    }
    const [wh] = await conn.query(
      `SELECT id, name FROM inventory_warehouses
        WHERE COALESCE(is_active, true) AND ($1::uuid IS NULL OR company_id IS NULL OR company_id = $1)
        ORDER BY (branch_id IS NOT DISTINCT FROM $2::uuid) DESC, (company_id IS NULL), created_at, code
        LIMIT 1`,
      [order.company_id ?? null, order.branch_id ?? null],
    );
    return wh ?? null;
  }

  private async goodsLines(conn: Queryable, orderId: string, skipMto = false): Promise<GoodsLine[]> {
    const rows: Row[] = await conn.query(
      `SELECT l.id, l.product_id, l.quantity, l.qty_received, l.unit_price, l.discount_percent, p.product_type
         FROM purchase_order_lines l JOIN products p ON p.id = l.product_id
        WHERE l.order_id = $1 AND l.display_type IS NULL AND COALESCE(p.product_type, 'goods') <> 'service'
          ${skipMto ? 'AND l.mto_transfer_id IS NULL' : ''}
        ORDER BY l.sequence, l.created_at`,
      [orderId],
    );
    return rows.map((r) => ({ id: String(r.id), product_id: String(r.product_id), quantity: Number(r.quantity), qty_received: Number(r.qty_received),
      product_type: r.product_type ?? null,
      unit_cost: Math.round(Number(r.unit_price) * (1 - Number(r.discount_percent || 0) / 100) * 10_000) / 10_000 }));
  }

  private async links(conn: Queryable, orderId: string): Promise<Row[]> {
    return conn.query(
      `SELECT r.transfer_id, r.is_backorder, t.name, t.state, t.step, t.transfer_type, t.scheduled_date, t.done_date, t.to_warehouse_id,
              w.name AS warehouse_name
         FROM purchase_order_receipts r
         JOIN inventory_transfers t ON t.id = r.transfer_id
         LEFT JOIN inventory_warehouses w ON w.id = t.to_warehouse_id
        WHERE r.purchase_order_id = $1
        ORDER BY r.created_at`,
      [orderId],
    );
  }

  /** Create a receipt for what has not arrived. Returns null when nothing is left or there is no warehouse. */
  async receive(ctx: CatalogContext, conn: HookConnection, order: Row, opts: { warehouseId?: string | null; backorder?: boolean; skipMto?: boolean } = {}) {
    const moves = remainingReceipts(await this.goodsLines(conn, order.id, !!opts.skipMto));
    if (!moves.length) return null;
    const wh = opts.warehouseId ? { id: opts.warehouseId } : await this.warehouseFor(conn, order);
    if (!wh) {
      await this.note(ctx, order.id, `No warehouse to receive ${order.name} in; add a warehouse in Inventory, then create the receipt`);
      return null;
    }
    const receipt = await this.transfers.create(ctx, {
      transfer_type: 'receipt',
      origin: order.name,
      partner_contact_id: order.vendor_id,
      partner_name: order.vendor_name,
      to_warehouse_id: wh.id,
      scheduled_date: order.date_planned ? String(order.date_planned instanceof Date ? order.date_planned.toISOString() : order.date_planned).slice(0, 10) : undefined,
      company_id: order.company_id ?? undefined,
      branch_id: order.branch_id ?? undefined,
      moves,
    } as never) as Row;
    await conn.query(
      `INSERT INTO purchase_order_receipts (purchase_order_id, transfer_id, is_backorder, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [order.id, receipt.id, !!opts.backorder, order.company_id ?? null, order.branch_id ?? null, ctx.user?.sub ?? null],
    );
    await this.note(ctx, order.id, `${opts.backorder ? 'Backorder receipt' : 'Receipt'} ${receipt.name} created for ${moves.length} product${moves.length === 1 ? '' : 's'}`,
      { transfer_id: receipt.id });
    return receipt;
  }

  /**
   * A purchase return going back to the vendor: one return transfer (return_out) out of the order's
   * warehouse, linked to the order like its receipts, so the order's received quantities go down
   * when it is done. The transfer is stored on the return.
   */
  async onReturnSend(p: HookEvents['purchase.return.send']) {
    const { ctx, conn, ret } = p;
    const moves = p.lines.filter((l) => l.product_id && l.quantity > 0).map((l) => ({ product_id: l.product_id, quantity: l.quantity, move_type: 'return' }));
    if (!moves.length) return;
    const [order] = ret.order_id ? await conn.query(`SELECT id, name, warehouse_id, company_id, branch_id FROM purchase_orders WHERE id = $1`, [ret.order_id]) : [];
    const wh = await this.warehouseFor(conn, order ?? { warehouse_id: null, company_id: ret.company_id, branch_id: ret.branch_id });
    if (!wh) return;
    const transfer = await this.transfers.create(ctx, {
      transfer_type: 'return_out',
      origin: order?.name ? `${ret.name} (${order.name})` : ret.name,
      partner_contact_id: ret.vendor_id,
      partner_name: ret.vendor_name,
      from_warehouse_id: wh.id,
      company_id: ret.company_id ?? undefined,
      branch_id: ret.branch_id ?? undefined,
      moves,
    } as never) as Row;
    if (order) {
      await conn.query(
        `INSERT INTO purchase_order_receipts (purchase_order_id, transfer_id, is_backorder, company_id, branch_id, created_by)
         VALUES ($1, $2, false, $3, $4, $5)`,
        [order.id, transfer.id, order.company_id ?? null, order.branch_id ?? null, ctx.user?.sub ?? null],
      );
      await this.note(ctx, order.id, `Return to vendor ${transfer.name} created for ${ret.name}`, { transfer_id: transfer.id });
    }
    await conn.query(`UPDATE purchase_returns SET transfer_id = $2 WHERE id = $1`, [ret.id, transfer.id]);
  }

  // ── Hooks ──────────────────────────────────────────────────────────────────────

  async onConfirmed(ctx: CatalogContext, conn: HookConnection, order: Row) {
    if ((await this.links(conn, order.id)).some((l) => isOpen(l.state))) return;
    // Lines bought for a make-to-order sale are received on that sale's receipt; the rest get their own.
    const mto: Row[] = await conn.query(
      `SELECT DISTINCT mto_transfer_id FROM purchase_order_lines WHERE order_id = $1 AND mto_transfer_id IS NOT NULL`, [order.id],
    );
    for (const ml of mto) {
      await conn.query(
        `INSERT INTO purchase_order_receipts (purchase_order_id, transfer_id, is_backorder, company_id, branch_id, created_by)
         VALUES ($1, $2, false, $3, $4, $5) ON CONFLICT (transfer_id) DO NOTHING`,
        [order.id, ml.mto_transfer_id, order.company_id ?? null, order.branch_id ?? null, ctx.user?.sub ?? null],
      );
    }
    if (mto.length) await this.note(ctx, order.id, `Received on the sale's make-to-order receipt${mto.length === 1 ? '' : 's'}`);
    await this.receive(ctx, conn, order, { skipMto: mto.length > 0 });
  }

  /** A receipt or a vendor return of an order is done: received quantities, then a backorder for the rest. */
  async onTransferDone(ctx: CatalogContext, conn: HookConnection, transferId: string) {
    const [link] = await conn.query(`SELECT purchase_order_id FROM purchase_order_receipts WHERE transfer_id = $1`, [transferId]);
    if (!link) return;
    const orderId = String(link.purchase_order_id);
    const received: Row[] = await conn.query(
      `SELECT m.product_id, COALESCE(sum(CASE WHEN t.transfer_type = 'return_out' THEN -m.quantity ELSE m.quantity END), 0) AS qty
         FROM purchase_order_receipts r
         JOIN inventory_transfers t ON t.id = r.transfer_id
         JOIN inventory_moves m ON m.transfer_id = t.id AND m.state = 'done'
        WHERE r.purchase_order_id = $1
          AND (t.transfer_type = 'return_out' OR (t.transfer_type = 'receipt' AND (t.step IS NULL OR t.step = 'receive')))
        GROUP BY m.product_id`,
      [orderId],
    );
    const lines = await this.goodsLines(conn, orderId);
    const qty = allocateReceived(lines, Object.fromEntries(received.map((r) => [String(r.product_id), Number(r.qty)])));
    await conn.transaction(async (m: Queryable) => {
      for (const l of lines) {
        await m.query(`UPDATE purchase_order_lines SET qty_received = $1, updated_at = now() WHERE id = $2`, [qty[l.id] ?? 0, l.id]);
      }
    });
    const [order] = await conn.query(`SELECT * FROM purchase_orders WHERE id = $1`, [orderId]);
    if (!order) return;
    const [t] = await conn.query(`SELECT name, transfer_type FROM inventory_transfers WHERE id = $1`, [transferId]);
    await this.note(ctx, orderId, `${t?.transfer_type === 'return_out' ? 'Return to vendor' : 'Receipt'} ${t?.name ?? ''} done; received quantities updated`, { transfer_id: transferId });
    const open = (await this.links(conn, orderId)).some((l) => isOpen(l.state));
    if (!open && isConfirmed(order.state) && t?.transfer_type === 'receipt') {
      await this.receive(ctx, conn, order, { backorder: true });
    }
    await this.orders.lockIfReceived(ctx, conn, orderId);
  }

  /** Veto: goods that arrived cannot be un-bought by cancelling the order. */
  async cancelRefusal(conn: Queryable, orderId: string): Promise<string | null> {
    const done = (await this.links(conn, orderId)).filter((l) => l.state === 'done' && l.transfer_type === 'receipt');
    if (!done.length) return null;
    return `${done.map((l) => l.name).join(', ')} ${done.length === 1 ? 'is' : 'are'} already received; send the goods back with a return before cancelling the order`;
  }

  async onCancelled(ctx: CatalogContext, conn: HookConnection, orderId: string) {
    for (const l of await this.links(conn, orderId)) {
      if (!isOpen(l.state)) continue;
      try {
        await this.transfers.cancel(ctx, l.transfer_id);
      } catch (e) {
        this.logger.warn(`could not cancel ${l.name} of a cancelled purchase order: ${(e as Error).message}`);
      }
    }
  }

  // ── Endpoints ──────────────────────────────────────────────────────────────────

  /** An order's receipts and how much of each product arrived. */
  async forOrder(ctx: CatalogContext, orderId: string) {
    const order = await this.orders.get(ctx, orderId) as Row;
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const receipts = await this.links(conn, orderId);
    const lines = await this.goodsLines(conn, orderId);
    return {
      receipts: receipts.map((r) => ({ id: r.transfer_id, name: r.name, state: r.state, transfer_type: r.transfer_type, scheduled_date: r.scheduled_date,
        done_date: r.done_date, is_backorder: r.is_backorder, warehouse_name: r.warehouse_name })),
      lines: lines.map((l) => ({ line_id: l.id, product_id: l.product_id, quantity: l.quantity, qty_received: l.qty_received,
        to_receive: Math.max(0, l.quantity - l.qty_received) })),
      can_create: isConfirmed(order.state) && !receipts.some((r) => isOpen(r.state)) && remainingReceipts(lines).length > 0,
    };
  }

  /** Create the receipt by hand (none was made, or the last one was cancelled). */
  async createForOrder(ctx: CatalogContext, orderId: string, warehouseId?: string) {
    const order = await this.orders.get(ctx, orderId) as Row;
    if (!isConfirmed(order.state)) throw new BadRequestException('Confirm the request first; only purchase orders are received');
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    if ((await this.links(conn, orderId)).some((l) => isOpen(l.state))) {
      throw new BadRequestException('This order already has a receipt on its way; finish or cancel it first');
    }
    const receipt = await this.receive(ctx, conn, order, { warehouseId: warehouseId ?? null });
    if (!receipt) throw new BadRequestException('Everything on this order is received (or it only has services)');
    return this.forOrder(ctx, orderId);
  }
}
