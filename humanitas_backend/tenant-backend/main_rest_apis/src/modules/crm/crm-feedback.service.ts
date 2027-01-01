import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter } from '../../common/records/record-scope';
import { CrmBase, ENTITY } from './crm.base';

@Injectable()
export class CrmFeedbackService extends CrmBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  private scoped(scope: Parameters<typeof companyFilter>[0], alias: string, q: { from?: string; to?: string }, dateCol?: string) {
    const params: unknown[] = [];
    const parts: string[] = [];
    const f = companyFilter(scope, alias, 1);
    if (f) { params.push(f.param); parts.push(f.sql); }
    if (dateCol && q.from) parts.push(`${dateCol} >= $${params.push(q.from)}::date`);
    if (dateCol && q.to) parts.push(`${dateCol} < $${params.push(q.to)}::date + 1`);
    return { params, sql: parts.length ? ` AND ${parts.join(' AND ')}` : '' };
  }

  async list(ctx: CatalogContext, q: { page?: number; limit?: number; feedback_type?: string; contact_id?: string; from?: string; to?: string }) {
    const { conn, scope } = await this.open(ctx);
    const page = Math.max(1, q.page ?? 1);
    const limit = Math.min(100, Math.max(1, q.limit ?? 40));
    const offset = (page - 1) * limit;

    const params: unknown[] = [];
    const where: string[] = ['f.is_active'];
    const cf = companyFilter(scope, 'f', params.length + 1);
    if (cf?.param) { params.push(cf.param); where.push(cf.sql); }
    if (q.feedback_type) where.push(`f.feedback_type = $${params.push(q.feedback_type)}`);
    if (q.contact_id) where.push(`f.contact_id = $${params.push(q.contact_id)}`);
    if (q.from) where.push(`f.created_at >= $${params.push(q.from)}::date`);
    if (q.to) where.push(`f.created_at < $${params.push(q.to)}::date + 1`);

    const w = where.join(' AND ');
    const filterParams = [...params];
    const lim = params.push(limit);
    const off = params.push(offset);
    const rows = await conn.query(
      `SELECT f.id, f.contact_id, f.complaint_id, f.feedback_type, f.score, f.comment,
              f.submitted_by_name, f.submitted_by_email, f.created_at,
              c.name AS contact_name
         FROM crm_feedback f
         LEFT JOIN contacts c ON c.id = f.contact_id
        WHERE ${w}
        ORDER BY f.created_at DESC LIMIT $${lim} OFFSET $${off}`,
      params,
    );

    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM crm_feedback f WHERE ${w}`,
      filterParams,
    );

    return { items: rows, page, limit, total };
  }

  async create(ctx: CatalogContext, dto: {
    contact_id?: string; complaint_id?: string; feedback_type?: string;
    score?: number; comment?: string; submitted_by_name?: string; submitted_by_email?: string;
  }) {
    const { conn } = await this.open(ctx);
    if (dto.score != null && (!Number.isInteger(dto.score) || dto.score < 0 || dto.score > 10)) throw new BadRequestException('Score must be a whole number from 0 to 10');

    const [row] = await conn.query(
      `INSERT INTO crm_feedback (contact_id, complaint_id, feedback_type, score, comment, submitted_by_name, submitted_by_email, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, created_at`,
      [dto.contact_id ?? null, dto.complaint_id ?? null, dto.feedback_type ?? 'general',
       dto.score ?? null, dto.comment ?? null, dto.submitted_by_name ?? null, dto.submitted_by_email ?? null, ctx.user?.sub],
    );
    if (dto.contact_id) {
      this.record(ctx, ENTITY.contact, dto.contact_id, 'interaction', `Feedback submitted (${dto.feedback_type ?? 'general'}, score: ${dto.score ?? 'n/a'})`);
    }
    return row;
  }

  async remove(ctx: CatalogContext, id: string) {
    const { conn } = await this.open(ctx);
    const [row] = await conn.query(
      `UPDATE crm_feedback SET is_active = false, updated_at = now(), updated_by = $2 WHERE id = $1 AND is_active RETURNING id, contact_id`,
      [id, ctx.user?.sub],
    );
    if (!row) throw new BadRequestException('Feedback not found');
    return { ok: true };
  }

  async summary(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.open(ctx);

    const p1 = this.scoped(scope, 'f', q, 'f.created_at');
    const byType = await conn.query(
      `SELECT f.feedback_type AS type, count(*)::int AS total,
              COALESCE(avg(f.score), 0)::float AS avg_score,
              count(*) FILTER (WHERE f.score >= 9)::int AS promoters,
              count(*) FILTER (WHERE f.score <= 6)::int AS detractors
         FROM crm_feedback f WHERE f.is_active${p1.sql}
        GROUP BY f.feedback_type ORDER BY total DESC`,
      p1.params,
    );

    const p2 = this.scoped(scope, 'f', q, 'f.created_at');
    const [overall] = await conn.query(
      `SELECT count(*)::int AS total,
              COALESCE(avg(f.score), 0)::float AS avg_score,
              count(*) FILTER (WHERE f.score IS NOT NULL)::int AS scored,
              count(*) FILTER (WHERE f.score >= 9)::int AS promoters,
              count(*) FILTER (WHERE f.score BETWEEN 7 AND 8)::int AS passives,
              count(*) FILTER (WHERE f.score <= 6)::int AS detractors
         FROM crm_feedback f WHERE f.is_active${p2.sql}`,
      p2.params,
    );

    const scored = overall?.scored ?? 0;
    const nps = scored > 0
      ? Math.round(((overall.promoters - overall.detractors) / scored) * 100)
      : null;

    return { byType, overall: { ...overall, nps } };
  }
}
