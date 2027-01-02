import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationEmailService } from '../notifications/notification-email.service';
import { SmsService } from '../notifications/sms/sms.service';
import { ApprovalsService } from '../approvals/approvals.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter } from '../../common/records/record-scope';
import { CrmBase, ENTITY } from './crm.base';

type Conn = { query: (sql: string, p?: unknown[]) => Promise<any[]> };

@Injectable()
export class CrmCustomersService extends CrmBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
    @Optional() private readonly notificationsService: NotificationsService,
    @Optional() private readonly emailService: NotificationEmailService,
    @Optional() private readonly smsService: SmsService,
    @Optional() private readonly approvalsService: ApprovalsService,
  ) {
    super();
  }

  private scoped(scope: Parameters<typeof companyFilter>[0], alias: string) {
    const params: unknown[] = [];
    const parts: string[] = [];
    const f = companyFilter(scope, alias, 1);
    if (f) { params.push(f.param); parts.push(f.sql); }
    return { params, sql: parts.length ? ` AND ${parts.join(' AND ')}` : '' };
  }

  async enrichedList(ctx: CatalogContext, q: { page?: number; limit?: number; search?: string; category_id?: string }) {
    const { conn, scope } = await this.open(ctx);
    const page = Math.max(1, q.page ?? 1);
    const limit = Math.min(100, Math.max(1, q.limit ?? 40));
    const offset = (page - 1) * limit;

    // Filters first, so the count query can reuse them without the paging values.
    const params: unknown[] = [];
    const where: string[] = ['c.is_active', 'c.is_customer'];
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f?.param) { params.push(f.param); where.push(f.sql); }
    if (q.search) { where.push(`c.name ILIKE $${params.push(`%${q.search}%`)}`); }
    if (q.category_id) { where.push(`c.category_id = $${params.push(q.category_id)}`); }

    const w = where.join(' AND ');
    const filterParams = [...params];
    const lim = params.push(limit);
    const off = params.push(offset);
    const rows = await conn.query(
      `SELECT c.id, c.name, c.contact_type, c.email, c.phone, c.tin,
              c.account_manager_id, c.category_id, c.region, c.is_active,
              am.first_name || ' ' || am.last_name AS account_manager_name,
              cc.name AS category_name,
              (SELECT count(*)::int FROM crm_opportunities o WHERE o.contact_id = c.id AND o.status = 'open' AND o.is_active) AS open_deals,
              (SELECT COALESCE(sum(o.expected_revenue), 0)::float FROM crm_opportunities o WHERE o.contact_id = c.id AND o.status = 'open' AND o.is_active) AS pipeline_value,
              (SELECT max(a.created_at) FROM crm_activities a WHERE a.related_type = 'contact' AND a.related_id = c.id AND a.is_active) AS last_activity_at,
              (SELECT count(*)::int FROM crm_activities a WHERE a.related_type = 'contact' AND a.related_id = c.id AND a.is_active) AS activity_count
         FROM contacts c
         LEFT JOIN users am ON am.id = c.account_manager_id
         LEFT JOIN contact_categories cc ON cc.id = c.category_id
        WHERE ${w}
        ORDER BY c.name ASC LIMIT $${lim} OFFSET $${off}`,
      params,
    );

    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM contacts c WHERE ${w}`,
      filterParams,
    );

    return { items: rows, page, limit, total, meta: { total } };
  }

  async enrichedGet(ctx: CatalogContext, contactId: string) {
    const { conn, scope } = await this.open(ctx);

    const params: unknown[] = [contactId];
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f?.param) params.push(f.param);
    const [contact] = await conn.query(
      `SELECT c.id, c.name, c.contact_type, c.email, c.phone, c.mobile, c.tin, c.vat_number,
              c.account_manager_id, c.category_id, c.region, c.industry,
              c.street, c.subcity, c.woreda, c.city, c.country, c.notes,
              am.first_name || ' ' || am.last_name AS account_manager_name,
              cc.name AS category_name
         FROM contacts c
         LEFT JOIN users am ON am.id = c.account_manager_id
         LEFT JOIN contact_categories cc ON cc.id = c.category_id
        WHERE c.id = $1 ${f?.sql ? `AND ${f.sql}` : ''}`,
      params,
    );
    if (!contact) throw new BadRequestException('Customer not found');

    const p1 = this.scoped(scope, 'o');
    const deals = await conn.query(
      `SELECT o.id, o.code, o.name, o.status, o.expected_revenue, o.currency, o.expected_close_date,
              s.name AS stage_name, p.name AS pipeline_name
         FROM crm_opportunities o
         LEFT JOIN crm_stages s ON s.id = o.stage_id
         LEFT JOIN crm_pipelines p ON p.id = o.pipeline_id
        WHERE o.contact_id = $${p1.params.push(contactId)} AND o.is_active${p1.sql}
        ORDER BY o.created_at DESC LIMIT 20`,
      p1.params,
    );

    const related = await conn.query(
      `SELECT rc.id, rc.relationship, rc.notes,
              c2.id AS related_id, c2.name AS related_name, c2.contact_type AS related_type
         FROM crm_related_companies rc
         JOIN contacts c2 ON c2.id = rc.related_contact_id
        WHERE rc.contact_id = $1
        UNION ALL
        SELECT rc.id, rc.relationship, rc.notes,
               c2.id AS related_id, c2.name AS related_name, c2.contact_type AS related_type
          FROM crm_related_companies rc
          JOIN contacts c2 ON c2.id = rc.contact_id
         WHERE rc.related_contact_id = $1`,
      [contactId],
    );

    const [stats] = await conn.query(
      `SELECT
         (SELECT count(*)::int FROM crm_opportunities o WHERE o.contact_id = $1 AND o.status = 'open' AND o.is_active) AS open_deals,
         (SELECT count(*)::int FROM crm_opportunities o WHERE o.contact_id = $1 AND o.status = 'won' AND o.is_active) AS won_deals,
         (SELECT COALESCE(sum(o.expected_revenue), 0)::float FROM crm_opportunities o WHERE o.contact_id = $1 AND o.status = 'open' AND o.is_active) AS pipeline_value,
         (SELECT COALESCE(sum(o.expected_revenue), 0)::float FROM crm_opportunities o WHERE o.contact_id = $1 AND o.status = 'won' AND o.is_active) AS won_revenue,
         (SELECT max(a.created_at) FROM crm_activities a WHERE a.related_type = 'contact' AND a.related_id = $1 AND a.is_active) AS last_activity_at,
         (SELECT count(*)::int FROM crm_activities a WHERE a.related_type = 'contact' AND a.related_id = $1 AND a.is_active) AS total_activities`,
      [contactId],
    );

    return { ...contact, deals, related, stats };
  }

  /** The given contacts that exist and that this user's company scope can see. */
  private async visibleContacts(conn: { query: (sql: string, p?: unknown[]) => Promise<any[]> }, scope: Parameters<typeof companyFilter>[0], ids: string[]) {
    const params: unknown[] = [ids];
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f?.param) params.push(f.param);
    return conn.query(
      `SELECT c.id, c.name, c.tin, c.is_active FROM contacts c WHERE c.id = ANY($1::uuid[]) ${f?.sql ? `AND ${f.sql}` : ''}`,
      params,
    ) as Promise<Array<{ id: string; name: string; tin: string | null; is_active: boolean }>>;
  }

  async addRelated(ctx: CatalogContext, contactId: string, dto: { related_contact_id: string; relationship?: string; notes?: string }) {
    const { conn, scope } = await this.open(ctx);
    if (!dto?.related_contact_id) throw new BadRequestException('Choose the related company');
    if (contactId === dto.related_contact_id) throw new BadRequestException('A customer cannot be related to itself');
    const seen = await this.visibleContacts(conn, scope, [contactId, dto.related_contact_id]);
    if (seen.length !== 2) throw new BadRequestException('Both customers must exist and be accessible');
    try {
      const [row] = await conn.query(
        `INSERT INTO crm_related_companies (contact_id, related_contact_id, relationship, notes, created_by)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [contactId, dto.related_contact_id, dto.relationship?.trim() || 'related', dto.notes ?? null, ctx.user?.sub],
      );
      this.record(ctx, ENTITY.contact, contactId, 'updated', `Related to another company (${dto.relationship ?? 'related'})`);
      return row;
    } catch (e) {
      const err = e as { code?: string };
      if (err?.code === '23505') throw new BadRequestException('This relationship already exists');
      throw e;
    }
  }

  async removeRelated(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [link] = await conn.query(`SELECT contact_id FROM crm_related_companies WHERE id = $1`, [id]);
    if (!link) throw new BadRequestException('Relationship not found');
    const seen = await this.visibleContacts(conn, scope, [link.contact_id]);
    if (!seen.length) throw new BadRequestException('Relationship not found');
    await conn.query(`DELETE FROM crm_related_companies WHERE id = $1`, [id]);
    this.record(ctx, ENTITY.contact, link.contact_id, 'updated', 'Removed a related company');
    return { ok: true };
  }

  /**
   * Merges a duplicate customer into the one kept. Everything that points at the
   * duplicate moves to the kept customer and the duplicate is archived (never deleted).
   * Accounting records are posted history, so a duplicate that already has invoices,
   * bills, payments or journal entries cannot be merged away: keep that one instead.
   */
  async merge(ctx: CatalogContext, keepId: string, mergeId: string) {
    const { conn, scope } = await this.open(ctx);
    if (!keepId || !mergeId) throw new BadRequestException('Choose the customer to keep and the duplicate');
    if (keepId === mergeId) throw new BadRequestException('Cannot merge a customer with itself');

    const contacts = await this.visibleContacts(conn, scope, [keepId, mergeId]);
    if (contacts.length !== 2) throw new BadRequestException('Both customers must exist and be accessible');
    const keep = contacts.find((c) => c.id === keepId)!;
    const merged = contacts.find((c) => c.id === mergeId)!;
    const tin = (v: string | null) => (v ?? '').replace(/\s/g, '');
    if (tin(keep.tin) && tin(merged.tin) && tin(keep.tin) !== tin(merged.tin)) {
      throw new BadRequestException('These customers have different TINs, so they are different taxpayers and cannot be merged');
    }

    const [money] = await conn.query(
      `SELECT (SELECT count(*) FROM invoices WHERE customer_id = $1)
            + (SELECT count(*) FROM vendor_bills WHERE vendor_id = $1)
            + (SELECT count(*) FROM journal_entries WHERE partner_id = $1)
            + (SELECT count(*) FROM journal_items WHERE partner_id = $1)
            + (SELECT count(*) FROM bank_statement_lines WHERE partner_id = $1)
            + (SELECT count(*) FROM account_cash_moves WHERE partner_id = $1)
            + (SELECT count(*) FROM customer_store_credits WHERE customer_id = $1) AS n`,
      [mergeId],
    );
    if (Number(money?.n ?? 0) > 0) {
      throw new BadRequestException(
        `"${merged.name}" already has accounting records (invoices, bills, payments or journal entries). Keep "${merged.name}" and merge the other customer into it instead.`,
      );
    }

    await conn.transaction(async (m: { query: (sql: string, p?: unknown[]) => Promise<any> }) => {
      await m.query(`UPDATE crm_leads SET converted_contact_id = $1 WHERE converted_contact_id = $2`, [keepId, mergeId]);
      await m.query(`UPDATE crm_opportunities SET contact_id = $1 WHERE contact_id = $2`, [keepId, mergeId]);
      await m.query(`UPDATE crm_opportunities SET person_id = $1 WHERE person_id = $2`, [keepId, mergeId]);
      await m.query(`UPDATE crm_activities SET related_id = $1 WHERE related_type = 'contact' AND related_id = $2`, [keepId, mergeId]);
      await m.query(`UPDATE crm_complaints SET contact_id = $1 WHERE contact_id = $2`, [keepId, mergeId]);
      await m.query(`UPDATE crm_feedback SET contact_id = $1 WHERE contact_id = $2`, [keepId, mergeId]);
      // Related-company links: move those the kept customer does not already have.
      await m.query(
        `UPDATE crm_related_companies r SET contact_id = $1 WHERE r.contact_id = $2 AND r.related_contact_id <> $1
            AND NOT EXISTS (SELECT 1 FROM crm_related_companies x WHERE x.contact_id = $1 AND x.related_contact_id = r.related_contact_id)`,
        [keepId, mergeId],
      );
      await m.query(
        `UPDATE crm_related_companies r SET related_contact_id = $1 WHERE r.related_contact_id = $2 AND r.contact_id <> $1
            AND NOT EXISTS (SELECT 1 FROM crm_related_companies x WHERE x.related_contact_id = $1 AND x.contact_id = r.contact_id)`,
        [keepId, mergeId],
      );
      await m.query(`UPDATE contacts SET parent_id = $1 WHERE parent_id = $2 AND id <> $1`, [keepId, mergeId]);
      await m.query(`UPDATE sales_orders SET customer_id = $1 WHERE customer_id = $2`, [keepId, mergeId]);
      await m.query(`UPDATE sales_returns SET customer_id = $1 WHERE customer_id = $2`, [keepId, mergeId]);
      await m.query(`UPDATE subscriptions SET customer_id = $1 WHERE customer_id = $2`, [keepId, mergeId]);
      await m.query(`UPDATE purchase_orders SET vendor_id = $1 WHERE vendor_id = $2`, [keepId, mergeId]);
      await m.query(
        `UPDATE price_list_customers p SET contact_id = $1 WHERE p.contact_id = $2
            AND NOT EXISTS (SELECT 1 FROM price_list_customers x WHERE x.contact_id = $1 AND x.price_list_id = p.price_list_id)`,
        [keepId, mergeId],
      );
      await m.query(
        `UPDATE contacts SET is_active = false, notes = concat_ws(E'\n', notes, $2::text), updated_at = now(), updated_by = $3 WHERE id = $1`,
        [mergeId, `Merged into ${keep.name}`, ctx.user?.sub ?? null],
      );
    });

    this.record(ctx, ENTITY.contact, keepId, 'updated', `Merged "${merged.name}" into "${keep.name}"`);
    this.record(ctx, ENTITY.contact, mergeId, 'updated', `Merged into "${keep.name}" and archived`);
    return { ok: true, keepId, mergedId: mergeId };
  }

  // ── Duplicate detection ──────────────────────────────────────────────

  async findDuplicates(ctx: CatalogContext, contactId: string) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [contactId];
    const f0 = companyFilter(scope, 'c', params.length + 1);
    if (f0?.param) params.push(f0.param);
    const [contact] = await conn.query(
      `SELECT c.id, c.name, c.email, c.phone, c.mobile, c.tin FROM contacts c WHERE c.id = $1 AND c.is_active ${f0?.sql ? `AND ${f0.sql}` : ''}`,
      params,
    );
    if (!contact) throw new BadRequestException('Contact not found');

    const dp: unknown[] = [contactId, contact.name ?? ''];
    const orParts: string[] = ['soundex(c.name) = soundex($2)'];

    const tin = (contact.tin ?? '').replace(/\s/g, '');
    if (tin) orParts.push(`replace(COALESCE(c.tin,''), ' ', '') = $${dp.push(tin)}`);

    const email = contact.email ?? null;
    if (email) orParts.push(`lower(c.email) = lower($${dp.push(email)})`);

    const phones = [contact.phone, contact.mobile].filter(Boolean) as string[];
    if (phones.length) orParts.push(`(c.phone = ANY($${dp.push(phones)}::text[]) OR c.mobile = ANY($${dp.length}::text[]))`);

    const cf = companyFilter(scope, 'c', dp.length + 1);
    if (cf?.param) dp.push(cf.param);

    const rows = await conn.query(
      `SELECT c.id, c.code, c.name, c.contact_type, c.email, c.phone, c.mobile, c.tin
         FROM contacts c
        WHERE c.id <> $1 AND c.is_active
          AND (${orParts.join(' OR ')})
          ${cf?.sql ? `AND ${cf.sql}` : ''}
        ORDER BY c.name LIMIT 20`,
      dp,
    );

    return rows.map((r: Record<string, unknown>) => {
      const reasons: string[] = [];
      let score = 0;
      if ((r.name as string) && contact.name && (r.name as string).toLowerCase() === contact.name.toLowerCase()) { reasons.push('exact name'); score += 40; }
      else { reasons.push('similar name'); score += 20; }
      if (tin && r.tin && (r.tin as string).replace(/\s/g, '') === tin) { reasons.push('same TIN'); score += 30; }
      if (email && r.email && (r.email as string).toLowerCase() === email.toLowerCase()) { reasons.push('same email'); score += 20; }
      if (phones.length && (phones.includes(r.phone as string) || phones.includes(r.mobile as string))) { reasons.push('same phone'); score += 20; }
      return { ...r, reason: reasons.join(', '), confidence: Math.min(score, 100) };
    });
  }

  // ── Company hierarchy ────────────────────────────────────────────────

  async setParent(ctx: CatalogContext, contactId: string, parentId: string | null) {
    const { conn, scope } = await this.open(ctx);
    const [contact] = await this.visibleContacts(conn, scope, [contactId]);
    if (!contact) throw new BadRequestException('Contact not found');
    if (parentId) {
      const [parent] = await this.visibleContacts(conn, scope, [parentId]);
      if (!parent) throw new BadRequestException('Parent not found');
      if (await this.wouldCycle(conn, scope, contactId, parentId)) {
        throw new BadRequestException('Setting this parent would create a cycle');
      }
    }
    await conn.query(`UPDATE contacts SET parent_id = $1, updated_at = now(), updated_by = $2 WHERE id = $3`, [parentId, ctx.user?.sub ?? null, contactId]);
    this.record(ctx, ENTITY.contact, contactId, 'updated', parentId ? `Set parent to ${parentId}` : 'Removed parent');
    return { ok: true };
  }

  private async wouldCycle(conn: Conn, scope: Parameters<typeof companyFilter>[0], childId: string, proposedParentId: string): Promise<boolean> {
    if (childId === proposedParentId) return true;
    // Walk up from the proposed parent: a cycle means the child is already one of its ancestors.
    // Every row is checked, whatever company it is in, so a cycle can't hide behind another company.
    const rows: Array<{ id: string }> = await conn.query(
      `WITH RECURSIVE anc AS (
         SELECT c.id, c.parent_id, 0 AS depth FROM contacts c WHERE c.id = $1
         UNION ALL
         SELECT c.id, c.parent_id, a.depth + 1 FROM contacts c JOIN anc a ON c.id = a.parent_id WHERE a.depth < 50
       ) SELECT id FROM anc`,
      [proposedParentId],
    );
    return rows.some(r => r.id === childId);
  }

  async getHierarchy(ctx: CatalogContext, rootId: string) {
    const { conn, scope } = await this.open(ctx);
    const [contact] = await this.visibleContacts(conn, scope, [rootId]);
    if (!contact) throw new BadRequestException('Contact not found');

    const params: unknown[] = [rootId];
    const cf = companyFilter(scope, 'c', 2);
    if (cf?.param) params.push(cf.param);
    // The same $2 filter for each alias used in the recursive steps.
    const on = (alias: string) => { const f = companyFilter(scope, alias, 2); return f?.sql ? `AND ${f.sql}` : ''; };
    const scopeSql = on('c');

    const rows = await conn.query(
      `WITH RECURSIVE
         ancestors AS (
           SELECT c.id, c.name, c.contact_type, c.parent_id, 0 AS depth
             FROM contacts c WHERE c.id = $1 AND c.is_active ${scopeSql}
           UNION ALL
           SELECT p.id, p.name, p.contact_type, p.parent_id, a.depth - 1
             FROM contacts p JOIN ancestors a ON p.id = a.parent_id WHERE p.is_active ${on('p')} AND a.depth > -10
         ),
         descendants AS (
           SELECT c.id, c.name, c.contact_type, c.parent_id, 0 AS depth
             FROM contacts c WHERE c.id = $1 AND c.is_active ${scopeSql}
           UNION ALL
           SELECT ch.id, ch.name, ch.contact_type, ch.parent_id, d.depth + 1
             FROM contacts ch JOIN descendants d ON ch.parent_id = d.id WHERE ch.is_active ${on('ch')} AND d.depth < 10
         )
       SELECT DISTINCT ON (id) id, name, contact_type, parent_id, depth
         FROM (SELECT * FROM ancestors UNION ALL SELECT * FROM descendants) combined
        ORDER BY id, depth`,
      params,
    );
    return { root_id: rootId, nodes: rows, tree: this.buildTree(rows, rootId) };
  }

  async getChildren(ctx: CatalogContext, parentId: string) {
    const { conn, scope } = await this.open(ctx);
    const [parent] = await this.visibleContacts(conn, scope, [parentId]);
    if (!parent) throw new BadRequestException('Contact not found');
    const { params, sql } = this.scoped(scope, 'c');
    return conn.query(
      `SELECT c.id, c.name, c.contact_type, c.email, c.phone
         FROM contacts c WHERE c.parent_id = $${params.push(parentId)} AND c.is_active${sql} ORDER BY c.name`,
      params,
    );
  }

  private buildTree(
    rows: Array<{ id: string; name: string; contact_type: string; parent_id: string | null }>,
    rootId: string,
  ): unknown {
    const map = new Map<string, { id: string; name: string; contact_type: string; parent_id: string | null; children: unknown[] }>();
    for (const r of rows) map.set(r.id, { ...r, children: [] });
    let root: unknown = null;
    for (const node of map.values()) {
      if (node.id === rootId) { root = node; continue; }
      const parent = node.parent_id ? map.get(node.parent_id) : null;
      if (parent) (parent.children as unknown[]).push(node);
    }
    return root;
  }

  // ── Customer health scores ───────────────────────────────────────────

  async calculateHealthScore(ctx: CatalogContext, contactId: string) {
    const { conn, scope } = await this.open(ctx);
    const params0: unknown[] = [contactId];
    const f0 = companyFilter(scope, 'c', params0.length + 1);
    if (f0?.param) params0.push(f0.param);
    const [contact] = await conn.query(
      `SELECT c.id, c.company_id, c.branch_id FROM contacts c WHERE c.id = $1 AND c.is_active ${f0?.sql ? `AND ${f0.sql}` : ''}`,
      params0,
    );
    if (!contact) throw new BadRequestException('Contact not found');

    const factors = [
      { key: 'activity', label: 'Recent activity', weight: 25, score: await this.scoreActivity(conn as Conn, contactId) },
      { key: 'orders', label: 'Order frequency & value', weight: 25, score: await this.scoreOrders(conn as Conn, contactId) },
      { key: 'invoices', label: 'Payment timeliness', weight: 20, score: await this.scoreInvoices(conn as Conn, contactId) },
      { key: 'complaints', label: 'Complaint history', weight: 15, score: await this.scoreComplaints(conn as Conn, contactId) },
      { key: 'nps', label: 'NPS / feedback', weight: 15, score: await this.scoreNps(conn as Conn, contactId) },
    ];

    const overall = Math.round(factors.reduce((s, f) => s + (f.score * f.weight) / 100, 0) * 100) / 100;
    const risk_level = overall >= 70 ? 'healthy' : overall >= 40 ? 'at_risk' : 'churning';

    await conn.query(
      `INSERT INTO crm_customer_health_scores (contact_id, overall_score, risk_level, factors, calculated_at, calculated_by, company_id, branch_id)
       VALUES ($1, $2, $3, $4::jsonb, now(), $5, $6, $7)
       ON CONFLICT (contact_id) DO UPDATE SET overall_score = $2, risk_level = $3, factors = $4::jsonb, calculated_at = now(), calculated_by = $5,
         company_id = $6, branch_id = $7, updated_at = now()`,
      [contactId, overall, risk_level, JSON.stringify(factors), ctx.user?.sub ?? null, contact.company_id ?? null, contact.branch_id ?? null],
    );

    this.record(ctx, ENTITY.contact, contactId, 'updated', `Health score calculated: ${overall} (${risk_level})`);
    return { contact_id: contactId, overall_score: overall, risk_level, factors };
  }

  async listHealthScores(ctx: CatalogContext, q: { risk_level?: string; min_score?: number; max_score?: number; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const page = Math.max(1, q.page ?? 1);
    const limit = Math.min(100, Math.max(1, q.limit ?? 40));
    const offset = (page - 1) * limit;

    const params: unknown[] = [];
    const where: string[] = ['c.is_active', 'c.is_customer'];
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f?.param) { params.push(f.param); where.push(f.sql); }
    if (q.risk_level) where.push(`h.risk_level = $${params.push(q.risk_level)}`);
    if (q.min_score != null) where.push(`h.overall_score >= $${params.push(q.min_score)}`);
    if (q.max_score != null) where.push(`h.overall_score <= $${params.push(q.max_score)}`);

    const w = where.join(' AND ');
    const filterParams = [...params];
    const lim = params.push(limit);
    const off = params.push(offset);

    const rows = await conn.query(
      `SELECT c.id, c.name, c.contact_type, c.email, c.phone,
              h.overall_score, h.risk_level, h.factors, h.calculated_at
         FROM contacts c
         LEFT JOIN crm_customer_health_scores h ON h.contact_id = c.id
        WHERE ${w}
        ORDER BY COALESCE(h.overall_score, -1) ASC, c.name ASC
        LIMIT $${lim} OFFSET $${off}`,
      params,
    );

    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM contacts c LEFT JOIN crm_customer_health_scores h ON h.contact_id = c.id WHERE ${w}`,
      filterParams,
    );

    return { items: rows, page, limit, total, meta: { total } };
  }

  async getHealthScore(ctx: CatalogContext, contactId: string) {
    const { conn, scope } = await this.open(ctx);
    const [contact] = await this.visibleContacts(conn, scope, [contactId]);
    if (!contact) throw new BadRequestException('Contact not found');
    const [score] = await conn.query(
      `SELECT overall_score, risk_level, factors, calculated_at FROM crm_customer_health_scores WHERE contact_id = $1`,
      [contactId],
    );
    return score ?? { overall_score: null, risk_level: 'unknown', factors: [], calculated_at: null };
  }

  private async scoreActivity(conn: Conn, contactId: string): Promise<number> {
    const [r] = await conn.query(
      `SELECT count(*)::int AS cnt, max(a.created_at) AS last_at
         FROM crm_activities a WHERE a.related_type = 'contact' AND a.related_id = $1 AND a.is_active AND a.created_at > now() - interval '90 days'`,
      [contactId],
    );
    if (!r || r.cnt === 0) return 0;
    const recency = r.last_at ? Math.max(0, 1 - (Date.now() - new Date(r.last_at).getTime()) / (90 * 86400000)) : 0;
    const frequency = Math.min(1, r.cnt / 10);
    return Math.round((recency * 50 + frequency * 50) * 100) / 100;
  }

  private async scoreOrders(conn: Conn, contactId: string): Promise<number> {
    const [r] = await conn.query(
      `SELECT count(*)::int AS cnt, COALESCE(sum(amount_total), 0)::float AS total
         FROM sales_orders WHERE customer_id = $1 AND state NOT IN ('cancel','draft') AND created_at > now() - interval '365 days'`,
      [contactId],
    );
    if (!r || r.cnt === 0) return 0;
    const frequency = Math.min(1, r.cnt / 12);
    const value = Math.min(1, r.total / 500000);
    return Math.round((frequency * 50 + value * 50) * 100) / 100;
  }

  private async scoreInvoices(conn: Conn, contactId: string): Promise<number> {
    const [r] = await conn.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE payment_state = 'paid')::int AS paid,
              count(*) FILTER (WHERE state = 'posted' AND payment_state NOT IN ('paid','reversed') AND due_date < now())::int AS overdue
         FROM invoices WHERE customer_id = $1 AND created_at > now() - interval '365 days'`,
      [contactId],
    );
    if (!r || r.total === 0) return 50;
    const paidRatio = r.paid / r.total;
    const overduePenalty = Math.min(1, r.overdue / 3) * 30;
    return Math.round(Math.max(0, paidRatio * 100 - overduePenalty) * 100) / 100;
  }

  private async scoreComplaints(conn: Conn, contactId: string): Promise<number> {
    const [r] = await conn.query(
      `SELECT count(*)::int AS cnt, count(*) FILTER (WHERE status IN ('resolved','closed'))::int AS resolved
         FROM crm_complaints WHERE contact_id = $1 AND is_active AND created_at > now() - interval '365 days'`,
      [contactId],
    );
    if (!r || r.cnt === 0) return 80;
    const resolvedRatio = r.resolved / r.cnt;
    return Math.round(Math.max(0, 100 - (r.cnt * 10) + (resolvedRatio * 30)) * 100) / 100;
  }

  private async scoreNps(conn: Conn, contactId: string): Promise<number> {
    const [r] = await conn.query(
      `SELECT avg(score)::float AS avg_score FROM crm_feedback WHERE contact_id = $1 AND score IS NOT NULL AND is_active`,
      [contactId],
    );
    if (!r?.avg_score) return 50;
    return Math.round(r.avg_score * 10 * 100) / 100;
  }

  // ── Quotation discount approval ──────────────────────────────────────

  async requestDiscountApproval(ctx: CatalogContext, opportunityId: string, dto: { discount_percent: number; reason?: string }) {
    const { conn, scope } = await this.open(ctx);
    const { params, sql } = this.scoped(scope, 'o');
    const [opp] = await conn.query(
      `SELECT o.id, o.code, o.name, o.expected_revenue, o.company_id FROM crm_opportunities o WHERE o.id = $${params.push(opportunityId)} AND o.is_active${sql}`,
      params,
    );
    if (!opp) throw new BadRequestException('Opportunity not found');
    if (!this.approvalsService) throw new BadRequestException('Approval engine not available');

    const result = await this.approvalsService.submitRequest(ctx.tenantId, {
      workflow_type: 'sales_discount',
      entity_type: 'crm_opportunity',
      entity_id: opportunityId,
      reference_number: opp.code,
      title: `${dto.discount_percent}% discount on ${opp.name}`,
      description: dto.reason ?? `Discount of ${dto.discount_percent}% requested on deal ${opp.code} (value: ${opp.expected_revenue}).`,
      amount: opp.expected_revenue ? Number(opp.expected_revenue) * (dto.discount_percent / 100) : undefined,
      submitter_id: ctx.user?.sub,
      submitter_name: (ctx.user as unknown as Record<string, unknown>)?.full_name as string ?? 'CRM User',
      company_id: opp.company_id ?? undefined,
      metadata: { discount_percent: dto.discount_percent },
    } as any, ctx.user);

    this.record(ctx, ENTITY.opportunity, opportunityId, 'updated', `Discount approval requested: ${dto.discount_percent}%`);
    return result;
  }

  async getDiscountApprovalStatus(ctx: CatalogContext, opportunityId: string) {
    const { conn, scope } = await this.open(ctx);
    const { params, sql } = this.scoped(scope, 'o');
    const [opp] = await conn.query(
      `SELECT o.id FROM crm_opportunities o WHERE o.id = $${params.push(opportunityId)} AND o.is_active${sql}`,
      params,
    );
    if (!opp) throw new BadRequestException('Opportunity not found');

    return conn.query(
      `SELECT id, status, title, created_at, updated_at FROM approval_requests WHERE entity_type = 'crm_opportunity' AND entity_id = $1 ORDER BY created_at DESC LIMIT 10`,
      [opportunityId],
    );
  }

  async applyApprovedDiscount(ctx: CatalogContext, opportunityId: string) {
    const { conn, scope } = await this.open(ctx);
    const { params, sql } = this.scoped(scope, 'o');
    const [opp] = await conn.query(
      `SELECT o.id, o.expected_revenue, o.discount_approval_applied_id, o.sale_order_id FROM crm_opportunities o WHERE o.id = $${params.push(opportunityId)} AND o.is_active${sql}`,
      params,
    );
    if (!opp) throw new BadRequestException('Opportunity not found');

    const [approval] = await conn.query(
      `SELECT id, status, title FROM approval_requests WHERE entity_type = 'crm_opportunity' AND entity_id = $1 AND workflow_type = 'sales_discount'
        ORDER BY created_at DESC LIMIT 1`,
      [opportunityId],
    );
    if (!approval) throw new BadRequestException('No discount approval request found');
    if (approval.status === 'rejected') throw new BadRequestException('The discount approval was rejected');
    if (approval.status !== 'approved') throw new BadRequestException('The discount approval is still pending');
    if (opp.discount_approval_applied_id === approval.id) throw new BadRequestException('This approved discount is already applied');

    const pctMatch = approval.title?.match(/^(\d+(?:\.\d+)?)%/);
    const pct = pctMatch ? Number(pctMatch[1]) : 0;
    if (pct <= 0 || pct > 100) throw new BadRequestException('Could not determine discount percentage from the approval');

    const discounted = Math.round(Number(opp.expected_revenue ?? 0) * (1 - pct / 100) * 100) / 100;
    await conn.query(
      `UPDATE crm_opportunities SET expected_revenue = $1, discount_approval_applied_id = $4, updated_at = now(), updated_by = $2 WHERE id = $3`,
      [discounted, ctx.user?.sub ?? null, opportunityId, approval.id],
    );

    let linesUpdated = 0;
    if (opp.sale_order_id) {
      const [order] = await conn.query(
        `SELECT id, state FROM sales_orders WHERE id = $1`, [opp.sale_order_id],
      );
      // Quotations only (draft or sent); a confirmed order keeps its prices.
      if (order && (order.state === 'draft' || order.state === 'sent')) {
        const updated: Array<{ n: number }> = await conn.query(
          `WITH upd AS (
             UPDATE sales_order_lines SET discount_percent = $1, updated_at = now()
              WHERE order_id = $2 AND display_type IS NULL
             RETURNING 1
           ) SELECT count(*)::int AS n FROM upd`,
          [pct, order.id],
        );
        linesUpdated = updated[0]?.n ?? 0;
        if (linesUpdated > 0) {
          await conn.query(
            `UPDATE sales_orders SET totals_stale = true, updated_at = now() WHERE id = $1`,
            [order.id],
          );
        }
      }
    }

    this.record(ctx, ENTITY.opportunity, opportunityId, 'updated',
      `${pct}% approved discount applied (new value: ${discounted})${linesUpdated ? `, ${linesUpdated} quotation lines updated` : ''}`);
    return { ok: true, discount_percent: pct, new_revenue: discounted, lines_updated: linesUpdated };
  }

  async checkDiscountBlocked(ctx: CatalogContext, opportunityId: string): Promise<{ blocked: boolean; reason?: string }> {
    const { conn, scope } = await this.open(ctx);
    const { params, sql } = this.scoped(scope, 'o');
    const [opp] = await conn.query(
      `SELECT o.id FROM crm_opportunities o WHERE o.id = $${params.push(opportunityId)} AND o.is_active${sql}`,
      params,
    );
    if (!opp) throw new BadRequestException('Opportunity not found');
    const [approval] = await conn.query(
      `SELECT id, status FROM approval_requests WHERE entity_type = 'crm_opportunity' AND entity_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [opportunityId],
    );
    if (!approval) return { blocked: false };
    if (approval.status === 'pending') return { blocked: true, reason: 'A discount approval is pending; the quotation cannot be confirmed until it is approved or rejected' };
    if (approval.status === 'rejected') return { blocked: false, reason: 'The discount was rejected; the quotation is confirmed without it' };
    return { blocked: false };
  }

  // Calls: CRM shows the VoIP module's call button (PhoneActionSlot); it doesn't dial itself.

  // ── SMS ──────────────────────────────────────────────────────────────

  private static readonly SMS_THROTTLE_PER_USER_PER_HOUR = 20;

  async sendSms(ctx: CatalogContext, contactId: string, dto: { message: string; to_number?: string }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [contactId];
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f?.param) params.push(f.param);
    const [contact] = await conn.query(
      `SELECT id, name, phone, mobile, company_id, branch_id FROM contacts WHERE id = $1 AND is_active ${f?.sql ? `AND ${f.sql}` : ''}`,
      params,
    );
    if (!contact) throw new BadRequestException('Contact not found');
    if (!this.smsService) throw new BadRequestException('SMS gateway not configured');

    const allowed = [contact.phone, contact.mobile].filter(Boolean) as string[];
    const to = dto.to_number || contact.phone || contact.mobile;
    if (!to) throw new BadRequestException(`${contact.name} has no phone number`);
    if (dto.to_number && !allowed.includes(dto.to_number)) {
      throw new BadRequestException('The number must be one of the contact\'s own phone numbers');
    }

    await this.checkSmsThrottle(conn, ctx.user?.sub ?? null);

    const result = await this.smsService.send({
      tenantId: ctx.tenantId,
      to,
      text: dto.message,
      purpose: 'crm_follow_up',
      referenceType: 'contact',
      referenceId: contactId,
      userId: ctx.user?.sub ?? null,
      companyId: contact.company_id,
      branchId: contact.branch_id,
    });

    this.record(ctx, ENTITY.contact, contactId, 'interaction', `SMS sent to ${to}`);
    return { contact_id: contactId, to, status: result.status, message_id: result.messageId };
  }

  async sendLeadSms(ctx: CatalogContext, leadId: string, dto: { message: string; to_number?: string }) {
    const { conn, scope } = await this.open(ctx);
    const { params, sql } = this.scoped(scope, 'l');
    const [lead] = await conn.query(
      `SELECT l.id, l.title, l.phone, l.mobile, l.company_id, l.branch_id FROM crm_leads l WHERE l.id = $${params.push(leadId)} AND l.is_active${sql}`,
      params,
    );
    if (!lead) throw new BadRequestException('Lead not found');
    if (!this.smsService) throw new BadRequestException('SMS gateway not configured');

    const allowed = [lead.phone, lead.mobile].filter(Boolean) as string[];
    const to = dto.to_number || lead.phone || lead.mobile;
    if (!to) throw new BadRequestException(`Lead "${lead.title}" has no phone number`);
    if (dto.to_number && !allowed.includes(dto.to_number)) {
      throw new BadRequestException('The number must be one of the lead\'s own phone numbers');
    }

    await this.checkSmsThrottle(conn, ctx.user?.sub ?? null);

    const result = await this.smsService.send({
      tenantId: ctx.tenantId,
      to,
      text: dto.message,
      purpose: 'crm_follow_up',
      referenceType: 'lead',
      referenceId: leadId,
      userId: ctx.user?.sub ?? null,
      companyId: lead.company_id,
      branchId: lead.branch_id,
    });

    this.record(ctx, ENTITY.lead, leadId, 'interaction', `SMS sent to ${to}`);
    return { lead_id: leadId, to, status: result.status, message_id: result.messageId };
  }

  private async checkSmsThrottle(conn: Conn, userId: string | null): Promise<void> {
    if (!userId) return;
    const [r] = await conn.query(
      `SELECT count(*)::int AS cnt FROM sms_messages WHERE user_id = $1 AND created_at > now() - interval '1 hour'`,
      [userId],
    );
    if (r && r.cnt >= CrmCustomersService.SMS_THROTTLE_PER_USER_PER_HOUR) {
      throw new BadRequestException(`SMS limit reached (${CrmCustomersService.SMS_THROTTLE_PER_USER_PER_HOUR} per hour). Try again later.`);
    }
  }
}
