import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, isVisible, resolveCompanyScope } from '../../common/records/record-scope';

type Row = Record<string, unknown>;
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);

export function calculatePlanStatus(
  plan: { trigger_days?: number | null; trigger_km?: number | null; trigger_hours?: number | null;
    last_service_date?: string | Date | null; last_service_km?: number | null; last_service_hours?: number | null },
  currentOdometerKm?: number | null,
  currentEngineHours?: number | null,
): 'overdue' | 'due_today' | 'due_soon' | 'on_track' | 'never_serviced' {
  if (!plan.last_service_date && plan.last_service_km == null && plan.last_service_hours == null) return 'never_serviced';
  const now = new Date();
  let isOverdue = false;
  let isDueSoon = false;

  if (plan.trigger_days && plan.last_service_date) {
    const lastDate = new Date(plan.last_service_date as string);
    const daysSince = Math.floor((now.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
    if (daysSince >= plan.trigger_days) isOverdue = true;
    else if (daysSince >= plan.trigger_days * 0.9) isDueSoon = true;
  }
  if (plan.trigger_km && plan.last_service_km != null && currentOdometerKm != null) {
    const kmSince = Number(currentOdometerKm) - Number(plan.last_service_km);
    if (kmSince >= plan.trigger_km) isOverdue = true;
    else if (kmSince >= plan.trigger_km * 0.9) isDueSoon = true;
  }
  if (plan.trigger_hours && plan.last_service_hours != null && currentEngineHours != null) {
    const hoursSince = Number(currentEngineHours) - Number(plan.last_service_hours);
    if (hoursSince >= plan.trigger_hours) isOverdue = true;
    else if (hoursSince >= plan.trigger_hours * 0.9) isDueSoon = true;
  }
  if (isOverdue) return 'overdue';
  if (isDueSoon) return 'due_soon';
  return 'on_track';
}

@Injectable()
export class FleetMaintenanceService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  async listPlans(ctx: CatalogContext, q: { vehicle_id?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.vehicle_id ?? null];
    const where = ['($1::uuid IS NULL OR p.vehicle_id = $1)'];
    const f = companyFilter(scope, 'p', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_maintenance_plans p ${w}`, params);
    const data = await conn.query(
      `SELECT p.*, v.plate AS vehicle_plate FROM fleet_maintenance_plans p LEFT JOIN fleet_vehicles v ON v.id = p.vehicle_id ${w} ORDER BY p.status, p.name
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async createPlan(ctx: CatalogContext, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    const [v] = await conn.query(`SELECT * FROM fleet_vehicles WHERE id = $1`, [dto.vehicle_id]);
    if (!v || !isVisible(scope, v.company_id as string, v.branch_id as string)) throw new NotFoundException('Vehicle not found');
    const [p] = await conn.query(
      `INSERT INTO fleet_maintenance_plans (vehicle_id, name, trigger_days, trigger_km, trigger_hours)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [dto.vehicle_id, dto.name, dto.trigger_days ?? null, dto.trigger_km ?? null, dto.trigger_hours ?? null],
    );
    return p;
  }

  async updatePlan(ctx: CatalogContext, id: string, dto: Row) {
    const { conn } = await this.open(ctx);
    const [plan] = await conn.query(`SELECT * FROM fleet_maintenance_plans WHERE id = $1`, [id]);
    if (!plan) throw new NotFoundException('Maintenance plan not found');
    const sets: string[] = [];
    const params: unknown[] = [id];
    for (const f of ['vehicle_id', 'name', 'trigger_days', 'trigger_km', 'trigger_hours']) {
      if (dto[f] === undefined) continue;
      params.push(blank(dto[f]));
      sets.push(`${f} = $${params.length}`);
    }
    if (!sets.length) return plan;
    sets.push('updated_at = now()');
    const [updated] = await conn.query(
      `UPDATE fleet_maintenance_plans SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params);
    return updated;
  }

  async listServiceLogs(ctx: CatalogContext, q: { vehicle_id?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.vehicle_id ?? null];
    const where = ['($1::uuid IS NULL OR s.vehicle_id = $1)'];
    const f = companyFilter(scope, 's', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_service_logs s ${w}`, params);
    const data = await conn.query(
      `SELECT s.* FROM fleet_service_logs s ${w} ORDER BY s.service_date DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async createServiceLog(ctx: CatalogContext, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    const [v] = await conn.query(`SELECT * FROM fleet_vehicles WHERE id = $1`, [dto.vehicle_id]);
    if (!v || !isVisible(scope, v.company_id as string, v.branch_id as string)) throw new NotFoundException('Vehicle not found');
    const actor = ctx.user?.sub ?? null;
    const [s] = await conn.query(
      `INSERT INTO fleet_service_logs (vehicle_id, plan_id, service_date, odometer_km, engine_hours,
        cost, workshop, technician, parts_description, notes, logged_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [dto.vehicle_id, dto.plan_id ?? null, dto.service_date, dto.odometer_km ?? null,
       dto.engine_hours ?? null, dto.cost ?? null, blank(dto.workshop), blank(dto.technician),
       blank(dto.parts_description), blank(dto.notes), actor],
    );
    if (dto.plan_id) {
      await conn.query(
        `UPDATE fleet_maintenance_plans SET last_service_date = $2, last_service_km = $3,
          last_service_hours = $4, updated_at = now() WHERE id = $1`,
        [dto.plan_id, dto.service_date, dto.odometer_km ?? null, dto.engine_hours ?? null]);
      const [plan] = await conn.query(`SELECT * FROM fleet_maintenance_plans WHERE id = $1`, [dto.plan_id]);
      if (plan) {
        const status = calculatePlanStatus(
          plan as Parameters<typeof calculatePlanStatus>[0],
          v.current_odometer_km as number | null,
          v.current_engine_hours as number | null);
        await conn.query(`UPDATE fleet_maintenance_plans SET status = $2, updated_at = now() WHERE id = $1`, [dto.plan_id, status]);
      }
    }
    if (dto.odometer_km) {
      await conn.query(
        `UPDATE fleet_vehicles SET current_odometer_km = GREATEST(current_odometer_km, $2), updated_at = now() WHERE id = $1`,
        [dto.vehicle_id, dto.odometer_km]);
    }
    if (dto.engine_hours) {
      await conn.query(
        `UPDATE fleet_vehicles SET current_engine_hours = GREATEST(current_engine_hours, $2), updated_at = now() WHERE id = $1`,
        [dto.vehicle_id, dto.engine_hours]);
    }
    return s;
  }
}
