import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { InventoryBase } from './inventory.base';
import { buildForecastTimeline, forecastQty, freeQty, moveDateIso, type ForecastMoveInput } from './forecast.rules';

type Row = Record<string, unknown>;

export interface ForecastQuery {
  warehouse_id?: string;
  days?: number;
}

/**
 * Product forecast view (featureslist §2; Odoo Inventory -> Product -> Forecasted report):
 * on_hand, reserved (assigned outgoing moves), incoming, outgoing, forecast, min/max reordering
 * rule, running-balance timeline, and runs_out_on date per warehouse or overall.
 */
@Injectable()
export class ForecastService extends InventoryBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  async productForecast(ctx: CatalogContext, productId: string, q: ForecastQuery = {}) {
    const { conn, scope } = await this.open(ctx);
    const product = await this.findVisible<Row>(conn, scope, 'products', productId, 'product');
    if (q.warehouse_id) {
      await this.findVisible(conn, scope, 'inventory_warehouses', q.warehouse_id, 'warehouse');
    }

    const whParams: unknown[] = [q.warehouse_id ?? null];
    const whWhere = ['COALESCE(w.is_active, true)', '($1::uuid IS NULL OR w.id = $1)'];
    const f = this.scopeFilter(scope, 'w', whParams);
    if (f) {
      whParams.push(...f.param);
      whWhere.push(f.sql);
    }
    const warehouses = (await conn.query(
      `SELECT w.id, w.name, w.code FROM inventory_warehouses w WHERE ${whWhere.join(' AND ')} ORDER BY w.name`,
      whParams,
    )) as Row[];

    const whIds = warehouses.map((w) => String(w.id));
    if (!whIds.length) {
      return {
        product: { id: String(product.id), name: String(product.name ?? ''), sku: (product.sku as string | null) ?? null },
        warehouse_id: q.warehouse_id ?? null,
        on_hand: 0,
        reserved: 0,
        staging: 0,
        held: 0,
        free: 0,
        incoming: 0,
        outgoing: 0,
        forecast: 0,
        min_qty: null,
        max_qty: null,
        runs_out_on: null,
        warehouses: [],
        timeline: [],
      };
    }

    const stockRows = (await conn.query(
      `SELECT loc.warehouse_id, COALESCE(sum(q.quantity), 0) AS on_hand,
              COALESCE(sum(q.quantity) FILTER (WHERE loc.is_staging), 0) AS staging,
              COALESCE(sum(q.reserved_quantity) FILTER (WHERE NOT loc.is_staging), 0) AS held
         FROM inventory_quants q
         JOIN inventory_locations loc ON loc.id = q.location_id
        WHERE q.product_id = $1 AND loc.usage = 'internal' AND loc.warehouse_id = ANY($2::uuid[]) AND q.owner_id IS NULL
        GROUP BY loc.warehouse_id`,
      [productId, whIds],
    )) as Row[];

    // Reuse ReplenishmentService's definition of open incoming/outgoing moves; reserved = assigned outgoing moves.
    const moveRows = (await conn.query(
      `SELECT m.id, m.transfer_id, m.quantity, m.state AS move_state, m.created_at,
              t.name AS document_name, t.transfer_type, t.state AS transfer_state, t.scheduled_date,
              t.partner_name, t.from_warehouse_id, t.to_warehouse_id, t.step
         FROM inventory_moves m
         JOIN inventory_transfers t ON t.id = m.transfer_id
        WHERE m.product_id = $1
          AND m.state IN ('draft', 'confirmed', 'assigned')
          AND t.state NOT IN ('done', 'cancelled')
          AND t.from_warehouse_id IS DISTINCT FROM t.to_warehouse_id
          AND (t.to_warehouse_id = ANY($2::uuid[]) OR t.from_warehouse_id = ANY($2::uuid[]))
        ORDER BY COALESCE(t.scheduled_date, m.created_at), t.name, m.id`,
      [productId, whIds],
    )) as Row[];

    // The reordering rules (Replenishment) of this product in these warehouses.
    const ruleRows = (await conn.query(
      `SELECT warehouse_id, min_qty, max_qty
         FROM inventory_orderpoints
        WHERE product_id = $1 AND warehouse_id = ANY($2::uuid[]) AND is_active`,
      [productId, whIds],
    )) as Row[];

    const onHandByWh = new Map<string, number>();
    // Damaged / quarantine (staging) stock cannot go to customers, and held stock is promised to deliveries.
    const stagingByWh = new Map<string, number>();
    const heldByWh = new Map<string, number>();
    for (const r of stockRows) {
      onHandByWh.set(String(r.warehouse_id), Number(r.on_hand ?? 0));
      stagingByWh.set(String(r.warehouse_id), Number(r.staging ?? 0));
      heldByWh.set(String(r.warehouse_id), Number(r.held ?? 0));
    }
    const ruleByWh = new Map<string, { min_qty: number; max_qty: number }>();
    for (const r of ruleRows) {
      ruleByWh.set(String(r.warehouse_id), { min_qty: Number(r.min_qty ?? 0), max_qty: Number(r.max_qty ?? 0) });
    }
    const whNameById = new Map<string, string>(warehouses.map((w) => [String(w.id), String(w.name ?? '')]));

