import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, defaultRecordCompany, defaultRecordBranch, isVisible, assertCompanyAssignable, assertBranchAssignable, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import { CrmBase, setClause } from './crm.base';

const TEAM_SQL = `
  SELECT t.*, u.full_name AS leader_name,
         (SELECT count(*)::int FROM crm_team_members m WHERE m.team_id = t.id) AS member_count
    FROM crm_teams t
    LEFT JOIN users u ON u.id = t.leader_id`;

/** CRM Teams, territories and targets (CRM 1.6). */
@Injectable()
export class CrmTeamsService extends CrmBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  // ── Teams ───────────────────────────────────────────────────────────────────

  async listTeams(ctx: CatalogContext, opts?: { include_archived?: boolean }) {
    const { conn, scope } = await this.open(ctx);
    const where: string[] = [];
    const params: unknown[] = [];
    if (!opts?.include_archived) where.push('t.is_active');
    const f = companyFilter(scope, 't', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const teams = await conn.query(
      `${TEAM_SQL} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY lower(t.name)`, params,
    );
    // Attach members.
    if (teams.length) {
      const members = await conn.query(
        `SELECT m.*, u.full_name AS user_name, u.email AS user_email
           FROM crm_team_members m LEFT JOIN users u ON u.id = m.user_id
          WHERE m.team_id = ANY($1::uuid[])`,
        [teams.map((t: { id: string }) => t.id)],
      );
      for (const t of teams) (t as Record<string, unknown>).members = members.filter((m: { team_id: string }) => m.team_id === t.id);
    }
    return { data: teams };
  }

  async getTeam(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const team = await this.findTeam(conn, scope, id);
    const members = await conn.query(
      `SELECT m.*, u.full_name AS user_name, u.email AS user_email
         FROM crm_team_members m LEFT JOIN users u ON u.id = m.user_id
        WHERE m.team_id = $1`,
      [id],
    );
    return { ...team, members };
  }

  async createTeam(ctx: CatalogContext, dto: { name: string; leader_id?: string; company_id?: string; branch_id?: string; member_ids?: string[] }) {
    const { conn, scope } = await this.open(ctx);
    const companyId = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, companyId);
    const branchId = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branchId);
    if (dto.leader_id) await this.checkUser(conn, dto.leader_id, 'team leader');
    const [team] = await conn.query(
      `INSERT INTO crm_teams (name, leader_id, company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $5) RETURNING id`,
      [dto.name.trim(), dto.leader_id ?? null, companyId ?? null, branchId ?? null, ctx.user?.sub ?? null],
    ).catch((e: unknown) => this.rethrow(e));
    // Add members.
    const memberIds = [...new Set([...(dto.member_ids ?? []), ...(dto.leader_id ? [dto.leader_id] : [])])];
    for (const uid of memberIds) {
      await conn.query(
        `INSERT INTO crm_team_members (team_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT (team_id, user_id) DO NOTHING`,
        [team.id, uid, uid === dto.leader_id ? 'leader' : 'member'],
      );
    }
    await this.record(ctx, 'crm_team', team.id, 'created', `Team "${dto.name.trim()}" created`);
    return this.getTeam(ctx, team.id);
  }

  async updateTeam(ctx: CatalogContext, id: string, dto: Partial<{ name: string; leader_id: string; is_active: boolean; member_ids: string[] }>) {
    const { conn, scope } = await this.open(ctx);
    const before = await this.findTeam(conn, scope, id);
    if (dto.leader_id) await this.checkUser(conn, dto.leader_id, 'team leader');
    const row = { ...dto, name: dto.name?.trim() };
    const set = setClause(row, ['name', 'leader_id', 'is_active']);
    if (set.present.length) {
      await conn.query(
        `UPDATE crm_teams SET ${set.sql}, updated_by = $${set.params.length + 1}, updated_at = now() WHERE id = $${set.params.length + 2}`,
        [...set.params, ctx.user?.sub ?? null, id],
      ).catch((e: unknown) => this.rethrow(e));
    }
    // Sync members if provided.
    if (dto.member_ids !== undefined) {
      const leader = dto.leader_id ?? (await conn.query(`SELECT leader_id FROM crm_teams WHERE id = $1`, [id]))[0]?.leader_id;
      await conn.query(`DELETE FROM crm_team_members WHERE team_id = $1`, [id]);
      const memberIds = [...new Set([...dto.member_ids, ...(leader ? [leader] : [])])];
      for (const uid of memberIds) {
        await conn.query(
          `INSERT INTO crm_team_members (team_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT (team_id, user_id) DO NOTHING`,
          [id, uid, uid === leader ? 'leader' : 'member'],
        );
      }
    }
    const after = await this.getTeam(ctx, id);
    const changes: string[] = [];
    if (dto.name !== undefined && dto.name.trim() !== before.name) changes.push(`name to "${dto.name.trim()}"`);
    if (dto.leader_id !== undefined && dto.leader_id !== before.leader_id) changes.push('leader changed');
    if (dto.is_active !== undefined && dto.is_active !== before.is_active) changes.push(dto.is_active ? 'reactivated' : 'archived');
    if (dto.member_ids !== undefined) changes.push('members updated');
    if (changes.length) {
      await this.record(ctx, 'crm_team', id, 'updated', `Team "${after.name}": ${changes.join(', ')}`, { changes });
    }
    return after;
  }

  async addMember(ctx: CatalogContext, teamId: string, dto: { user_id: string; role?: 'leader' | 'member' }) {
    const { conn, scope } = await this.open(ctx);
    await this.findTeam(conn, scope, teamId);
    await this.checkUser(conn, dto.user_id, 'team member');
    const role = dto.role ?? 'member';
    const [member] = await conn.query(
      `INSERT INTO crm_team_members (team_id, user_id, role, company_id, branch_id)
       SELECT $1, $2, $3, t.company_id, t.branch_id FROM crm_teams t WHERE t.id = $1
       ON CONFLICT (team_id, user_id) DO UPDATE SET role = EXCLUDED.role
       RETURNING *`,
      [teamId, dto.user_id, role],
    );
    const [user] = await conn.query(`SELECT full_name FROM users WHERE id = $1`, [dto.user_id]);
    await this.record(ctx, 'crm_team', teamId, 'updated', `${user?.full_name ?? 'User'} added as ${role}`);
    return member;
  }

  async removeMember(ctx: CatalogContext, teamId: string, userId: string) {
    const { conn, scope } = await this.open(ctx);
    await this.findTeam(conn, scope, teamId);
    const [removed] = await conn.query(
      `DELETE FROM crm_team_members WHERE team_id = $1 AND user_id = $2 RETURNING user_id`,
      [teamId, userId],
    );
    if (!removed) throw new NotFoundException('Member not found in this team');
    const [user] = await conn.query(`SELECT full_name FROM users WHERE id = $1`, [userId]);
    await this.record(ctx, 'crm_team', teamId, 'updated', `${user?.full_name ?? 'User'} removed from team`);
  }

  // ── Territories ─────────────────────────────────────────────────────────────

  async listTerritories(ctx: CatalogContext, opts?: { include_archived?: boolean }) {
    const { conn, scope } = await this.open(ctx);
    const where: string[] = [];
    const params: unknown[] = [];
    if (!opts?.include_archived) where.push('tr.is_active');
    const f = companyFilter(scope, 'tr', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    return conn.query(
      `SELECT tr.*, t.name AS team_name, u.full_name AS owner_name
         FROM crm_territories tr
         LEFT JOIN crm_teams t ON t.id = tr.team_id
         LEFT JOIN users u ON u.id = tr.owner_id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY lower(tr.name)`,
      params,
    );
  }

  async getTerritory(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    return this.findTerritory(conn, scope, id);
  }

  async createTerritory(ctx: CatalogContext, dto: {
    name: string; regions?: string[]; industries?: string[]; company_size?: string;
    team_id?: string; owner_id?: string; company_id?: string; branch_id?: string;
  }) {
    const { conn, scope } = await this.open(ctx);
    const companyId = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, companyId);
    const branchId = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branchId);
    const [row] = await conn.query(
      `INSERT INTO crm_territories (name, regions, industries, company_size, team_id, owner_id, company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9) RETURNING *`,
      [dto.name.trim(), dto.regions ?? [], dto.industries ?? [], dto.company_size ?? null, dto.team_id ?? null,
        dto.owner_id ?? null, companyId ?? null, branchId ?? null, ctx.user?.sub ?? null],
    ).catch((e: unknown) => this.rethrow(e));
    await this.record(ctx, 'crm_territory', row.id, 'created', `Territory "${dto.name.trim()}" created`);
    return row;
  }

  async updateTerritory(ctx: CatalogContext, id: string, dto: Partial<{
    name: string; regions: string[]; industries: string[]; company_size: string;
    team_id: string; owner_id: string; is_active: boolean;
  }>) {
    const { conn, scope } = await this.open(ctx);
    const before = await this.findTerritory(conn, scope, id);
    const row = { ...dto, name: dto.name?.trim() };
    const set = setClause(row, ['name', 'regions', 'industries', 'company_size', 'team_id', 'owner_id', 'is_active']);
    if (!set.present.length) return before;
    const [updated] = await conn.query(
      `UPDATE crm_territories SET ${set.sql}, updated_by = $${set.params.length + 1}, updated_at = now()
       WHERE id = $${set.params.length + 2} RETURNING *`,
      [...set.params, ctx.user?.sub ?? null, id],
    ).catch((e: unknown) => this.rethrow(e));
    const changes = set.present.filter((c) => String(before[c]) !== String(updated[c]));
    if (changes.length) {
      await this.record(ctx, 'crm_territory', id, 'updated', `Territory "${updated.name}" updated: ${changes.join(', ')}`, { changes });
    }
    return updated;
  }

  async archiveTerritory(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const territory = await this.findTerritory(conn, scope, id);
    if (!territory.is_active) return territory;
    const [updated] = await conn.query(
      `UPDATE crm_territories SET is_active = false, updated_by = $1, updated_at = now() WHERE id = $2 RETURNING *`,
      [ctx.user?.sub ?? null, id],
    );
    await this.record(ctx, 'crm_territory', id, 'deleted', `Territory "${territory.name}" archived`);
    return updated;
  }

  // ── Targets & Quotas ────────────────────────────────────────────────────────

  async listTargets(ctx: CatalogContext, q: { period_type?: string; user_id?: string; team_id?: string }) {
    const { conn, scope } = await this.open(ctx);
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.period_type) where.push(`t.period_type = $${params.push(q.period_type)}`);
    if (q.user_id) where.push(`t.user_id = $${params.push(q.user_id === 'me' ? ctx.user?.sub : q.user_id)}`);
    if (q.team_id) where.push(`t.team_id = $${params.push(q.team_id)}`);
    const f = companyFilter(scope, 't', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    return conn.query(
      `SELECT t.*, u.full_name AS user_name, tm.name AS team_name
         FROM crm_targets t LEFT JOIN users u ON u.id = t.user_id LEFT JOIN crm_teams tm ON tm.id = t.team_id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY t.period_start DESC`, params);
  }

  async createTarget(ctx: CatalogContext, dto: {
    period_type: string; period_start: string; period_end: string;
    user_id?: string; team_id?: string;
    target_revenue?: number; target_deals?: number; target_leads?: number;
    company_id?: string; branch_id?: string;
  }) {
    const { conn, scope } = await this.open(ctx);
    const companyId = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, companyId);
    const branchId = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branchId);
    if (!dto.user_id && !dto.team_id) throw new BadRequestException('A target needs a person or a team');
    const [row] = await conn.query(
      `INSERT INTO crm_targets (period_type, period_start, period_end, user_id, team_id, target_revenue, target_deals, target_leads, company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11) RETURNING *`,
      [dto.period_type, dto.period_start, dto.period_end, dto.user_id ?? null, dto.team_id ?? null,
        dto.target_revenue ?? 0, dto.target_deals ?? 0, dto.target_leads ?? 0, companyId ?? null, branchId ?? null, ctx.user?.sub ?? null],
    );
    return row;
  }

  async updateTarget(ctx: CatalogContext, id: string, dto: Partial<{ target_revenue: number; target_deals: number; target_leads: number }>) {
    const { conn } = await this.open(ctx);
    const set = setClause(dto, ['target_revenue', 'target_deals', 'target_leads']);
    if (!set.present.length) return;
    const [row] = await conn.query(
      `UPDATE crm_targets SET ${set.sql}, updated_by = $${set.params.length + 1}, updated_at = now() WHERE id = $${set.params.length + 2} RETURNING *`,
      [...set.params, ctx.user?.sub ?? null, id]);
    return row;
  }

  /** Recalculate actuals for a target from closed deals and created leads in the period. */
  async refreshActuals(conn: Queryable, targetId: string): Promise<void> {
    await conn.query(
      `UPDATE crm_targets t SET
        actual_revenue = COALESCE((SELECT sum(o.expected_revenue) FROM crm_opportunities o WHERE o.status = 'won' AND o.closed_at BETWEEN t.period_start AND t.period_end
          AND (t.user_id IS NULL OR o.owner_id = t.user_id) AND (t.team_id IS NULL OR o.team_id = t.team_id)
          AND (t.company_id IS NULL OR o.company_id = t.company_id)), 0),
        actual_deals = COALESCE((SELECT count(*) FROM crm_opportunities o WHERE o.status = 'won' AND o.closed_at BETWEEN t.period_start AND t.period_end
          AND (t.user_id IS NULL OR o.owner_id = t.user_id) AND (t.team_id IS NULL OR o.team_id = t.team_id)
          AND (t.company_id IS NULL OR o.company_id = t.company_id)), 0),
        actual_leads = COALESCE((SELECT count(*) FROM crm_leads l WHERE l.created_at BETWEEN t.period_start AND t.period_end
          AND (t.user_id IS NULL OR l.owner_id = t.user_id) AND (t.team_id IS NULL OR l.team_id = t.team_id)
          AND (t.company_id IS NULL OR l.company_id = t.company_id)), 0),
        weighted_pipeline = COALESCE((SELECT sum(o.expected_revenue * COALESCE(o.probability, s.probability) / 100.0) FROM crm_opportunities o
          JOIN crm_stages s ON s.id = o.stage_id WHERE o.status = 'open' AND o.is_active
          AND o.expected_close_date BETWEEN t.period_start AND t.period_end
          AND (t.user_id IS NULL OR o.owner_id = t.user_id) AND (t.team_id IS NULL OR o.team_id = t.team_id)
          AND (t.company_id IS NULL OR o.company_id = t.company_id)), 0),
        updated_at = now()
       WHERE t.id = $1`, [targetId],
    );
  }

  // ── Commission rates ────────────────────────────────────────────────────────

  async listCommissionRates(ctx: CatalogContext, userId?: string) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    if (userId) where.push(`c.user_id = $${params.push(userId)}`);
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    return conn.query(
      `SELECT c.*, u.full_name AS user_name FROM crm_commission_rates c LEFT JOIN users u ON u.id = c.user_id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY c.effective_from DESC`, params);
  }

  async setCommissionRate(ctx: CatalogContext, dto: { user_id: string; rate_percent: number; effective_from?: string }) {
    const { conn } = await this.open(ctx);
    await this.checkUser(conn, dto.user_id, 'person');
    const [row] = await conn.query(
      `INSERT INTO crm_commission_rates (user_id, rate_percent, effective_from, created_by) VALUES ($1, $2, $3, $4) RETURNING *`,
      [dto.user_id, dto.rate_percent, dto.effective_from ?? new Date().toISOString().slice(0, 10), ctx.user?.sub ?? null],
    );
    return row;
  }

  // ── helpers ─────────────────────────────────────────────────────────────────

  private async findTeam(conn: Queryable, scope: CompanyScope, id: string) {
    const [team] = await conn.query(`${TEAM_SQL} WHERE t.id = $1`, [id]);
    if (!team || !isVisible(scope, team.company_id, team.branch_id)) throw new NotFoundException('Team not found');
    return team;
  }

  private async findTerritory(conn: Queryable, scope: CompanyScope, id: string) {
    const [territory] = await conn.query(
      `SELECT tr.*, t.name AS team_name, u.full_name AS owner_name
         FROM crm_territories tr
         LEFT JOIN crm_teams t ON t.id = tr.team_id
         LEFT JOIN users u ON u.id = tr.owner_id
        WHERE tr.id = $1`,
      [id],
    );
    if (!territory || !isVisible(scope, territory.company_id, territory.branch_id)) throw new NotFoundException('Territory not found');
    return territory;
  }
}
