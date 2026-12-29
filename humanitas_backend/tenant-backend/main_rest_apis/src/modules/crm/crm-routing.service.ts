import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, resolveCompanyScope, type CompanyScope, type Queryable } from '../../common/records/record-scope';

export interface RoutingRule {
  id: string;
  name: string;
  strategy: 'round_robin' | 'territory' | 'workload';
  match_sources: string[];
  match_cities: string[];
  match_tags: string[];
  assignee_ids: string[];
  rr_index: number;
  priority: number;
  is_active: boolean;
  company_id: string | null;
  branch_id: string | null;
}

/** Lead duplicate checking and auto-assignment by routing rules (CRM 1.1). */
@Injectable()
export class CrmRoutingService {
  private readonly log = new Logger(CrmRoutingService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  // ── Duplicate check ─────────────────────────────────────────────────────────
  /**
   * Finds potential duplicate leads by normalised phone, email or company name.
   * Returns the top 5 matches with a reason why each matched.
   */
  async checkDuplicates(
    conn: Queryable,
    scope: CompanyScope,
    lead: { phone?: string | null; mobile?: string | null; email?: string | null; company_name?: string | null },
  ): Promise<{ id: string; code: string; title: string; status: string; reason: string }[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    // Normalise phone: strip non-digits, last 9 for Ethiopian numbers.
    const normalise = (raw: string | null | undefined) => {
      if (!raw) return null;
      const digits = raw.replace(/\D/g, '');
      return digits.length >= 6 ? digits.slice(-9) : null;
    };

    const phoneNorm = normalise(lead.phone);
    const mobileNorm = normalise(lead.mobile);
    if (phoneNorm) {
      params.push(phoneNorm);
      conditions.push(`(l.phone_normalised = $${params.length} OR l.mobile_normalised = $${params.length})`);
    }
    if (mobileNorm && mobileNorm !== phoneNorm) {
      params.push(mobileNorm);
      conditions.push(`(l.phone_normalised = $${params.length} OR l.mobile_normalised = $${params.length})`);
    }
    if (lead.email?.trim()) {
      params.push(lead.email.trim().toLowerCase());
      conditions.push(`lower(l.email) = $${params.length}`);
    }
    if (lead.company_name?.trim()) {
      params.push(lead.company_name.trim().toLowerCase());
      conditions.push(`lower(l.company_name) = $${params.length}`);
    }

    if (!conditions.length) return [];

    const f = companyFilter(scope, 'l', params.length + 1);
    if (f) params.push(f.param);

    const rows = await conn.query(
      `SELECT l.id, l.code, l.title, l.status,
              CASE
                WHEN ${phoneNorm ? `l.phone_normalised = $${params.indexOf(phoneNorm) + 1} OR l.mobile_normalised = $${params.indexOf(phoneNorm) + 1}` : 'false'} THEN 'phone'
                WHEN ${lead.email ? `lower(l.email) = $${params.indexOf(lead.email.trim().toLowerCase()) + 1}` : 'false'} THEN 'email'
                ELSE 'company'
              END AS reason
         FROM crm_leads l
        WHERE l.is_active AND (${conditions.join(' OR ')}) ${f ? `AND ${f.sql}` : ''}
        ORDER BY l.created_at DESC LIMIT 5`,
      params,
    );
    return rows;
  }

  // ── Routing (auto-assignment) ───────────────────────────────────────────────
  /**
   * Picks the best owner for a new lead based on the active routing rules.
   * Returns null if no rule matches or auto-assign is disabled.
   */
  async routeLead(
    conn: Queryable,
    scope: CompanyScope,
    lead: { source_id?: string | null; city?: string | null; tags?: string[] },
  ): Promise<string | null> {
    // Check if auto-assign is enabled.
    const f = companyFilter(scope, 's', 1);
    const settingsParams: unknown[] = [];
    if (f) settingsParams.push(f.param);
    const [settings] = await conn.query(
      `SELECT auto_assign_enabled FROM crm_settings s WHERE s.auto_assign_enabled ${f ? `AND ${f.sql}` : ''} LIMIT 1`,
      settingsParams,
    );
    if (!settings?.auto_assign_enabled) return null;

    // Get active routing rules sorted by priority.
    const ruleParams: unknown[] = [];
    const rf = companyFilter(scope, 'r', 1);
    if (rf) ruleParams.push(rf.param);
    const rules: RoutingRule[] = await conn.query(
      `SELECT * FROM crm_routing_rules r WHERE r.is_active ${rf ? `AND ${rf.sql}` : ''} ORDER BY r.priority DESC, r.created_at`,
      ruleParams,
    );

    for (const rule of rules) {
      if (!rule.assignee_ids.length) continue;
      if (!this.ruleMatches(rule, lead)) continue;

      switch (rule.strategy) {
        case 'round_robin': {
          const idx = (rule.rr_index + 1) % rule.assignee_ids.length;
          const assignee = rule.assignee_ids[idx];
          await conn.query(`UPDATE crm_routing_rules SET rr_index = $1, updated_at = now() WHERE id = $2`, [idx, rule.id]);
          return assignee;
        }
        case 'workload': {
          // Pick the assignee with fewest open leads.
          const [best] = await conn.query(
            `SELECT u.id FROM unnest($1::uuid[]) AS u(id)
             LEFT JOIN crm_leads l ON l.owner_id = u.id AND l.is_active AND l.status IN ('new', 'contacted', 'qualified')
             GROUP BY u.id ORDER BY count(l.id), random() LIMIT 1`,
            [rule.assignee_ids],
          );
          return best?.id ?? rule.assignee_ids[0];
        }
        case 'territory':
          // Territory matching: rule.match_cities should match the lead's city.
          return rule.assignee_ids[0];
        default:
          return rule.assignee_ids[0];
      }
    }
    return null;
  }

  private ruleMatches(
    rule: RoutingRule,
    lead: { source_id?: string | null; city?: string | null; tags?: string[] },
  ): boolean {
    // A rule with no criteria matches everything.
    if (!rule.match_sources.length && !rule.match_cities.length && !rule.match_tags.length) return true;

    if (rule.match_sources.length && lead.source_id) {
      if (!rule.match_sources.includes(lead.source_id)) return false;
    }
    if (rule.match_cities.length && lead.city) {
      const cityLower = lead.city.toLowerCase();
      if (!rule.match_cities.some((c) => cityLower.includes(c.toLowerCase()))) return false;
    }
    if (rule.match_tags.length && lead.tags?.length) {
      const leadTags = new Set(lead.tags.map((t) => t.toLowerCase()));
      if (!rule.match_tags.some((t) => leadTags.has(t.toLowerCase()))) return false;
    }
    return true;
  }

  // ── SLA ────────────────────────────────────────────────────────────────────
  /** Sets qualification and contact SLA deadlines on a newly created lead. */
  async setSlaTimers(conn: Queryable, scope: CompanyScope, leadId: string): Promise<void> {
    const f = companyFilter(scope, 's', 2);
    const params: unknown[] = [leadId];
    if (f) params.push(f.param);
    const [settings] = await conn.query(
      `SELECT sla_contact_hours, sla_qualify_hours FROM crm_settings s WHERE true ${f ? `AND ${f.sql}` : ''} LIMIT 1`,
      params.slice(1), // settings query doesn't need leadId
    );
    if (!settings) return;

    const contactHours = settings.sla_contact_hours ?? 24;
    const qualifyHours = settings.sla_qualify_hours ?? 72;
    await conn.query(
      `UPDATE crm_leads SET sla_contacted_by = now() + make_interval(hours => $1), sla_qualified_by = now() + make_interval(hours => $2) WHERE id = $3`,
      [contactHours, qualifyHours, leadId],
    );
  }

  /** Calculates a simple BANT lead score (0-100). */
  calculateLeadScore(lead: { budget?: unknown; timeline?: unknown; decision_maker?: unknown; need?: unknown }): number {
    let score = 0;
    if (lead.budget != null && Number(lead.budget) > 0) score += 25;
    if (lead.need && String(lead.need).trim()) score += 25;
    if (lead.timeline && String(lead.timeline).trim()) score += 25;
    if (lead.decision_maker && String(lead.decision_maker).trim()) score += 25;
    return score;
  }
}