    const cutoffIso =
      q.days && Number(q.days) > 0
        ? new Date(Date.now() + Number(q.days) * 86_400_000).toISOString().slice(0, 10)
        : null;

    const perWh = warehouses.map((w) => {
      const id = String(w.id);
      const onHand = onHandByWh.get(id) ?? 0;
      const staging = stagingByWh.get(id) ?? 0;
      const held = heldByWh.get(id) ?? 0;
      let reserved = 0;
      let incoming = 0;
      let outgoing = 0;
      for (const m of moveRows) {
        const qty = Number(m.quantity ?? 0);
        if (String(m.to_warehouse_id ?? '') === id) incoming += qty;
        // A receipt from transit left its source warehouse already (transit.rules.ts): incoming only.
        if (String(m.from_warehouse_id ?? '') === id && m.step !== 'arrival') {
          outgoing += qty;
          if (m.move_state === 'assigned') reserved += qty;
        }
      }
      const rule = ruleByWh.get(id) ?? null;
      return {
        warehouse_id: id,
        warehouse_name: String(w.name ?? ''),
        warehouse_code: (w.code as string | null) ?? null,
        on_hand: onHand,
        reserved,
        staging,
        held,
        free: freeQty(onHand, staging, held),
        incoming,
        outgoing,
        forecast: forecastQty(onHand - staging, incoming, outgoing),
        min_qty: rule?.min_qty ?? null,
        max_qty: rule?.max_qty ?? null,
      };
    });

    const timelineInputs: ForecastMoveInput[] = [];
    for (const m of moveRows) {
      const dIso = moveDateIso(m.scheduled_date as string | Date | null, m.created_at as string | Date | null);
      if (cutoffIso && dIso && dIso > cutoffIso) continue;
      const toWh = m.to_warehouse_id ? String(m.to_warehouse_id) : null;
      const fromWh = m.from_warehouse_id ? String(m.from_warehouse_id) : null;
      if (toWh && whNameById.has(toWh)) {
        timelineInputs.push({
          id: String(m.id),
          transfer_id: String(m.transfer_id),
          document_name: String(m.document_name ?? ''),
          transfer_type: String(m.transfer_type ?? ''),
          state: String(m.transfer_state ?? ''),
          scheduled_date: m.scheduled_date as string | Date | null,
          created_at: m.created_at as string | Date | null,
          partner_name: (m.partner_name as string | null) ?? null,
          quantity: m.quantity as number | string,
          direction: 'in',
          warehouse_id: toWh,
          warehouse_name: whNameById.get(toWh) ?? null,
        });
      }
      if (fromWh && whNameById.has(fromWh) && m.step !== 'arrival') {
        timelineInputs.push({
          id: String(m.id),
          transfer_id: String(m.transfer_id),
          document_name: String(m.document_name ?? ''),
          transfer_type: String(m.transfer_type ?? ''),
          state: String(m.transfer_state ?? ''),
          scheduled_date: m.scheduled_date as string | Date | null,
          created_at: m.created_at as string | Date | null,
          partner_name: (m.partner_name as string | null) ?? null,
          quantity: m.quantity as number | string,
          direction: 'out',
          warehouse_id: fromWh,
          warehouse_name: whNameById.get(fromWh) ?? null,
        });
      }
    }

    const totalOnHand = perWh.reduce((s, w) => s + w.on_hand, 0);
    const totalStaging = perWh.reduce((s, w) => s + w.staging, 0);
    const totalHeld = perWh.reduce((s, w) => s + w.held, 0);
    const totalReserved = perWh.reduce((s, w) => s + w.reserved, 0);
    const totalIncoming = perWh.reduce((s, w) => s + w.incoming, 0);
    const totalOutgoing = perWh.reduce((s, w) => s + w.outgoing, 0);
    const { timeline, runs_out_on } = buildForecastTimeline(totalOnHand - totalStaging, timelineInputs);
    const singleRule = q.warehouse_id ? ruleByWh.get(q.warehouse_id) : perWh.length === 1 ? ruleByWh.get(perWh[0].warehouse_id) : null;

    return {
      product: { id: String(product.id), name: String(product.name ?? ''), sku: (product.sku as string | null) ?? null },
      warehouse_id: q.warehouse_id ?? null,
      on_hand: totalOnHand,
      reserved: totalReserved,
      staging: totalStaging,
      held: totalHeld,
      free: freeQty(totalOnHand, totalStaging, totalHeld),
      incoming: totalIncoming,
      outgoing: totalOutgoing,
      forecast: forecastQty(totalOnHand - totalStaging, totalIncoming, totalOutgoing),
      min_qty: singleRule?.min_qty ?? null,
      max_qty: singleRule?.max_qty ?? null,
      runs_out_on,
      warehouses: perWh,
      timeline,
    };
  }
}
