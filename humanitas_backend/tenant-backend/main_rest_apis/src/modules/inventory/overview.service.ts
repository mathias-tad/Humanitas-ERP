import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { InventoryBase } from './inventory.base';
import { isoDay } from './lots.rules';
import { dayText } from '../../common/dates/day-text';

type Row = Record<string, unknown>;

/** The operations the overview shows a card for (Odoo's Inventory Overview), in this order. */
export const OVERVIEW_TYPES = ['receipt', 'delivery', 'internal', 'return_in', 'return_out'] as const;

/** Every day of the last `days` days (oldest first), so a chart has no gaps (pure; tested). */
export function dayRange(today: string, days: number): string[] {
  const out: string[] = [];
  const d = new Date(`${today}T00:00:00Z`);
  for (let i = days - 1; i >= 0; i -= 1) {
    const x = new Date(d.getTime() - i * 86_400_000);
    out.push(x.toISOString().slice(0, 10));
  }
  return out;
}

/** Done moves per day and direction, with missing days filled in as zero (pure; tested). */
export function fillActivity(rows: { day: string; direction: string; moves: number | string }[], days: string[]) {
  const by = new Map<string, { day: string; in: number; out: number; internal: number }>();
  for (const d of days) by.set(d, { day: d, in: 0, out: 0, internal: 0 });
  for (const r of rows) {
    const e = by.get(dayText(r.day));
    if (!e) continue;
    const k = r.direction === 'in' ? 'in' : r.direction === 'out' ? 'out' : 'internal';
    e[k] += Number(r.moves);
  }
  return days.map((d) => by.get(d)!);
}

/**
 * The Inventory overview (featureslist §2; Odoo Inventory -> Overview, and more): per operation, what
 * is to process, late and waiting; and the warehouse at a glance — stock value, what needs ordering,
 * expiring, expired and quarantined lots, open stocktakes, scrap of the last 30 days and the moves of
 * the last 14 days. Everything is filtered through the company/branch scope (rule 16).
 */
@Injectable()
export class InventoryOverviewService extends InventoryBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  async get(ctx: CatalogContext, warehouseId?: string) {
    const { conn, scope } = await this.open(ctx);
    if (warehouseId) await this.findVisible(conn, scope, 'inventory_warehouses', warehouseId, 'warehouse');
    const wh = warehouseId ?? null;
    const scoped = (alias: string, params: unknown[]) => {
      const f = this.scopeFilter(scope, alias, params);
      if (!f) return '';
      params.push(...f.param);
      return ` AND ${f.sql}`;
    };

    // Operations: what is to process, late (scheduled before now) and waiting, per type.
    const tp: unknown[] = [wh];
    const ops = (await conn.query(
      `SELECT t.transfer_type,
              count(*) FILTER (WHERE t.state IN ('draft', 'waiting', 'ready', 'in_progress'))::int AS to_process,
              count(*) FILTER (WHERE t.state IN ('draft', 'waiting', 'ready', 'in_progress') AND t.scheduled_date < now())::int AS late,
              count(*) FILTER (WHERE t.state = 'waiting')::int AS waiting,
              count(*) FILTER (WHERE t.state = 'in_progress')::int AS in_progress,
              count(*) FILTER (WHERE t.state = 'done' AND t.done_date >= date_trunc('day', now()))::int AS done_today
         FROM inventory_transfers t
        WHERE ($1::uuid IS NULL OR t.from_warehouse_id = $1 OR t.to_warehouse_id = $1)${scoped('t', tp)}
        GROUP BY t.transfer_type`,
      tp,
    )) as Row[];
    const operations = OVERVIEW_TYPES.map((type) => {
      const r = ops.find((o) => o.transfer_type === type);
      return {
        transfer_type: type, to_process: Number(r?.to_process ?? 0), late: Number(r?.late ?? 0), waiting: Number(r?.waiting ?? 0),
        in_progress: Number(r?.in_progress ?? 0), done_today: Number(r?.done_today ?? 0),
      };
    });

    // Late transfers, oldest first.
    const lp: unknown[] = [wh];
    const late = await conn.query(
      `SELECT t.id, t.name, t.transfer_type, t.state, t.partner_name, t.scheduled_date
         FROM inventory_transfers t
        WHERE t.state IN ('draft', 'waiting', 'ready', 'in_progress') AND t.scheduled_date < now()
          AND ($1::uuid IS NULL OR t.from_warehouse_id = $1 OR t.to_warehouse_id = $1)${scoped('t', lp)}
        ORDER BY t.scheduled_date LIMIT 8`,
      lp,
    );

    // Stock at a glance (storage locations only).
    const sp: unknown[] = [wh];
    const [stock] = await conn.query(
      `SELECT count(DISTINCT s.product_id)::int AS products, COALESCE(sum(s.quantity), 0) AS quantity, COALESCE(sum(s.stock_value), 0) AS value,
              count(DISTINCT s.product_id) FILTER (WHERE s.quantity < 0)::int AS negative
         FROM inventory_stock_on_hand s
        WHERE s.usage = 'internal' AND s.quantity <> 0 AND ($1::uuid IS NULL OR s.warehouse_id = $1)${scoped('s', sp)}`,
      sp,
    );

