import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible, resolveCompanyScope, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import { addDays, pickVendorPrice } from './purchasing.rules';
import { PurchaseOrdersService } from './purchasing.service';
import type { ListVendorPricesQueryDto, VendorPriceDto } from './purchasing.dto';

type Row = Record<string, any>;
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Vendor price lists per product (featureslist §1 "Vendor price list per product", Odoo supplierinfo):
 * who sells a product, at what price from what quantity, how long it takes, the vendor's own code
 * and name, and between which dates. The first matching row prices a purchase line; the first row
 * of a product is its preferred vendor for replenishment.
 */
@Injectable()
export class VendorPricesService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly orders: PurchaseOrdersService,
  ) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  async list(ctx: CatalogContext, q: ListVendorPricesQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.product_id ?? null, q.vendor_id ?? null, q.search ? `%${q.search.trim()}%` : null];
    const where = ['($1::uuid IS NULL OR vp.product_id = $1)', '($2::uuid IS NULL OR vp.vendor_id = $2)',
      '($3::text IS NULL OR p.name ILIKE $3 OR c.name ILIKE $3 OR vp.vendor_product_code ILIKE $3 OR p.sku ILIKE $3)'];
    const f = companyFilter(scope, 'vp', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    return conn.query(
      `SELECT vp.*, p.name AS product_name, p.sku, c.name AS vendor_name
         FROM product_vendor_prices vp
         JOIN products p ON p.id = vp.product_id
         JOIN contacts c ON c.id = vp.vendor_id
        WHERE ${where.join(' AND ')}
        ORDER BY lower(p.name), vp.sequence, vp.min_quantity
        LIMIT 500`,
      params,
    );
  }

  private async check(conn: Queryable, scope: CompanyScope, dto: VendorPriceDto) {
    const [p] = await conn.query(`SELECT id, name, company_id, branch_id, has_variants FROM products WHERE id = $1`, [dto.product_id]);
    if (!p || !isVisible(scope, p.company_id, p.branch_id)) throw new BadRequestException('That product was not found in your company or branch');
    if (p.has_variants) throw new BadRequestException(`"${p.name}" has variants; set the vendor price on each variant`);
    const [c] = await conn.query(`SELECT id, name, company_id, is_active FROM contacts WHERE id = $1`, [dto.vendor_id]);
    if (!c || !isVisible(scope, c.company_id)) throw new BadRequestException('That vendor was not found');
    if (c.is_active === false) throw new BadRequestException(`${c.name} is archived`);
    if (dto.valid_from && dto.valid_to && dto.valid_to < dto.valid_from) throw new BadRequestException('"Valid to" must be on or after "valid from"');
    return { product: p, vendor: c };
  }

  async create(ctx: CatalogContext, dto: VendorPriceDto) {
    const { conn, scope } = await this.open(ctx);
    const { product, vendor } = await this.check(conn, scope, dto);
    const [row] = await conn.query(
      `INSERT INTO product_vendor_prices (product_id, vendor_id, sequence, vendor_product_code, vendor_product_name, min_quantity, price, lead_days,
              valid_from, valid_to, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
      [dto.product_id, dto.vendor_id, dto.sequence ?? 10, blank(dto.vendor_product_code), blank(dto.vendor_product_name), dto.min_quantity ?? 0,
        dto.price, dto.lead_days ?? 0, dto.valid_from ?? null, dto.valid_to ?? null, product.company_id ?? defaultRecordCompany(scope) ?? null,
        defaultRecordBranch(scope), ctx.user?.sub ?? null],
    );
    // Mark the contact as a vendor (a contact you buy from is a vendor, as in Odoo).
    await conn.query(`UPDATE contacts SET is_vendor = true WHERE id = $1 AND NOT COALESCE(is_vendor, false)`, [vendor.id]);
    await this.timeline.record(ctx.tenantId, {
      entityType: 'product', entityId: dto.product_id, eventType: 'note', moduleKey: 'purchasing',
      summary: `Vendor price added: ${vendor.name} ${dto.price} from ${dto.min_quantity ?? 0}`, actorId: ctx.user?.sub, client: ctx.client,
    });
    return row;
  }

  private async find(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [row] = await conn.query(`SELECT * FROM product_vendor_prices WHERE id = $1`, [id]);
    if (!row || !isVisible(scope, row.company_id, row.branch_id)) throw new NotFoundException('That vendor price was not found');
    return row;
  }

  async update(ctx: CatalogContext, id: string, dto: VendorPriceDto) {
    const { conn, scope } = await this.open(ctx);
    await this.find(conn, scope, id);
    await this.check(conn, scope, dto);
    const [row] = await conn.query(
      `UPDATE product_vendor_prices SET product_id = $2, vendor_id = $3, sequence = $4, vendor_product_code = $5, vendor_product_name = $6,
              min_quantity = $7, price = $8, lead_days = $9, valid_from = $10, valid_to = $11, updated_at = now()
        WHERE id = $1 RETURNING *`,
      [id, dto.product_id, dto.vendor_id, dto.sequence ?? 10, blank(dto.vendor_product_code), blank(dto.vendor_product_name), dto.min_quantity ?? 0,
        dto.price, dto.lead_days ?? 0, dto.valid_from ?? null, dto.valid_to ?? null],
    );
    return row;
  }

  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    await this.find(conn, scope, id);
    await conn.query(`DELETE FROM product_vendor_prices WHERE id = $1`, [id]);
    return { id, deleted: true };
  }

  /** The price, vendor code and expected date a line would get (the order form shows it as you type). */
  async quote(ctx: CatalogContext, vendorId: string, productId: string, quantity: number) {
    const { conn, scope } = await this.open(ctx);
    const rows = await this.orders.vendorPrices(conn, scope, [productId]);
    const vp = pickVendorPrice(rows, vendorId, productId, quantity, today());
    const [p] = await conn.query(`SELECT cost_price FROM products WHERE id = $1`, [productId]);
    return vp
      ? { source: 'vendor', unit_price: Number(vp.price), vendor_product_code: vp.vendor_product_code ?? null, vendor_product_name: vp.vendor_product_name ?? null,
        date_planned: addDays(today(), Number(vp.lead_days)), min_quantity: Number(vp.min_quantity) }
      : { source: 'cost', unit_price: Number(p?.cost_price ?? 0), vendor_product_code: null, vendor_product_name: null, date_planned: null, min_quantity: 0 };
  }
}
