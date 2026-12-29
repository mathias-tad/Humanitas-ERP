import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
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
import { GsmGatewayAdapter } from './voip.adapters';
import type { CreateIvrDto, CreateVoicemailDto, IvrEvaluateDto, UpdateIvrDto } from './voip.dto';

type Row = Record<string, any>;

@Injectable()
export class VoipPbxService {
  constructor(
    private readonly db: DatabaseService,
    @Optional() private readonly hooks?: ModuleHooksService,
  ) {}

  private async conn(tenantId: string): Promise<Queryable> {
    return (await this.db.getTenantConnectionById(tenantId)) as unknown as Queryable;
  }

  private async scope(conn: Queryable, ctx: CatalogContext): Promise<CompanyScope> {
    return resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
  }

  getGsmSetupSteps() {
    return {
      supported_gateways: ['Yeastar TG', 'GoIP', 'Dinstar'],
      steps: GsmGatewayAdapter.SETUP_STEPS,
    };
  }

  // ── IVR Builder & Runtime Evaluation ─────────────────────────────────────────

  async listIvrs(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [];
    const cf = companyFilter(scope, 'i', 1);
    if (cf) params.push(cf.param);
    return conn.query(
      `SELECT * FROM voip_ivrs i WHERE 1=1 ${cf ? `AND ${cf.sql}` : ''} ORDER BY i.name ASC`,
      params,
    );
  }

  async createIvr(ctx: CatalogContext, dto: CreateIvrDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [row] = await conn.query(
      `INSERT INTO voip_ivrs (
         company_id, branch_id, name, default_language, prompts, nodes,
         business_hours, respect_ethiopian_holidays, after_hours_action, is_active
       ) VALUES (
         $1::uuid, $2::uuid, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9::jsonb, $10
       ) RETURNING *`,
      [
        defaultRecordCompany(scope),
        defaultRecordBranch(scope),
        dto.name.trim(),
        dto.default_language ?? 'am',
        JSON.stringify(dto.prompts ?? {}),
        JSON.stringify(dto.nodes ?? []),
        JSON.stringify(dto.business_hours ?? {}),
        dto.respect_ethiopian_holidays ?? true,
        JSON.stringify(dto.after_hours_action ?? {}),
        dto.is_active ?? true,
      ],
    );
    return row;
  }

  async updateIvr(ctx: CatalogContext, id: string, dto: UpdateIvrDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [existing] = await conn.query(`SELECT * FROM voip_ivrs WHERE id = $1::uuid`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) {
      throw new NotFoundException('IVR not found');
    }
    const [updated] = await conn.query(
      `UPDATE voip_ivrs SET
         name = COALESCE($2::varchar, name),
         default_language = COALESCE($3::varchar, default_language),
         prompts = COALESCE($4::jsonb, prompts),
         nodes = COALESCE($5::jsonb, nodes),
         business_hours = COALESCE($6::jsonb, business_hours),
         respect_ethiopian_holidays = COALESCE($7::boolean, respect_ethiopian_holidays),
         after_hours_action = COALESCE($8::jsonb, after_hours_action),
         is_active = COALESCE($9::boolean, is_active),
         updated_at = now()
       WHERE id = $1::uuid
       RETURNING *`,
      [
        id,
        dto.name?.trim() ?? null,
        dto.default_language ?? null,
        dto.prompts ? JSON.stringify(dto.prompts) : null,
        dto.nodes ? JSON.stringify(dto.nodes) : null,
        dto.business_hours ? JSON.stringify(dto.business_hours) : null,
        dto.respect_ethiopian_holidays ?? null,
        dto.after_hours_action ? JSON.stringify(dto.after_hours_action) : null,
        dto.is_active ?? null,
      ],
    );
    return updated;
  }

  async deleteIvr(ctx: CatalogContext, id: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [existing] = await conn.query(`SELECT * FROM voip_ivrs WHERE id = $1::uuid`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) {
      throw new NotFoundException('IVR not found');
    }
    await conn.query(`DELETE FROM voip_ivrs WHERE id = $1::uuid`, [id]);
    return { deleted: true };
  }

  async evaluateIvr(ctx: CatalogContext, id: string, dto: IvrEvaluateDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [ivr] = await conn.query(`SELECT * FROM voip_ivrs WHERE id = $1::uuid`, [id]);
    if (!ivr || !isVisible(scope, ivr.company_id, ivr.branch_id)) {
      throw new NotFoundException('IVR not found');
    }

    const atDate = dto.at ? new Date(dto.at) : new Date();
    if (Number.isNaN(atDate.getTime())) throw new BadRequestException('Invalid evaluation timestamp');
    const dateStr = atDate.toISOString().slice(0, 10);

    if (ivr.respect_ethiopian_holidays) {
      const holidays: Row[] = await conn
        .query(
          `SELECT id, name FROM holidays
           WHERE date::date = $1::date
             AND (company_id IS NULL OR company_id = $2::uuid)
           LIMIT 1`,
          [dateStr, ivr.company_id ?? null],
        )
        .catch(() => []);
      if (holidays.length > 0) {
        return {
          open: false,
          reason: `holiday:${holidays[0].name}`,
          action: ivr.after_hours_action ?? { type: 'voicemail' },
        };
      }
    }

    const dayKey = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][atDate.getUTCDay()];
    const hours = (ivr.business_hours ?? {})[dayKey];
    if (hours && hours.enabled === false) {
      return {
        open: false,
        reason: 'after_hours',
        action: ivr.after_hours_action ?? { type: 'voicemail' },
      };
    }
    if (hours?.start && hours?.end) {
      const hhmm = atDate.toISOString().slice(11, 16);
      if (hhmm < String(hours.start) || hhmm > String(hours.end)) {
        return {
          open: false,
          reason: 'after_hours',
          action: ivr.after_hours_action ?? { type: 'voicemail' },
        };
      }
    }

