import { BadRequestException, Body, Controller, Get, Ip, Logger, NotFoundException, Param, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { DatabaseService } from '../database/database.service';
import { CrmWebFormsService } from './crm-web-forms.service';
import { CrmRoutingService } from './crm-routing.service';
import type { Queryable } from '../../common/records/record-scope';

/**
 * Public web-to-lead endpoint: no authentication, rate-limited, honeypot and optional captcha.
 * The form is identified by its random token (not the slug) so bots cannot enumerate forms.
 * Pattern: same as PortalController in Sales (sales-portal.controller.ts).
 */
@Controller('public/crm')
export class CrmPublicController {
  private readonly logger = new Logger(CrmPublicController.name);
  /** Tests replace the network call. */
  fetcher: typeof fetch = (input, init) => fetch(input, init);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly webForms: CrmWebFormsService,
    private readonly routing: CrmRoutingService,
  ) {}

  /** GET /public/crm/form/:tenantSlug/:formToken — returns the form definition for rendering. */
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get('form/:tenantSlug/:formToken')
  async getForm(@Param('tenantSlug') tenantSlug: string, @Param('formToken') formToken: string) {
    const conn = await this.connForSlug(tenantSlug);
    const [form] = await conn.query(
      `SELECT id, name, slug, fields, captcha, redirect_url, thank_you, honeypot_field FROM crm_web_forms WHERE form_token = $1 AND is_active`,
      [formToken],
    );
    if (!form) throw new NotFoundException('Form not found');
    return form;
  }

  /**
   * POST /public/crm/form/:tenantSlug/:formToken/submit — creates a lead.
   * Rate-limited to 10 submissions per minute per IP.
   * Honeypot: if the hidden field (form.honeypot_field) is filled, silently succeed without creating a lead.
   * Captcha hook: when form.captcha != 'none', the body must include captcha_token (validated externally).
   */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('form/:tenantSlug/:formToken/submit')
  async submitForm(
    @Param('tenantSlug') tenantSlug: string,
    @Param('formToken') formToken: string,
    @Body() body: Record<string, unknown>,
    @Ip() clientIp: string,
    @Req() req: { headers?: Record<string, string> },
  ) {
    const conn = await this.connForSlug(tenantSlug);
    const [form] = await conn.query(
      `SELECT * FROM crm_web_forms WHERE form_token = $1 AND is_active`, [formToken],
    );
    if (!form) throw new NotFoundException('Form not found');

    // Honeypot: bots fill every field; if the hidden field has a value, pretend success.
    const honeypotField = form.honeypot_field ?? 'website_url';
    if (body[honeypotField]) {
      return { success: true, message: form.thank_you ?? 'Thank you for your submission.' };
    }

    // Captcha validation hook: when the form requires captcha, the token must be present.
    // Actual verification is delegated to a future captcha service; here we ensure the token exists.
    if (form.captcha && form.captcha !== 'none') {
      const captchaToken = body.captcha_token ?? body.cf_turnstile_response;
      if (!captchaToken || typeof captchaToken !== 'string' || !captchaToken.trim()) {
        throw new BadRequestException('Please complete the captcha verification');
      }
      if (!(await this.captchaPasses(form.captcha, captchaToken.trim(), clientIp))) {
        throw new BadRequestException('The captcha check failed; please try again');
      }
    }

    const fields = (form.fields ?? []) as { name: string; label: string; type: string; required: boolean; map_to?: string }[];
    // Only the form's own fields are kept (text, at most 2,000 characters each).
    const data: Record<string, unknown> = {};
    for (const field of fields) {
      const v = body[field.name];
      if (v === undefined || v === null || typeof v === 'object') continue;
      data[field.name] = String(v).trim().slice(0, 2000);
    }

    // Validate required fields.
    for (const field of fields) {
      if (field.required && !data[field.name]) {
        throw new BadRequestException(`${field.label} is required`);
      }
    }

    // Map form fields to lead columns.
    const leadData: Record<string, unknown> = {};
    for (const field of fields) {
      const value = data[field.name];
      if (field.map_to && value) leadData[field.map_to] = String(value).slice(0, 255);
    }

    if (form.source_id) leadData.source_id = form.source_id;
    if (form.owner_id) leadData.owner_id = form.owner_id;
    if (form.campaign_tag) leadData.tags = [form.campaign_tag];

    if (!leadData.title) {
      leadData.title = [leadData.person_name, leadData.company_name, leadData.email].filter(Boolean).join(' · ') || 'Web lead';
    }

    // Auto-assign via routing rules (the form's company/branch scope).
    const fakeScope = {
      canSeeAll: true, ownCompanyId: form.company_id ?? null,
      companyIds: form.company_id ? [form.company_id] : null,
      branchIds: form.branch_id ? [form.branch_id] : null,
    };
    if (!leadData.owner_id) {
      const routed = await this.routing.routeLead(conn, fakeScope, {
        source_id: leadData.source_id as string | undefined,
        city: leadData.city as string | undefined,
        tags: leadData.tags as string[] | undefined,
      });
      if (routed) leadData.owner_id = routed;
    }

    // Calculate BANT lead score.
    const leadScore = this.routing.calculateLeadScore(leadData);

    // The same person again (email or phone) on an open lead of this company: no second lead; the
    // submission is kept on the existing one.
    const email = typeof leadData.email === 'string' ? leadData.email.trim().toLowerCase() : '';
    const phone = String(leadData.phone ?? leadData.mobile ?? '').replace(/[^0-9]/g, '').slice(-9);
    if (email || phone.length >= 9) {
      const [dup] = await conn.query(
        `SELECT id FROM crm_leads
          WHERE company_id IS NOT DISTINCT FROM $1 AND COALESCE(is_active, true) AND status NOT IN ('converted', 'lost')
            AND (($2 <> '' AND lower(email) = $2)
                 OR ($3 <> '' AND (right(regexp_replace(COALESCE(phone, ''), '[^0-9]', '', 'g'), 9) = $3
                                   OR right(regexp_replace(COALESCE(mobile, ''), '[^0-9]', '', 'g'), 9) = $3)))
          ORDER BY created_at DESC LIMIT 1`,
        [form.company_id ?? null, email, phone.length >= 9 ? phone : ''],
      );
      if (dup) {
        await conn.query(
          `INSERT INTO crm_web_form_submissions (form_id, lead_id, data, ip_address, user_agent, company_id, branch_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [form.id, dup.id, JSON.stringify(data), clientIp ?? null, (req.headers?.['user-agent'] ?? '').slice(0, 500), form.company_id ?? null, form.branch_id ?? null],
        );
        await conn.query(`UPDATE crm_leads SET last_contact_at = now(), last_contact_channel = 'web_form', contact_count = COALESCE(contact_count, 0) + 1 WHERE id = $1`, [dup.id]);
        return { success: true, lead_id: dup.id, redirect_url: form.redirect_url ?? null, message: form.thank_you ?? 'Thank you for your submission.' };
      }
    }

    const cols = ['title', 'person_name', 'company_name', 'email', 'phone', 'mobile', 'city', 'source_id', 'owner_id', 'tags', 'notes', 'need']
      .filter((c) => leadData[c] !== undefined);
    const vals = cols.map((c) => leadData[c]);

    const [lead] = await conn.query(
      `INSERT INTO crm_leads (${cols.join(', ')}, lead_score, company_id, branch_id)
       VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')}, $${cols.length + 1}, $${cols.length + 2}, $${cols.length + 3}) RETURNING id`,
      [...vals, leadScore, form.company_id ?? null, form.branch_id ?? null],
    );

    // Set SLA timers (best-effort).
    await this.routing.setSlaTimers(conn, fakeScope, lead.id).catch(() => {});

    // Record the submission with IP and user agent.
    await conn.query(
      `INSERT INTO crm_web_form_submissions (form_id, lead_id, data, ip_address, user_agent, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [form.id, lead.id, JSON.stringify(data), clientIp ?? null, (req.headers?.['user-agent'] ?? '').slice(0, 500),
        form.company_id ?? null, form.branch_id ?? null],
    );

    return {
      success: true,
      lead_id: lead.id,
      redirect_url: form.redirect_url ?? null,
      message: form.thank_you ?? 'Thank you for your submission.',
    };
  }

  /**
   * Turnstile or reCAPTCHA, checked with the provider when its secret is set on the server
   * (CRM_TURNSTILE_SECRET / CRM_RECAPTCHA_SECRET). Without a secret the token is only required
   * to be present (honeypot and rate limits still apply), and a warning is logged.
   */
  private async captchaPasses(kind: string, token: string, ip: string | undefined): Promise<boolean> {
    const k = String(kind).toLowerCase();
    const [url, secret] = k.includes('recaptcha')
      ? ['https://www.google.com/recaptcha/api/siteverify', process.env.CRM_RECAPTCHA_SECRET]
      : ['https://challenges.cloudflare.com/turnstile/v0/siteverify', process.env.CRM_TURNSTILE_SECRET];
    if (!secret) {
      this.logger.warn(`Web form captcha "${kind}" is on but its secret is not set on the server; the token is not checked`);
      return true;
    }
    try {
      const form = new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) });
      const res = await this.fetcher(url, { method: 'POST', body: form, signal: AbortSignal.timeout(8000) });
      const out = (await res.json().catch(() => ({}))) as { success?: boolean };
      return out.success === true;
    } catch (e) {
      this.logger.warn(`Captcha check failed: ${(e as Error).message}`);
      return false;
    }
  }

  /** The tenant's database, only when the tenant has CRM. */
  private async connForSlug(slug: string): Promise<Queryable> {
    const tenants = await (this.databaseService as any).masterDataSource.query(
      `SELECT database_name, enabled_features FROM tenants WHERE slug = $1 LIMIT 1`, [slug],
    );
    if (!tenants?.length) throw new NotFoundException('Not found');
    // simple-array: a comma-separated text column when read raw.
    const raw = tenants[0].enabled_features;
    const feats: string[] = (Array.isArray(raw) ? raw : String(raw ?? '').split(','))
      .map((f: unknown) => String(f).trim().toLowerCase()).filter(Boolean);
    if (feats.length && !feats.includes('*') && !feats.includes('crm')) throw new NotFoundException('Not found');
    return this.databaseService.getTenantConnection(tenants[0].database_name);
  }
}
