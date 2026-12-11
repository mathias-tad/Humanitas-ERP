import { BadRequestException, forwardRef, Inject, Injectable, Logger, NotFoundException, Optional, type OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService, type HookConnection } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import { companyFilter, isVisible, resolveCompanyScope, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import { InvoicesService } from '../invoicing/invoices.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { DraftFromSource } from '../invoicing/invoicing.dto';
import {
  advanceDate, billingPeriod, formatSubNumber, prorationFactor, renewalEnd, shouldRenew, subscriptionMrr,
  transitionProblem,
} from './subscriptions.rules';
import { SUBSCRIPTION_PERMISSIONS as K } from './sales.permissions';
import type {
  CloseSubscriptionDto, CreateSubscriptionDto, CreateSubscriptionPlanDto,
  ListSubscriptionsQueryDto, MrrQueryDto, UpdateSubscriptionDto, UpdateSubscriptionPlanDto, UpsellDownsellDto,
} from './subscriptions.dto';

type Row = Record<string, any>;
const ADMIN_ROLES = ['owner', 'admin', 'administrator'];
const SUBSCRIPTION_SOURCE = 'subscription';
const today = () => new Date().toISOString().slice(0, 10);

@Injectable()
export class SubscriptionsService implements OnModuleInit {
  private readonly logger = new Logger('SubscriptionsService');

  constructor(
    private readonly db: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly hooks: ModuleHooksService,
    private readonly invoices: InvoicesService,
    @Optional() @Inject(forwardRef(() => NotificationsService)) private readonly notifications?: NotificationsService,
  ) {}

  /** Tell the salesperson (subscription_* notification types; each person can turn them off). */
  private async notifySalesperson(tenantId: string, sub: Row, type: string, title: string, message: string) {
    if (!this.notifications || !sub.salesperson_id) return;
    try {
      await this.notifications.createNotification(tenantId, String(sub.salesperson_id), {
        type, referenceId: String(sub.id), title, message, deep_link: `/sales/subscriptions/${sub.id}`,
      });
    } catch (e) {
      this.logger.warn(`Notification for subscription ${sub.name ?? sub.id} failed: ${(e as Error).message}`);
    }
  }

  onModuleInit(): void {
    this.hooks.on('invoice.changed', 'subscriptions', async ({ conn, sourceModel, sourceId, change }) => {
      if (sourceModel === SUBSCRIPTION_SOURCE && sourceId && change === 'cancelled') {
        await conn.query(
          `DELETE FROM subscription_invoices WHERE invoice_id IN (
             SELECT id FROM invoices WHERE source_model = $1 AND source_id = $2 AND state = 'cancel')`,
          [SUBSCRIPTION_SOURCE, sourceId],
        );
      }
    });
  }

  private can(ctx: CatalogContext, permission: string): boolean {
    const user = ctx.user;
    if (!user) return false;
    if (ADMIN_ROLES.includes(String(user.role ?? '').toLowerCase())) return true;
    const perms = user.permissions ?? [];
    return perms.includes('*') || perms.includes(permission);
  }

  private async open(ctx: CatalogContext): Promise<{ conn: HookConnection; scope: CompanyScope }> {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private async findSub(conn: Queryable, scope: CompanyScope, id: string, lock = false): Promise<Row> {
    const [sub] = await conn.query(`SELECT * FROM subscriptions WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
    if (!sub || !isVisible(scope, sub.company_id, sub.branch_id)) throw new NotFoundException('That subscription was not found');
    return sub;
  }

  private record(ctx: CatalogContext, id: string, eventType: 'created' | 'updated' | 'deleted' | 'stage_changed' | 'note', summary: string, payload?: Row) {
    return this.timeline.record(ctx.tenantId, {
      entityType: 'subscription', entityId: id, eventType, moduleKey: 'sales', summary, payload, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  // ── Subscription Plans (settings) ────────────────────────────────────────────

  async listPlans(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const f = companyFilter(scope, 'p', 1);
    const params: any[] = f ? [f.param] : [];
    const rows = await conn.query(`SELECT * FROM subscription_plans p${f ? ` WHERE ${f.sql}` : ''} ORDER BY p.name`, params);
    return rows;
  }

  async createPlan(ctx: CatalogContext, dto: CreateSubscriptionPlanDto) {
    const { conn } = await this.open(ctx);
    const [plan] = await conn.query(
      `INSERT INTO subscription_plans (name, recurrence_unit, recurrence_every, billing_mode, minimum_term_months, auto_renew, renewal_days, invoice_mode, description, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
      [dto.name, dto.recurrence_unit ?? 'month', dto.recurrence_every ?? 1, dto.billing_mode ?? 'advance',
       dto.minimum_term_months ?? 0, dto.auto_renew ?? true, dto.renewal_days ?? 30, dto.invoice_mode ?? 'draft',
       dto.description ?? null, ctx.user?.sub],
    );
    return plan;
  }

  async updatePlan(ctx: CatalogContext, id: string, dto: UpdateSubscriptionPlanDto) {
    const { conn, scope } = await this.open(ctx);
    const [existing] = await conn.query(`SELECT * FROM subscription_plans WHERE id = $1`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) throw new NotFoundException('That plan was not found');
    const fields: Record<string, any> = {};
    for (const k of ['name', 'recurrence_unit', 'recurrence_every', 'billing_mode', 'minimum_term_months', 'auto_renew', 'renewal_days', 'invoice_mode', 'description', 'is_active'] as const) {
      if ((dto as any)[k] !== undefined) fields[k] = (dto as any)[k];
    }
    const cols = Object.keys(fields);
    if (!cols.length) return existing;
    const [updated] = await conn.query(
      `UPDATE subscription_plans SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = now() WHERE id = $${cols.length + 1} RETURNING *`,
      [...cols.map((c) => fields[c]), id],
    );
    return updated;
  }

  // ── Subscriptions CRUD ────────────────────────────────────────────────────────

  async list(ctx: CatalogContext, q: ListSubscriptionsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const page = Math.max(1, q.page ?? 1);
    const limit = Math.min(100, Math.max(1, q.limit ?? 40));
    const params: any[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 's', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (q.state) { params.push(q.state); where.push(`s.state = $${params.length}`); }
    if (q.customer_id) { params.push(q.customer_id); where.push(`s.customer_id = $${params.length}`); }
    if (q.search) { params.push(`%${q.search}%`); where.push(`(s.name ILIKE $${params.length} OR c.name ILIKE $${params.length})`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const [{ total }] = await conn.query(`SELECT COUNT(*)::int AS total FROM subscriptions s LEFT JOIN contacts c ON c.id = s.customer_id ${w}`, params);
    params.push(limit, (page - 1) * limit);
    const rows = await conn.query(
      `SELECT s.*, c.name AS customer_name FROM subscriptions s LEFT JOIN contacts c ON c.id = s.customer_id ${w}
       ORDER BY s.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params,
    );
    return { data: rows, meta: { page, limit, total } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const sub = await this.findSub(conn, scope, id);
    const lines = await conn.query(`SELECT * FROM subscription_lines WHERE subscription_id = $1 ORDER BY sequence, created_at`, [id]);
    const invoices = await conn.query(
      `SELECT si.*, i.name AS invoice_name, i.state AS invoice_state, i.amount_total AS invoice_amount
       FROM subscription_invoices si JOIN invoices i ON i.id = si.invoice_id WHERE si.subscription_id = $1 ORDER BY si.period_start DESC`, [id],
    );
    const [customer] = await conn.query(`SELECT name FROM contacts WHERE id = $1`, [sub.customer_id]);
    return { ...sub, customer_name: customer?.name ?? null, lines, invoices };
  }

  async create(ctx: CatalogContext, dto: CreateSubscriptionDto) {
    const { conn, scope } = await this.open(ctx);
    const [customer] = await conn.query(`SELECT id, name, is_customer, is_active FROM contacts WHERE id = $1`, [dto.customer_id]);
    if (!customer || !isVisible(scope, customer.company_id)) throw new BadRequestException('That customer was not found');
    if (customer.is_active === false) throw new BadRequestException(`${customer.name} is archived`);

    let plan: Row | null = null;
    if (dto.plan_id) {
      [plan] = await conn.query(`SELECT * FROM subscription_plans WHERE id = $1 AND is_active = true`, [dto.plan_id]);
      if (!plan) throw new BadRequestException('That subscription plan was not found or is inactive');
    }

    const unit = dto.recurrence_unit ?? plan?.recurrence_unit ?? 'month';
    const every = dto.recurrence_every ?? plan?.recurrence_every ?? 1;
    const billingMode = dto.billing_mode ?? plan?.billing_mode ?? 'advance';
    const invoiceMode = dto.invoice_mode ?? plan?.invoice_mode ?? 'draft';
    const autoRenew = dto.auto_renew ?? plan?.auto_renew ?? true;
    const renewalDays = dto.renewal_days ?? plan?.renewal_days ?? 30;
    const minMonths = plan?.minimum_term_months ?? 0;
    const startDate = dto.start_date.slice(0, 10);
    const minEndDate = minMonths > 0 ? advanceDate(startDate, 'month', minMonths) : null;

    const linesProblem = this.validateLines(dto.lines);
    if (linesProblem) throw new BadRequestException(linesProblem);

    const actor = ctx.user?.sub ?? null;
    const id = await conn.transaction(async (m: Queryable) => {
      const [sub] = await m.query(
        `INSERT INTO subscriptions (customer_id, plan_id, recurrence_unit, recurrence_every, billing_mode, invoice_mode,
           state, start_date, end_date, next_invoice_date, auto_renew, renewal_days, minimum_end_date,
           salesperson_id, transaction_type, currency, payment_terms_days, company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, 'draft', $7, $8, $7, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $18)
         RETURNING id`,
        [dto.customer_id, dto.plan_id ?? null, unit, every, billingMode, invoiceMode,
         startDate, dto.end_date?.slice(0, 10) ?? null, autoRenew, renewalDays, minEndDate,
         dto.salesperson_id ?? null, dto.transaction_type ?? 'B2B', dto.currency ?? 'ETB', dto.payment_terms_days ?? 0,
         scope.companyIds?.[0] ?? null, scope.branchIds?.[0] ?? null, actor],
      );
      await this.writeLines(m, sub.id, dto.lines);
      await this.updateMrr(m, sub.id, unit, every);
      return String(sub.id);
    });

    await this.record(ctx, id, 'created', 'Subscription created');
    return this.get(ctx, id);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateSubscriptionDto) {
    const { conn, scope } = await this.open(ctx);
    const sub = await this.findSub(conn, scope, id);
    if (sub.state === 'closed') throw new BadRequestException('A closed subscription cannot be edited');

    const fields: Record<string, any> = {};
    for (const k of ['customer_id', 'plan_id', 'recurrence_unit', 'recurrence_every', 'billing_mode', 'invoice_mode',
      'start_date', 'end_date', 'auto_renew', 'renewal_days', 'salesperson_id', 'transaction_type', 'currency', 'payment_terms_days'] as const) {
      if ((dto as any)[k] !== undefined) fields[k] = (dto as any)[k];
    }
    if (fields.start_date) fields.start_date = String(fields.start_date).slice(0, 10);
    if (fields.end_date) fields.end_date = String(fields.end_date).slice(0, 10);

    const actor = ctx.user?.sub ?? null;
    await conn.transaction(async (m: Queryable) => {
      const cols = Object.keys(fields);
      if (cols.length) {
        await m.query(
          `UPDATE subscriptions SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now() WHERE id = $${cols.length + 2}`,
          [...cols.map((c) => fields[c]), actor, id],
        );
      }
      if (dto.lines) {
        const linesProblem = this.validateLines(dto.lines);
        if (linesProblem) throw new BadRequestException(linesProblem);
        await this.writeLines(m, id, dto.lines);
        const unit = (fields.recurrence_unit as string) ?? sub.recurrence_unit;
        const every = (fields.recurrence_every as number) ?? sub.recurrence_every;
        await this.updateMrr(m, id, unit, every);
      }
    });

    await this.record(ctx, id, 'updated', 'Subscription updated');
    return this.get(ctx, id);
  }

  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const sub = await this.findSub(conn, scope, id);
    if (sub.state !== 'draft') throw new BadRequestException('Only a draft subscription can be deleted');
    await conn.query(`DELETE FROM subscriptions WHERE id = $1`, [id]);
    await this.record(ctx, id, 'deleted', 'Subscription deleted');
    return { deleted: true };
  }

  // ── State transitions ────────────────────────────────────────────────────────

  async activate(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const sub = await this.findSub(conn, scope, id, true);
    const problem = transitionProblem(sub.state, 'active');
    if (problem) throw new BadRequestException(problem);
    const lines = await conn.query(`SELECT * FROM subscription_lines WHERE subscription_id = $1 AND display_type IS NULL`, [id]);
    if (!lines.length) throw new BadRequestException('Add at least one product line before activating');

    const name = sub.name ?? await this.nextNumber(conn, sub.company_id);
    // In advance the first invoice goes out on the start date; in arrears at the end of the first period.
    const startDay = String(sub.start_date instanceof Date ? sub.start_date.toISOString() : sub.start_date).slice(0, 10);
    const nextDate = sub.next_invoice_date
      ?? (sub.billing_mode === 'arrears' ? advanceDate(startDay, sub.recurrence_unit, Number(sub.recurrence_every ?? 1)) : startDay);
    await conn.query(
      `UPDATE subscriptions SET state = 'active', name = $1, next_invoice_date = $2, updated_by = $3, updated_at = now() WHERE id = $4`,
      [name, nextDate, ctx.user?.sub, id],
    );

    // A new subscription adds its MRR; a paused one gets back what the pause took off; a renewal changes nothing.
    if (sub.state === 'draft' || sub.state === 'paused') {
      await conn.query(
        `INSERT INTO subscription_mrr_log (subscription_id, month, movement_type, amount, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, today().slice(0, 7), sub.state === 'paused' ? 'reactivation' : 'new', sub.mrr, sub.company_id, sub.branch_id],
      );
    }

    await this.record(ctx, id, 'stage_changed', sub.state === 'draft' ? `Subscription activated as ${name}` : `Subscription ${name} resumed`);
    return this.get(ctx, id);
  }

  async pause(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const sub = await this.findSub(conn, scope, id, true);
    const problem = transitionProblem(sub.state, 'paused');
    if (problem) throw new BadRequestException(problem);
    await conn.query(
      `UPDATE subscriptions SET state = 'paused', paused_at = $1, updated_by = $2, updated_at = now() WHERE id = $3`,
      [today(), ctx.user?.sub, id],
    );
    // A paused subscription bills nothing, so its MRR comes off until it resumes.
    if (Number(sub.mrr ?? 0) > 0) {
      await conn.query(
        `INSERT INTO subscription_mrr_log (subscription_id, month, movement_type, amount, company_id, branch_id)
         VALUES ($1, $2, 'contraction', $3, $4, $5)`,
        [id, today().slice(0, 7), -Number(sub.mrr), sub.company_id, sub.branch_id],
      );
    }
    await this.record(ctx, id, 'stage_changed', 'Subscription paused');
    return this.get(ctx, id);
  }

  async close(ctx: CatalogContext, id: string, dto: CloseSubscriptionDto) {
    const { conn, scope } = await this.open(ctx);
    const sub = await this.findSub(conn, scope, id, true);
    const problem = transitionProblem(sub.state, 'closed');
    if (problem) throw new BadRequestException(problem);

    const prevMrr = Number(sub.mrr ?? 0);
    await conn.query(
      `UPDATE subscriptions SET state = 'closed', closed_at = $1, close_reason = $2, close_note = $3, mrr = 0, updated_by = $4, updated_at = now() WHERE id = $5`,
      [today(), dto.close_reason, dto.close_note ?? null, ctx.user?.sub, id],
    );
    // A paused subscription's MRR already came off when it was paused.
    if (prevMrr > 0 && sub.state !== 'paused') {
      await conn.query(
        `INSERT INTO subscription_mrr_log (subscription_id, month, movement_type, amount, company_id, branch_id)
         VALUES ($1, $2, 'churn', $3, $4, $5)`,
        [id, today().slice(0, 7), -prevMrr, sub.company_id, sub.branch_id],
      );
    }
    await this.record(ctx, id, 'stage_changed', `Subscription closed: ${dto.close_reason}`);
    return this.get(ctx, id);
  }

  // ── Invoice generation ────────────────────────────────────────────────────────

  async generateInvoice(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const sub = await this.findSub(conn, scope, id);
    if (sub.state !== 'active' && sub.state !== 'to_renew') {
      throw new BadRequestException('Only an active or to-renew subscription can be invoiced');
    }
    return this.invoiceSubscription(ctx, conn, sub);
  }

  /**
   * Bill one period. The period is claimed first by moving next_invoice_date on (only one caller
   * can move it from this date), so two runs never bill the same period twice; when the invoice
   * cannot be made the date is put back and the error noted, and the next run tries again.
   */
  async invoiceSubscription(ctx: CatalogContext, conn: HookConnection, sub: Row): Promise<Row> {
    const lines: Row[] = await conn.query(
      `SELECT * FROM subscription_lines WHERE subscription_id = $1 AND display_type IS NULL ORDER BY sequence`,
      [sub.id],
    );
    if (!lines.length) throw new BadRequestException('The subscription has no product lines');

    const due = String(sub.next_invoice_date instanceof Date ? sub.next_invoice_date.toISOString() : sub.next_invoice_date).slice(0, 10);
    const every = Number(sub.recurrence_every ?? 1);
    const { periodStart, periodEnd } = billingPeriod(due, sub.billing_mode, sub.recurrence_unit, every);
    const endDate = sub.end_date ? String(sub.end_date instanceof Date ? sub.end_date.toISOString() : sub.end_date).slice(0, 10) : null;
    if (endDate && periodStart >= endDate) throw new BadRequestException(`The contract ended on ${endDate}; nothing is left to invoice`);
    // In arrears the last, shorter period is billed once the contract ends, not a full period later.
    if (sub.billing_mode === 'arrears' && endDate && endDate < due && endDate > today()) {
      throw new BadRequestException(`The last period is invoiced when the contract ends on ${endDate}`);
    }

    const [existing] = await conn.query(
      `SELECT id FROM subscription_invoices WHERE subscription_id = $1 AND period_start = $2`, [sub.id, periodStart],
    );
    if (existing) throw new BadRequestException(`An invoice for the period starting ${periodStart} already exists`);
    const nextDate = advanceDate(due, sub.recurrence_unit, every);
    const claimed = await conn.query(
      `UPDATE subscriptions SET next_invoice_date = $1, updated_at = now() WHERE id = $2 AND next_invoice_date = $3::date RETURNING id`,
      [nextDate, sub.id, due],
    );
    if (!claimed.length) throw new BadRequestException('This period is being invoiced already; refresh the subscription');

    // The last period stops at the end of the contract.
    let factor = 1;
    let prorated = false;
    if (endDate && endDate < periodEnd) {
      factor = prorationFactor(periodStart, periodEnd, periodStart, endDate);
      prorated = true;
    }

    const invoiceLines = lines.map((l) => ({
      display_type: null as 'section' | 'note' | null,
      product_id: l.product_id,
      name: String(l.name),
      item_code: l.item_code ?? null,
      invoice_description: l.invoice_description ?? null,
      uom_id: l.uom_id ?? null,
      unit_code: l.unit_code ?? null,
      nature_of_supply: l.nature_of_supply ?? null,
      harmonization_code: l.harmonization_code ?? null,
      tax_code: l.tax_code ?? 'VAT15',
      excise_rate: Number(l.excise_rate ?? 0),
      quantity: Math.round(Number(l.quantity) * factor * 10000) / 10000,
      unit_price: Number(l.unit_price),
      discount_percent: Number(l.discount_percent ?? 0),
      source_line_id: null as string | null,
    }));

    const src: DraftFromSource = {
      customer_id: sub.customer_id,
      transaction_type: sub.transaction_type ?? 'B2B',
      currency: sub.currency ?? 'ETB',
      payment_terms_days: Number(sub.payment_terms_days ?? 0),
      customer_reference: null,
      salesperson_id: sub.salesperson_id ?? null,
      notes: null,
      terms: null,
      company_id: sub.company_id ?? null,
      branch_id: sub.branch_id ?? null,
      source_model: SUBSCRIPTION_SOURCE,
      source_id: sub.id,
      origin: sub.name ?? 'Subscription',
      lines: invoiceLines,
    };

    let invoice: Row;
    try {
      invoice = await this.invoices.createFromSource(ctx, src);
      await conn.query(
        `INSERT INTO subscription_invoices (subscription_id, invoice_id, period_start, period_end, is_prorated, proration_factor, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [sub.id, invoice.id, periodStart, periodEnd, prorated, factor, sub.company_id, sub.branch_id],
      );
    } catch (e) {
      // Give the period back so the next run (or Generate invoice) tries again.
      await conn.query(`UPDATE subscriptions SET next_invoice_date = $1, last_invoice_error = $2, updated_at = now() WHERE id = $3 AND next_invoice_date = $4::date`,
        [due, String((e as Error).message ?? e).slice(0, 500), sub.id, nextDate]);
      throw e;
    }
    let note = '';
    if (sub.invoice_mode === 'post') {
      try {
        await this.invoices.post(ctx, String(invoice.id));
      } catch (e) {
        // The draft stays; someone posts it once the reason is fixed (e.g. the e-invoicing service).
        note = `; it could not be posted and stays a draft: ${(e as Error).message}`;
      }
    }
    await conn.query(`UPDATE subscriptions SET last_invoice_error = $1, updated_at = now() WHERE id = $2`, [note ? note.slice(2, 502) : null, sub.id]);
    await this.record(ctx, sub.id, 'note',
      `Invoice generated for ${periodStart} to ${periodEnd}${prorated ? ` (prorated ${Math.round(factor * 100)}%)` : ''}${note}`);
    return invoice;
  }

  // ── Upsell / Downsell ──────────────────────────────────────────────────────

  async upsellDownsell(ctx: CatalogContext, id: string, dto: UpsellDownsellDto) {
    const { conn, scope } = await this.open(ctx);
    const sub = await this.findSub(conn, scope, id, true);
    if (sub.state !== 'active' && sub.state !== 'to_renew') {
      throw new BadRequestException('Only an active subscription can be changed');
    }
    const prevMrr = Number(sub.mrr ?? 0);

    const linesProblem = this.validateLines(dto.lines);
    if (linesProblem) throw new BadRequestException(linesProblem);

    await this.writeLines(conn, id, dto.lines);
    await this.updateMrr(conn, id, sub.recurrence_unit, Number(sub.recurrence_every ?? 1));

    const [updated] = await conn.query(`SELECT mrr FROM subscriptions WHERE id = $1`, [id]);
    const newMrr = Number(updated?.mrr ?? 0);
    const delta = Math.round((newMrr - prevMrr) * 100) / 100;

    if (delta !== 0) {
      const month = today().slice(0, 7);
      await conn.query(
        `INSERT INTO subscription_mrr_log (subscription_id, month, movement_type, amount, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, month, delta > 0 ? 'expansion' : 'contraction', delta, sub.company_id, sub.branch_id],
      );
    }

    await this.record(ctx, id, 'updated', `Subscription lines changed (MRR ${delta >= 0 ? '+' : ''}${delta.toFixed(2)})`);
    return this.get(ctx, id);
  }

  // ── Renewal ───────────────────────────────────────────────────────────────────

  async renew(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const sub = await this.findSub(conn, scope, id, true);
    if (sub.state !== 'to_renew') throw new BadRequestException('Only a subscription in "to renew" state can be renewed');
    const newEnd = sub.end_date ? renewalEnd(String(sub.end_date instanceof Date ? sub.end_date.toISOString() : sub.end_date), sub.recurrence_unit, Number(sub.recurrence_every ?? 1)) : null;
    await conn.query(
      `UPDATE subscriptions SET state = 'active', end_date = $1, updated_by = $2, updated_at = now() WHERE id = $3`,
      [newEnd, ctx.user?.sub, id],
    );
    // Still billing throughout, so the MRR does not move.
    await this.record(ctx, id, 'stage_changed', `Subscription renewed${newEnd ? ` until ${newEnd}` : ''}`);
    return this.get(ctx, id);
  }

  // ── MRR Dashboard ────────────────────────────────────────────────────────────

  async mrrDashboard(ctx: CatalogContext, q: MrrQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'l', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (q.from) { params.push(q.from); where.push(`l.month >= $${params.length}`); }
    if (q.to) { params.push(q.to); where.push(`l.month <= $${params.length}`); }
    const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const rows = await conn.query(
      `SELECT l.month,
              SUM(CASE WHEN l.movement_type = 'new' THEN l.amount ELSE 0 END)::numeric AS new_mrr,
              SUM(CASE WHEN l.movement_type = 'expansion' THEN l.amount ELSE 0 END)::numeric AS expansion_mrr,
              SUM(CASE WHEN l.movement_type = 'contraction' THEN l.amount ELSE 0 END)::numeric AS contraction_mrr,
              SUM(CASE WHEN l.movement_type = 'churn' THEN l.amount ELSE 0 END)::numeric AS churn_mrr,
              SUM(CASE WHEN l.movement_type = 'reactivation' THEN l.amount ELSE 0 END)::numeric AS reactivation_mrr,
              SUM(l.amount)::numeric AS net_mrr
       FROM subscription_mrr_log l ${w} GROUP BY l.month ORDER BY l.month`, params,
    );
    const sf = companyFilter(scope, 's', 1);
    const [totals] = await conn.query(
      `SELECT COALESCE(SUM(s.mrr), 0)::numeric AS total_mrr,
              COALESCE(SUM(s.mrr) * 12, 0)::numeric AS total_arr,
              COUNT(*) FILTER (WHERE s.state = 'active')::int AS active_count,
              COUNT(*) FILTER (WHERE s.state = 'to_renew')::int AS to_renew_count,
              COUNT(*) FILTER (WHERE s.state = 'paused')::int AS paused_count
       FROM subscriptions s ${sf ? `WHERE ${sf.sql}` : ''}`,
      sf ? [sf.param] : [],
    );
    return { months: rows, totals: totals ?? { total_mrr: 0, total_arr: 0, active_count: 0, to_renew_count: 0, paused_count: 0 } };
  }

  // ── CSV Export ────────────────────────────────────────────────────────────────

  async exportCsv(ctx: CatalogContext, q: ListSubscriptionsQueryDto): Promise<string> {
    const { data } = await this.list(ctx, { ...q, page: 1, limit: 10000 });
    const header = ['Name', 'Customer', 'State', 'Start Date', 'End Date', 'Next Invoice', 'MRR', 'Currency'];
    const lines = data.map((r: Row) => [
      csvCell(r.name), csvCell(r.customer_name), csvCell(r.state), csvCell(r.start_date),
      csvCell(r.end_date), csvCell(r.next_invoice_date), csvCell(r.mrr), csvCell(r.currency),
    ].join(','));
    return [header.join(','), ...lines].join('\n');
  }

  // ── Daily cron job ────────────────────────────────────────────────────────────

  async processTenantSubscriptions(tenantId: string) {
    const conn: HookConnection = await this.db.getTenantConnectionById(tenantId);
    const day = today();

    const due: Row[] = await conn.query(
      `SELECT * FROM subscriptions WHERE state IN ('active', 'to_renew')
         AND (next_invoice_date <= $1
              OR (billing_mode = 'arrears' AND end_date IS NOT NULL AND end_date <= $1 AND next_invoice_date > end_date))`, [day],
    );
    for (const sub of due) {
      try {
        // The daily run acts for the company (every company, every branch), not for a person.
        const ctx = {
          tenantId, user: { sub: undefined, role: 'owner', permissions: ['*'] },
          companyHeader: sub.company_id ?? undefined, branchHeader: sub.branch_id ?? undefined, client: { platform: 'system' },
        } as unknown as CatalogContext;
        const invoice = await this.invoiceSubscription(ctx, conn, sub);
        await this.notifySalesperson(tenantId, sub, 'subscription_invoice_generated', 'Subscription invoiced',
          invoice.name ? `${sub.name}: invoice ${invoice.name} was generated` : `${sub.name}: a new invoice was generated`);
      } catch (e) {
        const msg = (e as Error).message?.slice(0, 500) ?? 'Unknown error';
        await conn.query(`UPDATE subscriptions SET last_invoice_error = $1, updated_at = now() WHERE id = $2`, [msg, sub.id]);
        this.logger.error(`Subscription ${sub.name ?? sub.id}: ${msg}`);
      }
    }

    const toRenew: Row[] = await conn.query(
      `SELECT * FROM subscriptions WHERE state = 'active' AND end_date IS NOT NULL AND end_date > $1`, [day],
    );
    for (const sub of toRenew) {
      if (shouldRenew(sub.end_date, day, Number(sub.renewal_days ?? 30))) {
        if (sub.auto_renew) {
          const newEnd = renewalEnd(String(sub.end_date instanceof Date ? sub.end_date.toISOString() : sub.end_date), sub.recurrence_unit, Number(sub.recurrence_every ?? 1));
          await conn.query(`UPDATE subscriptions SET end_date = $1, updated_at = now() WHERE id = $2`, [newEnd, sub.id]);
        } else {
          await conn.query(`UPDATE subscriptions SET state = 'to_renew', updated_at = now() WHERE id = $1`, [sub.id]);
          await this.notifySalesperson(tenantId, sub, 'subscription_renewal_due', 'Subscription due for renewal',
            `${sub.name ?? 'A subscription'} ends on ${String(sub.end_date instanceof Date ? sub.end_date.toISOString() : sub.end_date).slice(0, 10)}`);
        }
      }
    }

    const expired: Row[] = await conn.query(
      `SELECT * FROM subscriptions WHERE state IN ('active', 'to_renew') AND end_date IS NOT NULL AND end_date < $1`, [day],
    );
    for (const sub of expired) {
      const prevMrr = Number(sub.mrr ?? 0);
      await conn.query(
        `UPDATE subscriptions SET state = 'closed', closed_at = $1, close_reason = 'end_of_contract', mrr = 0, updated_at = now() WHERE id = $2`,
        [day, sub.id],
      );
      if (prevMrr > 0) {
        await conn.query(
          `INSERT INTO subscription_mrr_log (subscription_id, month, movement_type, amount, company_id, branch_id) VALUES ($1, $2, 'churn', $3, $4, $5)`,
          [sub.id, day.slice(0, 7), -prevMrr, sub.company_id, sub.branch_id],
        );
      }
      await this.notifySalesperson(tenantId, sub, 'subscription_expired', 'Subscription ended', `${sub.name ?? 'A subscription'} reached its end date and was closed`);
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────────────

  private async nextNumber(conn: Queryable, companyId: string | null): Promise<string> {
    const year = new Date().getUTCFullYear();
    const [row] = await conn.query(
      `INSERT INTO subscription_sequences (year, next_number, company_id)
       VALUES ($1, 2, $2)
       ON CONFLICT (year, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET next_number = subscription_sequences.next_number + 1, updated_at = now()
       RETURNING next_number - 1 AS n`,
      [year, companyId],
    );
    return formatSubNumber(year, Number(row?.n ?? 1));
  }

  private validateLines(lines: Array<{ display_type?: string | null; product_id?: string; name?: string; quantity?: number; unit_price?: number }>): string | null {
    if (!lines || !lines.length) return null;
    for (const [i, l] of lines.entries()) {
      const n = i + 1;
      if (l.display_type) {
        if (!String(l.name ?? '').trim()) return `Line ${n}: a ${l.display_type} needs a text`;
        continue;
      }
      if (!l.product_id) return `Line ${n}: choose a product`;
      const qty = Number(l.quantity);
      if (!Number.isFinite(qty) || qty <= 0) return `Line ${n}: the quantity must be more than zero`;
    }
    return null;
  }

  private async writeLines(conn: Queryable, subId: string, lines: Array<{ display_type?: string | null; product_id?: string; name?: string; quantity?: number; unit_price?: number; discount_percent?: number }>) {
    await conn.query(`DELETE FROM subscription_lines WHERE subscription_id = $1`, [subId]);
    const ids = [...new Set(lines.filter((l) => !l.display_type && l.product_id).map((l) => l.product_id as string))];
    const products: Row[] = ids.length ? await conn.query(
      `SELECT p.id, p.name, p.item_code, COALESCE(p.invoice_description, p.name) AS invoice_description, p.uom_id, u.mor_code,
              p.nature_of_supply, p.harmonization_code, p.tax_code, COALESCE(p.excise_rate, 0) AS excise_rate, p.sales_price
       FROM products p LEFT JOIN uoms u ON u.id = p.uom_id WHERE p.id = ANY($1::uuid[])`, [ids],
    ) : [];
    const byId = new Map(products.map((p) => [String(p.id), p]));

    for (const [i, l] of lines.entries()) {
      if (l.display_type) {
        await conn.query(
          `INSERT INTO subscription_lines (subscription_id, sequence, display_type, name) VALUES ($1, $2, $3, $4)`,
          [subId, (i + 1) * 10, l.display_type, String(l.name ?? '').trim()],
        );
        continue;
      }
      const p = byId.get(String(l.product_id));
      if (!p) throw new BadRequestException(`Line ${i + 1}: that product was not found`);
      const price = l.unit_price !== undefined ? Number(l.unit_price) : Number(p.sales_price ?? 0);
      await conn.query(
        `INSERT INTO subscription_lines (subscription_id, sequence, product_id, name, item_code, invoice_description,
           uom_id, unit_code, nature_of_supply, harmonization_code, tax_code, excise_rate, quantity, unit_price, discount_percent)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [subId, (i + 1) * 10, p.id, String(l.name ?? '').trim() || p.name, p.item_code, String(p.invoice_description ?? p.name).slice(0, 100),
         p.uom_id, p.mor_code ?? null, p.nature_of_supply, p.harmonization_code, p.tax_code ?? 'VAT15', Number(p.excise_rate ?? 0),
         Number(l.quantity ?? 1), price, Number(l.discount_percent ?? 0)],
      );
    }
  }

  private async updateMrr(conn: Queryable, subId: string, unit: string, every: number) {
    const lines: Row[] = await conn.query(
      `SELECT quantity, unit_price, discount_percent FROM subscription_lines WHERE subscription_id = $1 AND display_type IS NULL`, [subId],
    );
    const mrr = subscriptionMrr(
      lines.map((l) => ({ quantity: Number(l.quantity), unit_price: Number(l.unit_price) * (1 - Number(l.discount_percent ?? 0) / 100) })),
      unit as any, every,
    );
    await conn.query(`UPDATE subscriptions SET mrr = $1, updated_at = now() WHERE id = $2`, [mrr, subId]);
  }
}
