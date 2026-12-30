import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';
import type {
  CreateNonConformanceDto,
  UpdateNonConformanceDto,
  ListNonConformancesQueryDto,
  CreateCapaDto,
  UpdateCapaDto,
  ListCapaQueryDto,
  CreateAqlPlanDto,
  UpdateAqlPlanDto,
  ListAqlPlansQueryDto,
  RecordSpcMeasurementDto,
  ListSpcQueryDto,
  CreateBatchGenealogyDto,
  ListBatchGenealogyQueryDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

@Injectable()
export class QualityAdvancedService {
  private readonly logger = new Logger(QualityAdvancedService.name);

  constructor(private readonly db: DatabaseService) {}

  // ── Non-Conformances ───────────────────────────────────────────────────

  async listNonConformances(ctx: CatalogContext, query: ListNonConformancesQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'nc', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.state) { params.push(query.state); where.push(`nc.state = $${params.length}`); }
    if (query.severity) { params.push(query.severity); where.push(`nc.severity = $${params.length}`); }
    if (query.nc_type) { params.push(query.nc_type); where.push(`nc.nc_type = $${params.length}`); }
    if (query.product_id) { params.push(query.product_id); where.push(`nc.product_id = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(nc.name ILIKE $${params.length} OR nc.description ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT nc.*, p.name AS product_name
           FROM mrp_non_conformances nc
           LEFT JOIN products p ON p.id = nc.product_id
         ${w}
         ORDER BY nc.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_non_conformances nc ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async getNonConformance(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [nc] = await conn.query(
      `SELECT nc.*, p.name AS product_name
         FROM mrp_non_conformances nc
         LEFT JOIN products p ON p.id = nc.product_id
        WHERE nc.id = $1`,
      [id],
    );
    if (!nc) throw new BadRequestException('Non-conformance report not found');
    return nc;
  }

  async createNonConformance(ctx: CatalogContext, dto: CreateNonConformanceDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const name = await this.nextNumber(conn, 'mrp_non_conformances', 'NC');

    const [nc] = await conn.query(
      `INSERT INTO mrp_non_conformances
         (name, nc_type, severity, description, product_id, mo_id, work_order_id,
          lot_id, quantity_affected, assigned_to, reported_by, company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $11, $11)
       RETURNING *`,
      [
        name, dto.nc_type, dto.severity, dto.description,
        dto.product_id ?? null, dto.mo_id ?? null, dto.work_order_id ?? null,
        dto.lot_id ?? null, dto.quantity_affected ?? 0, dto.assigned_to ?? null,
        ctx.user?.sub ?? null, companyId, branchId,
      ],
    );

    this.logger.log(`Non-conformance ${name} created (${dto.severity})`);
    return nc;
  }

  async updateNonConformance(ctx: CatalogContext, id: string, dto: UpdateNonConformanceDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [existing] = await conn.query(`SELECT * FROM mrp_non_conformances WHERE id = $1`, [id]);
    if (!existing) throw new BadRequestException('Non-conformance not found');

    const sets: string[] = ['updated_at = now()', 'updated_by = $2'];
    const params: unknown[] = [id, ctx.user?.sub ?? null];

    if (dto.state) { params.push(dto.state); sets.push(`state = $${params.length}`); }
    if (dto.severity) { params.push(dto.severity); sets.push(`severity = $${params.length}`); }
    if (dto.description) { params.push(dto.description); sets.push(`description = $${params.length}`); }
    if (dto.root_cause !== undefined) { params.push(dto.root_cause); sets.push(`root_cause = $${params.length}`); }
    if (dto.corrective_action !== undefined) { params.push(dto.corrective_action); sets.push(`corrective_action = $${params.length}`); }
    if (dto.disposition) { params.push(dto.disposition); sets.push(`disposition = $${params.length}`); }
    if (dto.assigned_to !== undefined) { params.push(dto.assigned_to); sets.push(`assigned_to = $${params.length}`); }

    if (dto.state === 'resolved') sets.push(`resolved_at = now()`);
    if (dto.state === 'closed') sets.push(`closed_at = now()`);

    const [updated] = await conn.query(
      `UPDATE mrp_non_conformances SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  // ── CAPA ───────────────────────────────────────────────────────────────

  async listCapa(ctx: CatalogContext, query: ListCapaQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'c', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.state) { params.push(query.state); where.push(`c.state = $${params.length}`); }
    if (query.capa_type) { params.push(query.capa_type); where.push(`c.capa_type = $${params.length}`); }
    if (query.priority) { params.push(query.priority); where.push(`c.priority = $${params.length}`); }
    if (query.nc_id) { params.push(query.nc_id); where.push(`c.nc_id = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(c.name ILIKE $${params.length} OR c.description ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT c.*, nc.name AS nc_name
           FROM mrp_capa c
           LEFT JOIN mrp_non_conformances nc ON nc.id = c.nc_id
         ${w}
         ORDER BY c.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_capa c ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async getCapa(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [capa] = await conn.query(
      `SELECT c.*, nc.name AS nc_name
         FROM mrp_capa c
         LEFT JOIN mrp_non_conformances nc ON nc.id = c.nc_id
        WHERE c.id = $1`,
      [id],
    );
    if (!capa) throw new BadRequestException('CAPA record not found');
    return capa;
  }

  async createCapa(ctx: CatalogContext, dto: CreateCapaDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const name = await this.nextNumber(conn, 'mrp_capa', 'CAPA');

    const [capa] = await conn.query(
      `INSERT INTO mrp_capa
         (name, capa_type, priority, description, nc_id, action_plan, assigned_to, due_date,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)
       RETURNING *`,
      [
        name, dto.capa_type, dto.priority, dto.description,
        dto.nc_id ?? null, dto.action_plan ?? null, dto.assigned_to ?? null, dto.due_date ?? null,
        companyId, branchId, ctx.user?.sub ?? null,
      ],
    );

    this.logger.log(`CAPA ${name} created (${dto.capa_type})`);
    return capa;
  }

  async updateCapa(ctx: CatalogContext, id: string, dto: UpdateCapaDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [existing] = await conn.query(`SELECT * FROM mrp_capa WHERE id = $1`, [id]);
    if (!existing) throw new BadRequestException('CAPA not found');

    const sets: string[] = ['updated_at = now()', 'updated_by = $2'];
    const params: unknown[] = [id, ctx.user?.sub ?? null];

    if (dto.state) { params.push(dto.state); sets.push(`state = $${params.length}`); }
    if (dto.priority) { params.push(dto.priority); sets.push(`priority = $${params.length}`); }
    if (dto.description) { params.push(dto.description); sets.push(`description = $${params.length}`); }
    if (dto.action_plan !== undefined) { params.push(dto.action_plan); sets.push(`action_plan = $${params.length}`); }
    if (dto.verification_notes !== undefined) { params.push(dto.verification_notes); sets.push(`verification_notes = $${params.length}`); }
    if (dto.assigned_to !== undefined) { params.push(dto.assigned_to); sets.push(`assigned_to = $${params.length}`); }
    if (dto.due_date !== undefined) { params.push(dto.due_date); sets.push(`due_date = $${params.length}`); }

    if (dto.state === 'verification') sets.push(`completed_at = now()`);
    if (dto.state === 'closed') { sets.push(`verified_at = now()`); params.push(ctx.user?.sub ?? null); sets.push(`verified_by = $${params.length}`); }

    const [updated] = await conn.query(
      `UPDATE mrp_capa SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  // ── AQL Sampling Plans ─────────────────────────────────────────────────

  async listAqlPlans(ctx: CatalogContext, query: ListAqlPlansQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'a', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.product_id) { params.push(query.product_id); where.push(`a.product_id = $${params.length}`); }
    if (query.active_only) where.push(`a.active = true`);
    if (query.search) { params.push(`%${query.search}%`); where.push(`a.name ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT a.*, p.name AS product_name
           FROM mrp_aql_plans a
           LEFT JOIN products p ON p.id = a.product_id
         ${w}
         ORDER BY a.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_aql_plans a ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async createAqlPlan(ctx: CatalogContext, dto: CreateAqlPlanDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [plan] = await conn.query(
      `INSERT INTO mrp_aql_plans (name, inspection_level, aql_value, product_id, notes, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [dto.name, dto.inspection_level ?? 'II', dto.aql_value ?? 2.5, dto.product_id ?? null, dto.notes ?? null, companyId, branchId, ctx.user?.sub ?? null],
    );

    this.logger.log(`AQL plan "${dto.name}" created`);
    return plan;
  }

  async updateAqlPlan(ctx: CatalogContext, id: string, dto: UpdateAqlPlanDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    if (dto.name) { params.push(dto.name); sets.push(`name = $${params.length}`); }
    if (dto.inspection_level) { params.push(dto.inspection_level); sets.push(`inspection_level = $${params.length}`); }
    if (dto.aql_value !== undefined) { params.push(dto.aql_value); sets.push(`aql_value = $${params.length}`); }
    if (dto.active !== undefined) { params.push(dto.active); sets.push(`active = $${params.length}`); }
    if (dto.notes !== undefined) { params.push(dto.notes); sets.push(`notes = $${params.length}`); }

    const [updated] = await conn.query(
      `UPDATE mrp_aql_plans SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    if (!updated) throw new BadRequestException('AQL plan not found');
    return updated;
  }

  async deleteAqlPlan(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    await conn.query(`DELETE FROM mrp_aql_plans WHERE id = $1`, [id]);
  }

  // ── SPC Measurements ───────────────────────────────────────────────────

  async listSpcMeasurements(ctx: CatalogContext, query: ListSpcQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 's', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.control_point_id) { params.push(query.control_point_id); where.push(`s.control_point_id = $${params.length}`); }
    if (query.mo_id) { params.push(query.mo_id); where.push(`s.mo_id = $${params.length}`); }
    if (query.from) { params.push(query.from); where.push(`s.measured_at >= $${params.length}`); }
    if (query.to) { params.push(query.to); where.push(`s.measured_at <= $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT s.*, qcp.name AS control_point_name, qcp.measure_min, qcp.measure_max, qcp.measure_unit
           FROM mrp_spc_measurements s
           JOIN mrp_quality_control_points qcp ON qcp.id = s.control_point_id
         ${w}
         ORDER BY s.measured_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_spc_measurements s ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async recordSpcMeasurement(ctx: CatalogContext, dto: RecordSpcMeasurementDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [cp] = await conn.query(`SELECT id, measure_min, measure_max FROM mrp_quality_control_points WHERE id = $1`, [dto.control_point_id]);
    if (!cp) throw new BadRequestException('Control point not found');

    const [measurement] = await conn.query(
      `INSERT INTO mrp_spc_measurements
         (control_point_id, mo_id, work_order_id, lot_id, sample_number, measured_value,
          measured_by, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [
        dto.control_point_id, dto.mo_id ?? null, dto.work_order_id ?? null,
        dto.lot_id ?? null, dto.sample_number ?? 1, dto.measured_value,
        ctx.user?.sub ?? null, companyId, branchId,
      ],
    );

    return { ...measurement, in_spec: this.isInSpec(dto.measured_value, cp) };
  }

  async getSpcStats(ctx: CatalogContext, controlPointId: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);

    const [cp] = await conn.query(`SELECT * FROM mrp_quality_control_points WHERE id = $1`, [controlPointId]);
    if (!cp) throw new BadRequestException('Control point not found');

    const [stats] = await conn.query(
      `SELECT count(*)::int AS count,
              avg(measured_value)::numeric(14,4) AS mean,
              stddev_samp(measured_value)::numeric(14,4) AS std_dev,
              min(measured_value)::numeric(14,4) AS min_val,
              max(measured_value)::numeric(14,4) AS max_val
         FROM mrp_spc_measurements
        WHERE control_point_id = $1`,
      [controlPointId],
    );

    const mean = Number(stats.mean) || 0;
    const stdDev = Number(stats.std_dev) || 0;

    return {
      control_point: cp,
      count: stats.count,
      mean,
      std_dev: stdDev,
      min: Number(stats.min_val),
      max: Number(stats.max_val),
      ucl: mean + 3 * stdDev,
      lcl: mean - 3 * stdDev,
      usl: cp.measure_max ? Number(cp.measure_max) : null,
      lsl: cp.measure_min ? Number(cp.measure_min) : null,
      cpk: this.calculateCpk(mean, stdDev, Number(cp.measure_min), Number(cp.measure_max)),
    };
  }

  // ── Batch Genealogy ────────────────────────────────────────────────────

  async listBatchGenealogy(ctx: CatalogContext, query: ListBatchGenealogyQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'bg', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.lot_id) {
      params.push(query.lot_id);
      where.push(`(bg.parent_lot_id = $${params.length} OR bg.child_lot_id = $${params.length})`);
    }
    if (query.link_type) { params.push(query.link_type); where.push(`bg.link_type = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT bg.*
           FROM mrp_batch_genealogy bg
         ${w}
         ORDER BY bg.linked_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_batch_genealogy bg ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async createGenealogyLink(ctx: CatalogContext, dto: CreateBatchGenealogyDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [link] = await conn.query(
      `INSERT INTO mrp_batch_genealogy
         (parent_lot_id, child_lot_id, mo_id, link_type, quantity, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [dto.parent_lot_id, dto.child_lot_id, dto.mo_id ?? null, dto.link_type, dto.quantity ?? null, companyId, branchId],
    );

    this.logger.log(`Batch genealogy link created: ${dto.parent_lot_id} → ${dto.child_lot_id} (${dto.link_type})`);
    return link;
  }

  async getLotTrace(ctx: CatalogContext, lotId: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [upstream, downstream] = await Promise.all([
      conn.query(
        `WITH RECURSIVE trace AS (
           SELECT bg.*, 1 AS depth
             FROM mrp_batch_genealogy bg WHERE bg.child_lot_id = $1
           UNION ALL
           SELECT bg.*, t.depth + 1
             FROM mrp_batch_genealogy bg
             JOIN trace t ON bg.child_lot_id = t.parent_lot_id
            WHERE t.depth < 10
         ) SELECT * FROM trace ORDER BY depth`,
        [lotId],
      ),
      conn.query(
        `WITH RECURSIVE trace AS (
           SELECT bg.*, 1 AS depth
             FROM mrp_batch_genealogy bg WHERE bg.parent_lot_id = $1
           UNION ALL
           SELECT bg.*, t.depth + 1
             FROM mrp_batch_genealogy bg
             JOIN trace t ON bg.parent_lot_id = t.child_lot_id
            WHERE t.depth < 10
         ) SELECT * FROM trace ORDER BY depth`,
        [lotId],
      ),
    ]);

    return { lot_id: lotId, upstream, downstream };
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  private isInSpec(value: number, cp: Row): boolean {
    const min = cp.measure_min != null ? Number(cp.measure_min) : null;
    const max = cp.measure_max != null ? Number(cp.measure_max) : null;
    if (min != null && value < min) return false;
    if (max != null && value > max) return false;
    return true;
  }

  private calculateCpk(mean: number, stdDev: number, lsl: number, usl: number): number | null {
    if (!stdDev || isNaN(lsl) || isNaN(usl)) return null;
    const cpupper = (usl - mean) / (3 * stdDev);
    const cplower = (mean - lsl) / (3 * stdDev);
    return Math.min(cpupper, cplower);
  }

  private async nextNumber(conn: { query: (sql: string, params?: unknown[]) => Promise<Row[]> }, table: string, prefix: string): Promise<string> {
    const [maxRow] = await conn.query(`SELECT name FROM ${table} ORDER BY created_at DESC LIMIT 1`);
    if (maxRow?.name) {
      const num = parseInt(String(maxRow.name).replace(/\D/g, ''), 10);
      return `${prefix}${String((num || 0) + 1).padStart(5, '0')}`;
    }
    return `${prefix}00001`;
  }
}
