import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import { assertCompanyAssignable, companyFilter, defaultRecordCompany, defaultRecordBranch, isVisible, assertBranchAssignable, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import { CrmBase, blankToNull, setClause } from './crm.base';

export const COMPLAINT_STATUSES = ['open', 'in_progress', 'resolved', 'closed', 'reopened'] as const;
export const COMPLAINT_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;

const COMPLAINT_SQL = `
  SELECT c.*, ct.name AS contact_name, u.full_name AS assigned_to_name, t.name AS team_name,
         rb.full_name AS resolved_by_name
    FROM crm_complaints c
    LEFT JOIN contacts ct ON ct.id = c.contact_id
    LEFT JOIN users u ON u.id = c.assigned_to
    LEFT JOIN crm_teams t ON t.id = c.team_id
    LEFT JOIN users rb ON rb.id = c.resolved_by`;

const ENTITY_TYPE = 'crm_complaint';

/** Complaints and service requests (CRM 1.8). */
@Injectable()
export class CrmComplaintsService extends CrmBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  async list(ctx: CatalogContext, q: {
    q?: string; status?: string; priority?: string; assigned_to?: string; contact_id?: string;
    request_type?: string; page?: number; limit?: number; archived?: string;
  }) {
    const { conn, scope } = await this.open(ctx);
    const where: string[] = [q.archived === 'archived' ? 'NOT c.is_active' : 'c.is_active'];
    const params: unknown[] = [];
    if (q.q?.trim()) {
      params.push(`%${q.q.trim().toLowerCase().replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`);
      where.push(`(lower(c.subject) LIKE $${params.length} OR lower(c.code) LIKE $${params.length} OR lower(COALESCE(c.description, '')) LIKE $${params.length})`);
    }
    if (q.status) where.push(`c.status = $${params.push(q.status)}`);
    if (q.priority) where.push(`c.priority = $${params.push(q.priority)}`);
    if (q.request_type) where.push(`c.request_type = $${params.push(q.request_type)}`);
    if (q.assigned_to) {
      const uid = q.assigned_to === 'me' ? ctx.user?.sub : q.assigned_to;
      where.push(`c.assigned_to = $${params.push(uid)}`);
    }
    if (q.contact_id) where.push(`c.contact_id = $${params.push(q.contact_id)}`);
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM crm_complaints c ${w}`, params);
    const data = await conn.query(
      `${COMPLAINT_SQL} ${w} ORDER BY CASE c.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, c.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    return this.findVisible(conn, scope, id);
  }

  async create(ctx: CatalogContext, dto: {
    subject: string; description?: string; priority?: string; due_date?: string;
    contact_id?: string; assigned_to?: string; team_id?: string; tags?: string[];
    reported_by_name?: string; reported_by_email?: string; reported_by_phone?: string;
    related_type?: string; related_id?: string; request_type?: string;
    company_id?: string; branch_id?: string;
  }) {
    const { conn, scope } = await this.open(ctx);
    const companyId = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, companyId);
    const branchId = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branchId);
    if (dto.assigned_to) await this.checkUser(conn, dto.assigned_to, 'assignee');
    const reqType = dto.request_type === 'service_request' ? 'service_request' : 'complaint';
    const [row] = await conn.query(
      `INSERT INTO crm_complaints (subject, description, priority, due_date, contact_id, assigned_to, team_id, tags,
                                   reported_by_user, reported_by_name, reported_by_email, reported_by_phone,
                                   related_type, related_id, request_type, company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $18) RETURNING id`,
      [dto.subject.trim(), blankToNull(dto.description) ?? null, dto.priority ?? 'medium', dto.due_date ?? null,
        dto.contact_id ?? null, dto.assigned_to ?? null, dto.team_id ?? null, dto.tags ?? [],
        ctx.user?.sub ?? null, blankToNull(dto.reported_by_name) ?? null, blankToNull(dto.reported_by_email) ?? null, blankToNull(dto.reported_by_phone) ?? null,
        dto.related_type ?? null, dto.related_id ?? null, reqType, companyId ?? null, branchId ?? null, ctx.user?.sub ?? null],
    );
    const label = reqType === 'service_request' ? 'Service request' : 'Complaint';
    await this.record(ctx, ENTITY_TYPE, row.id, 'created', `${label} "${dto.subject.trim()}" opened`);
    return this.get(ctx, row.id);
  }

  async update(ctx: CatalogContext, id: string, dto: Partial<{
    subject: string; description: string; priority: string; due_date: string;
    contact_id: string; assigned_to: string; team_id: string; tags: string[];
    status: string;
  }>) {
    const { conn, scope } = await this.open(ctx);
    const before = await this.findVisible(conn, scope, id);
    if (dto.assigned_to) await this.checkUser(conn, dto.assigned_to, 'assignee');

    // Status transitions.
    if (dto.status && dto.status !== before.status) {
      const valid = this.validTransitions(before.status);
      if (!valid.includes(dto.status)) throw new BadRequestException(`Cannot change from ${before.status} to ${dto.status}`);
    }

    const row: Record<string, unknown> = {
      ...dto, subject: dto.subject?.trim(), description: dto.description !== undefined ? blankToNull(dto.description) : undefined,
    };
    const set = setClause(row, ['subject', 'description', 'priority', 'due_date', 'contact_id', 'assigned_to', 'team_id', 'tags', 'status']);
    if (!set.present.length) return before;
    await conn.query(
      `UPDATE crm_complaints SET ${set.sql}, updated_by = $${set.params.length + 1}, updated_at = now() WHERE id = $${set.params.length + 2}`,
      [...set.params, ctx.user?.sub ?? null, id],
    );
    const after = await this.findVisible(conn, scope, id);
    if (dto.status && dto.status !== before.status) {
      await this.record(ctx, ENTITY_TYPE, id, 'stage_changed', `Status changed: ${before.status} → ${dto.status}`);
    }
    return after;
  }

  async resolve(ctx: CatalogContext, id: string, dto: { resolution_notes?: string }) {
    const { conn, scope } = await this.open(ctx);
    const complaint = await this.findVisible(conn, scope, id);
    if (complaint.status === 'closed') throw new BadRequestException('This request is already closed');
    await conn.query(
      `UPDATE crm_complaints SET status = 'resolved', resolution_notes = $1, resolved_at = now(), resolved_by = $2, updated_by = $2, updated_at = now() WHERE id = $3`,
      [blankToNull(dto.resolution_notes) ?? null, ctx.user?.sub ?? null, id],
    );
    await this.record(ctx, ENTITY_TYPE, id, 'stage_changed', `Resolved${dto.resolution_notes?.trim() ? `: ${dto.resolution_notes.trim()}` : ''}`);
    return this.get(ctx, id);
  }

  async close(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const complaint = await this.findVisible(conn, scope, id);
    if (complaint.status !== 'resolved') throw new BadRequestException('Resolve the request before closing it');
    await conn.query(
      `UPDATE crm_complaints SET status = 'closed', closed_at = now(), updated_by = $1, updated_at = now() WHERE id = $2`,
      [ctx.user?.sub ?? null, id],
    );
    await this.record(ctx, ENTITY_TYPE, id, 'stage_changed', 'Closed');
    return this.get(ctx, id);
  }

  async reopen(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const complaint = await this.findVisible(conn, scope, id);
    if (complaint.status !== 'resolved' && complaint.status !== 'closed') throw new BadRequestException('Only resolved or closed requests can be reopened');
    await conn.query(
      `UPDATE crm_complaints SET status = 'reopened', resolved_at = NULL, resolved_by = NULL, closed_at = NULL, updated_by = $1, updated_at = now() WHERE id = $2`,
      [ctx.user?.sub ?? null, id],
    );
    await this.record(ctx, ENTITY_TYPE, id, 'stage_changed', 'Reopened');
    return this.get(ctx, id);
  }

  async rate(ctx: CatalogContext, id: string, dto: { rating: number; comment?: string }) {
    const { conn, scope } = await this.open(ctx);
    const complaint = await this.findVisible(conn, scope, id);
    if (complaint.status !== 'resolved' && complaint.status !== 'closed') throw new BadRequestException('Rate after the request is resolved');
    if (dto.rating < 1 || dto.rating > 5) throw new BadRequestException('Rating must be 1–5');
    await conn.query(
      `UPDATE crm_complaints SET satisfaction_rating = $1, satisfaction_comment = $2, rated_at = now(), updated_at = now() WHERE id = $3`,
      [dto.rating, blankToNull(dto.comment) ?? null, id],
    );
    return this.get(ctx, id);
  }

  async archive(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const complaint = await this.findVisible(conn, scope, id);
    await conn.query(`UPDATE crm_complaints SET is_active = false, updated_by = $1, updated_at = now() WHERE id = $2`, [ctx.user?.sub ?? null, id]);
    return { ...complaint, is_active: false };
  }

  async timelineFor(ctx: CatalogContext, id: string, opts: { limit?: number; before?: string }) {
    const { conn, scope } = await this.open(ctx);
    await this.findVisible(conn, scope, id);
    return this.timeline.list(ctx.tenantId, ENTITY_TYPE, id, opts);
  }

  async exportCsv(ctx: CatalogContext, q: { status?: string; priority?: string }): Promise<string> {
    const { conn, scope } = await this.open(ctx);
    const where: string[] = ['c.is_active'];
    const params: unknown[] = [];
    if (q.status) where.push(`c.status = $${params.push(q.status)}`);
    if (q.priority) where.push(`c.priority = $${params.push(q.priority)}`);
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const rows = await conn.query(`${COMPLAINT_SQL} WHERE ${where.join(' AND ')} ORDER BY c.created_at DESC LIMIT 50000`, params);
    const cols = ['code', 'subject', 'status', 'priority', 'contact_name', 'assigned_to_name', 'team_name', 'due_date', 'satisfaction_rating', 'created_at', 'resolved_at', 'closed_at'];
    const lines = [cols.join(',')];
    for (const r of rows) lines.push(cols.map((c) => csvCell(r[c])).join(','));
    return lines.join('\r\n');
  }

  /** Summary for the dashboard. */
  async summary(ctx: CatalogContext, requestType?: string) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = ['c.is_active'];
    const f = companyFilter(scope, 'c', 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (requestType) where.push(`c.request_type = $${params.push(requestType)}`);
    const w = where.join(' AND ');
    const [row] = await conn.query(
      `SELECT count(*) FILTER (WHERE c.status IN ('open', 'reopened'))::int AS open,
              count(*) FILTER (WHERE c.status = 'in_progress')::int AS in_progress,
              count(*) FILTER (WHERE c.status = 'resolved')::int AS resolved,
              count(*) FILTER (WHERE c.status = 'closed')::int AS closed,
              count(*) FILTER (WHERE c.due_date IS NOT NULL AND c.due_date < CURRENT_DATE AND c.status NOT IN ('resolved', 'closed'))::int AS overdue,
              round(avg(c.satisfaction_rating) FILTER (WHERE c.satisfaction_rating IS NOT NULL), 1)::float AS avg_satisfaction,
              count(*) FILTER (WHERE c.satisfaction_rating IS NOT NULL)::int AS rated_count
         FROM crm_complaints c WHERE ${w}`, params);
    return row ?? { open: 0, in_progress: 0, resolved: 0, closed: 0, overdue: 0, avg_satisfaction: null, rated_count: 0 };
  }

  private validTransitions(from: string): string[] {
    const map: Record<string, string[]> = {
      open: ['in_progress', 'resolved', 'closed'],
      in_progress: ['open', 'resolved'],
      resolved: ['closed', 'reopened'],
      closed: ['reopened'],
      reopened: ['in_progress', 'resolved'],
    };
    return map[from] ?? [];
  }

  private async findVisible(conn: Queryable, scope: CompanyScope, id: string) {
    const [row] = await conn.query(`${COMPLAINT_SQL} WHERE c.id = $1`, [id]);
    if (!row || !isVisible(scope, row.company_id, row.branch_id)) throw new NotFoundException('Service request not found');
    return row;
  }
}
