import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { SalesOrdersService } from '../sales/sales.service';
import { CrmOpportunitiesService } from '../crm/crm-opportunities.service';
import type { CatalogContext } from '../../common/records/record-context';
import { isVisible, resolveCompanyScope, type Queryable } from '../../common/records/record-scope';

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

  /** The quotation was cancelled: the deal stays open and may get a new quotation. */
  async onSaleCancelled(ctx: CatalogContext, conn: Queryable, orderId: string): Promise<void> {
    const [o] = await conn.query(`SELECT crm_opportunity_id, name FROM sales_orders WHERE id = $1`, [orderId]);
    if (!o?.crm_opportunity_id) return;
    await this.timeline.record(ctx.tenantId, {
      entityType: 'crm_opportunity', entityId: o.crm_opportunity_id, eventType: 'updated', moduleKey: 'crm',
      summary: `Quotation ${o.name} was cancelled; a new quotation can be created`, actorId: ctx.user?.sub ?? null, client: ctx.client,
    });
  }
}
