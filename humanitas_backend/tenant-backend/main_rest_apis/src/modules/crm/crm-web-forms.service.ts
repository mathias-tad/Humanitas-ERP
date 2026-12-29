import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, isVisible, type CompanyScope, type Queryable, defaultRecordCompany, defaultRecordBranch, assertCompanyAssignable, assertBranchAssignable } from '../../common/records/record-scope';
import { CrmBase, ENTITY, blankToNull, setClause } from './crm.base';
import { CrmRoutingService } from './crm-routing.service';

export interface WebForm {
  id: string;
  name: string;
  slug: string;
  fields: WebFormField[];
  campaign_tag: string | null;
  source_id: string | null;
  owner_id: string | null;
  captcha: 'none' | 'turnstile';
  redirect_url: string | null;
  thank_you: string | null;
  is_active: boolean;
  company_id: string | null;
  branch_id: string | null;
}

export interface WebFormField {
  name: string;
  label: string;
  type: 'text' | 'email' | 'phone' | 'textarea' | 'select';
  required: boolean;
  options?: string[];
  map_to?: string; // which crm_leads column this maps to
}

const FORM_SQL = `SELECT * FROM crm_web_forms`;

/** Web-to-lead forms: embeddable forms that create leads without authentication (CRM 1.1). */
@Injectable()
export class CrmWebFormsService extends CrmBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
    private readonly routing: CrmRoutingService,
  ) {
    super();
  }

  async list(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const f = companyFilter(scope, 'f', 1);
    if (f) params.push(f.param);
    return conn.query(`${FORM_SQL} f ${f ? `WHERE ${f.sql}` : ''} ORDER BY f.name`, params);
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [form] = await conn.query(`${FORM_SQL} WHERE id = $1`, [id]);
    if (!form || !isVisible(scope, form.company_id, form.branch_id)) throw new NotFoundException('Form not found');
    return form;
  }

  async create(ctx: CatalogContext, dto: { name: string; slug: string; fields?: WebFormField[]; campaign_tag?: string; source_id?: string; owner_id?: string; captcha?: string; redirect_url?: string; thank_you?: string; company_id?: string; branch_id?: string }) {
    const { conn, scope } = await this.open(ctx);
    const companyId = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, companyId);
    const branchId = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branchId);
    const slug = dto.slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-');
    if (!slug) throw new BadRequestException('The form needs a URL slug');
    const [row] = await conn.query(
      `INSERT INTO crm_web_forms (name, slug, fields, campaign_tag, source_id, owner_id, captcha, redirect_url, thank_you, company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12) RETURNING *`,
      [dto.name.trim(), slug, JSON.stringify(dto.fields ?? []), blankToNull(dto.campaign_tag) ?? null,
        dto.source_id ?? null, dto.owner_id ?? null, dto.captcha ?? 'none', blankToNull(dto.redirect_url) ?? null,
        blankToNull(dto.thank_you) ?? null, companyId ?? null, branchId ?? null, ctx.user?.sub ?? null],
    ).catch((e: unknown) => this.rethrow(e));
    return row;
  }

  async update(ctx: CatalogContext, id: string, dto: Partial<{ name: string; slug: string; fields: WebFormField[]; campaign_tag: string; source_id: string; owner_id: string; captcha: string; redirect_url: string; thank_you: string; is_active: boolean }>) {
    const { conn, scope } = await this.open(ctx);
    const form = await this.findVisible(conn, scope, id);
    const row: Record<string, unknown> = {
      ...dto,
      name: dto.name?.trim(),
      slug: dto.slug ? dto.slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-') : undefined,
      fields: dto.fields ? JSON.stringify(dto.fields) : undefined,
      campaign_tag: dto.campaign_tag !== undefined ? blankToNull(dto.campaign_tag) : undefined,
      redirect_url: dto.redirect_url !== undefined ? blankToNull(dto.redirect_url) : undefined,
      thank_you: dto.thank_you !== undefined ? blankToNull(dto.thank_you) : undefined,
    };
    const set = setClause(row, ['name', 'slug', 'fields', 'campaign_tag', 'source_id', 'owner_id', 'captcha', 'redirect_url', 'thank_you', 'is_active']);
    if (!set.present.length) return form;
    const [updated] = await conn.query(
      `UPDATE crm_web_forms SET ${set.sql}, updated_by = $${set.params.length + 1}, updated_at = now() WHERE id = $${set.params.length + 2} RETURNING *`,
      [...set.params, ctx.user?.sub ?? null, id],
    ).catch((e: unknown) => this.rethrow(e));
    return updated;
  }

  async archive(ctx: CatalogContext, id: string) {
    return this.update(ctx, id, { is_active: false });
  }

  /** Public: resolve a form by its slug (for the embeddable page). No auth required. */
  async getBySlug(tenantId: string, slug: string): Promise<WebForm | null> {
    const conn = await this.databaseService.getTenantConnectionById(tenantId);
    const [form] = await conn.query(`SELECT * FROM crm_web_forms WHERE lower(slug) = $1 AND is_active`, [slug.toLowerCase()]);
    return form ?? null;
  }

  /** Public: submit a web-to-lead form. Creates a lead and records the submission. Rate-limited by the controller. */
  async submit(tenantId: string, slug: string, data: Record<string, unknown>, meta: { ip?: string; userAgent?: string }): Promise<{ lead_id: string; redirect_url: string | null; thank_you: string | null }> {
    const conn = await this.databaseService.getTenantConnectionById(tenantId);
    const form = await this.getBySlug(tenantId, slug);
    if (!form) throw new NotFoundException('Form not found');

    // Map form data to lead fields.
    const leadData: Record<string, unknown> = {};
    for (const field of (form.fields ?? [])) {
      const value = data[field.name];
      if (field.required && !value) throw new BadRequestException(`${field.label} is required`);
      if (field.map_to && value) leadData[field.map_to] = String(value).slice(0, 255);
    }

    // Set defaults from the form config.
    if (form.source_id) leadData.source_id = form.source_id;
    if (form.owner_id) leadData.owner_id = form.owner_id;
    if (form.campaign_tag) leadData.tags = [form.campaign_tag];

    // Ensure there's at least a title.
    if (!leadData.title) {
      leadData.title = [leadData.person_name, leadData.company_name, leadData.email].filter(Boolean).join(' · ') || 'Web lead';
    }

    const cols = ['title', 'person_name', 'company_name', 'email', 'phone', 'mobile', 'city', 'source_id', 'owner_id', 'tags', 'notes', 'need']
      .filter((c) => leadData[c] !== undefined);
    const vals = cols.map((c) => leadData[c]);

    const [lead] = await conn.query(
      `INSERT INTO crm_leads (${cols.join(', ')}, company_id) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}, $${cols.length + 1}) RETURNING id`,
      [...vals, form.company_id],
    );

    // Record the submission.
    await conn.query(
      `INSERT INTO crm_web_form_submissions (form_id, lead_id, data, ip_address, user_agent) VALUES ($1, $2, $3, $4, $5)`,
      [form.id, lead.id, JSON.stringify(data), meta.ip ?? null, meta.userAgent?.slice(0, 500) ?? null],
    );

    return { lead_id: lead.id, redirect_url: form.redirect_url, thank_you: form.thank_you };
  }

  private async findVisible(conn: Queryable, scope: CompanyScope, id: string): Promise<WebForm> {
    const [form] = await conn.query(`SELECT * FROM crm_web_forms WHERE id = $1`, [id]);
    if (!form || !isVisible(scope, form.company_id, form.branch_id)) throw new NotFoundException('Form not found');
    return form;
  }
}
