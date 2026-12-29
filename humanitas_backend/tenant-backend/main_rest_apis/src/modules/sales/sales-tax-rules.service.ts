import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter, defaultRecordCompany, defaultRecordBranch, isVisible,
  resolveCompanyScope, type Queryable,
} from '../../common/records/record-scope';
import type { CreateTaxRuleDto, ListTaxRulesDto, UpdateTaxRuleDto } from './sales-tax-rules.dto';

type Row = Record<string, any>;

@Injectable()
export class SalesTaxRulesService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
  ) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  async list(ctx: CatalogContext, q: ListTaxRulesDto) {
    const { conn, scope } = await this.open(ctx);
    const page = Math.max(1, q.page ?? 1);
    const limit = Math.min(100, Math.max(1, q.limit ?? 40));
    const offset = (page - 1) * limit;

    const params: any[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'r', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }

    if (q.country_code) { params.push(q.country_code); where.push(`r.country_code = $${params.length}`); }
    if (q.region) { params.push(q.region); where.push(`r.region = $${params.length}`); }
    if (q.tax_type) { params.push(q.tax_type); where.push(`r.tax_type = $${params.length}`); }
    if (q.applies_to) { params.push(q.applies_to); where.push(`r.applies_to = $${params.length}`); }
    if (q.search) { params.push(`%${q.search}%`); where.push(`(r.name ILIKE $${params.length} OR r.code ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [{ count }] = await conn.query(`SELECT count(*)::int AS count FROM sales_tax_rules r ${w}`, params);
    params.push(limit, offset);
    const data: Row[] = await conn.query(
      `SELECT r.*, (SELECT json_agg(json_build_object('id', c.id, 'child_tax_id', c.child_tax_id, 'sequence', c.sequence))
         FROM sales_tax_rule_components c WHERE c.tax_rule_id = r.id) AS components
       FROM sales_tax_rules r ${w} ORDER BY r.sequence, r.name LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    return { data, meta: { total: count, page, limit } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [rule] = await conn.query(`SELECT * FROM sales_tax_rules WHERE id = $1`, [id]);
    if (!rule || !isVisible(scope, rule.company_id, rule.branch_id)) throw new NotFoundException('Tax rule not found');

    const components: Row[] = await conn.query(
      `SELECT c.*, t.name AS child_name, t.code AS child_code, t.rate AS child_rate
       FROM sales_tax_rule_components c JOIN sales_tax_rules t ON t.id = c.child_tax_id
       WHERE c.tax_rule_id = $1 ORDER BY c.sequence`,
      [id],
    );
    return { ...rule, components };
  }

  async create(ctx: CatalogContext, dto: CreateTaxRuleDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = defaultRecordCompany(scope);
    const branchId = defaultRecordBranch(scope);

    const [existing] = await conn.query(`SELECT id FROM sales_tax_rules WHERE code = $1 AND (company_id = $2 OR company_id IS NULL) LIMIT 1`, [dto.code, companyId]);
    if (existing) throw new BadRequestException(`A tax rule with code "${dto.code}" already exists`);

    const [rule] = await conn.query(
      `INSERT INTO sales_tax_rules (name, code, tax_type, rate, region, country_code, applies_to, is_compound, is_group, sequence, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
      [dto.name, dto.code, dto.tax_type, dto.rate, dto.region ?? null, dto.country_code ?? null,
       dto.applies_to ?? 'sale', dto.is_compound ?? false, dto.is_group ?? false, dto.sequence ?? 10,
       companyId, branchId],
    );

    if (dto.child_tax_ids?.length) {
      await this.syncComponents(conn, rule.id, dto.child_tax_ids);
    }

    await this.timeline.record(ctx.tenantId, {
      entityType: 'tax_rule', entityId: rule.id, eventType: 'created', moduleKey: 'sales',
      summary: `Tax rule "${rule.name}" (${rule.code}) created`, actorId: ctx.user?.sub, client: ctx.client,
    });

    return rule;
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateTaxRuleDto) {
    const { conn, scope } = await this.open(ctx);
    const [rule] = await conn.query(`SELECT * FROM sales_tax_rules WHERE id = $1`, [id]);
    if (!rule || !isVisible(scope, rule.company_id, rule.branch_id)) throw new NotFoundException('Tax rule not found');

    const sets: string[] = [];
    const params: any[] = [id];

    const field = (key: string, val: any) => {
      if (val !== undefined) { params.push(val); sets.push(`${key} = $${params.length}`); }
    };
    field('name', dto.name);
    field('code', dto.code);
    field('tax_type', dto.tax_type);
    field('rate', dto.rate);
    field('region', dto.region);
    field('country_code', dto.country_code);
    field('applies_to', dto.applies_to);
    field('is_compound', dto.is_compound);
    field('is_group', dto.is_group);
    field('sequence', dto.sequence);
    field('active', dto.active);

    if (sets.length) {
      sets.push('updated_at = now()');
      await conn.query(`UPDATE sales_tax_rules SET ${sets.join(', ')} WHERE id = $1`, params);
    }

    if (dto.child_tax_ids !== undefined) {
      await this.syncComponents(conn, id, dto.child_tax_ids);
    }

    await this.timeline.record(ctx.tenantId, {
      entityType: 'tax_rule', entityId: id, eventType: 'updated', moduleKey: 'sales',
      summary: `Tax rule "${dto.name ?? rule.name}" updated`, actorId: ctx.user?.sub, client: ctx.client,
    });

    return this.get(ctx, id);
  }

  async archive(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [rule] = await conn.query(`SELECT * FROM sales_tax_rules WHERE id = $1`, [id]);
    if (!rule || !isVisible(scope, rule.company_id, rule.branch_id)) throw new NotFoundException('Tax rule not found');

    await conn.query(`UPDATE sales_tax_rules SET active = false, updated_at = now() WHERE id = $1`, [id]);

    await this.timeline.record(ctx.tenantId, {
      entityType: 'tax_rule', entityId: id, eventType: 'updated', moduleKey: 'sales',
      summary: `Tax rule "${rule.name}" archived`, actorId: ctx.user?.sub, client: ctx.client,
    });

    return { archived: true };
  }

  /** Compute tax amount for a base amount using the given rule. */
  async computeTax(conn: Queryable, taxRuleId: string, baseAmount: number): Promise<{ tax_amount: number; breakdown: { name: string; code: string; rate: number; amount: number }[] }> {
    const [rule] = await conn.query(`SELECT * FROM sales_tax_rules WHERE id = $1 AND active = true`, [taxRuleId]);
    if (!rule) return { tax_amount: 0, breakdown: [] };

    if (rule.is_group) {
      return this.computeGroupTax(conn, rule, baseAmount);
    }
    if (rule.is_compound) {
      return this.computeCompoundTax(conn, rule, baseAmount);
    }

    const amount = Math.round(baseAmount * (rule.rate / 100) * 100) / 100;
    return { tax_amount: amount, breakdown: [{ name: rule.name, code: rule.code, rate: Number(rule.rate), amount }] };
  }

  private async computeGroupTax(conn: Queryable, rule: Row, baseAmount: number) {
    const children: Row[] = await conn.query(
      `SELECT t.* FROM sales_tax_rule_components c JOIN sales_tax_rules t ON t.id = c.child_tax_id
       WHERE c.tax_rule_id = $1 AND t.active = true ORDER BY c.sequence`,
      [rule.id],
    );
    let total = 0;
    const breakdown: { name: string; code: string; rate: number; amount: number }[] = [];
    for (const child of children) {
      const amount = Math.round(baseAmount * (child.rate / 100) * 100) / 100;
      total += amount;
      breakdown.push({ name: child.name, code: child.code, rate: Number(child.rate), amount });
    }
    return { tax_amount: Math.round(total * 100) / 100, breakdown };
  }

  private async computeCompoundTax(conn: Queryable, rule: Row, baseAmount: number) {
    const children: Row[] = await conn.query(
      `SELECT t.* FROM sales_tax_rule_components c JOIN sales_tax_rules t ON t.id = c.child_tax_id
       WHERE c.tax_rule_id = $1 AND t.active = true ORDER BY c.sequence`,
      [rule.id],
    );
    let running = baseAmount;
    let total = 0;
    const breakdown: { name: string; code: string; rate: number; amount: number }[] = [];
    for (const child of children) {
      const amount = Math.round(running * (child.rate / 100) * 100) / 100;
      total += amount;
      running += amount;
      breakdown.push({ name: child.name, code: child.code, rate: Number(child.rate), amount });
    }
    return { tax_amount: Math.round(total * 100) / 100, breakdown };
  }

  private async syncComponents(conn: Queryable, ruleId: string, childIds: string[]) {
    await conn.query(`DELETE FROM sales_tax_rule_components WHERE tax_rule_id = $1`, [ruleId]);
    for (let i = 0; i < childIds.length; i++) {
      await conn.query(
        `INSERT INTO sales_tax_rule_components (tax_rule_id, child_tax_id, sequence) VALUES ($1, $2, $3)`,
        [ruleId, childIds[i], (i + 1) * 10],
      );
    }
  }
}
