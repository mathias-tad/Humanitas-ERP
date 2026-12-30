import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
  type CompanyScope,
  type Queryable,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';
import type {
  ComputeMpsDto,
  CreateDemandForecastDto,
  DemandForecastQueryDto,
  FirmPlannedOrderDto,
  MpsQueryDto,
  PlannedOrderQueryDto,
  RunMrpDto,
  UpdateDemandForecastDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

const roundQty = (v: number, decimals = 4) => {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
};

@Injectable()
export class PlanningService {
  private readonly logger = new Logger(PlanningService.name);

  constructor(private readonly db: DatabaseService) {}

  // ── Demand Forecasts ──────────────────────────────────────────────────

  async listForecasts(ctx: CatalogContext, query: DemandForecastQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'f', params.length + 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (query.product_id) { params.push(query.product_id); where.push(`f.product_id = $${params.length}`); }
    if (query.from) { params.push(query.from); where.push(`f.period_end >= $${params.length}`); }
    if (query.to) { params.push(query.to); where.push(`f.period_start <= $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT f.*, p.name AS product_name, p.sku AS product_sku
           FROM mrp_demand_forecasts f
           JOIN products p ON p.id = f.product_id
         ${w}
         ORDER BY f.period_start, p.name
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(
        `SELECT count(*)::int AS total FROM mrp_demand_forecasts f ${w}`,
        params.slice(0, -2),
      ),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async createForecast(ctx: CatalogContext, dto: CreateDemandForecastDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_demand_forecasts
         (product_id, period_start, period_end, forecast_qty, source, notes,
          company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        dto.product_id, dto.period_start, dto.period_end,
        dto.forecast_qty, dto.source ?? 'manual', dto.notes ?? null,
        companyId, branchId, ctx.user?.sub ?? null,
      ],
    );
    return row;
  }

  async updateForecast(ctx: CatalogContext, id: string, dto: UpdateDemandForecastDto) {
    const { conn } = await this.open(ctx);
    const sets: string[] = [];
    const params: unknown[] = [id];
    if (dto.forecast_qty != null) { params.push(dto.forecast_qty); sets.push(`forecast_qty = $${params.length}`); }
    if (dto.period_start) { params.push(dto.period_start); sets.push(`period_start = $${params.length}`); }
    if (dto.period_end) { params.push(dto.period_end); sets.push(`period_end = $${params.length}`); }
    if (dto.notes !== undefined) { params.push(dto.notes ?? null); sets.push(`notes = $${params.length}`); }
    if (!sets.length) return this.getForecast(ctx, id);
    sets.push(`updated_at = now()`);
    const [row] = await conn.query(
      `UPDATE mrp_demand_forecasts SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('Forecast not found');
    return row;
  }

  async deleteForecast(ctx: CatalogContext, id: string) {
    const { conn } = await this.open(ctx);
    await conn.query(`DELETE FROM mrp_demand_forecasts WHERE id = $1`, [id]);
  }

  async getForecast(ctx: CatalogContext, id: string) {
    const { conn } = await this.open(ctx);
    const [row] = await conn.query(
      `SELECT f.*, p.name AS product_name, p.sku AS product_sku
         FROM mrp_demand_forecasts f JOIN products p ON p.id = f.product_id
        WHERE f.id = $1`,
      [id],
    );
    if (!row) throw new BadRequestException('Forecast not found');
    return row;
  }

  // ── MPS ───────────────────────────────────────────────────────────────

  async listMps(ctx: CatalogContext, query: MpsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'm', params.length + 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (query.product_id) { params.push(query.product_id); where.push(`m.product_id = $${params.length}`); }
    if (query.from) { params.push(query.from); where.push(`m.period_end >= $${params.length}`); }
    if (query.to) { params.push(query.to); where.push(`m.period_start <= $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT m.*, p.name AS product_name, p.sku AS product_sku
           FROM mrp_mps_lines m
           JOIN products p ON p.id = m.product_id
         ${w}
         ORDER BY m.period_start, p.name
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(
        `SELECT count(*)::int AS total FROM mrp_mps_lines m ${w}`,
        params.slice(0, -2),
      ),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async computeMps(ctx: CatalogContext, dto: ComputeMpsDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const bucket = dto.bucket_size ?? 'weekly';
    const horizonStart = dto.horizon_start ?? new Date().toISOString().slice(0, 10);
    const horizonEnd = dto.horizon_end ?? addDays(horizonStart, bucket === 'weekly' ? 56 : 90);

    const productFilter = dto.product_ids?.length
      ? `AND p.id = ANY($3::uuid[])`
      : '';
    const params: unknown[] = [horizonStart, horizonEnd];
    if (dto.product_ids?.length) params.push(dto.product_ids);

    const products: Row[] = await conn.query(
      `SELECT p.id, p.name, p.sku, p.can_be_manufactured
         FROM products p
        WHERE p.can_be_manufactured = true ${productFilter}
        ORDER BY p.name`,
      params,
    );

    const periods = generatePeriods(horizonStart, horizonEnd, bucket);
    let totalLines = 0;

    await conn.query(`DELETE FROM mrp_mps_lines WHERE period_start >= $1 AND period_end <= $2
      ${companyId ? `AND company_id = $3` : `AND company_id IS NULL`}`,
      companyId ? [horizonStart, horizonEnd, companyId] : [horizonStart, horizonEnd]);

    for (const product of products) {
      const productId = product.id as string;

      for (const period of periods) {
        const forecastQty = await this.getForecastQty(conn, productId, period.start, period.end, companyId);
        const confirmedDemand = await this.getConfirmedDemand(conn, productId, period.start, period.end, companyId);
        const safetyStock = await this.getSafetyStock(conn, productId, companyId);
        const onHand = period === periods[0]
          ? await this.getOnHand(conn, productId, companyId)
          : 0;
        const scheduledReceipts = await this.getScheduledReceipts(conn, productId, period.start, period.end, companyId);

        const grossRequirement = Math.max(forecastQty, confirmedDemand);
        const netRequirement = roundQty(grossRequirement + safetyStock - onHand - scheduledReceipts);
        const plannedProduction = Math.max(0, netRequirement);

        await conn.query(
          `INSERT INTO mrp_mps_lines
             (product_id, period_start, period_end, forecast_qty, confirmed_demand,
              safety_stock, on_hand, scheduled_receipts, planned_production,
              company_id, branch_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (product_id, period_start, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
           DO UPDATE SET forecast_qty = $4, confirmed_demand = $5, safety_stock = $6,
              on_hand = $7, scheduled_receipts = $8, planned_production = $9, updated_at = now()`,
          [
            productId, period.start, period.end,
            forecastQty, confirmedDemand, safetyStock,
            onHand, scheduledReceipts, plannedProduction,
            companyId, branchId,
          ],
        );
        totalLines++;
      }
    }

    this.logger.log(`MPS computed: ${products.length} products × ${periods.length} periods = ${totalLines} lines`);
    return { products: products.length, periods: periods.length, lines: totalLines };
  }

  // ── MRP Run ───────────────────────────────────────────────────────────

  async runMrp(ctx: CatalogContext, dto: RunMrpDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const horizonEnd = dto.horizon_end ?? addDays(new Date().toISOString().slice(0, 10), 90);

    const [runLog] = await conn.query(
      `INSERT INTO mrp_run_log (run_type, status, parameters, triggered_by, company_id, branch_id)
       VALUES ($1, 'running', $2, $3, $4, $5) RETURNING id`,
      [
        dto.product_ids?.length ? 'product' : 'full',
        JSON.stringify({ product_ids: dto.product_ids ?? null, horizon_end: horizonEnd }),
        ctx.user?.sub ?? null, companyId, branchId,
      ],
    );
    const runId = runLog.id as string;

    try {
      const result = await this.executeMrpRun(conn, runId, companyId, branchId, horizonEnd, dto.product_ids);

      await conn.query(
        `UPDATE mrp_run_log SET status = 'completed', result_summary = $2, finished_at = now() WHERE id = $1`,
        [runId, JSON.stringify(result)],
      );

      this.logger.log(`MRP run ${runId} completed: ${result.planned_manufacture} MOs, ${result.planned_purchase} POs`);
      return { run_id: runId, ...result };
    } catch (e) {
      await conn.query(
        `UPDATE mrp_run_log SET status = 'failed', result_summary = $2, finished_at = now() WHERE id = $1`,
        [runId, JSON.stringify({ error: (e as Error).message })],
      );
      throw e;
    }
  }

  private async executeMrpRun(
    conn: Queryable, runId: string, companyId: string | null, branchId: string | null,
    horizonEnd: string, productIds?: string[],
  ) {
    const today = new Date().toISOString().slice(0, 10);

    const productFilter = productIds?.length
      ? `AND mps.product_id = ANY($2::uuid[])`
      : '';
    const mpsParams: unknown[] = [today];
    if (productIds?.length) mpsParams.push(productIds);

    const mpsLines: Row[] = await conn.query(
      `SELECT mps.product_id, mps.period_start, mps.period_end, mps.planned_production,
              p.name AS product_name, p.can_be_manufactured
         FROM mrp_mps_lines mps
         JOIN products p ON p.id = mps.product_id
        WHERE mps.planned_production > 0 AND mps.period_start >= $1
              ${companyId ? `AND mps.company_id = $${mpsParams.length + 1}` : ''}
              ${productFilter}
        ORDER BY mps.period_start`,
      companyId ? [...mpsParams, companyId] : mpsParams,
    );

    let plannedManufacture = 0;
    let plannedPurchase = 0;

    for (const line of mpsLines) {
      const productId = line.product_id as string;
      const qty = Number(line.planned_production);
      if (qty <= 0) continue;

      const dueDate = (line.period_end as string).slice(0, 10);

      const [bom] = await conn.query(
        `SELECT b.id, b.quantity FROM mrp_boms b
          WHERE b.product_id = $1 AND b.active = true AND b.is_current = true
                AND b.bom_type IN ('normal', 'subcontracting')
          ORDER BY b.is_current DESC, b.version DESC LIMIT 1`,
        [productId],
      );

      if (bom && line.can_be_manufactured) {
        const leadDays = await this.getManufacturingLeadDays(conn, bom.id as string);
        const startDate = addDays(dueDate, -leadDays);

        await conn.query(
          `INSERT INTO mrp_planned_orders
             (run_id, order_type, product_id, product_name, quantity, start_date, due_date,
              lead_days, bom_id, source_demand, company_id, branch_id)
           VALUES ($1, 'manufacture', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            runId, productId, line.product_name, roundQty(qty),
            startDate, dueDate, leadDays, bom.id,
            `MPS ${(line.period_start as string).slice(0, 10)}`,
            companyId, branchId,
          ],
        );
        plannedManufacture++;

        await this.explodeBom(conn, runId, bom.id as string, qty, Number(bom.quantity),
          dueDate, companyId, branchId);
      }
    }

    plannedPurchase = await this.countPlannedPurchases(conn, runId);

    return { planned_manufacture: plannedManufacture, planned_purchase: plannedPurchase };
  }

  private async explodeBom(
    conn: Queryable, runId: string, bomId: string, moQty: number, bomQty: number,
    dueDate: string, companyId: string | null, branchId: string | null,
  ) {
    const lines: Row[] = await conn.query(
      `SELECT bl.product_id, p.name AS product_name, bl.quantity, p.can_be_manufactured
         FROM mrp_bom_lines bl
         JOIN products p ON p.id = bl.product_id
        WHERE bl.bom_id = $1 AND bl.line_type = 'component'`,
      [bomId],
    );

    const ratio = moQty / (bomQty || 1);

    for (const line of lines) {
      const neededQty = roundQty(Number(line.quantity) * ratio);
      const onHand = await this.getOnHand(conn, line.product_id as string, companyId);
      const scheduledIn = await this.getScheduledReceipts(conn, line.product_id as string,
        new Date().toISOString().slice(0, 10), dueDate, companyId);
      const shortfall = roundQty(neededQty - onHand - scheduledIn);

      if (shortfall <= 0) continue;

      if (line.can_be_manufactured) {
        const [childBom] = await conn.query(
          `SELECT id, quantity FROM mrp_boms
            WHERE product_id = $1 AND active = true AND is_current = true
                  AND bom_type IN ('normal', 'subcontracting')
            ORDER BY is_current DESC, version DESC LIMIT 1`,
          [line.product_id],
        );

        if (childBom) {
          const leadDays = await this.getManufacturingLeadDays(conn, childBom.id as string);
          const startDate = addDays(dueDate, -leadDays);

          await conn.query(
            `INSERT INTO mrp_planned_orders
               (run_id, order_type, product_id, product_name, quantity, start_date, due_date,
                lead_days, bom_id, source_demand, company_id, branch_id)
             VALUES ($1, 'manufacture', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              runId, line.product_id, line.product_name, shortfall,
              startDate, dueDate, leadDays, childBom.id,
              `Component for BoM ${bomId}`,
              companyId, branchId,
            ],
          );

          await this.explodeBom(conn, runId, childBom.id as string, shortfall,
            Number(childBom.quantity), dueDate, companyId, branchId);
          continue;
        }
      }

      const leadDays = await this.getPurchaseLeadDays(conn, line.product_id as string);
      const startDate = addDays(dueDate, -leadDays);
      const [vendor] = await conn.query(
        `SELECT vendor_id FROM vendor_price_list_items WHERE product_id = $1 LIMIT 1`,
        [line.product_id],
      ).catch(() => [null]);

      await conn.query(
        `INSERT INTO mrp_planned_orders
           (run_id, order_type, product_id, product_name, quantity, start_date, due_date,
            lead_days, vendor_id, source_demand, company_id, branch_id)
         VALUES ($1, 'purchase', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          runId, line.product_id, line.product_name, shortfall,
          startDate, dueDate, leadDays, vendor?.vendor_id ?? null,
          `Component for BoM ${bomId}`,
          companyId, branchId,
        ],
      );
    }
  }

  private async countPlannedPurchases(conn: Queryable, runId: string): Promise<number> {
    const [{ n }] = await conn.query(
      `SELECT count(*)::int AS n FROM mrp_planned_orders WHERE run_id = $1 AND order_type = 'purchase'`,
      [runId],
    );
    return Number(n);
  }

  // ── Planned Orders ────────────────────────────────────────────────────

  async listPlannedOrders(ctx: CatalogContext, query: PlannedOrderQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'po', params.length + 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (query.run_id) { params.push(query.run_id); where.push(`po.run_id = $${params.length}`); }
    if (query.order_type) { params.push(query.order_type); where.push(`po.order_type = $${params.length}`); }
    if (query.product_id) { params.push(query.product_id); where.push(`po.product_id = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`po.status = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT po.*, rl.started_at AS run_date
           FROM mrp_planned_orders po
           LEFT JOIN mrp_run_log rl ON rl.id = po.run_id
         ${w}
         ORDER BY po.due_date, po.product_name
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(
        `SELECT count(*)::int AS total FROM mrp_planned_orders po ${w}`,
        params.slice(0, -2),
      ),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async firmPlannedOrder(ctx: CatalogContext, id: string, dto: FirmPlannedOrderDto) {
    const { conn } = await this.open(ctx);
    const sets = ['status = \'firmed\'', 'updated_at = now()'];
    const params: unknown[] = [id];
    if (dto.quantity != null) { params.push(dto.quantity); sets.push(`quantity = $${params.length}`); }
    if (dto.due_date) { params.push(dto.due_date); sets.push(`due_date = $${params.length}`); }

    const [row] = await conn.query(
      `UPDATE mrp_planned_orders SET ${sets.join(', ')}
        WHERE id = $1 AND status = 'planned' RETURNING *`,
      params,
    );
    if (!row) throw new BadRequestException('Planned order not found or not in planned status');
    return row;
  }

  async releasePlannedOrder(ctx: CatalogContext, id: string) {
    const { conn } = await this.open(ctx);
    const [po] = await conn.query(`SELECT * FROM mrp_planned_orders WHERE id = $1`, [id]);
    if (!po) throw new BadRequestException('Planned order not found');
    if (po.status !== 'planned' && po.status !== 'firmed') {
      throw new BadRequestException('Only planned or firmed orders can be released');
    }

    if (po.order_type === 'manufacture') {
      const name = await this.nextMoNumber(conn, po.company_id as string | null);
      const [mo] = await conn.query(
        `INSERT INTO mrp_manufacturing_orders
           (name, state, product_id, bom_id, quantity, date_planned, priority, origin,
            company_id, branch_id, created_by, updated_by)
         VALUES ($1, 'confirmed', $2, $3, $4, $5, 'normal', $6, $7, $8, $9, $9)
         RETURNING id`,
        [
          name, po.product_id, po.bom_id, po.quantity,
          po.due_date, `MRP planned order ${id}`,
          po.company_id, po.branch_id, ctx.user?.sub ?? null,
        ],
      );

      await conn.query(
        `UPDATE mrp_planned_orders SET status = 'released', released_mo_id = $2, updated_at = now()
          WHERE id = $1`, [id, mo.id],
      );

      return { ...po, status: 'released', released_mo_id: mo.id };
    }

    await conn.query(
      `UPDATE mrp_planned_orders SET status = 'released', updated_at = now() WHERE id = $1`, [id],
    );
    return { ...po, status: 'released' };
  }

  async listRunLog(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const f = companyFilter(scope, 'rl', params.length + 1);
    const where = f ? `WHERE ${f.sql}` : '';
    if (f) params.push(f.param);

    const rows = await conn.query(
      `SELECT rl.*, u.first_name || ' ' || u.last_name AS triggered_by_name
         FROM mrp_run_log rl
         LEFT JOIN users u ON u.id = rl.triggered_by
       ${where}
       ORDER BY rl.started_at DESC LIMIT 50`,
      params,
    );
    return rows;
  }

  // ── Helpers ───────────────────────────────────────────────────────────

  private async getForecastQty(
    conn: Queryable, productId: string, start: string, end: string, companyId: string | null,
  ): Promise<number> {
    const companyWhere = companyId ? `AND company_id = $4` : `AND company_id IS NULL`;
    const params = companyId ? [productId, start, end, companyId] : [productId, start, end];
    const [row] = await conn.query(
      `SELECT COALESCE(SUM(forecast_qty), 0)::numeric AS qty
         FROM mrp_demand_forecasts
        WHERE product_id = $1 AND period_start >= $2 AND period_end <= $3 ${companyWhere}`,
      params,
    );
    return Number(row?.qty ?? 0);
  }

  private async getConfirmedDemand(
    conn: Queryable, productId: string, start: string, end: string, companyId: string | null,
  ): Promise<number> {
    const companyWhere = companyId ? `AND sol.company_id = $4` : '';
    const params = companyId ? [productId, start, end, companyId] : [productId, start, end];
    const [row] = await conn.query(
      `SELECT COALESCE(SUM(sol.quantity - COALESCE(sol.quantity_delivered, 0)), 0)::numeric AS qty
         FROM sale_order_lines sol
         JOIN sale_orders so ON so.id = sol.order_id
        WHERE sol.product_id = $1 AND so.state IN ('confirmed', 'processing')
              AND so.date_order >= $2 AND so.date_order <= $3 ${companyWhere}`,
      params,
    ).catch(() => [{ qty: 0 }]);
    return Number(row?.qty ?? 0);
  }

  private async getSafetyStock(
    conn: Queryable, productId: string, companyId: string | null,
  ): Promise<number> {
    const companyWhere = companyId ? `AND company_id = $2` : '';
    const params = companyId ? [productId, companyId] : [productId];
    const [row] = await conn.query(
      `SELECT COALESCE(min_qty, 0)::numeric AS safety
         FROM inventory_orderpoints
        WHERE product_id = $1 AND is_active = true ${companyWhere}
        ORDER BY min_qty DESC LIMIT 1`,
      params,
    );
    return Number(row?.safety ?? 0);
  }

  private async getOnHand(
    conn: Queryable, productId: string, companyId: string | null,
  ): Promise<number> {
    const companyWhere = companyId ? `AND il.company_id = $2` : '';
    const params = companyId ? [productId, companyId] : [productId];
    const [row] = await conn.query(
      `SELECT COALESCE(SUM(il.on_hand), 0)::numeric AS qty
         FROM inventory_levels il
         JOIN inventory_locations loc ON loc.id = il.location_id AND loc.usage = 'internal'
        WHERE il.product_id = $1 ${companyWhere}`,
      params,
    );
    return Number(row?.qty ?? 0);
  }

  private async getScheduledReceipts(
    conn: Queryable, productId: string, start: string, end: string, companyId: string | null,
  ): Promise<number> {
    const companyWhere = companyId ? `AND mo.company_id = $4` : '';
    const params = companyId ? [productId, start, end, companyId] : [productId, start, end];
    const [row] = await conn.query(
      `SELECT COALESCE(SUM(mo.quantity - mo.quantity_produced), 0)::numeric AS qty
         FROM mrp_manufacturing_orders mo
        WHERE mo.product_id = $1 AND mo.state IN ('confirmed', 'progress')
              AND mo.date_planned >= $2 AND mo.date_planned <= $3 ${companyWhere}`,
      params,
    );
    return Number(row?.qty ?? 0);
  }

  private async getManufacturingLeadDays(conn: Queryable, bomId: string): Promise<number> {
    const [row] = await conn.query(
      `SELECT COALESCE(SUM(op.duration + op.duration_per_unit), 0)::numeric AS total_min
         FROM mrp_bom_operations op WHERE op.bom_id = $1`,
      [bomId],
    );
    const totalMinutes = Number(row?.total_min ?? 0);
    return Math.max(1, Math.ceil(totalMinutes / 480));
  }

  private async getPurchaseLeadDays(conn: Queryable, productId: string): Promise<number> {
    const [vendorRow] = await conn.query(
      `SELECT lead_days FROM vendor_price_list_items WHERE product_id = $1 ORDER BY lead_days LIMIT 1`,
      [productId],
    ).catch(() => [null]);
    if (vendorRow?.lead_days) return Number(vendorRow.lead_days);

    const [settings] = await conn.query(
      `SELECT default_lead_days FROM purchase_settings LIMIT 1`,
    ).catch(() => [null]);
    return Number(settings?.default_lead_days ?? 7);
  }

  private async nextMoNumber(conn: Queryable, companyId: string | null): Promise<string> {
    const settingsWhere = companyId ? `company_id = $1` : `company_id IS NULL`;
    const params = companyId ? [companyId] : [];
    const [s] = await conn.query(
      `UPDATE mrp_settings SET next_mo_number = next_mo_number + 1
        WHERE ${settingsWhere} RETURNING mo_numbering_prefix, next_mo_number - 1 AS n`,
      params,
    );
    if (s) return `${s.mo_numbering_prefix}${String(s.n).padStart(5, '0')}`;
    const [fallback] = await conn.query(
      `INSERT INTO mrp_settings (mo_numbering_prefix, next_mo_number) VALUES ('MO', 2) RETURNING 1 AS n`,
    );
    return `MO00001`;
  }

  private async open(ctx: CatalogContext) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function generatePeriods(start: string, end: string, bucket: string): { start: string; end: string }[] {
  const periods: { start: string; end: string }[] = [];
  let current = new Date(start);
  const endDate = new Date(end);

  while (current < endDate) {
    const periodStart = current.toISOString().slice(0, 10);
    if (bucket === 'weekly') {
      current.setDate(current.getDate() + 7);
    } else {
      current.setMonth(current.getMonth() + 1);
    }
    const periodEnd = new Date(Math.min(current.getTime(), endDate.getTime()));
    periods.push({ start: periodStart, end: periodEnd.toISOString().slice(0, 10) });
  }

  return periods;
}
