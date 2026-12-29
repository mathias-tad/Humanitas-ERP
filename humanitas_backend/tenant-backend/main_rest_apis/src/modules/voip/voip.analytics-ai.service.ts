import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter,
  resolveCompanyScope,
  type CompanyScope,
  type Queryable,
} from '../../common/records/record-scope';

type Row = Record<string, any>;

@Injectable()
export class VoipAnalyticsAiService {
  constructor(
    private readonly db: DatabaseService,
    @Optional() private readonly timeline?: ActivityTimelineService,
  ) {}

  private async conn(tenantId: string): Promise<Queryable> {
    return (await this.db.getTenantConnectionById(tenantId)) as unknown as Queryable;
  }

  private async scope(conn: Queryable, ctx: CatalogContext): Promise<CompanyScope> {
    return resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
  }

  /**
   * Usage metering per tenant (minutes per provider, recording storage bytes, AI minutes) for billing.
   */
  async getMetering(ctx: CatalogContext, from?: string, to?: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [from ?? null, to ?? null];
    const cf = companyFilter(scope, 'vc', 3);
    if (cf) params.push(cf.param);

    const byProvider: Row[] = await conn.query(
      `SELECT COALESCE(vc.provider, 'sip_webrtc') AS provider,
              COUNT(*)::int AS calls,
              ROUND(COALESCE(SUM(vc.duration_seconds), 0) / 60.0, 2)::numeric AS minutes,
              ROUND(COALESCE(SUM(vc.provider_cost), 0), 4)::numeric AS total_cost,
              ROUND(COALESCE(SUM(vc.ai_minutes), 0), 2)::numeric AS ai_minutes
       FROM voip_calls vc
       WHERE ($1::date IS NULL OR vc.started_at::date >= $1::date)
         AND ($2::date IS NULL OR vc.started_at::date <= $2::date)
         ${cf ? `AND ${cf.sql}` : ''}
       GROUP BY COALESCE(vc.provider, 'sip_webrtc')
       ORDER BY minutes DESC`,
      params,
    );

    const recParams: unknown[] = [];
    const rcf = companyFilter(scope, 'vr', 1);
    if (rcf) recParams.push(rcf.param);
    const [storage] = await conn.query(
      `SELECT COUNT(*)::int AS recording_count,
              COALESCE(SUM(vr.size_bytes), 0)::bigint AS recording_bytes
       FROM voip_recordings vr
       WHERE vr.deleted_at IS NULL ${rcf ? `AND ${rcf.sql}` : ''}`,
      recParams,
    );

    const totalMinutes = byProvider.reduce((s, r) => s + Number(r.minutes || 0), 0);
    const totalAiMinutes = byProvider.reduce((s, r) => s + Number(r.ai_minutes || 0), 0);
    const totalCost = byProvider.reduce((s, r) => s + Number(r.total_cost || 0), 0);

    return {
      by_provider: byProvider,
      total_minutes: Number(totalMinutes.toFixed(2)),
      total_ai_minutes: Number(totalAiMinutes.toFixed(2)),
      total_cost: Number(totalCost.toFixed(4)),
      recording_count: Number(storage?.recording_count ?? 0),
      recording_bytes: Number(storage?.recording_bytes ?? 0),
    };
  }