    const lang = dto.language || ivr.default_language || 'am';
    const prompt = ivr.prompts?.[lang] ?? ivr.prompts?.[ivr.default_language] ?? '';
    const nodes: Row[] = Array.isArray(ivr.nodes) ? ivr.nodes : [];
    const matchedNode = dto.dtmf
      ? nodes.find((n) => String(n.dtmf ?? '') === String(dto.dtmf))
      : nodes[0] ?? null;

    return {
      open: true,
      language: lang,
      prompt,
      node: matchedNode,
    };
  }

  // ── Skills-Based Queue Routing ───────────────────────────────────────────────

  async routeQueueToBestAgent(ctx: CatalogContext, queueId: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [queue] = await conn.query(`SELECT * FROM voip_queues WHERE id = $1::uuid`, [queueId]);
    if (!queue || !isVisible(scope, queue.company_id, queue.branch_id)) {
      throw new NotFoundException('Queue not found');
    }

    const requiredSkills: string[] = Array.isArray(queue.required_skills)
      ? queue.required_skills.map((s: unknown) => String(s).toLowerCase())
      : [];
    const memberIds: string[] = Array.isArray(queue.member_user_ids)
      ? queue.member_user_ids.map((id: unknown) => String(id))
      : [];

    const candidates: Row[] = await conn
      .query(
        `SELECT e.user_id, e.extension, e.display_name, e.skills,
                COALESCE(a.state, 'offline') AS agent_state, a.updated_at AS state_updated_at
         FROM voip_extensions e
         LEFT JOIN voip_agent_states a ON a.user_id = e.user_id
         WHERE e.is_active = true
           AND e.dnd = false
           AND ($1::int = 0 OR e.user_id::text = ANY($2::text[]))`,
        [memberIds.length, memberIds],
      )
      .catch(() => []);

    const scored: Array<Row & { skill_match_count: number }> = candidates
      .filter((c) => c.agent_state === 'available')
      .map((c) => {
        const agentSkills: string[] = Array.isArray(c.skills)
          ? c.skills.map((s: unknown) => String(s).toLowerCase())
          : [];
        const matchCount = requiredSkills.filter((s) => agentSkills.includes(s)).length;
        return { ...c, skill_match_count: matchCount } as Row & { skill_match_count: number };
      })
      .filter((c) => requiredSkills.length === 0 || c.skill_match_count > 0)
      .sort((a, b) => {
        if (b.skill_match_count !== a.skill_match_count) {
          return b.skill_match_count - a.skill_match_count;
        }
        return new Date(a.state_updated_at || 0).getTime() - new Date(b.state_updated_at || 0).getTime();
      });

    return {
      queue_id: queue.id,
      required_skills: requiredSkills,
      selected_agent: scored[0] ?? null,
      candidates_count: scored.length,
    };
  }

  // ── Voicemail & Follow-Me ────────────────────────────────────────────────────

  async listVoicemails(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [];
    const cf = companyFilter(scope, 'v', 1);
    if (cf) params.push(cf.param);
    return conn.query(
      `SELECT v.*, COALESCE(NULLIF(TRIM(u.first_name || ' ' || u.last_name), ''), u.email) AS user_name
       FROM voip_voicemails v
       LEFT JOIN users u ON u.id = v.user_id
       WHERE 1=1 ${cf ? `AND ${cf.sql}` : ''}
       ORDER BY v.created_at DESC
       LIMIT 100`,
      params,
    );
  }

  async createVoicemail(ctx: CatalogContext, dto: CreateVoicemailDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [vm] = await conn.query(
      `INSERT INTO voip_voicemails (
         company_id, branch_id, call_id, user_id, extension_id, from_number,
         duration_seconds, recording_id, transcript, language
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, $7, $8::uuid, $9, $10)
       RETURNING *`,
      [
        defaultRecordCompany(scope),
        defaultRecordBranch(scope),
        dto.call_id ?? null,
        dto.user_id ?? ctx.user?.sub ?? null,
        dto.extension_id ?? null,
        dto.from_number.trim(),
        Math.round(dto.duration_seconds ?? 0),
        dto.recording_id ?? null,
        dto.transcript ?? null,
        dto.language ?? 'am',
      ],
    );

    if (this.hooks) {
      await this.hooks
        .notify('voip.call.ended', {
          tenantId: ctx.tenantId,
          conn: conn as any,
          actorId: ctx.user?.sub ?? null,
          callId: String(vm.call_id || vm.id),
          contactId: null,
          sourceModel: 'voip_voicemail',
          sourceId: String(vm.id),
          direction: 'inbound',
          status: 'voicemail',
          outcome: 'voicemail',
          durationSeconds: vm.duration_seconds ?? 0,
          recordingId: vm.recording_id ?? null,
          notes: vm.transcript ?? null,
        })
        .catch(() => {});
    }

    return vm;
  }

  async markVoicemailRead(ctx: CatalogContext, id: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [existing] = await conn.query(`SELECT * FROM voip_voicemails WHERE id = $1::uuid`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) {
      throw new NotFoundException('Voicemail not found');
    }
    const [updated] = await conn.query(
      `UPDATE voip_voicemails SET is_read = true WHERE id = $1::uuid RETURNING *`,
      [id],
    );
    return updated;
  }
}
