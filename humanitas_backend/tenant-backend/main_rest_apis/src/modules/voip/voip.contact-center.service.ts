import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { MessagingGateway } from '../messaging/messaging.gateway';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter,
  defaultRecordBranch,
  defaultRecordCompany,
  isVisible,
  resolveCompanyScope,
  type CompanyScope,
  type Queryable,
} from '../../common/records/record-scope';
import { normalizePhoneNumber, phoneMatchVariants } from './voip.phone';
import { VoipCallsService } from './voip.calls.service';
import type {
  AddDncDto,
  CreateCampaignDto,
  CreateWrapUpCodeDto,
  MonitorCallDto,
  UpdateCampaignDto,
} from './voip.dto';

type Row = Record<string, any>;

@Injectable()
export class VoipContactCenterService {
  constructor(
    private readonly db: DatabaseService,
    private readonly callsService: VoipCallsService,
    @Optional() private readonly gateway?: MessagingGateway,
  ) {}

  private async conn(tenantId: string): Promise<Queryable> {
    return (await this.db.getTenantConnectionById(tenantId)) as unknown as Queryable;
  }

  private async scope(conn: Queryable, ctx: CatalogContext): Promise<CompanyScope> {
    return resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
  }

  async getWallboard(ctx: CatalogContext) {
    const board = await this.callsService.getContactCenterBoard(ctx);
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);

    const params: unknown[] = [];
    const cf = companyFilter(scope, 'vc', 1);
    if (cf) params.push(cf.param);

    const [slaRow] = await conn
      .query(
        `SELECT
           COUNT(*) FILTER (WHERE vc.status = 'answered')::int AS answered,
           COUNT(*) FILTER (WHERE vc.status = 'answered' AND vc.wait_seconds <= 20)::int AS within_sla,
           COALESCE(MAX(EXTRACT(EPOCH FROM (now() - vc.started_at))) FILTER (WHERE vc.status = 'ringing'), 0)::int AS longest_waiting_seconds
         FROM voip_calls vc
         WHERE vc.started_at::date = CURRENT_DATE ${cf ? `AND ${cf.sql}` : ''}`,
        params,
      )
      .catch(() => [{ answered: 0, within_sla: 0, longest_waiting_seconds: 0 }]);

    const agentCounts = { available: 0, busy: 0, wrap_up: 0, offline: 0 };
    for (const a of board.agents ?? []) {
      const s = String(a.state || 'offline') as keyof typeof agentCounts;
      if (s in agentCounts) agentCounts[s]++;
    }

    const answered = Number(slaRow?.answered ?? 0);
    const withinSla = Number(slaRow?.within_sla ?? 0);
    const slaPct = answered > 0 ? Math.round((withinSla / answered) * 100) : 100;