  /**
   * Extended KPIs: First-Call Resolution (FCR), abandonment rate, and provider cost breakdown.
   */
  async getExtendedKpis(ctx: CatalogContext, from?: string, to?: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [from ?? null, to ?? null];
    const cf = companyFilter(scope, 'vc', 3);
    if (cf) params.push(cf.param);

    const [row] = await conn.query(
      `SELECT
         COUNT(*) FILTER (WHERE vc.status = 'answered')::int AS answered,
         COUNT(*) FILTER (WHERE vc.status = 'abandoned')::int AS abandoned,
         COUNT(*)::int AS total,
         COUNT(*) FILTER (
           WHERE vc.status = 'answered'
             AND vc.contact_id IS NOT NULL
             AND NOT EXISTS (
               SELECT 1 FROM voip_calls vc2
               WHERE vc2.contact_id = vc.contact_id
                 AND vc2.id <> vc.id
                 AND vc2.started_at > vc.started_at
                 AND vc2.started_at <= vc.started_at + interval '24 hours'
             )
         )::int AS fcr_resolved
       FROM voip_calls vc
       WHERE ($1::date IS NULL OR vc.started_at::date >= $1::date)
         AND ($2::date IS NULL OR vc.started_at::date <= $2::date)
         ${cf ? `AND ${cf.sql}` : ''}`,
      params,
    );

    const answered = Number(row?.answered ?? 0);
    const total = Number(row?.total ?? 0);
    const abandoned = Number(row?.abandoned ?? 0);
    const fcrResolved = Number(row?.fcr_resolved ?? 0);

    return {
      fcr_percent: answered > 0 ? Math.round((fcrResolved / answered) * 100) : 100,
      abandonment_percent: total > 0 ? Math.round((abandoned / total) * 100) : 0,
      answered,
      abandoned,
      total,
    };
  }

  /**
   * Post-call AI summary, sentiment & action items persisted on the call + timeline.
   */
  async saveAiInsights(
    ctx: CatalogContext,
    callId: string,
    input: {
      transcript: string;
      summary?: string;
      sentiment?: 'positive' | 'neutral' | 'negative';
      action_items?: string[];
      ai_minutes?: number;
    },
  ) {
    const conn = await this.conn(ctx.tenantId);
    const [existing] = await conn.query(`SELECT * FROM voip_calls WHERE id = $1::uuid`, [callId]);
    if (!existing) throw new NotFoundException('Call not found');

    const summary = input.summary?.trim() || input.transcript.trim().slice(0, 240);
    const sentiment = input.sentiment || 'neutral';
    const actionItems = input.action_items ?? [];
    const aiMinutes = input.ai_minutes ?? Number(((existing.duration_seconds || 60) / 60).toFixed(2));

    const [updated] = await conn.query(
      `UPDATE voip_calls SET
         ai_transcript = $2,
         ai_summary = $3,
         ai_sentiment = $4,
         ai_action_items = $5::jsonb,
         ai_minutes = $6,
         updated_at = now()
       WHERE id = $1::uuid RETURNING *`,
      [callId, input.transcript, summary, sentiment, JSON.stringify(actionItems), aiMinutes],
    );

    if (this.timeline && existing.contact_id) {
      await this.timeline
        .record(ctx.tenantId, {
          entityType: 'contact',
          entityId: String(existing.contact_id),
          eventType: 'interaction',
          moduleKey: 'voip',
          actorId: ctx.user?.sub ?? null,
          summary: `AI Call Summary (${sentiment}): ${summary}`,
          payload: { call_id: callId, direction: existing.direction, channel: 'voip', action_items: actionItems },
        })
        .catch(() => {});
    }

    return updated;
  }

  /**
   * Live Agent Copilot guidance based on recent caller utterance.
   */
  getCopilotGuidance(utterance: string) {
    const lower = utterance.toLowerCase();
    const suggestions: string[] = [];
    if (lower.includes('price') || lower.includes('cost') || lower.includes('ዋጋ')) {
      suggestions.push('Quote current catalog price from Products and mention applicable volume discounts.');
    }
    if (lower.includes('delivery') || lower.includes('order') || lower.includes('ትዕዛዝ')) {
      suggestions.push('Check Sales Order / Delivery ETA in the right-hand RecordDrawer.');
    }
    if (lower.includes('invoice') || lower.includes('payment') || lower.includes('ክፍያ')) {
      suggestions.push('Verify invoice balance and offer Telebirr or M-Pesa payment link.');
    }
    if (!suggestions.length) {
      suggestions.push('Confirm caller identity, summarize their request, and select a wrap-up code after the call.');
    }
    return { suggestions, sentiment_hint: lower.includes('angry') || lower.includes('late') ? 'attention' : 'neutral' };
  }
}
