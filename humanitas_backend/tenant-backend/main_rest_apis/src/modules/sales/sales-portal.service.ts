import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { InvoicesService } from '../invoicing/invoices.service';
import type { CatalogContext } from '../../common/records/record-context';
import { isVisible, resolveCompanyScope, type Queryable } from '../../common/records/record-scope';
import { VIEW_ALL_SALES_ORDERS } from './sales.permissions';
import { isQuotation, orderDocumentTitle } from './sales.rules';

type Row = Record<string, any>;
const ADMIN_ROLES = ['owner', 'admin', 'administrator'];

export interface PortalPage {
  key: string;
  path: string;
  label: string;
  module: string;
}

const portalPages = new Map<string, PortalPage>();

/** Register a page on the customer portal (§29 page registry). */
export function registerPortalPage(key: string, page: Omit<PortalPage, 'key'>): void {
  portalPages.set(key, { key, ...page });
}

/** All registered portal pages. */
export function getPortalPages(): PortalPage[] {
  return [...portalPages.values()];
}

/**
 * Customer-facing portal for quote acceptance (featureslist §4). A signed-in user sends a
 * tokenized link; the customer opens the quote, signs it and (optionally) pays online.
 * The portal URL encodes the tenant slug so the public endpoint knows which database to use.
 */
