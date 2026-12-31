import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { SalesOrdersService } from '../sales/sales.service';
import { CrmOpportunitiesService } from '../crm/crm-opportunities.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, isVisible, resolveCompanyScope, type Queryable } from '../../common/records/record-scope';

type Row = Record<string, any>;
const ADMIN_ROLES = ['owner', 'admin', 'administrator', 'super_admin', 'superadmin'];

/**
 * CRM <-> Sales bridge (featureslist §28, rule 30): one-click quotation from an opportunity, and
 * the deal follows its quotation (confirmed -> Won, with the order's total as its revenue).
 * Neither CRM nor Sales imports the other; this bridge is built on both.
 */
@Injectable()
export class CrmSalesService {
  private readonly log = new Logger(CrmSalesService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly sales: SalesOrdersService,
    private readonly deals: CrmOpportunitiesService,
  ) {}

  private can(ctx: CatalogContext, permission: string): boolean {
    const user = ctx.user;
    if (!user) return false;
    if (ADMIN_ROLES.includes(String(user.role ?? '').toLowerCase())) return true;
    const perms: string[] = user.permissions ?? [];
    return perms.includes('*') || perms.includes(permission);
  }

  /**
   * Creates a sales quotation from an open opportunity through Sales itself (its numbering,
   * price list, company and branch checks): the opportunity's contact is the customer, its owner
   * the salesperson, and a note carries the deal and its expected revenue; products are added on
   * the quotation. The two records are linked both ways.
   */
  async createQuotation(ctx: CatalogContext, opportunityId: string): Promise<Row> {
    // The guard lets either permission through; a quotation needs both.
    if (!this.can(ctx, 'edit_crm_opportunities') || !this.can(ctx, 'create_sales_orders')) {
      throw new ForbiddenException('Creating a quotation from a deal needs both "edit CRM opportunities" and "create sales orders"');
    }
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);

    const [deal] = await conn.query(
      `SELECT o.*, c.name AS contact_name FROM crm_opportunities o LEFT JOIN contacts c ON c.id = o.contact_id WHERE o.id = $1`,
      [opportunityId],
    );
    if (!deal || !isVisible(scope, deal.company_id, deal.branch_id)) throw new NotFoundException('Opportunity not found');
    if (deal.status !== 'open') throw new BadRequestException('Only an open opportunity can become a quotation');
    if (!deal.contact_id) throw new BadRequestException('Set a customer on the opportunity before creating a quotation');
    if (deal.sale_order_id) {
      const [existing] = await conn.query(`SELECT id, name, state FROM sales_orders WHERE id = $1`, [deal.sale_order_id]);
      if (existing && existing.state !== 'cancel') throw new BadRequestException(`This opportunity already has quotation ${existing.name}`);
    }

    const revenue = Number(deal.expected_revenue ?? 0);
    const note = `${deal.code ? `${deal.code} · ` : ''}${deal.name}${revenue > 0 ? ` — expected revenue ${revenue.toFixed(2)} ${deal.currency ?? 'ETB'}` : ''}`;
    const order: Row = await this.sales.create(ctx, {
      customer_id: deal.contact_id,
      origin: `CRM: ${deal.code ?? deal.name}`,
      salesperson_id: deal.owner_id ?? undefined,
      company_id: deal.company_id ?? undefined,
      branch_id: deal.branch_id ?? undefined,
      lines: [{ display_type: 'note', name: note }],
    } as any);

    await conn.query(`UPDATE sales_orders SET crm_opportunity_id = $1 WHERE id = $2`, [deal.id, order.id]);
    await conn.query(`UPDATE crm_opportunities SET sale_order_id = $1, updated_at = now() WHERE id = $2`, [order.id, deal.id]);

