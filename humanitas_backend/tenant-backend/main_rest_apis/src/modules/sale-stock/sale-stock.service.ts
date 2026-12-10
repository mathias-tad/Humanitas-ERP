import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { Queryable } from '../../common/records/record-scope';
import type { HookConnection } from '../../common/modules/module-hooks.service';
import { TransfersService } from '../inventory/transfers.service';
import { SalesOrdersService } from '../sales/sales.service';
import { SalesInvoicingService } from '../sales/sales-invoicing.service';
import { allocateDelivered, isOpenTransfer, remainingMoves, type OrderGoodsLine } from './sale-stock.rules';
import { allocateWarehouse } from '../inventory/reservations.rules';

type Row = Record<string, any>;

/**
 * The Sales <-> Inventory bridge (featureslist §28; Odoo's sale_stock). Sales and Inventory never
 * import each other; this module, built on both, answers their hooks:
 *
 *  - `sale.confirmed`: create the delivery from the company's warehouse, for the goods lines
 *    (services do not ship). No warehouse (a tenant without Inventory set up): nothing to do.
 *  - `inventory.transfer.done`: a delivery (or the Ship step of a Pick -> Pack -> Ship chain), or a
 *    customer return, of an order is done: write the delivered quantities back onto the order lines
 *    and, when part was left behind, create a backorder delivery for the rest.
 *  - `sale.cancel` (veto): an order whose goods already left cannot be cancelled.
 *  - `sale.cancelled`: cancel its open deliveries (and their Pick and Pack steps).
 *  - `inventory.transfer.validate` (veto): the goods of an order whose customer has overdue
 *    invoices do not ship when the company blocks it (Sales decides; override_overdue_dispatch).
 *
 * On confirmation the delivery goes out of the warehouse that can send the most from free stock
 * (the order's branch first on a tie) and holds that stock at once (featureslist §4).
 */
@Injectable()
export class SaleStockService {
  private readonly logger = new Logger(SaleStockService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly transfers: TransfersService,
    private readonly orders: SalesOrdersService,
    @Optional() private readonly invoicing?: SalesInvoicingService,
  ) {}

