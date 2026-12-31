import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { InventoryBase } from './inventory.base';
import { daysInTransit, isOverdue } from './transit.rules';

type Row = Record<string, unknown>;

export interface TransitQuery {
  warehouse_id?: string;
  search?: string;
}

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * In transit (featureslist §2): what is on the road between warehouses.
 *  - shipments: every Receive from transit step still to do, with where it comes from and goes to,
 *    when it was shipped, how many days it has been on the road (flagged after the company's
 *    alert days), its lines, quantity and value;
 *  - stock: what the Transit locations hold, per product and lot, with how much of it no open
 *    receipt will take in (left over after a short receipt, to receive or scrap).
 * Company/branch scope like every Inventory list (rule 16).
 */
@Injectable()
export class TransitService extends InventoryBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  async list(ctx: CatalogContext, q: TransitQuery) {
    const { conn, scope } = await this.open(ctx);
    const company = this.placement(scope).company_id;
    const settings = await this.settingsFor(conn, company);
    const alertDays = Number(settings.transit_alert_days ?? 7);

    const tp: unknown[] = [q.warehouse_id ?? null, q.search ? `%${q.search}%` : null];
    const tw = [
      `t.step = 'arrival'`, `t.state NOT IN ('done', 'cancelled')`,
      '($1::uuid IS NULL OR t.from_warehouse_id = $1 OR t.to_warehouse_id = $1)',
      '($2::text IS NULL OR t.name ILIKE $2 OR t.origin ILIKE $2)',
    ];
    const tf = this.scopeFilter(scope, 't', tp);
    if (tf) { tp.push(...tf.param); tw.push(tf.sql); }
    const shipments = (await conn.query(
      `SELECT t.id, t.name, t.origin, t.state, t.from_warehouse_id, t.to_warehouse_id, t.previous_transfer_id,
              fw.name AS from_warehouse_name, tw.name AS to_warehouse_name,
              COALESCE(prev.done_date, t.created_at) AS shipped_at,
              count(m.id)::int AS lines, COALESCE(sum(m.quantity), 0) AS quantity,
              COALESCE(sum(m.quantity * COALESCE(NULLIF(q.unit_cost, 0), p.cost_price, 0)), 0) AS stock_value
         FROM inventory_transfers t
         LEFT JOIN inventory_transfers prev ON prev.id = t.previous_transfer_id
         LEFT JOIN inventory_warehouses fw ON fw.id = t.from_warehouse_id
         LEFT JOIN inventory_warehouses tw ON tw.id = t.to_warehouse_id
         LEFT JOIN inventory_moves m ON m.transfer_id = t.id AND m.state <> 'cancelled'
         LEFT JOIN products p ON p.id = m.product_id
         LEFT JOIN LATERAL (
           SELECT unit_cost FROM inventory_quants qq
            WHERE qq.product_id = m.product_id AND qq.location_id = m.from_location_id AND qq.lot_id IS NOT DISTINCT FROM m.lot_id AND qq.owner_id IS NULL
            LIMIT 1
         ) q ON true
        WHERE ${tw.join(' AND ')}
        GROUP BY t.id, fw.name, tw.name, prev.done_date
        ORDER BY shipped_at, t.name`,
      tp,
    )) as Row[];

    const sp: unknown[] = [q.warehouse_id ?? null, q.search ? `%${q.search}%` : null];
    const sw = [
      `loc.usage = 'transit'`, 'q.quantity <> 0',
      '($1::uuid IS NULL OR loc.warehouse_id = $1)',
      '($2::text IS NULL OR p.name ILIKE $2 OR p.sku ILIKE $2 OR l.name ILIKE $2)',
    ];
    const sf = this.scopeFilter(scope, 'q', sp);
    if (sf) { sp.push(...sf.param); sw.push(sf.sql); }
    const stock = (await conn.query(
      `SELECT q.product_id, p.name AS product_name, p.sku, q.lot_id, l.name AS lot_name, q.location_id, loc.code AS location_code,
              loc.warehouse_id, w.name AS warehouse_name, q.quantity,
              COALESCE(NULLIF(q.unit_cost, 0), p.cost_price, 0) AS unit_cost,
              (SELECT COALESCE(sum(m.quantity), 0) FROM inventory_moves m JOIN inventory_transfers t ON t.id = m.transfer_id
                WHERE t.step = 'arrival' AND t.state NOT IN ('done', 'cancelled') AND m.state <> 'cancelled'
                  AND m.from_location_id = q.location_id AND m.product_id = q.product_id
                  AND m.lot_id IS NOT DISTINCT FROM q.lot_id) AS expected
         FROM inventory_quants q
         JOIN inventory_locations loc ON loc.id = q.location_id
         JOIN products p ON p.id = q.product_id
         LEFT JOIN inventory_lots l ON l.id = q.lot_id
         LEFT JOIN inventory_warehouses w ON w.id = loc.warehouse_id
        WHERE ${sw.join(' AND ')}
        ORDER BY w.name, p.name, l.name`,
      sp,
    )) as Row[];

    const now = new Date();
    const data = shipments.map((s) => {
      const days = daysInTransit(s.shipped_at as string | null, now);
      return {
        id: s.id, name: s.name, origin: s.origin ?? null, state: s.state, previous_transfer_id: s.previous_transfer_id ?? null,
        from_warehouse_id: s.from_warehouse_id, from_warehouse_name: s.from_warehouse_name ?? null,
        to_warehouse_id: s.to_warehouse_id, to_warehouse_name: s.to_warehouse_name ?? null,
        shipped_at: s.shipped_at ?? null, days, overdue: isOverdue(days, alertDays),
        lines: Number(s.lines ?? 0), quantity: round4(Number(s.quantity ?? 0)), stock_value: round2(Number(s.stock_value ?? 0)),
      };
    });
    const held = stock.map((r) => {
      const quantity = Number(r.quantity ?? 0);
      const unitCost = Number(r.unit_cost ?? 0);
      return {
        product_id: r.product_id, product_name: r.product_name, sku: r.sku ?? null, lot_id: r.lot_id ?? null, lot_name: r.lot_name ?? null,
        location_id: r.location_id, location_code: r.location_code, warehouse_id: r.warehouse_id ?? null, warehouse_name: r.warehouse_name ?? null,
        quantity: round4(quantity), unit_cost: unitCost, stock_value: round2(quantity * unitCost),
        unclaimed: round4(Math.max(0, quantity - Number(r.expected ?? 0))),
      };
    });
    return {
      alert_days: alertDays,
      data,
      stock: held,
      totals: {
        shipments: data.length,
        overdue: data.filter((d) => d.overdue).length,
        quantity: round4(held.reduce((n, r) => n + r.quantity, 0)),
        unclaimed: round4(held.reduce((n, r) => n + r.unclaimed, 0)),
        value: round2(held.reduce((n, r) => n + r.stock_value, 0)),
      },
    };
  }
}
