import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from './products.service';
import type { Queryable } from './products.scope';
import { rethrowCatalogConflict } from './products.errors';
import type { CreateSpecDefinitionDto, SetSpecValueDto, UpdateSpecDefinitionDto } from './dto/product-specifications.dto';

const DEF_SQL = `
  SELECT d.id, d.category_id, d.name, d.spec_type, d.unit, d.options, d.is_required, d.sort_order, d.is_active, d.created_at,
         c.name AS category_name
    FROM product_spec_definitions d
    JOIN product_categories c ON c.id = d.category_id`;

@Injectable()
export class ProductSpecificationsService {
  constructor(private readonly databaseService: DatabaseService) {}

  private conn(ctx: CatalogContext) {
    return this.databaseService.getTenantConnectionById(ctx.tenantId);
  }

  async listForCategory(ctx: CatalogContext, categoryId: string, includeArchived = false) {
    const conn = await this.conn(ctx);
    const rows = await conn.query(
      `${DEF_SQL} WHERE d.category_id = $1 ${includeArchived ? '' : 'AND d.is_active'} ORDER BY d.sort_order, lower(d.name)`,
      [categoryId],
    );
    return rows;
  }

  async get(ctx: CatalogContext, id: string) {
    const conn = await this.conn(ctx);
    return this.find(conn, id);
  }

  async create(ctx: CatalogContext, dto: CreateSpecDefinitionDto) {
    const conn = await this.conn(ctx);
    await this.assertCategory(conn, dto.category_id);
    const [row] = await conn.query(
      `INSERT INTO product_spec_definitions (category_id, name, spec_type, unit, options, is_required, sort_order, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, (SELECT COALESCE(max(sort_order), 0) + 1 FROM product_spec_definitions WHERE category_id = $1)), $8)
       RETURNING id`,
      [dto.category_id, dto.name.trim(), dto.spec_type ?? 'text', dto.unit ?? null,
        dto.options ? JSON.stringify(dto.options) : null, dto.is_required ?? false, dto.sort_order ?? null, ctx.user?.sub ?? null],
    ).catch(rethrowCatalogConflict);
    return this.find(conn, row.id);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateSpecDefinitionDto) {
    const conn = await this.conn(ctx);
    await this.find(conn, id);
    const sets: string[] = [];
    const params: unknown[] = [];
    const put = (col: string, val: unknown) => {
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    if (dto.name !== undefined) put('name', dto.name.trim());
    if (dto.spec_type !== undefined) put('spec_type', dto.spec_type);
    if (dto.unit !== undefined) put('unit', dto.unit);
    if (dto.options !== undefined) put('options', dto.options ? JSON.stringify(dto.options) : null);
    if (dto.is_required !== undefined) put('is_required', dto.is_required);
    if (dto.sort_order !== undefined) put('sort_order', dto.sort_order);
    if (dto.is_active !== undefined) put('is_active', dto.is_active);
    if (!sets.length) return this.find(conn, id);
    params.push(id);
    await conn.query(
      `UPDATE product_spec_definitions SET ${[...sets, 'updated_at = now()'].join(', ')} WHERE id = $${params.length}`,
      params,
    ).catch(rethrowCatalogConflict);
    return this.find(conn, id);
  }

  async archive(ctx: CatalogContext, id: string) {
    return this.update(ctx, id, { is_active: false });
  }

  async getProductSpecs(ctx: CatalogContext, productId: string) {
    const conn = await this.conn(ctx);
    const product = await this.assertProduct(conn, productId);
    if (!product.category_id) return { definitions: [], values: [] };
    const definitions = await conn.query(
      `${DEF_SQL} WHERE d.category_id = $1 AND d.is_active ORDER BY d.sort_order, lower(d.name)`,
      [product.category_id],
    );
    const values = await conn.query(
      `SELECT v.id, v.spec_id, v.value_text, v.value_number, v.value_boolean
         FROM product_spec_values v WHERE v.product_id = $1`,
      [productId],
    );
    return { definitions, values };
  }

  async setProductSpecs(ctx: CatalogContext, productId: string, specs: SetSpecValueDto[]) {
    const conn = await this.conn(ctx);
    await this.assertProduct(conn, productId);
    await conn.transaction(async (m: Queryable) => {
      for (const s of specs) {
        await m.query(
          `INSERT INTO product_spec_values (product_id, spec_id, value_text, value_number, value_boolean, created_by)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (product_id, spec_id) DO UPDATE SET value_text = $3, value_number = $4, value_boolean = $5, updated_at = now()`,
          [productId, s.spec_id, s.value_text ?? null, s.value_number ?? null, s.value_boolean ?? null, ctx.user?.sub ?? null],
        );
      }
    });
    return this.getProductSpecs(ctx, productId);
  }

  private async find(conn: Queryable, id: string) {
    const rows = await conn.query(`${DEF_SQL} WHERE d.id = $1`, [id]);
    if (!rows.length) throw new NotFoundException('Specification definition not found');
    return rows[0];
  }

  private async assertCategory(conn: Queryable, categoryId: string) {
    const [cat] = await conn.query(`SELECT id FROM product_categories WHERE id = $1 AND is_active`, [categoryId]);
    if (!cat) throw new BadRequestException('Category not found or archived');
  }

  private async assertProduct(conn: Queryable, productId: string) {
    const [product] = await conn.query(`SELECT id, category_id FROM products WHERE id = $1 AND is_active`, [productId]);
    if (!product) throw new BadRequestException('Product not found or archived');
    return product as { id: string; category_id: string | null };
  }
}
