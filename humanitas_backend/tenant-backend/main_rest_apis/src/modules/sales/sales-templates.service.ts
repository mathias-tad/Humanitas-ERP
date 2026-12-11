import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible, resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';
import { templateLinesProblem, type TemplateLine } from './sales.rules';
import type { SaveQuotationTemplateDto } from './sales.dto';

type Row = Record<string, any>;
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);

/**
 * Quotation templates (featureslist §4, Odoo Sales -> Quotation templates): the products, sections,
 * notes and optional products, validity, notes and terms a new quotation starts from. Prices are not
 * kept: the quotation takes them from the customer's price list. Scope (rule 16): a template belongs
 * to a company and branch like the orders made from it.
 */
@Injectable()
export class SalesTemplatesService {
  constructor(private readonly databaseService: DatabaseService, private readonly timeline: ActivityTimelineService) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  async list(ctx: CatalogContext, includeArchived = false) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where = includeArchived ? ['true'] : ['t.is_active = true'];
    const f = companyFilter(scope, 't', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    return conn.query(
      `SELECT t.id, t.name, t.validity_days, t.is_active, t.company_id, t.branch_id, t.updated_at,
              (SELECT count(*)::int FROM sales_quotation_template_lines l WHERE l.template_id = t.id AND l.display_type IS NULL AND NOT l.is_optional) AS products,
              (SELECT count(*)::int FROM sales_quotation_template_lines l WHERE l.template_id = t.id AND l.is_optional) AS options
         FROM sales_quotation_templates t
        WHERE ${where.join(' AND ')}
        ORDER BY t.is_active DESC, lower(t.name)`,
      params,
    );
  }

  /** A template the person can see, with its lines (product names for the form). */
  async find(conn: Queryable, scope: CompanyScope, id: string): Promise<Row & { lines: (TemplateLine & Row)[] }> {
    const [t] = await conn.query(`SELECT * FROM sales_quotation_templates WHERE id = $1`, [id]);
    if (!t || !isVisible(scope, t.company_id, t.branch_id)) throw new NotFoundException('That quotation template was not found');
    const lines = await conn.query(
      `SELECT l.id, l.sequence, l.is_optional, l.display_type, l.product_id, l.name, l.quantity, l.discount_percent,
              p.name AS product_name, p.is_active AS product_active, p.can_be_sold
         FROM sales_quotation_template_lines l LEFT JOIN products p ON p.id = l.product_id
        WHERE l.template_id = $1 ORDER BY l.is_optional, l.sequence, l.created_at`,
      [id],
    );
    return { ...t, lines };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    return this.find(conn, scope, id);
  }

  private async checkProducts(conn: Queryable, scope: CompanyScope, dto: SaveQuotationTemplateDto) {
    const problem = templateLinesProblem(dto.lines);
    if (problem) throw new BadRequestException(problem);
    const ids = [...new Set(dto.lines.filter((l) => !l.display_type && l.product_id).map((l) => String(l.product_id)))];
    if (!ids.length) return;
    const rows: Row[] = await conn.query(
      `SELECT id, name, company_id, branch_id, is_active, can_be_sold, has_variants FROM products WHERE id = ANY($1::uuid[])`, [ids],
    );
    const byId = new Map(rows.map((r) => [String(r.id), r]));
    for (const [i, l] of dto.lines.entries()) {
      if (l.display_type || !l.product_id) continue;
      const p = byId.get(String(l.product_id));
      if (!p || !isVisible(scope, p.company_id, p.branch_id)) throw new BadRequestException(`Line ${i + 1}: that product was not found in your company or branch`);
      if (p.has_variants) throw new BadRequestException(`Line ${i + 1}: "${p.name}" has variants; choose one of them`);
      if (p.is_active === false || p.can_be_sold === false) throw new BadRequestException(`Line ${i + 1}: "${p.name}" is not sold`);
    }
  }

  private async writeLines(m: Queryable, templateId: string, dto: SaveQuotationTemplateDto) {
    await m.query(`DELETE FROM sales_quotation_template_lines WHERE template_id = $1`, [templateId]);
    for (const [i, l] of dto.lines.entries()) {
      await m.query(
        `INSERT INTO sales_quotation_template_lines (template_id, sequence, is_optional, display_type, product_id, name, quantity, discount_percent)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [templateId, (i + 1) * 10, !l.display_type && !!l.is_optional, l.display_type ?? null, l.display_type ? null : l.product_id,
          blank(l.name), l.display_type ? 0 : Number(l.quantity ?? 1), l.display_type ? 0 : Number(l.discount_percent ?? 0)],
      );
    }
  }

  private record(ctx: CatalogContext, id: string, eventType: 'created' | 'updated' | 'deleted', summary: string) {
    return this.timeline.record(ctx.tenantId, {
      entityType: 'sales_quotation_template', entityId: id, eventType, moduleKey: 'sales', summary, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  async create(ctx: CatalogContext, dto: SaveQuotationTemplateDto) {
    const { conn, scope } = await this.open(ctx);
    if (!String(dto.name ?? '').trim()) throw new BadRequestException('Give the template a name');
    await this.checkProducts(conn, scope, dto);
    const id = await conn.transaction(async (m: Queryable) => {
      const [t] = await m.query(
        `INSERT INTO sales_quotation_templates (name, validity_days, notes, terms, is_active, company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING id`,
        [dto.name.trim(), dto.validity_days ?? null, blank(dto.notes), blank(dto.terms), dto.is_active ?? true,
          defaultRecordCompany(scope) ?? null, defaultRecordBranch(scope), ctx.user?.sub ?? null],
      );
      await this.writeLines(m, t.id, dto);
      return String(t.id);
    });
    await this.record(ctx, id, 'created', `Quotation template ${dto.name.trim()} created`);
    return this.find(conn, scope, id);
  }

  async update(ctx: CatalogContext, id: string, dto: SaveQuotationTemplateDto) {
    const { conn, scope } = await this.open(ctx);
    await this.find(conn, scope, id);
    if (!String(dto.name ?? '').trim()) throw new BadRequestException('Give the template a name');
    await this.checkProducts(conn, scope, dto);
    await conn.transaction(async (m: Queryable) => {
      await m.query(
        `UPDATE sales_quotation_templates SET name = $1, validity_days = $2, notes = $3, terms = $4, is_active = $5, updated_by = $6, updated_at = now()
          WHERE id = $7`,
        [dto.name.trim(), dto.validity_days ?? null, blank(dto.notes), blank(dto.terms), dto.is_active ?? true, ctx.user?.sub ?? null, id],
      );
      await this.writeLines(m, id, dto);
    });
    await this.record(ctx, id, 'updated', `Quotation template ${dto.name.trim()} updated`);
    return this.find(conn, scope, id);
  }

  /** Templates already used by quotations are archived (the quotations keep a link); others are deleted. */
  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.find(conn, scope, id);
    const [used] = await conn.query(`SELECT 1 FROM sales_orders WHERE template_id = $1 LIMIT 1`, [id]);
    if (used) {
      await conn.query(`UPDATE sales_quotation_templates SET is_active = false, updated_by = $1, updated_at = now() WHERE id = $2`, [ctx.user?.sub ?? null, id]);
      await this.record(ctx, id, 'updated', `Quotation template ${t.name} archived (quotations use it)`);
      return { id, archived: true };
    }
    await conn.query(`DELETE FROM sales_quotation_templates WHERE id = $1`, [id]);
    await this.record(ctx, id, 'deleted', `Quotation template ${t.name} deleted`);
    return { id, deleted: true };
  }
}
