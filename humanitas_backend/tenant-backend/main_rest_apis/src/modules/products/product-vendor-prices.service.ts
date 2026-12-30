import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from './products.service';
import { companyFilter, resolveCompanyScope } from './products.scope';

@Injectable()
export class ProductVendorPricesService {
  constructor(private readonly databaseService: DatabaseService) {}

  async listForProduct(ctx: CatalogContext, productId: string) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [productId];
    const where = ['vp.product_id = $1'];
    const f = companyFilter(scope, 'vp', params.length + 1);
    if (f) {
      params.push(f.param);
      where.push(f.sql);
    }
    const rows = await conn.query(
      `SELECT vp.id, vp.vendor_id, c.name AS vendor_name, vp.vendor_product_code, vp.vendor_product_name,
              vp.min_quantity::float, vp.price::float, vp.currency, vp.lead_days,
              to_char(vp.valid_from, 'YYYY-MM-DD') AS valid_from,
              to_char(vp.valid_to, 'YYYY-MM-DD') AS valid_to,
              vp.sequence
         FROM product_vendor_prices vp
         JOIN contacts c ON c.id = vp.vendor_id
        WHERE ${where.join(' AND ')}
        ORDER BY vp.sequence, vp.min_quantity`,
      params,
    );
    return rows;
  }
}
