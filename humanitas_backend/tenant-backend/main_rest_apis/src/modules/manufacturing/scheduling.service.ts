import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
  type Queryable,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';
import type {
  CreateWorkCenterBlockDto,
  CreateWorkCenterCalendarDto,
  ListWorkCenterBlocksQueryDto,
  LockOperationDto,
  MoveOperationDto,
  ScheduleMoDto,
  ScheduleQueryDto,
  UpdateWorkCenterCalendarDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

interface TimeSlot { start: Date; end: Date; capacityPct: number }

@Injectable()
export class SchedulingService {
  private readonly logger = new Logger(SchedulingService.name);

  constructor(private readonly db: DatabaseService) {}

  // ── Work Center Calendars ──────────────────────────────────────────────

  async listCalendars(ctx: CatalogContext, workCenterId: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const rows = await conn.query(
      `SELECT * FROM mrp_work_center_calendars WHERE work_center_id = $1 ORDER BY day_of_week`,
      [workCenterId],
    );
    return rows;
  }

  async upsertCalendar(ctx: CatalogContext, dto: CreateWorkCenterCalendarDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_work_center_calendars
         (work_center_id, day_of_week, start_time, end_time, capacity_pct, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (work_center_id, day_of_week)
       DO UPDATE SET start_time = $3, end_time = $4, capacity_pct = $5
       RETURNING *`,
      [
        dto.work_center_id, dto.day_of_week,
        dto.start_time ?? '08:00', dto.end_time ?? '17:00',
        dto.capacity_pct ?? 100, companyId, branchId,
      ],
    );
    return row;
  }

  async updateCalendar(ctx: CatalogContext, id: string, dto: UpdateWorkCenterCalendarDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const sets: string[] = [];
    const params: unknown[] = [id];
    if (dto.start_time != null) { params.push(dto.start_time); sets.push(`start_time = $${params.length}`); }
    if (dto.end_time != null) { params.push(dto.end_time); sets.push(`end_time = $${params.length}`); }
    if (dto.capacity_pct != null) { params.push(dto.capacity_pct); sets.push(`capacity_pct = $${params.length}`); }
    if (!sets.length) throw new BadRequestException('Nothing to update');

    const [row] = await conn.query(
      `UPDATE mrp_work_center_calendars SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('Calendar entry not found');
    return row;
  }

  async deleteCalendar(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    await conn.query(`DELETE FROM mrp_work_center_calendars WHERE id = $1`, [id]);
  }

  // ── Work Center Blocks ─────────────────────────────────────────────────

  async listBlocks(ctx: CatalogContext, query: ListWorkCenterBlocksQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const params: unknown[] = [query.work_center_id];
    const where = [`work_center_id = $1`];
    if (query.from) { params.push(query.from); where.push(`block_end >= $${params.length}`); }
    if (query.to) { params.push(query.to); where.push(`block_start <= $${params.length}`); }
    const rows = await conn.query(
      `SELECT * FROM mrp_work_center_blocks WHERE ${where.join(' AND ')} ORDER BY block_start`,
      params,
    );
    return rows;
  }

  async createBlock(ctx: CatalogContext, dto: CreateWorkCenterBlockDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_work_center_blocks
         (work_center_id, block_start, block_end, reason, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [dto.work_center_id, dto.block_start, dto.block_end, dto.reason ?? null, companyId, branchId],
    );
    return row;
  }

  async deleteBlock(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    await conn.query(`DELETE FROM mrp_work_center_blocks WHERE id = $1`, [id]);
  }

  // ── Gantt: list scheduled operations ───────────────────────────────────

  async listSchedule(ctx: CatalogContext, query: ScheduleQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'so', params.length + 1);

    if (f) { where.push(f.sql); params.push(f.param); }
    params.push(query.start); where.push(`so.scheduled_end >= $${params.length}`);
    params.push(query.end); where.push(`so.scheduled_start <= $${params.length}`);
    if (query.work_center_id) { params.push(query.work_center_id); where.push(`so.work_center_id = $${params.length}`); }
    if (query.mo_id) { params.push(query.mo_id); where.push(`so.mo_id = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await conn.query(
      `SELECT so.*,
              wo.name AS work_order_name, wo.state AS work_order_state,
              wc.name AS work_center_name, wc.color AS work_center_color,
              mo.name AS mo_name, p.name AS product_name
         FROM mrp_scheduled_operations so
         JOIN mrp_work_orders wo ON wo.id = so.work_order_id
         JOIN mrp_work_centers wc ON wc.id = so.work_center_id
         JOIN mrp_manufacturing_orders mo ON mo.id = so.mo_id
         JOIN products p ON p.id = mo.product_id
       ${w}
       ORDER BY so.scheduled_start`,
      params,
    );
    return rows;
  }

  // ── Auto-schedule an MO ────────────────────────────────────────────────

  async scheduleMo(ctx: CatalogContext, dto: ScheduleMoDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [mo] = await conn.query(
      `SELECT mo.id, mo.quantity, mo.bom_id, mo.state, mo.date_planned
         FROM mrp_manufacturing_orders mo WHERE mo.id = $1`,
      [dto.mo_id],
    );
    if (!mo) throw new BadRequestException('Manufacturing order not found');
    if (mo.state === 'cancelled' || mo.state === 'done') {
      throw new BadRequestException('Cannot schedule a cancelled or done order');
    }

    const workOrders: Row[] = await conn.query(
      `SELECT wo.id, wo.operation_id, wo.work_center_id, wo.state,
              op.duration, op.duration_per_unit, op.sequence
         FROM mrp_work_orders wo
         JOIN mrp_bom_operations op ON op.id = wo.operation_id
        WHERE wo.mo_id = $1
        ORDER BY op.sequence, wo.created_at`,
      [dto.mo_id],
    );

    if (!workOrders.length) {
      throw new BadRequestException('No work orders found for this manufacturing order');
    }

    await conn.query(`DELETE FROM mrp_scheduled_operations WHERE mo_id = $1 AND locked = false`, [dto.mo_id]);

    const direction = dto.direction ?? 'forward';
    const anchor = dto.anchor_date
      ? new Date(dto.anchor_date)
      : mo.date_planned
        ? new Date(mo.date_planned as string)
        : new Date();

    const moQty = Number(mo.quantity);
    const ops = direction === 'backward' ? [...workOrders].reverse() : workOrders;
    let cursor = new Date(anchor);

    const scheduled: Row[] = [];

    for (const wo of ops) {
      const wcId = wo.work_center_id as string;
      const durationFixed = Number(wo.duration ?? 0);
      const durationPerUnit = Number(wo.duration_per_unit ?? 0);
      const totalMinutes = durationFixed + durationPerUnit * moQty;

      const slots = await this.getAvailableSlots(conn, wcId, cursor, totalMinutes, direction);

      let remaining = totalMinutes;
      let opStart: Date | null = null;
      let opEnd: Date | null = null;

      for (const slot of slots) {
        if (remaining <= 0) break;
        const slotMinutes = (slot.end.getTime() - slot.start.getTime()) / 60000;
        const effectiveMinutes = slotMinutes * (slot.capacityPct / 100);
        const used = Math.min(remaining, effectiveMinutes);

        if (!opStart) opStart = slot.start;
        const usedWall = used / (slot.capacityPct / 100);
        opEnd = new Date(slot.start.getTime() + usedWall * 60000);
        remaining -= used;
      }

      if (!opStart || !opEnd) {
        throw new BadRequestException(`Could not find enough capacity for work center ${wcId}`);
      }

      if (direction === 'backward') {
        [opStart, opEnd] = [opEnd, opStart];
      }
      if (opStart > opEnd) {
        [opStart, opEnd] = [opEnd, opStart];
      }

      const [row] = await conn.query(
        `INSERT INTO mrp_scheduled_operations
           (work_order_id, mo_id, work_center_id, scheduled_start, scheduled_end,
            duration_minutes, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
        [
          wo.id, dto.mo_id, wcId,
          opStart.toISOString(), opEnd.toISOString(),
          totalMinutes, companyId, branchId,
        ],
      );
      scheduled.push(row);

      cursor = direction === 'backward' ? opStart : opEnd;
    }

    this.logger.log(`Scheduled ${scheduled.length} operations for MO ${dto.mo_id}`);
    return scheduled;
  }

  // ── Manual move (Gantt drag) ───────────────────────────────────────────

  async moveOperation(ctx: CatalogContext, id: string, dto: MoveOperationDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [op] = await conn.query(`SELECT * FROM mrp_scheduled_operations WHERE id = $1`, [id]);
    if (!op) throw new BadRequestException('Scheduled operation not found');
    if (op.locked) throw new BadRequestException('Operation is locked');

    const start = new Date(dto.scheduled_start);
    const end = new Date(dto.scheduled_end);
    const duration = (end.getTime() - start.getTime()) / 60000;

    const [row] = await conn.query(
      `UPDATE mrp_scheduled_operations
         SET scheduled_start = $2, scheduled_end = $3, duration_minutes = $4, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, start.toISOString(), end.toISOString(), duration],
    );
    return row;
  }

  async lockOperation(ctx: CatalogContext, id: string, dto: LockOperationDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [row] = await conn.query(
      `UPDATE mrp_scheduled_operations SET locked = $2, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, dto.locked],
    );
    if (!row) throw new BadRequestException('Scheduled operation not found');
    return row;
  }

  // ── Availability helpers ───────────────────────────────────────────────

  private async getAvailableSlots(
    conn: Queryable, workCenterId: string, from: Date, neededMinutes: number, direction: string,
  ): Promise<TimeSlot[]> {
    const horizon = new Date(from.getTime() + (direction === 'backward' ? -30 : 30) * 86400000);
    const rangeStart = direction === 'backward' ? horizon : from;
    const rangeEnd = direction === 'backward' ? from : horizon;

    const calendars: Row[] = await conn.query(
      `SELECT day_of_week, start_time, end_time, capacity_pct
         FROM mrp_work_center_calendars WHERE work_center_id = $1 ORDER BY day_of_week`,
      [workCenterId],
    );

    const blocks: Row[] = await conn.query(
      `SELECT block_start, block_end FROM mrp_work_center_blocks
        WHERE work_center_id = $1 AND block_end >= $2 AND block_start <= $3`,
      [workCenterId, rangeStart.toISOString(), rangeEnd.toISOString()],
    );

    const existing: Row[] = await conn.query(
      `SELECT scheduled_start, scheduled_end FROM mrp_scheduled_operations
        WHERE work_center_id = $1 AND scheduled_end >= $2 AND scheduled_start <= $3 AND locked = true`,
      [workCenterId, rangeStart.toISOString(), rangeEnd.toISOString()],
    );

    const calMap = new Map<number, { start: string; end: string; cap: number }>();
    for (const c of calendars) {
      calMap.set(Number(c.day_of_week), {
        start: c.start_time as string,
        end: c.end_time as string,
        cap: Number(c.capacity_pct),
      });
    }

    const defaultCal = { start: '08:00', end: '17:00', cap: 100 };

    const slots: TimeSlot[] = [];
    let day = new Date(rangeStart);
    day.setHours(0, 0, 0, 0);

    while (day <= rangeEnd) {
      const dow = day.getDay();
      const cal = calMap.get(dow) ?? defaultCal;
      const [sh, sm] = cal.start.split(':').map(Number);
      const [eh, em] = cal.end.split(':').map(Number);

      const slotStart = new Date(day);
      slotStart.setHours(sh, sm, 0, 0);
      const slotEnd = new Date(day);
      slotEnd.setHours(eh, em, 0, 0);

      if (slotEnd > slotStart) {
        const isBlocked = blocks.some((b) => {
          const bs = new Date(b.block_start as string);
          const be = new Date(b.block_end as string);
          return bs < slotEnd && be > slotStart;
        });

        const isOccupied = existing.some((e) => {
          const es = new Date(e.scheduled_start as string);
          const ee = new Date(e.scheduled_end as string);
          return es < slotEnd && ee > slotStart;
        });

        if (!isBlocked && !isOccupied) {
          slots.push({ start: slotStart, end: slotEnd, capacityPct: cal.cap });
        }
      }

      day = new Date(day.getTime() + 86400000);
    }

    if (direction === 'backward') slots.reverse();
    return slots;
  }
}