@Injectable()
export class SalesPortalService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly invoices: InvoicesService,
  ) {}

  private can(ctx: CatalogContext, permission: string): boolean {
    const user = ctx.user;
    if (!user) return false;
    if (ADMIN_ROLES.includes(String(user.role ?? '').toLowerCase())) return true;
    const perms = user.permissions ?? [];
    return perms.includes('*') || perms.includes(permission);
  }

  // ── Token management (signed-in user) ──────────────────────────────────────────

  async generateToken(ctx: CatalogContext, orderId: string, expiryDays = 7) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const mine = this.can(ctx, VIEW_ALL_SALES_ORDERS) ? null : ctx.user?.sub ?? null;
    const [o] = await conn.query(`SELECT id, name, state, company_id, branch_id, salesperson_id, created_by FROM sales_orders WHERE id = $1`, [orderId]);
    if (!o || !isVisible(scope, o.company_id, o.branch_id) || (mine && o.salesperson_id !== mine && o.created_by !== mine)) {
      throw new NotFoundException('That quotation or order was not found');
    }
    if (!isQuotation(o.state)) {
      throw new BadRequestException('Portal links are for quotations; this order is already confirmed');
    }

    const token = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + expiryDays * 86_400_000).toISOString();
    const tenantSlug = ctx.user?.tenantSlug ?? null;

    await conn.query(
      `INSERT INTO sales_portal_tokens (order_id, token, expires_at, tenant_slug, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [orderId, token, expiresAt, tenantSlug, o.company_id ?? null, o.branch_id ?? null],
    );

    await this.timeline.record(ctx.tenantId, {
      entityType: 'sale_order', entityId: orderId, eventType: 'note', moduleKey: 'sales',
      summary: `Portal link generated for ${o.name} (expires ${expiresAt.slice(0, 10)})`,
      actorId: ctx.user?.sub, client: ctx.client,
    });

    return { token, expires_at: expiresAt, portal_url: `/portal/${tenantSlug}/quote/${token}` };
  }

  async listTokens(ctx: CatalogContext, orderId: string) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const mine = this.can(ctx, VIEW_ALL_SALES_ORDERS) ? null : ctx.user?.sub ?? null;
    const [o] = await conn.query(`SELECT id, company_id, branch_id, salesperson_id, created_by FROM sales_orders WHERE id = $1`, [orderId]);
    if (!o || !isVisible(scope, o.company_id, o.branch_id) || (mine && o.salesperson_id !== mine && o.created_by !== mine)) {
      throw new NotFoundException('That quotation or order was not found');
    }
    return conn.query(
      `SELECT id, token, expires_at, used_at, signer_name, created_at FROM sales_portal_tokens WHERE order_id = $1 ORDER BY created_at DESC`,
      [orderId],
    );
  }

  // ── Public endpoints (no auth, rate-limited) ───────────────────────────────────

  /** Resolve a tenant slug to a database connection via the master DB. */
  private async connForSlug(slug: string): Promise<Queryable> {
    const tenants = await (this.databaseService as any).masterDataSource.query(
      `SELECT database_name FROM tenants WHERE slug = $1 LIMIT 1`,
      [slug],
    );
    if (!tenants?.length) throw new NotFoundException('Not found');
    return this.databaseService.getTenantConnection(tenants[0].database_name);
  }

  /** Find the token and its order, or throw. */
  private async resolveToken(tenantSlug: string, token: string): Promise<{ conn: Queryable; portal: Row; order: Row }> {
    const conn = await this.connForSlug(tenantSlug);
    const [portal] = await conn.query(
      `SELECT * FROM sales_portal_tokens WHERE token = $1 LIMIT 1`,
      [token],
    );
    if (!portal) throw new NotFoundException('This link is not valid');
    if (portal.used_at) throw new BadRequestException('This quote has already been accepted');
    if (new Date(portal.expires_at) < new Date()) throw new BadRequestException('This link has expired; ask the seller for a new one');

    const [order] = await conn.query(`SELECT * FROM sales_orders WHERE id = $1`, [portal.order_id]);
    if (!order) throw new NotFoundException('The quotation was not found');
    return { conn, portal, order };
  }

  /** The quote as the customer sees it: lines, totals, seller, document title (no margins, no internal fields). */
  async getQuoteByToken(tenantSlug: string, token: string) {
    const { conn, order: o } = await this.resolveToken(tenantSlug, token);

    const lines: Row[] = await conn.query(
      `SELECT l.id, l.display_type, l.name, l.quantity, l.unit_price, l.discount_percent,
              l.line_total, l.discount_amount, l.excise_amount, l.pre_tax_value, l.tax_amount, l.total,
              p.name AS product_name, u.name AS uom_name
         FROM sales_order_lines l
         LEFT JOIN products p ON p.id = l.product_id
         LEFT JOIN uoms u ON u.id = l.uom_id
        WHERE l.order_id = $1 ORDER BY l.sequence, l.created_at`,
      [o.id],
    );

    const options: Row[] = await conn.query(
      `SELECT op.id, op.name, op.quantity, op.unit_price, op.discount_percent, p.name AS product_name
         FROM sales_order_options op
         LEFT JOIN products p ON p.id = op.product_id
        WHERE op.order_id = $1 ORDER BY op.sequence, op.created_at`,
      [o.id],
    );

    const seller = await this.invoices.sellerFor(conn, o.company_id ?? null);
    const title = orderDocumentTitle(o.state, o.confirmed_at);

    return {
      id: o.id,
      name: o.name,
      state: o.state,
      order_date: o.order_date,
      validity_date: o.validity_date,
      commitment_date: o.commitment_date,
      currency: o.currency,
      customer_name: o.customer_name,
      customer_reference: o.customer_reference,
      amount_untaxed: o.amount_untaxed,
      amount_tax: o.amount_tax,
      amount_total: o.amount_total,
      notes: o.notes,
      terms: o.terms,
      lines,
      options,
      seller,
      document_title: title,
      pages: getPortalPages(),
    };
  }

  /** Customer accepts the quote with a digital signature. */
  async acceptQuote(tenantSlug: string, token: string, signerName: string, signatureData: string, signerIp: string) {
    const { conn, portal, order: o } = await this.resolveToken(tenantSlug, token);

    if (!isQuotation(o.state)) {
      throw new BadRequestException('This order is already confirmed');
    }

    await conn.query(
      `UPDATE sales_portal_tokens SET used_at = now(), signer_name = $2, signer_ip = $3, signature_data = $4 WHERE id = $1`,
      [portal.id, signerName, signerIp, signatureData],
    );

    await conn.query(
      `UPDATE sales_orders SET state = 'sale', confirmed_at = now(), order_date = now(), updated_at = now() WHERE id = $1`,
      [o.id],
    );

    const tenants = await (this.databaseService as any).masterDataSource.query(
      `SELECT id FROM tenants WHERE slug = $1 LIMIT 1`,
      [tenantSlug],
    );
    const tenantId = tenants?.[0]?.id ?? null;

    if (tenantId) {
      await this.timeline.record(tenantId, {
        entityType: 'sale_order', entityId: o.id, eventType: 'stage_changed', moduleKey: 'sales',
        summary: `${o.name} accepted by ${signerName} through the customer portal (digital signature)`,
        payload: { signer_name: signerName, signer_ip: signerIp },
      });
    }

    return { accepted: true, order_name: o.name, signer_name: signerName };
  }
}