    // Lots that need attention.
    const lotp: unknown[] = [wh];
    const [lots] = await conn.query(
      `SELECT count(*) FILTER (WHERE l.quality_state = 'available' AND l.expiry_date < CURRENT_DATE)::int AS expired,
              count(*) FILTER (WHERE l.quality_state = 'available' AND l.alert_date <= CURRENT_DATE AND (l.expiry_date IS NULL OR l.expiry_date >= CURRENT_DATE))::int AS expiring,
              count(*) FILTER (WHERE l.quality_state = 'quarantined')::int AS quarantined,
              count(*) FILTER (WHERE l.quality_state = 'recalled')::int AS recalled
         FROM inventory_lots l
        WHERE EXISTS (SELECT 1 FROM inventory_quants q JOIN inventory_locations loc ON loc.id = q.location_id
                       WHERE q.lot_id = l.id AND q.quantity > 0 AND loc.usage = 'internal' AND q.owner_id IS NULL AND ($1::uuid IS NULL OR loc.warehouse_id = $1))${scoped('l', lotp)}`,
      lotp,
    );

    // Reordering rules below their minimum (same test as the Replenishment page, without the demand figures).
    const rp: unknown[] = [wh];
    const [reorder] = await conn.query(
      `SELECT count(*)::int AS below_min FROM inventory_orderpoints op
         LEFT JOIN LATERAL (
           SELECT COALESCE(sum(q.quantity), 0) AS on_hand FROM inventory_quants q JOIN inventory_locations loc ON loc.id = q.location_id
            WHERE q.product_id = op.product_id AND loc.usage = 'internal' AND q.owner_id IS NULL AND loc.warehouse_id = op.warehouse_id
         ) st ON true
         LEFT JOIN LATERAL (
           SELECT COALESCE(sum(m.quantity) FILTER (WHERE t.to_warehouse_id = op.warehouse_id), 0) AS incoming,
                  COALESCE(sum(m.quantity) FILTER (WHERE t.from_warehouse_id = op.warehouse_id AND t.step IS DISTINCT FROM 'arrival'), 0) AS outgoing
             FROM inventory_moves m JOIN inventory_transfers t ON t.id = m.transfer_id
            WHERE m.product_id = op.product_id AND m.state IN ('draft', 'confirmed', 'assigned') AND t.state NOT IN ('done', 'cancelled')
              AND t.from_warehouse_id IS DISTINCT FROM t.to_warehouse_id
         ) fl ON true
        WHERE op.is_active AND (op.snoozed_until IS NULL OR op.snoozed_until <= CURRENT_DATE)
          AND (st.on_hand + fl.incoming - fl.outgoing < op.min_qty OR st.on_hand + fl.incoming - fl.outgoing < 0)
          AND ($1::uuid IS NULL OR op.warehouse_id = $1)${scoped('op', rp)}`,
      rp,
    );

    // Stocktakes being counted or waiting for approval.
    const cp: unknown[] = [wh];
    const [counts] = await conn.query(
      `SELECT count(*) FILTER (WHERE c.state = 'counting')::int AS counting, count(*) FILTER (WHERE c.state = 'review')::int AS review
         FROM inventory_counts c WHERE ($1::uuid IS NULL OR c.warehouse_id = $1)${scoped('c', cp)}`,
      cp,
    );

    // Scrap of the last 30 days (undone scraps left out).
    const scp: unknown[] = [wh];
    const [scrap] = await conn.query(
      `SELECT count(*)::int AS count, COALESCE(sum(m.total_cost), 0) AS value
         FROM inventory_moves m LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
        WHERE m.source = 'scrap' AND m.state = 'done' AND m.done_at >= now() - interval '30 days'
          AND NOT EXISTS (SELECT 1 FROM inventory_moves r WHERE r.reversed_move_id = m.id AND r.state = 'done')
          AND ($1::uuid IS NULL OR fl.warehouse_id = $1)${scoped('m', scp)}`,
      scp,
    );

    // Moves of the last 14 days: in (into storage), out (out of storage), internal (storage to storage).
    const today = isoDay(new Date()) as string;
    const days = dayRange(today, 14);
    const ap: unknown[] = [wh, days[0]];
    const activity = (await conn.query(
      `SELECT to_char(date_trunc('day', m.done_at), 'YYYY-MM-DD') AS day,
              CASE WHEN fl.usage = 'internal' AND tl.usage = 'internal' THEN 'internal'
                   WHEN tl.usage = 'internal' THEN 'in' ELSE 'out' END AS direction,
              count(*)::int AS moves
         FROM inventory_moves m
         LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
         LEFT JOIN inventory_locations tl ON tl.id = m.to_location_id
        WHERE m.state = 'done' AND m.done_at >= $2::date
          AND (fl.usage = 'internal' OR tl.usage = 'internal')
          AND ($1::uuid IS NULL OR fl.warehouse_id = $1 OR tl.warehouse_id = $1)${scoped('m', ap)}
        GROUP BY 1, 2`,
      ap,
    )) as { day: string; direction: string; moves: number }[];

    const settings = await this.settingsFor(conn, this.placement(scope).company_id);
    return {
      warehouse_id: wh,
      operations,
      late,
      stock: { products: Number(stock?.products ?? 0), quantity: Number(stock?.quantity ?? 0), value: Number(stock?.value ?? 0), negative: Number(stock?.negative ?? 0) },
      lots: { expired: Number(lots?.expired ?? 0), expiring: Number(lots?.expiring ?? 0), quarantined: Number(lots?.quarantined ?? 0), recalled: Number(lots?.recalled ?? 0) },
      reorder: { below_min: Number(reorder?.below_min ?? 0) },
      stocktakes: { counting: Number(counts?.counting ?? 0), review: Number(counts?.review ?? 0) },
      scrap: { count: Number(scrap?.count ?? 0), value: Number(scrap?.value ?? 0) },
      activity: fillActivity(activity, days),
      alerts: settings.low_stock_alert !== false,
    };
  }
}
