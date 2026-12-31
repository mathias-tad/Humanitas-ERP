import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import type { Queryable } from '../../common/records/record-scope';
import { InventoryBase, ENTITY, blankToNull, type InventoryScope } from './inventory.base';
import { isoDay } from './lots.rules';
import {
  arrivalDate, dailyUsage, daysOfCover, forecastQty, orderGroup, qtyToOrder, snoozeUntil, suggestMinMax,
} from './replenishment.rules';
import type { CreateReorderRuleDto, OrderReplenishmentDto, SnoozeRuleDto, UpdateReorderRuleDto } from './replenishment.dto';

type Row = Record<string, unknown>;
type Tx = Queryable & { transaction<T>(fn: (m: Queryable) => Promise<T>): Promise<T> };

export interface ListRulesQuery {
  warehouse_id?: string;
  product_id?: string;
  /** to_order (default) | all | snoozed | auto | manual */
  filter?: string;
  search?: string;
  page?: number;
  limit?: number;
}

/** Days of history the demand (daily usage) is measured over. */
export const USAGE_DAYS = 30;

const today = () => isoDay(new Date()) as string;

/**
 * Per rule: stock in the warehouse's own locations, what open transfers bring in and take out, and
 * what went out to customers, scrap or production over the last USAGE_DAYS days. Internal moves
 * inside one warehouse are neither incoming nor outgoing.
 */
const FIGURES = `
  LEFT JOIN LATERAL (
    SELECT COALESCE(sum(q.quantity), 0) AS on_hand
      FROM inventory_quants q JOIN inventory_locations loc ON loc.id = q.location_id
     WHERE q.product_id = op.product_id AND loc.usage = 'internal' AND NOT COALESCE(loc.is_staging, false) AND (op.warehouse_id IS NULL OR loc.warehouse_id = op.warehouse_id) AND q.owner_id IS NULL
  ) st ON true
  LEFT JOIN LATERAL (
    SELECT COALESCE(sum(m.quantity) FILTER (WHERE t.to_warehouse_id = op.warehouse_id), 0) AS incoming,
           -- A receipt from transit left its source warehouse already (featureslist §2, transit): never outgoing there.
           COALESCE(sum(m.quantity) FILTER (WHERE t.from_warehouse_id = op.warehouse_id AND t.step IS DISTINCT FROM 'arrival'), 0) AS outgoing
      FROM inventory_moves m JOIN inventory_transfers t ON t.id = m.transfer_id
     WHERE m.product_id = op.product_id AND m.state IN ('draft', 'confirmed', 'assigned')
       AND t.state NOT IN ('done', 'cancelled')
       AND t.from_warehouse_id IS DISTINCT FROM t.to_warehouse_id
       AND (t.to_warehouse_id = op.warehouse_id OR t.from_warehouse_id = op.warehouse_id)
  ) fl ON true
  LEFT JOIN LATERAL (
    SELECT COALESCE(sum(m.quantity), 0) AS used
      FROM inventory_moves m
      JOIN inventory_locations f ON f.id = m.from_location_id
      LEFT JOIN inventory_locations tl ON tl.id = m.to_location_id
     WHERE m.product_id = op.product_id AND m.state = 'done' AND m.done_at >= now() - interval '${USAGE_DAYS} days'
       AND f.usage = 'internal' AND (op.warehouse_id IS NULL OR f.warehouse_id = op.warehouse_id)
       AND (tl.id IS NULL OR tl.usage IN ('customer', 'scrap', 'production'))
  ) us ON true`;

const FORECAST_SQL = '(st.on_hand + fl.incoming - fl.outgoing)';
const NEEDS_SQL = `(${FORECAST_SQL} < op.min_qty OR ${FORECAST_SQL} < 0)`;
const AWAKE_SQL = '(op.snoozed_until IS NULL OR op.snoozed_until <= CURRENT_DATE)';

const RULE_COLUMNS = ['location_id', 'min_qty', 'max_qty', 'multiple_qty', 'trigger_mode', 'route', 'source_warehouse_id',
  'vendor_contact_id', 'vendor_name', 'lead_days', 'notes', 'is_active'] as const;