    const actor = ctx.user?.sub ?? null;
    await this.timeline.record(ctx.tenantId, {
      entityType: 'crm_opportunity', entityId: deal.id, eventType: 'updated', moduleKey: 'crm',
      summary: `Quotation ${order.name} created from this opportunity`, actorId: actor, client: ctx.client,
    });
    await this.timeline.record(ctx.tenantId, {
      entityType: 'sale_order', entityId: order.id, eventType: 'created', moduleKey: 'sales',
      summary: `Created from CRM opportunity ${deal.code ?? deal.name}`, actorId: actor, client: ctx.client,
    });

    return {
      order_id: order.id, order_code: order.name, customer_name: deal.contact_name,
      state: order.state ?? 'draft', total: Number(order.amount_total ?? 0), currency: order.currency ?? deal.currency ?? 'ETB',
      created_at: order.created_at ?? new Date().toISOString(),
    };
  }

  /** The linked sales order of an opportunity, when the user can see both. */
  async linkedOrder(ctx: CatalogContext, opportunityId: string): Promise<Row | null> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const [deal] = await conn.query(`SELECT sale_order_id, company_id, branch_id FROM crm_opportunities WHERE id = $1`, [opportunityId]);
    if (!deal || !isVisible(scope, deal.company_id, deal.branch_id)) throw new NotFoundException('Opportunity not found');
    if (!deal.sale_order_id) return null;
    const [order] = await conn.query(
      `SELECT id, name, state, customer_name, amount_total, currency, created_at, company_id, branch_id FROM sales_orders WHERE id = $1`, [deal.sale_order_id],
    );
    if (!order || !isVisible(scope, order.company_id, order.branch_id)) return null;
    return {
      order_id: order.id, order_code: order.name, customer_name: order.customer_name,
      state: order.state, total: Number(order.amount_total ?? 0), currency: order.currency ?? 'ETB',
      created_at: order.created_at,
    };
  }

  /** The linked opportunity of a sales order (the Sales order page), when the user can see both. */
  async linkedOpportunity(ctx: CatalogContext, orderId: string): Promise<Row | null> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const [order] = await conn.query(`SELECT crm_opportunity_id, company_id, branch_id FROM sales_orders WHERE id = $1`, [orderId]);
    if (!order || !isVisible(scope, order.company_id, order.branch_id)) throw new NotFoundException('Sales order not found');
    if (!order.crm_opportunity_id) return null;
    const [deal] = await conn.query(
      `SELECT id, code, name, status, expected_revenue, currency, company_id, branch_id FROM crm_opportunities WHERE id = $1`, [order.crm_opportunity_id],
    );
    if (!deal || !isVisible(scope, deal.company_id, deal.branch_id)) return null;
    return {
      opportunity_id: deal.id, opportunity_code: deal.code, opportunity_name: deal.name,
      status: deal.status, expected_revenue: Number(deal.expected_revenue ?? 0), currency: deal.currency ?? 'ETB',
    };
  }

  /**
   * The quotation of a deal was confirmed: the deal takes the order's total as its revenue (same
   * currency) and moves to its pipeline's Won stage. Never blocks the confirmation.
   */
  async onSaleConfirmed(ctx: CatalogContext, conn: Queryable, orderId: string): Promise<void> {
    const [o] = await conn.query(`SELECT crm_opportunity_id, name, amount_total, currency FROM sales_orders WHERE id = $1`, [orderId]);
    if (!o?.crm_opportunity_id) return;
    const [deal] = await conn.query(`SELECT id, status, currency FROM crm_opportunities WHERE id = $1`, [o.crm_opportunity_id]);
    if (!deal) return;
    if (String(deal.currency ?? 'ETB') === String(o.currency ?? 'ETB')) {
      await conn.query(`UPDATE crm_opportunities SET expected_revenue = $1, updated_at = now() WHERE id = $2`, [Number(o.amount_total ?? 0), deal.id]);
    }
    if (deal.status === 'open') {
      try {
        await this.deals.markWon(ctx, deal.id);
      } catch (e) {
        this.log.warn(`Deal ${deal.id} not marked won after ${o.name} was confirmed: ${(e as Error).message}`);
        return;
      }
    }
    await this.timeline.record(ctx.tenantId, {
      entityType: 'crm_opportunity', entityId: deal.id, eventType: 'stage_changed', moduleKey: 'crm',
      summary: `Won: quotation ${o.name} confirmed (${Number(o.amount_total ?? 0).toFixed(2)} ${o.currency ?? 'ETB'})`, actorId: ctx.user?.sub ?? null, client: ctx.client,
    });
  }

  /**
   * The quotation was cancelled: a deal won by this very order is reopened (through CRM, back to
   * an open stage); an open deal stays open. Either way a new quotation can be created.
   */
  async onSaleCancelled(ctx: CatalogContext, conn: Queryable, orderId: string): Promise<void> {
    const [o] = await conn.query(`SELECT crm_opportunity_id, name FROM sales_orders WHERE id = $1`, [orderId]);
    if (!o?.crm_opportunity_id) return;
    const [deal] = await conn.query(`SELECT id, status, sale_order_id FROM crm_opportunities WHERE id = $1`, [o.crm_opportunity_id]);
    let reopened = false;
    if (deal?.status === 'won' && deal.sale_order_id === orderId) {
      try {
        await this.deals.reopen(ctx, deal.id);
        reopened = true;
      } catch (e) {
        this.log.warn(`Deal ${deal.id} not reopened after ${o.name} was cancelled: ${(e as Error).message}`);
      }
    }
    await this.timeline.record(ctx.tenantId, {
      entityType: 'crm_opportunity', entityId: o.crm_opportunity_id, eventType: reopened ? 'stage_changed' : 'updated', moduleKey: 'crm',
      summary: reopened ? `Reopened: quotation ${o.name} was cancelled` : `Quotation ${o.name} was cancelled; a new quotation can be created`,
      actorId: ctx.user?.sub ?? null, client: ctx.client,
    });
  }

  /** All quotations/orders linked to a CRM opportunity (quotation tracking on the deal). */
  async opportunityQuotations(ctx: CatalogContext, opportunityId: string): Promise<Row[]> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const [deal] = await conn.query(`SELECT id, company_id, branch_id FROM crm_opportunities WHERE id = $1`, [opportunityId]);
    if (!deal || !isVisible(scope, deal.company_id, deal.branch_id)) throw new NotFoundException('Opportunity not found');

    const params: unknown[] = [opportunityId];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f?.param) params.push(f.param);
    const orders: Row[] = await conn.query(
      `SELECT o.id, o.name, o.state, o.customer_name, o.amount_total, o.currency, o.created_at,
              o.confirmed_at, o.expiry_date
         FROM sales_orders o
        WHERE o.crm_opportunity_id = $1 ${f?.sql ? `AND ${f.sql}` : ''}
        ORDER BY o.created_at DESC`,
      params,
    );
    return orders.map((o) => ({
      order_id: o.id, order_code: o.name, state: o.state,
      customer_name: o.customer_name, total: Number(o.amount_total ?? 0),
      currency: o.currency ?? 'ETB', created_at: o.created_at,
      confirmed_at: o.confirmed_at ?? null, expiry_date: o.expiry_date ?? null,
    }));
  }

  /** Customer purchase history: all sales orders and invoices for a contact (customer). */
  async customerPurchaseHistory(
    ctx: CatalogContext, customerId: string, q: { page?: number; limit?: number },
  ): Promise<{ orders: Row[]; invoices: Row[]; totals: Row }> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);

    const [customer] = await conn.query(`SELECT id FROM contacts WHERE id = $1`, [customerId]);
    if (!customer) throw new NotFoundException('Customer not found');

    const limit = Math.min(q.limit ?? 20, 100);
    const offset = ((q.page ?? 1) - 1) * limit;

    const orderParams: unknown[] = [customerId, limit, offset];
    const f = companyFilter(scope, 'o', orderParams.length + 1);
    if (f?.param) orderParams.push(f.param);
    const orders: Row[] = await conn.query(
      `SELECT o.id, o.name, o.state, o.amount_total, o.currency, o.order_date, o.confirmed_at
         FROM sales_orders o
        WHERE o.customer_id = $1 AND o.state IN ('sale', 'done') ${f?.sql ? `AND ${f.sql}` : ''}
        ORDER BY o.order_date DESC LIMIT $2 OFFSET $3`,
      orderParams,
    );

    const invParams: unknown[] = [customerId, limit, offset];
    const fi = companyFilter(scope, 'i', invParams.length + 1);
    if (fi?.param) invParams.push(fi.param);
    const invoices: Row[] = await conn.query(
      `SELECT i.id, i.name, i.document_type, i.state, i.payment_state,
              i.amount_total, i.amount_residual, i.currency, i.invoice_date
         FROM invoices i
        WHERE i.customer_id = $1 AND i.state <> 'cancel' AND i.document_type = 'INV'
              ${fi?.sql ? `AND ${fi.sql}` : ''}
        ORDER BY i.invoice_date DESC LIMIT $2 OFFSET $3`,
      invParams,
    );

    const totParams: unknown[] = [customerId];
    const ft = companyFilter(scope, 'o', totParams.length + 1);
    if (ft?.param) totParams.push(ft.param);
    const [totals] = await conn.query(
      `SELECT count(*)::int AS order_count,
              COALESCE(sum(o.amount_total), 0) AS total_revenue,
              COALESCE(max(o.order_date), null) AS last_order_date
         FROM sales_orders o
        WHERE o.customer_id = $1 AND o.state IN ('sale', 'done') ${ft?.sql ? `AND ${ft.sql}` : ''}`,
      totParams,
    );

    return {
      orders: orders.map((o) => ({
        id: o.id, code: o.name, state: o.state,
        total: Number(o.amount_total ?? 0), currency: o.currency ?? 'ETB',
        order_date: o.order_date, confirmed_at: o.confirmed_at,
      })),
      invoices: invoices.map((i) => ({
        id: i.id, number: i.name, document_type: i.document_type,
        state: i.state, payment_state: i.payment_state,
        total: Number(i.amount_total ?? 0), residual: Number(i.amount_residual ?? 0),
        currency: i.currency ?? 'ETB', date: i.invoice_date,
      })),
      totals: {
        order_count: totals?.order_count ?? 0,
        total_revenue: Number(totals?.total_revenue ?? 0),
        last_order_date: totals?.last_order_date ?? null,
      },
    };
  }

  /** Sync a deal's expected revenue from the linked quotation total. */
  async syncDealValue(ctx: CatalogContext, opportunityId: string): Promise<Row> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const [deal] = await conn.query(
      `SELECT o.id, o.sale_order_id, o.status, o.company_id, o.branch_id FROM crm_opportunities o WHERE o.id = $1`, [opportunityId],
    );
    if (!deal || !isVisible(scope, deal.company_id, deal.branch_id)) throw new NotFoundException('Opportunity not found');
    if (!deal.sale_order_id) throw new BadRequestException('No linked quotation to sync from');

    const [order] = await conn.query(
      `SELECT amount_total, currency FROM sales_orders WHERE id = $1`, [deal.sale_order_id],
    );
    if (!order) throw new BadRequestException('Linked quotation not found');

    const newRevenue = Number(order.amount_total ?? 0);
    await conn.query(
      `UPDATE crm_opportunities SET expected_revenue = $1, currency = $2, updated_at = now() WHERE id = $3`,
      [newRevenue, order.currency ?? 'ETB', deal.id],
    );
    await this.timeline.record(ctx.tenantId, {
      entityType: 'crm_opportunity', entityId: deal.id, eventType: 'updated', moduleKey: 'crm',
      summary: `Deal value synced from quotation: ${newRevenue}`, actorId: ctx.user?.sub ?? null, client: ctx.client,
    });
    return { expected_revenue: newRevenue, currency: order.currency ?? 'ETB' };
  }
}
