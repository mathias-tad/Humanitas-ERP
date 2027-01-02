import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { companyFilter, resolveCompanyScope } from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';
import type {
  CreateEnergyMeterDto,
  UpdateEnergyMeterDto,
  ListEnergyMetersQueryDto,
  CreateEnergyReadingDto,
  ListEnergyReadingsQueryDto,
  CreateEnergyAllocationDto,
  UpdateEnergyAllocationDto,
  ListEnergyAllocationsQueryDto,
  CreateGeneratorLogDto,
  ListGeneratorLogsQueryDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

@Injectable()
export class EnergyService {
  private readonly logger = new Logger(EnergyService.name);
  constructor(private readonly db: DatabaseService) {}

  // ── Meters ──────────────────────────────────────────────────────────────

  async listMeters(ctx: CatalogContext, query: ListEnergyMetersQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'm', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    const q = query as unknown as Row;
    if (q.meter_type) { params.push(q.meter_type); where.push(`m.meter_type = $${params.length}`); }
    if (q.work_center_id) { params.push(q.work_center_id); where.push(`m.work_center_id = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(m.name ILIKE $${params.length} OR m.code ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT m.*, wc.name AS work_center_name
           FROM mrp_energy_meters m
           LEFT JOIN mrp_work_centers wc ON wc.id = m.work_center_id
         ${w}
         ORDER BY m.name
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_energy_meters m ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async createMeter(ctx: CatalogContext, dto: CreateEnergyMeterDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;
    const d = dto as unknown as Row;

    const [row] = await conn.query(
      `INSERT INTO mrp_energy_meters
         (name, code, meter_type, unit, work_center_id, location, rate_per_unit, active, notes,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12)
       RETURNING *`,
      [
        d.name, d.code ?? null, d.meter_type ?? 'electricity', d.unit ?? 'kWh',
        d.work_center_id ?? null, d.location ?? null, d.rate_per_unit ?? 0,
        d.active ?? true, d.notes ?? null,
        companyId, branchId, userId,
      ],
    );
    return row;
  }

  async updateMeter(ctx: CatalogContext, id: string, dto: UpdateEnergyMeterDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const d = dto as unknown as Row;
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (d.name !== undefined) push('name', d.name);
    if (d.code !== undefined) push('code', d.code);
    if (d.meter_type !== undefined) push('meter_type', d.meter_type);
    if (d.unit !== undefined) push('unit', d.unit);
    if (d.work_center_id !== undefined) push('work_center_id', d.work_center_id);
    if (d.location !== undefined) push('location', d.location);
    if (d.rate_per_unit !== undefined) push('rate_per_unit', d.rate_per_unit);
    if (d.active !== undefined) push('active', d.active);
    if (d.notes !== undefined) push('notes', d.notes);

    if (!sets.length) { const [r] = await conn.query(`SELECT * FROM mrp_energy_meters WHERE id = $1`, [id]); return r; }
    push('updated_by', ctx.user?.sub ?? null);
    sets.push(`updated_at = now()`);
    const cf = companyFilter(scope, 'mrp_energy_meters', params.length + 1);
    const scopeWhere = cf ? ` AND ${cf.sql}` : '';
    if (cf) params.push(cf.param);
    const [updated] = await conn.query(
      `UPDATE mrp_energy_meters SET ${sets.join(', ')} WHERE id = $1${scopeWhere} RETURNING *`,
      params,
    );
    if (!updated) throw new NotFoundException('Energy meter not found');
    return updated;
  }

  async deleteMeter(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_energy_meters', 2);
    if (cf) params.push(cf.param);
    const [meter] = await conn.query(`SELECT id FROM mrp_energy_meters WHERE id = $1${cf ? ` AND ${cf.sql}` : ''}`, params);
    if (!meter) throw new NotFoundException('Energy meter not found');
    await conn.query(`DELETE FROM mrp_energy_readings WHERE meter_id = $1`, [id]);
    await conn.query(`DELETE FROM mrp_energy_meters WHERE id = $1`, [id]);
  }

  // ── Readings ────────────────────────────────────────────────────────────

  async listReadings(ctx: CatalogContext, query: ListEnergyReadingsQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;
    const meterId = (query as unknown as Row).meter_id as string;

    const params: unknown[] = [meterId];
    const where: string[] = ['r.meter_id = $1'];

    const q = query as unknown as Row;
    if (q.from) { params.push(q.from); where.push(`r.reading_date >= $${params.length}`); }
    if (q.to) { params.push(q.to); where.push(`r.reading_date <= $${params.length}`); }

    const w = `WHERE ${where.join(' AND ')}`;
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT r.*
           FROM mrp_energy_readings r
         ${w}
         ORDER BY r.reading_date DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_energy_readings r ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async createReading(ctx: CatalogContext, dto: CreateEnergyReadingDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const d = dto as unknown as Row;
    const userId = ctx.user?.sub ?? null;
    const meterId = d.meter_id as string;

    const mParams: unknown[] = [meterId];
    const mf = companyFilter(scope, 'mrp_energy_meters', 2);
    if (mf) mParams.push(mf.param);
    const [meter] = await conn.query(`SELECT * FROM mrp_energy_meters WHERE id = $1${mf ? ` AND ${mf.sql}` : ''}`, mParams);
    if (!meter) throw new NotFoundException('Energy meter not found');

    // Auto-calculate consumption from previous reading if not provided
    let consumption = d.consumption as number | null ?? null;
    let totalCost = d.total_cost as number | null ?? null;

    if (consumption == null && d.previous_value != null) {
      consumption = Math.max(0, Number(d.reading_value) - Number(d.previous_value));
    } else if (consumption == null) {
      const [prev] = await conn.query(
        `SELECT reading_value FROM mrp_energy_readings WHERE meter_id = $1 ORDER BY reading_date DESC LIMIT 1`,
        [meterId],
      );
      if (prev) {
        consumption = Math.max(0, Number(d.reading_value) - Number(prev.reading_value));
      }
    }

    if (totalCost == null && consumption != null) {
      const costPerUnit = d.cost_per_unit != null ? Number(d.cost_per_unit) : Number(meter.rate_per_unit ?? 0);
      totalCost = Math.max(0, consumption * costPerUnit);
    }

    const [row] = await conn.query(
      `INSERT INTO mrp_energy_readings
         (meter_id, reading_date, reading_value, previous_value, consumption,
          cost_per_unit, total_cost, notes, recorded_by,
          company_id, branch_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [
        meterId, d.reading_date, d.reading_value,
        d.previous_value ?? null, consumption,
        d.cost_per_unit ?? meter.rate_per_unit ?? null, totalCost,
        d.notes ?? null, userId,
        meter.company_id ?? null, meter.branch_id ?? null,
      ],
    );
    return row;
  }

  // ── Allocations ─────────────────────────────────────────────────────────

  async listAllocations(ctx: CatalogContext, query: ListEnergyAllocationsQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'a', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    const q = query as unknown as Row;
    if (q.work_center_id) { params.push(q.work_center_id); where.push(`a.work_center_id = $${params.length}`); }
    if (q.period_start) { params.push(q.period_start); where.push(`a.period_end >= $${params.length}`); }
    if (q.period_end) { params.push(q.period_end); where.push(`a.period_start <= $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT a.*, wc.name AS work_center_name
           FROM mrp_energy_allocations a
           LEFT JOIN mrp_work_centers wc ON wc.id = a.work_center_id
         ${w}
         ORDER BY a.period_start DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_energy_allocations a ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async createAllocation(ctx: CatalogContext, dto: CreateEnergyAllocationDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;
    const d = dto as unknown as Row;

    const [row] = await conn.query(
      `INSERT INTO mrp_energy_allocations
         (work_center_id, period_start, period_end, energy_kwh, cost,
          allocation_method, notes,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)
       RETURNING *`,
      [
        d.work_center_id, d.period_start, d.period_end,
        d.energy_kwh, d.cost,
        d.allocation_method ?? 'direct', d.notes ?? null,
        companyId, branchId, userId,
      ],
    );
    return row;
  }

  async updateAllocation(ctx: CatalogContext, id: string, dto: UpdateEnergyAllocationDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const d = dto as unknown as Row;
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (d.work_center_id !== undefined) push('work_center_id', d.work_center_id);
    if (d.period_start !== undefined) push('period_start', d.period_start);
    if (d.period_end !== undefined) push('period_end', d.period_end);
    if (d.energy_kwh !== undefined) push('energy_kwh', d.energy_kwh);
    if (d.cost !== undefined) push('cost', d.cost);
    if (d.allocation_method !== undefined) push('allocation_method', d.allocation_method);
    if (d.notes !== undefined) push('notes', d.notes);

    if (!sets.length) { const [r] = await conn.query(`SELECT * FROM mrp_energy_allocations WHERE id = $1`, [id]); return r; }
    push('updated_by', ctx.user?.sub ?? null);
    sets.push(`updated_at = now()`);
    const cf = companyFilter(scope, 'mrp_energy_allocations', params.length + 1);
    const scopeWhere = cf ? ` AND ${cf.sql}` : '';
    if (cf) params.push(cf.param);
    const [updated] = await conn.query(
      `UPDATE mrp_energy_allocations SET ${sets.join(', ')} WHERE id = $1${scopeWhere} RETURNING *`,
      params,
    );
    if (!updated) throw new NotFoundException('Energy allocation not found');
    return updated;
  }

  async deleteAllocation(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_energy_allocations', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(`DELETE FROM mrp_energy_allocations WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params);
    if (!result.length) throw new NotFoundException('Energy allocation not found');
  }

  // ── Generator Logs ──────────────────────────────────────────────────────

  async listGeneratorLogs(ctx: CatalogContext, query: ListGeneratorLogsQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'g', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    const q = query as unknown as Row;
    if (q.work_center_id) { params.push(q.work_center_id); where.push(`g.work_center_id = $${params.length}`); }
    if (q.event_type) { params.push(q.event_type); where.push(`g.event_type = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT g.*, wc.name AS work_center_name
           FROM mrp_generator_logs g
           LEFT JOIN mrp_work_centers wc ON wc.id = g.work_center_id
         ${w}
         ORDER BY g.event_at DESC NULLS LAST, g.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_generator_logs g ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async createGeneratorLog(ctx: CatalogContext, dto: CreateGeneratorLogDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;
    const d = dto as unknown as Row;

    const [row] = await conn.query(
      `INSERT INTO mrp_generator_logs
         (generator_name, work_center_id, event_type, event_at,
          run_hours, fuel_litres, fuel_cost, reason, notes,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12)
       RETURNING *`,
      [
        d.generator_name ?? null, d.work_center_id ?? null,
        d.event_type, d.event_at ?? null,
        d.run_hours ?? null, d.fuel_litres ?? null,
        d.fuel_cost ?? null, d.reason ?? null, d.notes ?? null,
        companyId, branchId, userId,
      ],
    );
    return row;
  }

  // ── Reports ─────────────────────────────────────────────────────────────

  async getEnergyCostPerUnit(ctx: CatalogContext, query: ListEnergyAllocationsQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const q = query as unknown as Row;

    const f = companyFilter(scope, 'a', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (q.from) { params.push(q.from); where.push(`a.period_start >= $${params.length}`); }
    if (q.to) { params.push(q.to); where.push(`a.period_end <= $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [costRow] = await conn.query(
      `SELECT SUM(a.cost)::numeric(14,2) AS total_cost FROM mrp_energy_allocations a ${w}`,
      params,
    );
    const totalCost = Number(costRow?.total_cost ?? 0);

    // Count finished production units in the same period
    const fMo = companyFilter(scope, 'mo', 1);
    const moParams: unknown[] = [];
    const moWhere: string[] = [`mo.state = 'done'`];

    if (fMo?.sql) { moWhere.push(fMo.sql); moParams.push(fMo.param); }
    if (q.from) { moParams.push(q.from); moWhere.push(`mo.date_finished >= $${moParams.length}`); }
    if (q.to) { moParams.push(q.to); moWhere.push(`mo.date_finished <= $${moParams.length}`); }

    const [prodRow] = await conn.query(
      `SELECT SUM(mo.qty_produced)::numeric(14,2) AS total_units
         FROM mrp_manufacturing_orders mo
        WHERE ${moWhere.join(' AND ')}`,
      moParams,
    );
    const totalUnits = Number(prodRow?.total_units ?? 0);

    return {
      total_cost: totalCost,
      total_units: totalUnits,
      cost_per_unit: totalUnits > 0 ? Number((totalCost / totalUnits).toFixed(2)) : 0,
    };
  }

  async getEnergySummary(ctx: CatalogContext, query: ListEnergyAllocationsQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const q = query as unknown as Row;

    const f = companyFilter(scope, 'a', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (q.from) { params.push(q.from); where.push(`a.period_start >= $${params.length}`); }
    if (q.to) { params.push(q.to); where.push(`a.period_end <= $${params.length}`); }
    if (q.work_center_id) { params.push(q.work_center_id); where.push(`a.work_center_id = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await conn.query(
      `SELECT a.work_center_id, wc.name AS work_center_name,
              SUM(a.energy_kwh)::numeric(14,2) AS total_kwh,
              SUM(a.cost)::numeric(14,2) AS total_cost
         FROM mrp_energy_allocations a
         LEFT JOIN mrp_work_centers wc ON wc.id = a.work_center_id
       ${w}
       GROUP BY a.work_center_id, wc.name
       ORDER BY total_cost DESC`,
      params,
    );

    const [totals] = await conn.query(
      `SELECT SUM(a.energy_kwh)::numeric(14,2) AS total_kwh,
              SUM(a.cost)::numeric(14,2) AS total_cost
         FROM mrp_energy_allocations a
       ${w}`,
      params,
    );

    return {
      by_work_center: rows,
      totals: {
        total_kwh: Number(totals?.total_kwh ?? 0),
        total_cost: Number(totals?.total_cost ?? 0),
      },
    };
  }
}