    return {
      ...board,
      sla_percent: slaPct,
      longest_waiting_seconds: Number(slaRow?.longest_waiting_seconds ?? 0),
      agent_counts: agentCounts,
    };
  }

  /**
   * Supervisor live monitoring: listen, whisper, or barge into an active call.
   */
  async monitorCall(ctx: CatalogContext, callId: string, dto: MonitorCallDto) {
    const call = await this.callsService.getCall(ctx, callId);
    if (!['ringing', 'in_progress'].includes(String(call.status))) {
      throw new BadRequestException('Only active calls can be monitored');
    }
    const payload = {
      call_id: call.id,
      supervisor_id: ctx.user?.sub,
      mode: dto.mode,
      agent_user_id: call.user_id ?? null,
    };
    try {
      if (call.user_id) {
        this.gateway?.server?.to(`user:${ctx.tenantId}:${call.user_id}`).emit('voip:supervisor_monitor', payload);
      }
    } catch {
      // Gateway unavailable in tests
    }
    return { ok: true, ...payload };
  }

  // ── Wrap-up Codes ────────────────────────────────────────────────────────────

  async listWrapUpCodes(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [];
    const cf = companyFilter(scope, 'w', 1);
    if (cf) params.push(cf.param);
    return conn.query(
      `SELECT * FROM voip_wrap_up_codes w WHERE w.is_active = true ${cf ? `AND ${cf.sql}` : ''} ORDER BY w.label ASC`,
      params,
    );
  }

  async createWrapUpCode(ctx: CatalogContext, dto: CreateWrapUpCodeDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [row] = await conn.query(
      `INSERT INTO voip_wrap_up_codes (company_id, branch_id, code, label, category, requires_callback)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6) RETURNING *`,
      [
        defaultRecordCompany(scope),
        defaultRecordBranch(scope),
        dto.code.trim(),
        dto.label.trim(),
        dto.category ?? 'general',
        dto.requires_callback ?? false,
      ],
    );
    return row;
  }

  // ── Do-Not-Call (DNC) List ───────────────────────────────────────────────────

  async listDnc(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [];
    const cf = companyFilter(scope, 'd', 1);
    if (cf) params.push(cf.param);
    return conn.query(
      `SELECT * FROM voip_dnc_list d WHERE 1=1 ${cf ? `AND ${cf.sql}` : ''} ORDER BY d.created_at DESC LIMIT 200`,
      params,
    );
  }

  async addDnc(ctx: CatalogContext, dto: AddDncDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const norm = normalizePhoneNumber(dto.phone_number) || dto.phone_number.trim();
    const [row] = await conn.query(
      `INSERT INTO voip_dnc_list (company_id, branch_id, phone_number, normalized_number, reason, created_by)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::uuid)
       ON CONFLICT (normalized_number) DO UPDATE SET reason = COALESCE(EXCLUDED.reason, voip_dnc_list.reason)
       RETURNING *`,
      [defaultRecordCompany(scope), defaultRecordBranch(scope), dto.phone_number.trim(), norm, dto.reason ?? null, ctx.user?.sub ?? null],
    );
    return row;
  }

  async removeDnc(ctx: CatalogContext, id: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [existing] = await conn.query(`SELECT * FROM voip_dnc_list WHERE id = $1::uuid`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) {
      throw new NotFoundException('DNC entry not found');
    }
    await conn.query(`DELETE FROM voip_dnc_list WHERE id = $1::uuid`, [id]);
    return { deleted: true };
  }

  async isOnDnc(conn: Queryable, phone: string): Promise<boolean> {
    const variants = phoneMatchVariants(phone);
    if (!variants.length) return false;
    const rows: Row[] = await conn
      .query(
        `SELECT 1 FROM voip_dnc_list WHERE normalized_number = ANY($1::text[]) OR phone_number = ANY($1::text[]) LIMIT 1`,
        [variants],
      )
      .catch(() => []);
    return rows.length > 0;
  }

  // ── Outbound Campaigns (Preview & Power Dialing) ─────────────────────────────

  async listCampaigns(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [];
    const cf = companyFilter(scope, 'c', 1);
    if (cf) params.push(cf.param);
    return conn.query(
      `SELECT c.*,
              (SELECT COUNT(*)::int FROM voip_campaign_leads l WHERE l.campaign_id = c.id) AS total_leads,
              (SELECT COUNT(*)::int FROM voip_campaign_leads l WHERE l.campaign_id = c.id AND l.status = 'pending') AS pending_leads,
              (SELECT COUNT(*)::int FROM voip_campaign_leads l WHERE l.campaign_id = c.id AND l.status = 'dnc_skipped') AS dnc_skipped_leads
       FROM voip_campaigns c
       WHERE 1=1 ${cf ? `AND ${cf.sql}` : ''}
       ORDER BY c.created_at DESC`,
      params,
    );
  }

  async createCampaign(ctx: CatalogContext, dto: CreateCampaignDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const companyId = defaultRecordCompany(scope);
    const branchId = defaultRecordBranch(scope);

    const [campaign] = await conn.query(
      `INSERT INTO voip_campaigns (company_id, branch_id, name, mode, queue_id, script, created_by)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5::uuid, $6, $7::uuid) RETURNING *`,
      [companyId, branchId, dto.name.trim(), dto.mode ?? 'preview', dto.queue_id ?? null, dto.script ?? null, ctx.user?.sub ?? null],
    );

    for (const lead of dto.leads ?? []) {
      const norm = normalizePhoneNumber(lead.phone_number) || lead.phone_number.trim();
      const dnc = await this.isOnDnc(conn, norm);
      await conn.query(
        `INSERT INTO voip_campaign_leads (
           company_id, branch_id, campaign_id, contact_id, phone_number, normalized_number, contact_name, status
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7, $8)`,
        [
          companyId,
          branchId,
          campaign.id,
          lead.contact_id ?? null,
          lead.phone_number.trim(),
          norm,
          lead.contact_name ?? null,
          dnc ? 'dnc_skipped' : 'pending',
        ],
      );
    }
    return campaign;
  }

  async updateCampaign(ctx: CatalogContext, id: string, dto: UpdateCampaignDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [existing] = await conn.query(`SELECT * FROM voip_campaigns WHERE id = $1::uuid`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) {
      throw new NotFoundException('Campaign not found');
    }
    const [updated] = await conn.query(
      `UPDATE voip_campaigns SET
         status = COALESCE($2::varchar, status),
         script = COALESCE($3::text, script),
         updated_at = now()
       WHERE id = $1::uuid RETURNING *`,
      [id, dto.status ?? null, dto.script ?? null],
    );
    return updated;
  }

  /**
   * Advances preview or power dialing: picks the next pending lead, re-checks DNC,
   * and places the outbound call record (or skips if on DNC).
   */
  async dialNextCampaignLead(ctx: CatalogContext, campaignId: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [campaign] = await conn.query(`SELECT * FROM voip_campaigns WHERE id = $1::uuid`, [campaignId]);
    if (!campaign || !isVisible(scope, campaign.company_id, campaign.branch_id)) {
      throw new NotFoundException('Campaign not found');
    }

    const leads: Row[] = await conn.query(
      `SELECT * FROM voip_campaign_leads WHERE campaign_id = $1::uuid AND status = 'pending' ORDER BY created_at ASC LIMIT 1`,
      [campaignId],
    );
    if (!leads.length) {
      return { done: true, lead: null, call: null };
    }
    const lead = leads[0];

    if (await this.isOnDnc(conn, lead.normalized_number || lead.phone_number)) {
      await conn.query(
        `UPDATE voip_campaign_leads SET status = 'dnc_skipped' WHERE id = $1::uuid`,
        [lead.id],
      );
      return { done: false, dnc_skipped: true, lead_id: lead.id, call: null };
    }

    const call = await this.callsService.createCall(ctx, {
      direction: 'outbound',
      to_number: lead.normalized_number || lead.phone_number,
      contact_id: lead.contact_id ?? null,
      queue_id: campaign.queue_id ?? null,
      channel: 'voip',
      status: 'ringing',
      notes: `Campaign: ${campaign.name} (${campaign.mode})`,
    });

    await conn.query(
      `UPDATE voip_campaign_leads SET status = 'dialed', call_id = $2::uuid, attempts = attempts + 1, last_attempt_at = now()
       WHERE id = $1::uuid`,
      [lead.id, call.id],
    );

    return { done: false, dnc_skipped: false, lead_id: lead.id, call };
  }
}
