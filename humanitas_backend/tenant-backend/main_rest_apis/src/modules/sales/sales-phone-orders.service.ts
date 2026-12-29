import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter, defaultRecordCompany, defaultRecordBranch, isVisible,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CreatePhoneOrderDto, ListPhoneOrdersDto, UpdatePhoneOrderDto } from './sales-phone-orders.dto';

type Row = Record<string, any>;
const VALID_TRANSITIONS: Record<string, string[]> = {
  draft: ['confirmed', 'cancelled'],
  confirmed: ['converted', 'cancelled'],
  converted: [],
  cancelled: ['draft'],
};

@Injectable()
export class SalesPhoneOrdersService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
  ) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  async list(ctx: CatalogContext, q: ListPhoneOrdersDto) {
    const { conn, scope } = await this.open(ctx);
    const page = Math.max(1, q.page ?? 1);
    const limit = Math.min(100, Math.max(1, q.limit ?? 40));
    const offset = (page - 1) * limit;

    const params: any[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'po', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }

    if (q.state) { params.push(q.state); where.push(`po.state = $${params.length}`); }
    if (q.date_from) { params.push(q.date_from); where.push(`po.created_at >= $${params.length}::date`); }
    if (q.date_to) { params.push(q.date_to); where.push(`po.created_at < ($${params.length}::date + 1)`); }
    if (q.search) { params.push(`%${q.search}%`); where.push(`(po.notes ILIKE $${params.length} OR po.transcript ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [{ count }] = await conn.query(`SELECT count(*)::int AS count FROM sales_phone_orders po ${w}`, params);
    params.push(limit, offset);
    const data: Row[] = await conn.query(
      `SELECT po.*, o.name AS order_name, u.first_name || ' ' || u.last_name AS created_by_name
       FROM sales_phone_orders po
       LEFT JOIN sales_orders o ON o.id = po.order_id
       LEFT JOIN users u ON u.id = po.created_by
       ${w} ORDER BY po.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    return { data, meta: { total: count, page, limit } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [po] = await conn.query(
      `SELECT po.*, o.name AS order_name, o.state AS order_state
       FROM sales_phone_orders po LEFT JOIN sales_orders o ON o.id = po.order_id
       WHERE po.id = $1`,
      [id],
    );
    if (!po || !isVisible(scope, po.company_id, po.branch_id)) throw new NotFoundException('Phone order not found');
    return po;
  }

  async create(ctx: CatalogContext, dto: CreatePhoneOrderDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = defaultRecordCompany(scope);
    const branchId = defaultRecordBranch(scope);

    const [po] = await conn.query(
      `INSERT INTO sales_phone_orders (call_id, transcript, notes, state, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, 'draft', $4, $5, $6) RETURNING *`,
      [dto.call_id ?? null, dto.transcript ?? null, dto.notes ?? null, companyId, branchId, ctx.user?.sub],
    );

    await this.timeline.record(ctx.tenantId, {
      entityType: 'phone_order', entityId: po.id, eventType: 'created', moduleKey: 'sales',
      summary: 'Phone order created from call', actorId: ctx.user?.sub, client: ctx.client,
    });

    return po;
  }

  async update(ctx: CatalogContext, id: string, dto: UpdatePhoneOrderDto) {
    const { conn, scope } = await this.open(ctx);
    const [po] = await conn.query(`SELECT * FROM sales_phone_orders WHERE id = $1`, [id]);
    if (!po || !isVisible(scope, po.company_id, po.branch_id)) throw new NotFoundException('Phone order not found');

    if (dto.state && dto.state !== po.state) {
      const allowed = VALID_TRANSITIONS[po.state] ?? [];
      if (!allowed.includes(dto.state)) {
        throw new BadRequestException(`Cannot move from "${po.state}" to "${dto.state}"`);
      }
    }

    const sets: string[] = [];
    const params: any[] = [id];

    const field = (key: string, val: any) => {
      if (val !== undefined) { params.push(val); sets.push(`${key} = $${params.length}`); }
    };
    field('transcript', dto.transcript);
    field('notes', dto.notes);
    field('state', dto.state);

    if (sets.length) {
      sets.push('updated_at = now()');
      await conn.query(`UPDATE sales_phone_orders SET ${sets.join(', ')} WHERE id = $1`, params);
    }

    return this.get(ctx, id);
  }

  async linkToOrder(ctx: CatalogContext, id: string, orderId: string) {
    const { conn, scope } = await this.open(ctx);
    const [po] = await conn.query(`SELECT * FROM sales_phone_orders WHERE id = $1`, [id]);
    if (!po || !isVisible(scope, po.company_id, po.branch_id)) throw new NotFoundException('Phone order not found');

    const [order] = await conn.query(`SELECT id, name FROM sales_orders WHERE id = $1`, [orderId]);
    if (!order) throw new NotFoundException('Sales order not found');

    await conn.query(
      `UPDATE sales_phone_orders SET order_id = $2, state = 'converted', updated_at = now() WHERE id = $1`,
      [id, orderId],
    );

    await this.timeline.record(ctx.tenantId, {
      entityType: 'phone_order', entityId: id, eventType: 'stage_changed', moduleKey: 'sales',
      summary: `Phone order linked to ${order.name}`, actorId: ctx.user?.sub, client: ctx.client,
    });

    return { linked: true, order_id: orderId, order_name: order.name };
  }

  async requestAiDraft(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [po] = await conn.query(`SELECT * FROM sales_phone_orders WHERE id = $1`, [id]);
    if (!po || !isVisible(scope, po.company_id, po.branch_id)) throw new NotFoundException('Phone order not found');

    await conn.query(
      `UPDATE sales_phone_orders SET ai_draft = jsonb_build_object('status', 'requested', 'requested_at', now()::text), updated_at = now() WHERE id = $1`,
      [id],
    );

    return { requested: true };
  }
}
