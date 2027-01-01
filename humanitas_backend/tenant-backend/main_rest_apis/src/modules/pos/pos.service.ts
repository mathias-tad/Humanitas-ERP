import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  assertBranchAssignable, assertCompanyAssignable, companyFilter, defaultRecordBranch, defaultRecordCompany,
  isVisible, resolveCompanyScope, type Queryable,
} from '../../common/records/record-scope';
import type {
  CreatePosConfigDto, UpdatePosConfigDto, CreatePaymentMethodDto, UpdatePaymentMethodDto,
  CreatePosCategoryDto, UpdatePosCategoryDto, CreateFloorDto, UpdateFloorDto, CreateTableDto, UpdateTableDto,
} from './pos.dto';

type Row = Record<string, any>;

/**
 * POS master data: configs (terminals), payment methods, categories, floors and tables.
 * Session and order management are in PosSessionService and PosOrderService.
 */
@Injectable()
export class PosService {
  constructor(private readonly databaseService: DatabaseService) {}

  // ── Plumbing ───────────────────────────────────────────────────────────────

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  // ── POS Config (Terminals) ─────────────────────────────────────────────────

  async listConfigs(ctx: CatalogContext): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';

    return conn.query(
      `SELECT c.*, b.name AS branch_name
         FROM pos_config c
         LEFT JOIN branches b ON b.id = c.branch_id
        ${filter}
        ORDER BY c.name`,
      params,
    );
  }

  async getConfig(ctx: CatalogContext, id: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const [c] = await conn.query(`SELECT * FROM pos_config WHERE id = $1`, [id]);
    if (!c || !isVisible(scope, c.company_id, c.branch_id)) {
      throw new NotFoundException('That POS terminal was not found');
    }
    return c;
  }

  async createConfig(ctx: CatalogContext, dto: CreatePosConfigDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const companyId = dto.company_id ?? defaultRecordCompany(scope);
    const branchId = dto.branch_id ?? defaultRecordBranch(scope);
    assertCompanyAssignable(scope, companyId);
    assertBranchAssignable(scope, branchId);

    if (dto.code) {
      const [existing] = await conn.query(
        `SELECT id FROM pos_config WHERE COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid) = COALESCE($1, '00000000-0000-0000-0000-000000000000'::uuid) AND upper(code) = upper($2)`,
        [companyId, dto.code],
      );
      if (existing) throw new BadRequestException('That POS code is already in use');
    }

    const [c] = await conn.query(
      `INSERT INTO pos_config (name, code, branch_id, warehouse_id, is_active, receipt_header, receipt_footer, receipt_logo_url,
                                is_restaurant, allow_discount, max_discount_percent, allow_price_override, allow_refunds,
                                require_customer, iface_tax_included, receipt_prefix, payment_method_ids, receipt_paper_size,
                                blind_close, receipt_printer, cash_drawer, customer_display,
                                company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25)
       RETURNING *`,
      [
        dto.name, dto.code ?? null, branchId, dto.warehouse_id ?? null, dto.is_active ?? true,
        dto.receipt_header ?? null, dto.receipt_footer ?? null, dto.receipt_logo_url ?? null,
        dto.is_restaurant ?? false, dto.allow_discount ?? true, dto.max_discount_percent ?? 100,
        dto.allow_price_override ?? true, dto.allow_refunds ?? true, dto.require_customer ?? false,
        dto.iface_tax_included ?? true, dto.receipt_prefix ?? 'POS', dto.payment_method_ids ?? [],
        dto.receipt_paper_size ?? '80mm', dto.blind_close ?? false,
        dto.receipt_printer ? JSON.stringify(dto.receipt_printer) : null,
        dto.cash_drawer ? JSON.stringify(dto.cash_drawer) : null,
        dto.customer_display ? JSON.stringify(dto.customer_display) : null,
        companyId, branchId, ctx.user?.sub ?? null,
      ],
    );
    return c;
  }

  async updateConfig(ctx: CatalogContext, id: string, dto: UpdatePosConfigDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const c = await this.getConfig(ctx, id);

    if (dto.code) {
      const [existing] = await conn.query(
        `SELECT id FROM pos_config WHERE id <> $1 AND COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid) = COALESCE($2, '00000000-0000-0000-0000-000000000000'::uuid) AND upper(code) = upper($3)`,
        [id, c.company_id, dto.code],
      );
      if (existing) throw new BadRequestException('That POS code is already in use');
    }

    const updates: string[] = [];
    const params: any[] = [];
    let p = 1;

    if (dto.name !== undefined) { updates.push(`name = $${p++}`); params.push(dto.name); }
    if (dto.code !== undefined) { updates.push(`code = $${p++}`); params.push(dto.code); }
    if (dto.branch_id !== undefined) {
      assertBranchAssignable(scope, dto.branch_id);
      updates.push(`branch_id = $${p++}`);
      params.push(dto.branch_id);
    }
    if (dto.warehouse_id !== undefined) { updates.push(`warehouse_id = $${p++}`); params.push(dto.warehouse_id); }
    if (dto.is_active !== undefined) { updates.push(`is_active = $${p++}`); params.push(dto.is_active); }
    if (dto.receipt_header !== undefined) { updates.push(`receipt_header = $${p++}`); params.push(dto.receipt_header); }
    if (dto.receipt_footer !== undefined) { updates.push(`receipt_footer = $${p++}`); params.push(dto.receipt_footer); }
    if (dto.receipt_logo_url !== undefined) { updates.push(`receipt_logo_url = $${p++}`); params.push(dto.receipt_logo_url); }
    if (dto.is_restaurant !== undefined) { updates.push(`is_restaurant = $${p++}`); params.push(dto.is_restaurant); }
    if (dto.allow_discount !== undefined) { updates.push(`allow_discount = $${p++}`); params.push(dto.allow_discount); }
    if (dto.max_discount_percent !== undefined) { updates.push(`max_discount_percent = $${p++}`); params.push(dto.max_discount_percent); }
    if (dto.allow_price_override !== undefined) { updates.push(`allow_price_override = $${p++}`); params.push(dto.allow_price_override); }
    if (dto.allow_refunds !== undefined) { updates.push(`allow_refunds = $${p++}`); params.push(dto.allow_refunds); }
    if (dto.require_customer !== undefined) { updates.push(`require_customer = $${p++}`); params.push(dto.require_customer); }
    if (dto.iface_tax_included !== undefined) { updates.push(`iface_tax_included = $${p++}`); params.push(dto.iface_tax_included); }
    if (dto.receipt_prefix !== undefined) { updates.push(`receipt_prefix = $${p++}`); params.push(dto.receipt_prefix); }
    if (dto.payment_method_ids !== undefined) { updates.push(`payment_method_ids = $${p++}`); params.push(dto.payment_method_ids); }
    if (dto.receipt_paper_size !== undefined) { updates.push(`receipt_paper_size = $${p++}`); params.push(dto.receipt_paper_size); }
    if (dto.blind_close !== undefined) { updates.push(`blind_close = $${p++}`); params.push(dto.blind_close); }
    if (dto.receipt_printer !== undefined) { updates.push(`receipt_printer = $${p++}`); params.push(JSON.stringify(dto.receipt_printer)); }
    if (dto.cash_drawer !== undefined) { updates.push(`cash_drawer = $${p++}`); params.push(JSON.stringify(dto.cash_drawer)); }
    if (dto.customer_display !== undefined) { updates.push(`customer_display = $${p++}`); params.push(JSON.stringify(dto.customer_display)); }

    if (updates.length === 0) return c;

    updates.push(`updated_by = $${p++}`, `updated_at = now()`);
    params.push(ctx.user?.sub ?? null, id);

    const [updated] = await conn.query(`UPDATE pos_config SET ${updates.join(', ')} WHERE id = $${p} RETURNING *`, params);
    return updated;
  }

  async deleteConfig(ctx: CatalogContext, id: string): Promise<void> {
    const c = await this.getConfig(ctx, id);
    const { conn } = await this.open(ctx);
    await conn.query(`DELETE FROM pos_config WHERE id = $1`, [id]);
  }

  // ── Payment Methods ────────────────────────────────────────────────────────

  async listPaymentMethods(ctx: CatalogContext): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'pm', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';

    return conn.query(`SELECT pm.* FROM pos_payment_method pm ${filter} ORDER BY pm.sort_order, pm.name`, params);
  }

  async getPaymentMethod(ctx: CatalogContext, id: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const [m] = await conn.query(`SELECT * FROM pos_payment_method WHERE id = $1`, [id]);
    if (!m || !isVisible(scope, m.company_id, m.branch_id)) {
      throw new NotFoundException('That payment method was not found');
    }
    return m;
  }

  async createPaymentMethod(ctx: CatalogContext, dto: CreatePaymentMethodDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const companyId = dto.company_id ?? defaultRecordCompany(scope);
    const branchId = dto.branch_id ?? defaultRecordBranch(scope);
    assertCompanyAssignable(scope, companyId);
    assertBranchAssignable(scope, branchId);

    const [m] = await conn.query(
      `INSERT INTO pos_payment_method (name, type, is_cash_count, is_active, sort_order, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [dto.name, dto.type, dto.is_cash_count ?? false, dto.is_active ?? true, dto.sort_order ?? 0, companyId, branchId, ctx.user?.sub ?? null],
    );
    return m;
  }

  async updatePaymentMethod(ctx: CatalogContext, id: string, dto: UpdatePaymentMethodDto): Promise<Row> {
    const { conn } = await this.open(ctx);
    const m = await this.getPaymentMethod(ctx, id);

    const updates: string[] = [];
    const params: any[] = [];
    let p = 1;

    if (dto.name !== undefined) { updates.push(`name = $${p++}`); params.push(dto.name); }
    if (dto.type !== undefined) { updates.push(`type = $${p++}`); params.push(dto.type); }
    if (dto.is_cash_count !== undefined) { updates.push(`is_cash_count = $${p++}`); params.push(dto.is_cash_count); }
    if (dto.is_active !== undefined) { updates.push(`is_active = $${p++}`); params.push(dto.is_active); }
    if (dto.sort_order !== undefined) { updates.push(`sort_order = $${p++}`); params.push(dto.sort_order); }

    if (updates.length === 0) return m;

    updates.push(`updated_by = $${p++}`, `updated_at = now()`);
    params.push(ctx.user?.sub ?? null, id);

    const [updated] = await conn.query(`UPDATE pos_payment_method SET ${updates.join(', ')} WHERE id = $${p} RETURNING *`, params);
    return updated;
  }

  async deletePaymentMethod(ctx: CatalogContext, id: string): Promise<void> {
    const m = await this.getPaymentMethod(ctx, id);
    const { conn } = await this.open(ctx);
    await conn.query(`DELETE FROM pos_payment_method WHERE id = $1`, [id]);
  }

  // ── POS Categories ─────────────────────────────────────────────────────────

  async listCategories(ctx: CatalogContext): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'cat', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';

    return conn.query(`SELECT cat.* FROM pos_category cat ${filter} ORDER BY cat.sort_order, cat.name`, params);
  }

  async getCategory(ctx: CatalogContext, id: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const [cat] = await conn.query(`SELECT * FROM pos_category WHERE id = $1`, [id]);
    if (!cat || !isVisible(scope, cat.company_id, cat.branch_id)) {
      throw new NotFoundException('That POS category was not found');
    }
    return cat;
  }

  async createCategory(ctx: CatalogContext, dto: CreatePosCategoryDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const companyId = dto.company_id ?? defaultRecordCompany(scope);
    const branchId = dto.branch_id ?? defaultRecordBranch(scope);
    assertCompanyAssignable(scope, companyId);
    assertBranchAssignable(scope, branchId);

    const [cat] = await conn.query(
      `INSERT INTO pos_category (name, parent_id, color, image_url, sort_order, is_active, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [dto.name, dto.parent_id ?? null, dto.color ?? null, dto.image_url ?? null, dto.sort_order ?? 0, dto.is_active ?? true, companyId, branchId, ctx.user?.sub ?? null],
    );
    return cat;
  }

  async updateCategory(ctx: CatalogContext, id: string, dto: UpdatePosCategoryDto): Promise<Row> {
    const { conn } = await this.open(ctx);
    const cat = await this.getCategory(ctx, id);

    const updates: string[] = [];
    const params: any[] = [];
    let p = 1;

    if (dto.name !== undefined) { updates.push(`name = $${p++}`); params.push(dto.name); }
    if (dto.parent_id !== undefined) { updates.push(`parent_id = $${p++}`); params.push(dto.parent_id); }
    if (dto.color !== undefined) { updates.push(`color = $${p++}`); params.push(dto.color); }
    if (dto.image_url !== undefined) { updates.push(`image_url = $${p++}`); params.push(dto.image_url); }
    if (dto.sort_order !== undefined) { updates.push(`sort_order = $${p++}`); params.push(dto.sort_order); }
    if (dto.is_active !== undefined) { updates.push(`is_active = $${p++}`); params.push(dto.is_active); }

    if (updates.length === 0) return cat;

    updates.push(`updated_by = $${p++}`, `updated_at = now()`);
    params.push(ctx.user?.sub ?? null, id);

    const [updated] = await conn.query(`UPDATE pos_category SET ${updates.join(', ')} WHERE id = $${p} RETURNING *`, params);
    return updated;
  }

  async deleteCategory(ctx: CatalogContext, id: string): Promise<void> {
    const cat = await this.getCategory(ctx, id);
    const { conn } = await this.open(ctx);
    await conn.query(`DELETE FROM pos_category WHERE id = $1`, [id]);
  }

  // ── Floors & Tables ────────────────────────────────────────────────────────

  async listFloors(ctx: CatalogContext, configId?: string): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const filters: string[] = [];
    const f = companyFilter(scope, 'fl', params.length + 1);
    if (f) { params.push(f.param); filters.push(f.sql); }
    if (configId) {
      filters.push(`fl.config_id = $${params.length + 1}`);
      params.push(configId);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

    return conn.query(`SELECT fl.* FROM pos_floor fl ${where} ORDER BY fl.sort_order, fl.name`, params);
  }

  async getFloor(ctx: CatalogContext, id: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const [f] = await conn.query(`SELECT * FROM pos_floor WHERE id = $1`, [id]);
    if (!f || !isVisible(scope, f.company_id, f.branch_id)) {
      throw new NotFoundException('That floor was not found');
    }
    return f;
  }

  async createFloor(ctx: CatalogContext, dto: CreateFloorDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const companyId = dto.company_id ?? defaultRecordCompany(scope);
    const branchId = dto.branch_id ?? defaultRecordBranch(scope);
    assertCompanyAssignable(scope, companyId);
    assertBranchAssignable(scope, branchId);

    const [f] = await conn.query(
      `INSERT INTO pos_floor (config_id, name, background_color, sort_order, is_active, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [dto.config_id, dto.name, dto.background_color ?? '#FFFFFF', dto.sort_order ?? 0, dto.is_active ?? true, companyId, branchId, ctx.user?.sub ?? null],
    );
    return f;
  }

  async updateFloor(ctx: CatalogContext, id: string, dto: UpdateFloorDto): Promise<Row> {
    const { conn } = await this.open(ctx);
    const f = await this.getFloor(ctx, id);

    const updates: string[] = [];
    const params: any[] = [];
    let p = 1;

    if (dto.name !== undefined) { updates.push(`name = $${p++}`); params.push(dto.name); }
    if (dto.background_color !== undefined) { updates.push(`background_color = $${p++}`); params.push(dto.background_color); }
    if (dto.sort_order !== undefined) { updates.push(`sort_order = $${p++}`); params.push(dto.sort_order); }
    if (dto.is_active !== undefined) { updates.push(`is_active = $${p++}`); params.push(dto.is_active); }

    if (updates.length === 0) return f;

    updates.push(`updated_by = $${p++}`, `updated_at = now()`);
    params.push(ctx.user?.sub ?? null, id);

    const [updated] = await conn.query(`UPDATE pos_floor SET ${updates.join(', ')} WHERE id = $${p} RETURNING *`, params);
    return updated;
  }

  async deleteFloor(ctx: CatalogContext, id: string): Promise<void> {
    const f = await this.getFloor(ctx, id);
    const { conn } = await this.open(ctx);
    await conn.query(`DELETE FROM pos_floor WHERE id = $1`, [id]);
  }

  async listTables(ctx: CatalogContext, floorId?: string): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const filters: string[] = [];
    const f = companyFilter(scope, 't', params.length + 1);
    if (f) { params.push(f.param); filters.push(f.sql); }
    if (floorId) {
      filters.push(`t.floor_id = $${params.length + 1}`);
      params.push(floorId);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

    return conn.query(`SELECT t.* FROM pos_table t ${where} ORDER BY t.name`, params);
  }

  async getTable(ctx: CatalogContext, id: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const [t] = await conn.query(`SELECT * FROM pos_table WHERE id = $1`, [id]);
    if (!t || !isVisible(scope, t.company_id, t.branch_id)) {
      throw new NotFoundException('That table was not found');
    }
    return t;
  }

  async createTable(ctx: CatalogContext, dto: CreateTableDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const floor = await this.getFloor(ctx, dto.floor_id);

    const [t] = await conn.query(
      `INSERT INTO pos_table (floor_id, name, seats, shape, position_x, position_y, width, height, color, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
      [
        dto.floor_id, dto.name, dto.seats ?? 4, dto.shape ?? 'square', dto.position_x ?? 0, dto.position_y ?? 0,
        dto.width ?? 100, dto.height ?? 100, dto.color ?? '#FFFFFF', floor.company_id, floor.branch_id, ctx.user?.sub ?? null,
      ],
    );
    return t;
  }

  async updateTable(ctx: CatalogContext, id: string, dto: UpdateTableDto): Promise<Row> {
    const { conn } = await this.open(ctx);
    const t = await this.getTable(ctx, id);

    const updates: string[] = [];
    const params: any[] = [];
    let p = 1;

    if (dto.name !== undefined) { updates.push(`name = $${p++}`); params.push(dto.name); }
    if (dto.seats !== undefined) { updates.push(`seats = $${p++}`); params.push(dto.seats); }
    if (dto.shape !== undefined) { updates.push(`shape = $${p++}`); params.push(dto.shape); }
    if (dto.position_x !== undefined) { updates.push(`position_x = $${p++}`); params.push(dto.position_x); }
    if (dto.position_y !== undefined) { updates.push(`position_y = $${p++}`); params.push(dto.position_y); }
    if (dto.width !== undefined) { updates.push(`width = $${p++}`); params.push(dto.width); }
    if (dto.height !== undefined) { updates.push(`height = $${p++}`); params.push(dto.height); }
    if (dto.color !== undefined) { updates.push(`color = $${p++}`); params.push(dto.color); }

    if (updates.length === 0) return t;

    updates.push(`updated_by = $${p++}`, `updated_at = now()`);
    params.push(ctx.user?.sub ?? null, id);

    const [updated] = await conn.query(`UPDATE pos_table SET ${updates.join(', ')} WHERE id = $${p} RETURNING *`, params);
    return updated;
  }

  async deleteTable(ctx: CatalogContext, id: string): Promise<void> {
    const t = await this.getTable(ctx, id);
    const { conn } = await this.open(ctx);
    await conn.query(`DELETE FROM pos_table WHERE id = $1`, [id]);
  }

  // ── Denominations ──────────────────────────────────────────────────────────

  async listDenominations(ctx: CatalogContext, currencyCode?: string): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const filters: string[] = [];
    const f = companyFilter(scope, 'd', params.length + 1);
    if (f) { params.push(f.param); filters.push(f.sql); }
    if (currencyCode) {
      filters.push(`d.currency_code = $${params.length + 1}`);
      params.push(currencyCode);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    return conn.query(`SELECT d.* FROM pos_denomination d ${where} ORDER BY d.sort_order, d.value DESC`, params);
  }
}