/**
 * Replenishment (featureslist §2; Odoo reordering rules and the Replenishment report, and more):
 *  - min/max/multiple rules per product and warehouse, bought from a supplier or resupplied from
 *    another warehouse, with their own lead time;
 *  - the forecast (on hand + incoming − outgoing) and the quantity to order, worked out live;
 *  - demand over the last 30 days, days of cover and a suggested min/max from real usage;
 *  - Order makes one draft receipt or internal transfer per warehouse, route and supplier, which
 *    then counts as incoming so nothing is ordered twice;
 *  - automatic rules order by themselves as soon as stock goes out (a delivery is done);
 *  - products promised beyond their stock without a rule are suggested;
 *  - snoozing, CSV export. Every read and write goes through the company/branch scope (rule 16).
 */
@Injectable()
export class ReplenishmentService extends InventoryBase {
  private readonly logger = new Logger(ReplenishmentService.name);

  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  async list(ctx: CatalogContext, q: ListRulesQuery) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.warehouse_id ?? null, q.product_id ?? null, q.search ? `%${q.search.trim()}%` : null];
    const where = [
      '($1::uuid IS NULL OR op.warehouse_id = $1)',
      '($2::uuid IS NULL OR op.product_id = $2)',
      '($3::text IS NULL OR p.name ILIKE $3 OR p.sku ILIKE $3 OR op.vendor_name ILIKE $3)',
    ];
    const filter = q.filter ?? 'to_order';
    if (filter === 'to_order') where.push('op.is_active', AWAKE_SQL, NEEDS_SQL);
    else if (filter === 'snoozed') where.push('op.snoozed_until > CURRENT_DATE');
    else if (filter === 'auto' || filter === 'manual') where.push(`op.trigger_mode = '${filter}'`);
    const f = this.scopeFilter(scope, 'op', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const limit = Math.min(Math.max(Number.isFinite(q.limit) ? Number(q.limit) : 50, 1), 200);
    const page = Math.max(Number.isFinite(q.page) ? Math.floor(Number(q.page)) : 1, 1);
    const from = `FROM inventory_orderpoints op
      JOIN products p ON p.id = op.product_id
      LEFT JOIN inventory_product_config c ON c.product_id = op.product_id
      LEFT JOIN inventory_warehouses w ON w.id = op.warehouse_id
      LEFT JOIN inventory_warehouses sw ON sw.id = op.source_warehouse_id
      LEFT JOIN inventory_locations lc ON lc.id = op.location_id
      ${FIGURES}
      WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total ${from}`, params);
    const rows = await conn.query(
      `SELECT op.*, p.name AS product_name, p.sku, p.cost_price, w.name AS warehouse_name, w.code AS warehouse_code,
              sw.name AS source_warehouse_name, lc.code AS location_code, COALESCE(op.lead_days, c.lead_days, 0) AS effective_lead_days,
              st.on_hand, fl.incoming, fl.outgoing, us.used
         ${from}
        ORDER BY ${NEEDS_SQL} DESC, p.name
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    // Counters for the tabs, over the whole scope.
    const cp: unknown[] = [];
    const cw = ['true'];
    const cf = this.scopeFilter(scope, 'op', cp);
    if (cf) { cp.push(...cf.param); cw.push(cf.sql); }
    const [counts] = await conn.query(
      `SELECT count(*) FILTER (WHERE op.is_active AND ${AWAKE_SQL} AND ${NEEDS_SQL})::int AS to_order,
              count(*) FILTER (WHERE op.snoozed_until > CURRENT_DATE)::int AS snoozed,
              count(*)::int AS all_rules
         FROM inventory_orderpoints op ${FIGURES} WHERE ${cw.join(' AND ')}`,
      cp,
    );
    const day = today();
    return { data: (rows as Row[]).map((r) => this.decorate(r, day)), meta: { page, limit, total }, counts: counts ?? {} };
  }

  /** One rule with its figures. */
  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    await this.findVisible(conn, scope, 'inventory_orderpoints', id, 'reordering rule');
    return this.one(conn, id);
  }

  /**
   * Products promised beyond their stock (forecast below zero) in a warehouse that has no rule for
   * them: what Odoo adds to its report as manual rules. Shown so a rule can be added in one click.
   */
  async suggestions(ctx: CatalogContext, warehouseId?: string) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [warehouseId ?? null];
    const extra: string[] = [];
    const f = this.scopeFilter(scope, 'w', params);
    if (f) { params.push(...f.param); extra.push(f.sql); }
    const rows = await conn.query(
      `WITH figures AS (
         SELECT q.product_id, loc.warehouse_id, sum(q.quantity) AS on_hand, 0::numeric AS incoming, 0::numeric AS outgoing
           FROM inventory_quants q JOIN inventory_locations loc ON loc.id = q.location_id
          WHERE loc.usage = 'internal' AND NOT COALESCE(loc.is_staging, false) AND loc.warehouse_id IS NOT NULL AND q.owner_id IS NULL GROUP BY q.product_id, loc.warehouse_id
         UNION ALL
         SELECT m.product_id, t.to_warehouse_id, 0, sum(m.quantity), 0
           FROM inventory_moves m JOIN inventory_transfers t ON t.id = m.transfer_id
          WHERE m.state IN ('draft', 'confirmed', 'assigned') AND t.state NOT IN ('done', 'cancelled')
            AND t.to_warehouse_id IS NOT NULL AND t.from_warehouse_id IS DISTINCT FROM t.to_warehouse_id
          GROUP BY m.product_id, t.to_warehouse_id
         UNION ALL
         SELECT m.product_id, t.from_warehouse_id, 0, 0, sum(m.quantity)
           FROM inventory_moves m JOIN inventory_transfers t ON t.id = m.transfer_id
          WHERE m.state IN ('draft', 'confirmed', 'assigned') AND t.state NOT IN ('done', 'cancelled')
            AND t.from_warehouse_id IS NOT NULL AND t.from_warehouse_id IS DISTINCT FROM t.to_warehouse_id
            AND t.step IS DISTINCT FROM 'arrival'
          GROUP BY m.product_id, t.from_warehouse_id
       )
       SELECT fg.product_id, p.name AS product_name, p.sku, fg.warehouse_id, w.name AS warehouse_name,
              sum(fg.on_hand) AS on_hand, sum(fg.incoming) AS incoming, sum(fg.outgoing) AS outgoing,
              sum(fg.on_hand) + sum(fg.incoming) - sum(fg.outgoing) AS forecast
         FROM figures fg
         JOIN products p ON p.id = fg.product_id
         JOIN inventory_warehouses w ON w.id = fg.warehouse_id
        WHERE ($1::uuid IS NULL OR fg.warehouse_id = $1)
          AND NOT EXISTS (SELECT 1 FROM inventory_orderpoints op WHERE op.product_id = fg.product_id AND op.warehouse_id = fg.warehouse_id)
          ${extra.length ? `AND ${extra.join(' AND ')}` : ''}
        GROUP BY fg.product_id, p.name, p.sku, fg.warehouse_id, w.name
       HAVING sum(fg.on_hand) + sum(fg.incoming) - sum(fg.outgoing) < 0
        ORDER BY forecast LIMIT 200`,
      params,
    );
    return {
      data: (rows as Row[]).map((r) => ({
        ...r, on_hand: Number(r.on_hand), incoming: Number(r.incoming), outgoing: Number(r.outgoing), forecast: Number(r.forecast),
        qty_to_order: qtyToOrder({ min_qty: 0, max_qty: 0 }, Number(r.forecast)),
      })),
    };
  }

  async create(ctx: CatalogContext, dto: CreateReorderRuleDto) {
    const { conn, scope } = await this.open(ctx);
    const product = await this.visibleProduct(conn, scope, dto.product_id);
    const wh = await this.findVisible<Row>(conn, scope, 'inventory_warehouses', dto.warehouse_id, 'warehouse');
    await this.checkRule(conn, scope, { ...dto, warehouse_id: dto.warehouse_id });
    const place = this.placement(scope, (wh.company_id as string | null) ?? undefined, (wh.branch_id as string | null) ?? undefined);
    let created: Row;
    try {
      [created] = await conn.query(
        `INSERT INTO inventory_orderpoints
           (product_id, warehouse_id, location_id, min_qty, max_qty, multiple_qty, trigger_mode, route, source_warehouse_id,
            vendor_contact_id, vendor_name, lead_days, notes, is_active, company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $17)
         RETURNING id`,
        [dto.product_id, dto.warehouse_id, dto.location_id ?? null, dto.min_qty, dto.max_qty, dto.multiple_qty ?? 0,
          dto.trigger_mode ?? 'auto', dto.route ?? 'buy', dto.route === 'resupply' ? dto.source_warehouse_id ?? null : null,
          dto.vendor_contact_id ?? null, blankToNull(dto.vendor_name) ?? null, dto.lead_days ?? null, blankToNull(dto.notes) ?? null,
          dto.is_active ?? true, place.company_id, place.branch_id ?? null, ctx.user?.sub ?? null],
      );
    } catch (e) {
      this.rethrow(e);
    }
    await this.record(ctx, ENTITY.orderpoint, created.id as string, 'created',
      `Reordering rule for ${product.name} in ${wh.name}: min ${dto.min_qty}, max ${dto.max_qty}`);
    return this.one(conn, created.id as string);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateReorderRuleDto) {
    const { conn, scope } = await this.open(ctx);
    const before = await this.findVisible<Row>(conn, scope, 'inventory_orderpoints', id, 'reordering rule');
    const merged = { ...before, ...dto } as Row;
    await this.checkRule(conn, scope, merged as never);
    const row: Row = { ...dto };
    if (row.vendor_name !== undefined) row.vendor_name = blankToNull(row.vendor_name);
    if (row.notes !== undefined) row.notes = blankToNull(row.notes);
    if (merged.route !== 'resupply' && before.source_warehouse_id) row.source_warehouse_id = null;
    const cols = RULE_COLUMNS.filter((c) => row[c] !== undefined);
    if (cols.length) {
      await conn.query(
        `UPDATE inventory_orderpoints SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now()
          WHERE id = $${cols.length + 2}`,
        [...cols.map((c) => row[c] ?? null), ctx.user?.sub ?? null, id],
      );
      const after = (await conn.query(`SELECT * FROM inventory_orderpoints WHERE id = $1`, [id]))[0] as Row;
      await this.timeline.recordChanges(ctx.tenantId, {
        entityType: ENTITY.orderpoint, entityId: id, moduleKey: 'inventory', before, after,
        fields: { min_qty: 'Min', max_qty: 'Max', multiple_qty: 'Multiple', trigger_mode: 'Trigger', route: 'Route',
          source_warehouse_id: 'Resupply from', vendor_name: 'Supplier', lead_days: 'Lead time (days)', is_active: 'Active', location_id: 'Location' },
        actorId: ctx.user?.sub, client: ctx.client,
      });
    }
    return this.one(conn, id);
  }

  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const rule = await this.findVisible<Row>(conn, scope, 'inventory_orderpoints', id, 'reordering rule');
    await conn.query(`DELETE FROM inventory_orderpoints WHERE id = $1`, [id]);
    await this.record(ctx, ENTITY.orderpoint, id, 'deleted', `Reordering rule removed`, { product_id: rule.product_id, warehouse_id: rule.warehouse_id });
    return { id, deleted: true };
  }

  async snooze(ctx: CatalogContext, id: string, dto: SnoozeRuleDto) {
    const { conn, scope } = await this.open(ctx);
    await this.findVisible(conn, scope, 'inventory_orderpoints', id, 'reordering rule');
    const day = today();
    let until: string | null;
    if (dto.until) {
      until = isoDay(dto.until);
      if (!until || until <= day) throw new BadRequestException('Snooze until a day after today');
    } else if (!dto.period || dto.period === 'none') until = null;
    else until = snoozeUntil(dto.period, day);
    await conn.query(`UPDATE inventory_orderpoints SET snoozed_until = $1, updated_by = $2, updated_at = now() WHERE id = $3`, [until, ctx.user?.sub ?? null, id]);
    await this.record(ctx, ENTITY.orderpoint, id, 'updated', until ? `Snoozed until ${until}` : 'Snooze ended');
    return this.one(conn, id);
  }

  /** Order the given rules now (their suggested quantity, or the one typed). */
  async order(ctx: CatalogContext, dto: OrderReplenishmentDto) {
    const { conn, scope } = await this.open(ctx);
    const wanted = new Map(dto.lines.map((l) => [l.id, l.quantity]));
    const rules: Row[] = [];
    for (const id of wanted.keys()) {
      await this.findVisible(conn, scope, 'inventory_orderpoints', id, 'reordering rule');
      const r = await this.one(conn, id);
      const qty = wanted.get(id) ?? Number(r.qty_to_order);
      if (qty > 0) rules.push({ ...r, order_qty: qty });
    }
    if (!rules.length) throw new BadRequestException('Nothing to order: every rule is at or above its minimum');
    const transfers = await this.place(ctx, conn, rules);
    return { transfers, lines: rules.length };
  }

  /** Order every active, awake rule in the scope that needs it (the Replenishment report's "Order all"). */
  async run(ctx: CatalogContext, warehouseId?: string) {
    const page = await this.list(ctx, { filter: 'to_order', warehouse_id: warehouseId, limit: 200 });
    const lines = (page.data as Row[]).filter((r) => Number(r.qty_to_order) > 0).map((r) => ({ id: String(r.id) }));
    if (!lines.length) return { transfers: [], lines: 0 };
    return this.order(ctx, { lines });
  }

  /**
   * Automatic rules: called after stock went out (a transfer was done). Orders what the automatic,
   * awake rules of these products need. Its own failure never undoes the stock move; it is logged.
   */
  async afterStockOut(ctx: CatalogContext, productIds: string[]) {
    if (!productIds.length) return { transfers: [] };
    try {
      const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
      const ids = (await conn.query(
        `SELECT op.id FROM inventory_orderpoints op ${FIGURES}
          WHERE op.product_id = ANY($1::uuid[]) AND op.is_active AND op.trigger_mode = 'auto' AND ${AWAKE_SQL} AND ${NEEDS_SQL}`,
        [productIds],
      )) as Row[];
      const rules: Row[] = [];
      for (const { id } of ids) {
        const r = await this.one(conn, String(id));
        if (Number(r.qty_to_order) > 0) rules.push({ ...r, order_qty: Number(r.qty_to_order) });
      }
      if (!rules.length) return { transfers: [] };
      return { transfers: await this.place(ctx, conn, rules, true) };
    } catch (e) {
      this.logger.warn(`Automatic replenishment failed for tenant ${ctx.tenantId}: ${(e as Error).message}`);
      return { transfers: [] };
    }
  }

  /** On hand, incoming, outgoing and forecast of a product in each warehouse, with what is coming and going. */
  async forecast(ctx: CatalogContext, productId: string) {
    const { conn, scope } = await this.open(ctx);
    const product = await this.visibleProduct(conn, scope, productId);
    const params: unknown[] = [productId];
    const where = ['m.product_id = $1'];
    const f = this.scopeFilter(scope, 't', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const open = (await conn.query(
      `SELECT t.id AS transfer_id, t.name, t.transfer_type, t.state, t.step, t.partner_name, t.scheduled_date, t.from_warehouse_id, t.to_warehouse_id,
              sum(m.quantity) AS quantity
         FROM inventory_moves m JOIN inventory_transfers t ON t.id = m.transfer_id
        WHERE ${where.join(' AND ')} AND m.state IN ('draft', 'confirmed', 'assigned') AND t.state NOT IN ('done', 'cancelled')
          AND t.from_warehouse_id IS DISTINCT FROM t.to_warehouse_id
        GROUP BY t.id ORDER BY t.scheduled_date NULLS LAST, t.created_at`,
      params,
    )) as Row[];
    const sp: unknown[] = [productId];
    const sw = ['q.product_id = $1', "loc.usage = 'internal'", 'NOT COALESCE(loc.is_staging, false)', 'loc.warehouse_id IS NOT NULL', 'q.owner_id IS NULL'];
    const sf = this.scopeFilter(scope, 'q', sp);
    if (sf) { sp.push(...sf.param); sw.push(sf.sql); }
    const stock = (await conn.query(
      `SELECT loc.warehouse_id, w.name AS warehouse_name, sum(q.quantity) AS on_hand
         FROM inventory_quants q JOIN inventory_locations loc ON loc.id = q.location_id JOIN inventory_warehouses w ON w.id = loc.warehouse_id
        WHERE ${sw.join(' AND ')} GROUP BY loc.warehouse_id, w.name ORDER BY w.name`,
      sp,
    )) as Row[];
    const byWh = new Map<string, { warehouse_id: string; warehouse_name: string; on_hand: number; incoming: number; outgoing: number; forecast: number }>();
    const entry = (id: string, name?: unknown) => {
      if (!byWh.has(id)) byWh.set(id, { warehouse_id: id, warehouse_name: String(name ?? ''), on_hand: 0, incoming: 0, outgoing: 0, forecast: 0 });
      return byWh.get(id)!;
    };
    for (const s of stock) entry(String(s.warehouse_id), s.warehouse_name).on_hand = Number(s.on_hand);
    for (const t of open) {
      if (t.to_warehouse_id) entry(String(t.to_warehouse_id)).incoming += Number(t.quantity);
      if (t.from_warehouse_id && t.step !== 'arrival') entry(String(t.from_warehouse_id)).outgoing += Number(t.quantity);
    }
    const warehouses = [...byWh.values()].map((w) => ({ ...w, forecast: forecastQty(w.on_hand, w.incoming, w.outgoing) }));
    return { product_id: productId, product_name: product.name, warehouses, open };
  }

  async exportCsv(ctx: CatalogContext, q: ListRulesQuery): Promise<string> {
    const { data } = await this.list(ctx, { ...q, page: 1, limit: 200 });
    const head = ['Product', 'SKU', 'Warehouse', 'Route', 'Supplier / from', 'Trigger', 'Min', 'Max', 'Multiple', 'On hand', 'Incoming', 'Outgoing',
      'Forecast', 'To order', 'Daily use', 'Days of cover', 'Lead days', 'Arrives', 'Snoozed until'];
    const body = (data as Row[]).map((r) => [
      r.product_name, r.sku, r.warehouse_name, r.route, r.route === 'resupply' ? r.source_warehouse_name : r.vendor_name, r.trigger_mode,
      r.min_qty, r.max_qty, r.multiple_qty, r.on_hand, r.incoming, r.outgoing, r.forecast, r.qty_to_order, r.daily_usage,
      r.days_of_cover ?? '', r.effective_lead_days, r.arrival_date, isoDay(r.snoozed_until as string) ?? '',
    ].map(csvCell).join(','));
    return [head.map(csvCell).join(','), ...body].join('\n');
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────────

  private decorate(r: Row, day: string): Row {
    const onHand = Number(r.on_hand ?? 0);
    const incoming = Number(r.incoming ?? 0);
    const outgoing = Number(r.outgoing ?? 0);
    const forecast = forecastQty(onHand, incoming, outgoing);
    const usage = dailyUsage(Number(r.used ?? 0), USAGE_DAYS);
    const lead = Number(r.effective_lead_days ?? 0);
    const snoozed = !!r.snoozed_until && (isoDay(r.snoozed_until as string) as string) > day;
    return {
      ...r,
      min_qty: Number(r.min_qty), max_qty: Number(r.max_qty), multiple_qty: Number(r.multiple_qty ?? 0),
      on_hand: onHand, incoming, outgoing, forecast,
      qty_to_order: qtyToOrder(r as never, forecast),
      daily_usage: usage,
      days_of_cover: daysOfCover(onHand, usage),
      suggested: suggestMinMax(usage, lead),
      effective_lead_days: lead,
      arrival_date: arrivalDate(day, lead),
      is_snoozed: snoozed,
    };
  }

  private async one(conn: Queryable, id: string): Promise<Row> {
    const [r] = await conn.query(
      `SELECT op.*, p.name AS product_name, p.sku, p.cost_price, w.name AS warehouse_name, w.code AS warehouse_code,
              sw.name AS source_warehouse_name, lc.code AS location_code, COALESCE(op.lead_days, c.lead_days, 0) AS effective_lead_days,
              st.on_hand, fl.incoming, fl.outgoing, us.used
         FROM inventory_orderpoints op
         JOIN products p ON p.id = op.product_id
         LEFT JOIN inventory_product_config c ON c.product_id = op.product_id
         LEFT JOIN inventory_warehouses w ON w.id = op.warehouse_id
         LEFT JOIN inventory_warehouses sw ON sw.id = op.source_warehouse_id
         LEFT JOIN inventory_locations lc ON lc.id = op.location_id
         ${FIGURES}
        WHERE op.id = $1`,
      [id],
    );
    if (!r) throw new BadRequestException('That reordering rule no longer exists');
    return this.decorate(r as Row, today());
  }

  private async checkRule(conn: Queryable, scope: InventoryScope, r: Partial<CreateReorderRuleDto> & { warehouse_id?: string | null }) {
    if (Number(r.max_qty ?? 0) < Number(r.min_qty ?? 0)) throw new BadRequestException('The maximum cannot be below the minimum');
    if (r.location_id) {
      const loc = await this.usableLocation(conn, scope, r.location_id);
      if (loc.warehouse_id !== r.warehouse_id) throw new BadRequestException('That location is in another warehouse');
    }
    if (r.route === 'resupply') {
      if (!r.source_warehouse_id) throw new BadRequestException('Choose the warehouse to resupply from');
      if (r.source_warehouse_id === r.warehouse_id) throw new BadRequestException('A warehouse cannot resupply itself');
      await this.findVisible(conn, scope, 'inventory_warehouses', r.source_warehouse_id, 'warehouse');
    }
  }

  /** Exportable reorder list: what to order, formatted for tenants without Purchasing. */
  async reorderListCsv(ctx: CatalogContext, warehouseId?: string): Promise<string> {
    const { data } = await this.list(ctx, { filter: 'to_order', warehouse_id: warehouseId, limit: 200 });
    const head = ['Product', 'SKU', 'Warehouse', 'Route', 'Vendor / Source', 'Qty to order', 'On hand', 'Forecast', 'Arrival date'];
    const body = (data as Row[]).map((r) => [
      r.product_name, r.sku, r.warehouse_name,
      r.route === 'resupply' ? 'Resupply' : r.route === 'make_to_order' ? 'Make to order' : r.route === 'dropship' ? 'Dropship' : 'Buy',
      r.route === 'resupply' ? r.source_warehouse_name : r.vendor_name, r.qty_to_order, r.on_hand, r.forecast, r.arrival_date,
    ].map(csvCell).join(','));
    return [head.map(csvCell).join(','), ...body].join('\n');
  }

  /** One draft transfer per warehouse, route and supplier; the rules remember what they ordered. */
  private async place(ctx: CatalogContext, conn: Queryable, rules: Row[], automatic = false) {
    const groups = new Map<string, Row[]>();
    for (const r of rules) {
      const key = orderGroup(r as never);
      groups.set(key, [...(groups.get(key) ?? []), r]);
    }
    const day = today();
    const created: { id: string; name: string; transfer_type: string; lines: number }[] = [];
    await (conn as Tx).transaction(async (m: Queryable) => {
      for (const group of groups.values()) {
        const first = group[0];
        const resupply = first.route === 'resupply';
        const type = resupply ? 'internal' : 'receipt';
        const route = String(first.route ?? 'buy');
        const origin = automatic
          ? 'Reorder rule (automatic)'
          : route === 'dropship' ? 'Dropship' : route === 'make_to_order' ? 'Make to order' : 'Reorder rule';
        const company = (first.company_id as string | null) ?? null;
        const lead = Math.max(...group.map((r) => Number(r.effective_lead_days ?? 0)));
        const name = await this.nextNumber(m, resupply ? 'internal' : 'receipt', company);
        const [t] = await m.query(
          `INSERT INTO inventory_transfers
             (name, transfer_type, origin, partner_contact_id, partner_name, from_warehouse_id, to_warehouse_id,
              scheduled_date, reason, company_id, branch_id, created_by, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12) RETURNING id`,
          [name, type, origin, resupply ? null : first.vendor_contact_id ?? null,
            resupply ? null : first.vendor_name ?? null, resupply ? first.source_warehouse_id : null, first.warehouse_id,
            arrivalDate(day, lead), 'Replenishment', company, (first.branch_id as string | null) ?? null, ctx.user?.sub ?? null],
        );
        for (const r of group) {
          await m.query(
            `INSERT INTO inventory_moves
               (transfer_id, move_type, product_id, to_location_id, quantity, unit_cost, state, source, source_document_id,
                company_id, branch_id, created_by, updated_by)
             VALUES ($1, $2, $3, $4, $5, 0, 'draft', 'replenishment', $6, $7, $8, $9, $9)`,
            [t.id, type, r.product_id, r.location_id ?? null, r.order_qty, r.id, company, (first.branch_id as string | null) ?? null, ctx.user?.sub ?? null],
          );
          await m.query(
            `UPDATE inventory_orderpoints SET last_ordered_at = now(), last_transfer_id = $1, updated_at = now() WHERE id = $2`,
            [t.id, r.id],
          );
        }
        created.push({ id: t.id as string, name, transfer_type: type, lines: group.length });
      }
    });
    for (const t of created) {
      await this.record(ctx, ENTITY.transfer, t.id, 'created', `Transfer ${t.name} created by ${automatic ? 'automatic ' : ''}replenishment (${t.lines} line${t.lines === 1 ? '' : 's'})`);
    }
    return created;
  }
}
