import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter } from '../../common/records/record-scope';
import { CrmBase, ENTITY } from './crm.base';

@Injectable()
export class CrmCustomersService extends CrmBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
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
}