  private note(ctx: CatalogContext, orderId: string, summary: string, payload?: Row) {
    return this.timeline.record(ctx.tenantId, {
      entityType: 'sale_order', entityId: orderId, eventType: 'note', moduleKey: 'sales', summary, payload, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  /** The warehouse an order ships from: the first active one of its company, its own branch first. */
  async warehouseFor(conn: Queryable, companyId: string | null, branchId: string | null): Promise<Row | null> {
    const [wh] = await conn.query(
      `SELECT id, name, code FROM inventory_warehouses
        WHERE COALESCE(is_active, true) AND ($1::uuid IS NULL OR company_id IS NULL OR company_id = $1)
        ORDER BY (branch_id IS NOT DISTINCT FROM $2::uuid) DESC, (company_id IS NULL), created_at, code
        LIMIT 1`,
      [companyId, branchId],
    );
    return wh ?? null;
  }

  private async goodsLines(conn: Queryable, orderId: string): Promise<(OrderGoodsLine & { qty_delivered: number })[]> {
    const rows: Row[] = await conn.query(
      `SELECT l.id, l.product_id, l.quantity, l.qty_delivered, p.product_type
         FROM sales_order_lines l JOIN products p ON p.id = l.product_id
        WHERE l.order_id = $1 AND l.display_type IS NULL AND COALESCE(p.product_type, 'goods') <> 'service'
        ORDER BY l.sequence, l.created_at`,
      [orderId],
    );
    return rows.map((r) => ({ id: r.id, product_id: r.product_id, quantity: Number(r.quantity), qty_delivered: Number(r.qty_delivered), product_type: r.product_type }));
  }

  private async links(conn: Queryable, orderId: string): Promise<Row[]> {
    return conn.query(
      `SELECT d.transfer_id, d.is_backorder, t.name, t.state, t.step, t.transfer_type, t.scheduled_date, t.done_date, t.from_warehouse_id,
              w.name AS warehouse_name
         FROM sale_order_deliveries d
         JOIN inventory_transfers t ON t.id = d.transfer_id
         LEFT JOIN inventory_warehouses w ON w.id = t.from_warehouse_id
        WHERE d.sale_order_id = $1
        ORDER BY d.created_at`,
      [orderId],
    );
  }

  /**
   * The warehouse that can send the most of these goods from free stock (on hand less what other
   * transfers hold), the order's own branch first on a tie, then the usual order. Without any
   * stock anywhere it is the usual warehouse.
   */
  async allocate(conn: Queryable, companyId: string | null, branchId: string | null, needs: { product_id: string; quantity: number }[]): Promise<Row | null> {
    const fallback = await this.warehouseFor(conn, companyId, branchId);
    if (!fallback || !needs.length) return fallback;
    const warehouses: Row[] = await conn.query(
      `SELECT id, name, code, branch_id FROM inventory_warehouses
        WHERE COALESCE(is_active, true) AND ($1::uuid IS NULL OR company_id IS NULL OR company_id = $1)
        ORDER BY (branch_id IS NOT DISTINCT FROM $2::uuid) DESC, (company_id IS NULL), created_at, code`,
      [companyId, branchId],
    );
    if (warehouses.length < 2) return fallback;
    const free: Row[] = await conn.query(
      `SELECT loc.warehouse_id, q.product_id, COALESCE(sum(q.quantity - q.reserved_quantity), 0) AS free
         FROM inventory_quants q JOIN inventory_locations loc ON loc.id = q.location_id
        WHERE loc.usage = 'internal' AND NOT COALESCE(loc.is_staging, false) AND loc.warehouse_id = ANY($1::uuid[]) AND q.product_id = ANY($2::uuid[])
        GROUP BY loc.warehouse_id, q.product_id`,
      [warehouses.map((w) => w.id), [...new Set(needs.map((n) => n.product_id))]],
    );
    const byWarehouse = warehouses.map((w) => ({
      warehouse_id: String(w.id), branch_id: (w.branch_id as string | null) ?? null,
      free: Object.fromEntries(free.filter((f) => String(f.warehouse_id) === String(w.id)).map((f) => [String(f.product_id), Number(f.free)])),
    }));
    const pick = allocateWarehouse(needs, byWarehouse, branchId);
    return warehouses.find((w) => String(w.id) === pick) ?? fallback;
  }

  /** Create a delivery for what is still to go out. Returns null when nothing ships or there is no warehouse. */
  async deliver(ctx: CatalogContext, conn: HookConnection, order: Row, opts: { warehouseId?: string | null; backorder?: boolean } = {}) {
    const moves = remainingMoves(await this.goodsLines(conn, order.id));
    if (!moves.length) return null;
    const wh = opts.warehouseId ? { id: opts.warehouseId } : await this.allocate(conn, order.company_id ?? null, order.branch_id ?? null, moves);
    if (!wh) {
      await this.note(ctx, order.id, `No warehouse to deliver ${order.name} from; add a warehouse in Inventory, then create the delivery`);
      return null;
    }
    const delivery = await this.transfers.create(ctx, {
      transfer_type: 'delivery',
      origin: order.name,
      partner_contact_id: order.customer_id,
      partner_name: order.customer_name,
      from_warehouse_id: wh.id,
      scheduled_date: order.commitment_date ? String(order.commitment_date).slice(0, 10) : undefined,
      company_id: order.company_id ?? undefined,
      branch_id: order.branch_id ?? undefined,
      moves,
    } as never) as Row;
    await conn.query(
      `INSERT INTO sale_order_deliveries (sale_order_id, transfer_id, is_backorder, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [order.id, delivery.id, !!opts.backorder, order.company_id ?? null, order.branch_id ?? null, ctx.user?.sub ?? null],
    );
    // Hold the free stock for this order at once, so nobody else sells it.
    let held = '';
    try {
      const reserved = await this.transfers.reserve(ctx, String(delivery.id)) as Row;
      const a = reserved?.availability as Row | undefined;
      held = a?.status === 'available' ? '; all stock reserved' : a?.status === 'partial' ? `; ${a.reserved} of ${a.quantity} reserved, the rest waits for stock` : '; waiting for stock';
    } catch (e) {
      this.logger.warn(`could not reserve stock for ${delivery.name}: ${(e as Error).message}`);
    }
    await this.note(ctx, order.id, `${opts.backorder ? 'Backorder' : 'Delivery'} ${delivery.name} created for ${moves.length} product${moves.length === 1 ? '' : 's'}${held}`,
      { transfer_id: delivery.id });
    return delivery;
  }

  // ── Hooks ──────────────────────────────────────────────────────────────────────

  async onConfirmed(ctx: CatalogContext, conn: HookConnection, order: Row) {
    if ((await this.links(conn, order.id)).some((l) => isOpenTransfer(l.state))) return;
    await this.deliver(ctx, conn, order);
  }

  /** A delivery or a return of an order is done: delivered quantities, then a backorder for the rest. */
  async onTransferDone(ctx: CatalogContext, conn: HookConnection, transferId: string) {
    const [link] = await conn.query(`SELECT sale_order_id FROM sale_order_deliveries WHERE transfer_id = $1`, [transferId]);
    if (!link) return;
    const orderId = String(link.sale_order_id);
    const delivered: Row[] = await conn.query(
      `SELECT m.product_id, COALESCE(sum(CASE WHEN t.transfer_type = 'return_in' THEN -m.quantity ELSE m.quantity END), 0) AS qty
         FROM sale_order_deliveries d
         JOIN inventory_transfers t ON t.id = d.transfer_id
         JOIN inventory_moves m ON m.transfer_id = t.id AND m.state = 'done'
        WHERE d.sale_order_id = $1
          AND (t.transfer_type = 'return_in' OR (t.transfer_type = 'delivery' AND (t.step IS NULL OR t.step = 'ship')))
        GROUP BY m.product_id`,
      [orderId],
    );
    const lines = await this.goodsLines(conn, orderId);
    const qty = allocateDelivered(lines, Object.fromEntries(delivered.map((r) => [String(r.product_id), Number(r.qty)])));
    await conn.transaction(async (m: Queryable) => {
      for (const l of lines) {
        await m.query(`UPDATE sales_order_lines SET qty_delivered = $1, updated_at = now() WHERE id = $2`, [qty[l.id] ?? 0, l.id]);
      }
    });
    const [order] = await conn.query(`SELECT * FROM sales_orders WHERE id = $1`, [orderId]);
    if (!order) return;
    const [t] = await conn.query(`SELECT name, transfer_type FROM inventory_transfers WHERE id = $1`, [transferId]);
    await this.note(ctx, orderId, `${t?.transfer_type === 'return_in' ? 'Return' : 'Delivery'} ${t?.name ?? ''} done; delivered quantities updated`, { transfer_id: transferId });
    // Part left behind and nothing else on its way: a backorder for the rest (cancel it to close the order short).
    const open = (await this.links(conn, orderId)).some((l) => isOpenTransfer(l.state));
    if (!open && ['sale', 'done'].includes(order.state) && t?.transfer_type === 'delivery') {
      await this.deliver(ctx, conn, order, { backorder: true });
    }
    // Invoice on shipment when Sales Settings ask for it (featureslist §4).
    if (t?.transfer_type === 'delivery' && this.invoicing) {
      const settings = await this.orders.settingsFor(conn, order.company_id ?? null);
      const mode = String(settings.invoice_on_delivery ?? 'off');
      if (mode === 'draft' || mode === 'post') {
        try {
          const invoice = await this.invoicing.invoiceAfterDelivery(ctx, conn, orderId, mode);
          if (invoice) await this.note(ctx, orderId, `Invoice ${invoice.name ?? '(draft)'} made after delivery ${t?.name ?? ''}`, { invoice_id: invoice.id });
        } catch (e) {
          await this.note(ctx, orderId, `No invoice was made after delivery ${t?.name ?? ''}: ${(e as Error).message}`);
        }
      }
    }
  }

  /** Veto: an order's goods do not ship while the customer has overdue invoices (when the company blocks it). */
  async dispatchRefusal(ctx: CatalogContext, conn: HookConnection, transferId: string, transferType: string, step: string | null): Promise<string | null> {
    // The step that sends the goods to the customer: a one-step delivery, or the Ship step.
    if (transferType !== 'delivery' || (step && step !== 'ship')) return null;
    const [link] = await conn.query(`SELECT sale_order_id FROM sale_order_deliveries WHERE transfer_id = $1`, [transferId]);
    if (!link) return null;
    return this.orders.dispatchRefusal(ctx, conn, String(link.sale_order_id));
  }

  /** Veto: goods that left cannot be un-sold by cancelling the order. */
  async cancelRefusal(conn: Queryable, orderId: string): Promise<string | null> {
    const done = (await this.links(conn, orderId)).filter((l) => l.state === 'done' && l.transfer_type === 'delivery');
    if (!done.length) return null;
    return `${done.map((l) => l.name).join(', ')} ${done.length === 1 ? 'is' : 'are'} already delivered; take the goods back with a return before cancelling the order`;
  }

  async onCancelled(ctx: CatalogContext, conn: HookConnection, orderId: string) {
    for (const l of await this.links(conn, orderId)) {
      if (!isOpenTransfer(l.state) || (l.step && l.step !== 'ship')) continue;
      try {
        await this.transfers.cancel(ctx, l.transfer_id);
      } catch (e) {
        this.logger.warn(`could not cancel ${l.name} of a cancelled order: ${(e as Error).message}`);
      }
    }
  }

  // ── Endpoints ──────────────────────────────────────────────────────────────────

  /** An order's deliveries, how much is delivered, and what the warehouse has of each product. */
  async forOrder(ctx: CatalogContext, orderId: string) {
    const order = await this.orders.get(ctx, orderId) as Row;
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const deliveries = await this.links(conn, orderId);
    const lines = await this.goodsLines(conn, orderId);
    const open = deliveries.find((d) => isOpenTransfer(d.state));
    const wh = open?.from_warehouse_id ? { id: open.from_warehouse_id, name: open.warehouse_name } : await this.warehouseFor(conn, order.company_id ?? null, order.branch_id ?? null);
    const productIds = [...new Set(lines.map((l) => l.product_id))];
    const stock: Row[] = wh && productIds.length ? await conn.query(
      `SELECT q.product_id, COALESCE(sum(q.quantity), 0) AS on_hand,
              COALESCE(sum(q.quantity - q.reserved_quantity) FILTER (WHERE NOT COALESCE(loc.is_staging, false)), 0) AS free
         FROM inventory_quants q JOIN inventory_locations loc ON loc.id = q.location_id
        WHERE loc.usage = 'internal' AND loc.warehouse_id = $1 AND q.product_id = ANY($2::uuid[])
        GROUP BY q.product_id`,
      [wh.id, productIds],
    ) : [];
    const onHand = Object.fromEntries(stock.map((s) => [String(s.product_id), Number(s.on_hand)]));
    const freeStock = Object.fromEntries(stock.map((s) => [String(s.product_id), Number(s.free ?? s.on_hand)]));
    // What the open delivery holds of each product (featureslist §4).
    const held: Row[] = open ? await conn.query(
      `SELECT mv.product_id, COALESCE(sum(r.quantity), 0) AS reserved
         FROM inventory_reservations r JOIN inventory_moves mv ON mv.id = r.move_id
        WHERE mv.transfer_id = ANY($1::uuid[]) GROUP BY mv.product_id`,
      [deliveries.filter((d) => isOpenTransfer(d.state)).map((d) => d.transfer_id)],
    ) : [];
    const reservedFor = Object.fromEntries(held.map((h) => [String(h.product_id), Number(h.reserved)]));
    return {
      warehouse: wh ? { id: wh.id, name: wh.name ?? null } : null,
      deliveries: deliveries.map((d) => ({ id: d.transfer_id, name: d.name, state: d.state, step: d.step, transfer_type: d.transfer_type,
        scheduled_date: d.scheduled_date, done_date: d.done_date, is_backorder: d.is_backorder, warehouse_name: d.warehouse_name })),
      lines: lines.map((l) => ({ line_id: l.id, product_id: l.product_id, quantity: Number(l.quantity), qty_delivered: l.qty_delivered,
        to_deliver: Math.max(0, Number(l.quantity) - l.qty_delivered), on_hand: onHand[l.product_id] ?? 0,
        free: freeStock[l.product_id] ?? 0, reserved: reservedFor[l.product_id] ?? 0 })),
      can_create: ['sale', 'done'].includes(order.state) && !open && remainingMoves(lines).length > 0,
    };
  }

  /** Create the delivery by hand (none was made, or the last one was cancelled). */
  async createForOrder(ctx: CatalogContext, orderId: string, warehouseId?: string) {
    const order = await this.orders.get(ctx, orderId) as Row;
    if (!['sale', 'done'].includes(order.state)) throw new BadRequestException('Confirm the quotation first; only sales orders are delivered');
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    if ((await this.links(conn, orderId)).some((l) => isOpenTransfer(l.state))) {
      throw new BadRequestException('This order already has a delivery on its way; finish or cancel it first');
    }
    const delivery = await this.deliver(ctx, conn, order, { warehouseId: warehouseId ?? null });
    if (!delivery) throw new BadRequestException('Everything on this order is delivered (or it only has services)');
    return this.forOrder(ctx, orderId);
  }
}
