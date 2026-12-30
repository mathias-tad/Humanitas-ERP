import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';
import type {
  CreateEcoDto,
  UpdateEcoDto,
  ListEcosQueryDto,
  CreateEcoLineDto,
  CreateBomVersionDto,
  UpdateBomVersionDto,
  ListBomVersionsQueryDto,
  CreateProcessRecipeDto,
  UpdateProcessRecipeDto,
  ListProcessRecipesQueryDto,
  CreateRecipeParameterDto,
  UpdateRecipeParameterDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

@Injectable()
export class PlmService {
  private readonly logger = new Logger(PlmService.name);

  constructor(private readonly db: DatabaseService) {}

  // ── ECO ──────────────────────────────────────────────────────────────────

  async listEcos(ctx: CatalogContext, query: ListEcosQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'e', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.state) { params.push(query.state); where.push(`e.state = $${params.length}`); }
    if (query.eco_type) { params.push(query.eco_type); where.push(`e.eco_type = $${params.length}`); }
    if (query.product_id) { params.push(query.product_id); where.push(`e.product_id = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(e.name ILIKE $${params.length} OR e.title ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM mrp_eco e ${w}`, params);
    const rows = await conn.query(
      `SELECT e.* FROM mrp_eco e ${w} ORDER BY e.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async getEco(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [eco] = await conn.query(`SELECT * FROM mrp_eco WHERE id = $1`, [id]);
    if (!eco) throw new BadRequestException('ECO not found');
    const lines = await conn.query(
      `SELECT * FROM mrp_eco_lines WHERE eco_id = $1 ORDER BY seq, created_at`,
      [id],
    );
    return { ...eco, lines };
  }

  async createEco(ctx: CatalogContext, dto: CreateEcoDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const name = await this.nextEcoNumber(conn);
    const [eco] = await conn.query(
      `INSERT INTO mrp_eco (name, title, eco_type, priority, product_id, bom_id, effective_date, description, reason, impact_analysis, requested_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [name, dto.title, dto.eco_type ?? 'bom_change', dto.priority ?? 'normal',
       dto.product_id ?? null, dto.bom_id ?? null, dto.effective_date ?? null,
       dto.description ?? null, dto.reason ?? null, dto.impact_analysis ?? null,
       ctx.user?.sub ?? null],
    );
    this.logger.log(`ECO ${name} created: ${dto.title}`);
    return eco;
  }

  async updateEco(ctx: CatalogContext, id: string, dto: UpdateEcoDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [existing] = await conn.query(`SELECT * FROM mrp_eco WHERE id = $1`, [id]);
    if (!existing) throw new BadRequestException('ECO not found');

    if (dto.state === 'approved' && existing.state !== 'in_review') {
      throw new BadRequestException('ECO must be in review before approval');
    }

    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (dto.title !== undefined) push('title', dto.title);
    if (dto.state !== undefined) {
      push('state', dto.state);
      if (dto.state === 'approved') {
        push('approved_by', ctx.user?.sub ?? null);
        push('approved_at', new Date().toISOString());
      }
    }
    if (dto.priority !== undefined) push('priority', dto.priority);
    if (dto.effective_date !== undefined) push('effective_date', dto.effective_date);
    if (dto.description !== undefined) push('description', dto.description);
    if (dto.reason !== undefined) push('reason', dto.reason);
    if (dto.impact_analysis !== undefined) push('impact_analysis', dto.impact_analysis);
    if (dto.notes !== undefined) push('notes', dto.notes);

    if (!sets.length) return existing;
    sets.push(`updated_at = now()`);
    const [updated] = await conn.query(
      `UPDATE mrp_eco SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  async addEcoLine(ctx: CatalogContext, dto: CreateEcoLineDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [line] = await conn.query(
      `INSERT INTO mrp_eco_lines (eco_id, change_type, target_table, target_id, field_name, old_value, new_value, description, seq)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [dto.eco_id, dto.change_type, dto.target_table ?? null, dto.target_id ?? null,
       dto.field_name ?? null, dto.old_value ?? null, dto.new_value ?? null,
       dto.description ?? null, dto.seq ?? 0],
    );
    return line;
  }

  private async nextEcoNumber(conn: { query: (s: string, p?: unknown[]) => Promise<Row[]> }) {
    const [row] = await conn.query(`SELECT name FROM mrp_eco ORDER BY created_at DESC LIMIT 1`);
    const last = row?.name as string | undefined;
    const seq = last ? parseInt(last.replace(/^ECO/, ''), 10) + 1 : 1;
    return `ECO${String(seq).padStart(5, '0')}`;
  }

  // ── BoM Versions ─────────────────────────────────────────────────────────

  async listBomVersions(ctx: CatalogContext, query: ListBomVersionsQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'v', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.bom_id) { params.push(query.bom_id); where.push(`v.bom_id = $${params.length}`); }
    if (query.state) { params.push(query.state); where.push(`v.state = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM mrp_bom_versions v ${w}`, params);
    const rows = await conn.query(
      `SELECT v.*, b.name AS bom_name FROM mrp_bom_versions v LEFT JOIN boms b ON b.id = v.bom_id ${w} ORDER BY v.version DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createBomVersion(ctx: CatalogContext, dto: CreateBomVersionDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);

    const [bom] = await conn.query(`SELECT * FROM boms WHERE id = $1`, [dto.bom_id]);
    if (!bom) throw new BadRequestException('BoM not found');

    const lines = await conn.query(`SELECT * FROM bom_lines WHERE bom_id = $1 ORDER BY seq`, [dto.bom_id]);

    const [maxV] = await conn.query(
      `SELECT COALESCE(MAX(version), 0)::int AS v FROM mrp_bom_versions WHERE bom_id = $1`,
      [dto.bom_id],
    );
    const nextVersion = (maxV?.v ?? 0) + 1;

    const snapshot = { bom, lines };
    const [version] = await conn.query(
      `INSERT INTO mrp_bom_versions (bom_id, version, eco_id, effective_from, effective_to, snapshot, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [dto.bom_id, nextVersion, dto.eco_id ?? null, dto.effective_from ?? null,
       dto.effective_to ?? null, JSON.stringify(snapshot), dto.notes ?? null, ctx.user?.sub ?? null],
    );
    this.logger.log(`BoM version ${nextVersion} created for ${bom.name}`);
    return version;
  }

  async updateBomVersion(ctx: CatalogContext, id: string, dto: UpdateBomVersionDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (dto.state !== undefined) push('state', dto.state);
    if (dto.effective_from !== undefined) push('effective_from', dto.effective_from);
    if (dto.effective_to !== undefined) push('effective_to', dto.effective_to);
    if (dto.notes !== undefined) push('notes', dto.notes);

    if (!sets.length) {
      const [row] = await conn.query(`SELECT * FROM mrp_bom_versions WHERE id = $1`, [id]);
      return row;
    }
    const [updated] = await conn.query(
      `UPDATE mrp_bom_versions SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  // ── Process Recipes ──────────────────────────────────────────────────────

  async listProcessRecipes(ctx: CatalogContext, query: ListProcessRecipesQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'r', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.bom_id) { params.push(query.bom_id); where.push(`r.bom_id = $${params.length}`); }
    if (query.work_center_id) { params.push(query.work_center_id); where.push(`r.work_center_id = $${params.length}`); }
    if (query.state) { params.push(query.state); where.push(`r.state = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`r.name ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM mrp_process_recipes r ${w}`, params);
    const rows = await conn.query(
      `SELECT r.*, b.name AS bom_name, wc.name AS work_center_name
       FROM mrp_process_recipes r
       LEFT JOIN boms b ON b.id = r.bom_id
       LEFT JOIN work_centers wc ON wc.id = r.work_center_id
       ${w} ORDER BY r.name LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async getProcessRecipe(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [recipe] = await conn.query(
      `SELECT r.*, b.name AS bom_name, wc.name AS work_center_name
       FROM mrp_process_recipes r
       LEFT JOIN boms b ON b.id = r.bom_id
       LEFT JOIN work_centers wc ON wc.id = r.work_center_id
       WHERE r.id = $1`,
      [id],
    );
    if (!recipe) throw new BadRequestException('Process recipe not found');
    const parameters = await conn.query(
      `SELECT * FROM mrp_recipe_parameters WHERE recipe_id = $1 ORDER BY seq, param_name`,
      [id],
    );
    return { ...recipe, parameters };
  }

  async createProcessRecipe(ctx: CatalogContext, dto: CreateProcessRecipeDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [recipe] = await conn.query(
      `INSERT INTO mrp_process_recipes (name, bom_id, work_center_id, product_id, description, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [dto.name, dto.bom_id, dto.work_center_id ?? null, dto.product_id ?? null,
       dto.description ?? null, companyId, branchId],
    );
    this.logger.log(`Process recipe "${dto.name}" created`);
    return recipe;
  }

  async updateProcessRecipe(ctx: CatalogContext, id: string, dto: UpdateProcessRecipeDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (dto.name !== undefined) push('name', dto.name);
    if (dto.state !== undefined) push('state', dto.state);
    if (dto.description !== undefined) push('description', dto.description);
    if (dto.notes !== undefined) push('notes', dto.notes);

    if (!sets.length) {
      const [row] = await conn.query(`SELECT * FROM mrp_process_recipes WHERE id = $1`, [id]);
      return row;
    }
    sets.push(`updated_at = now()`);
    const [updated] = await conn.query(
      `UPDATE mrp_process_recipes SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  async deleteProcessRecipe(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    await conn.query(`DELETE FROM mrp_recipe_parameters WHERE recipe_id = $1`, [id]);
    await conn.query(`DELETE FROM mrp_process_recipes WHERE id = $1`, [id]);
  }

  // ── Recipe Parameters ────────────────────────────────────────────────────

  async addRecipeParameter(ctx: CatalogContext, dto: CreateRecipeParameterDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [param] = await conn.query(
      `INSERT INTO mrp_recipe_parameters (recipe_id, param_name, param_type, target_value, min_value, max_value, unit, seq, required)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [dto.recipe_id, dto.param_name, dto.param_type ?? 'number',
       dto.target_value ?? null, dto.min_value ?? null, dto.max_value ?? null,
       dto.unit ?? null, dto.seq ?? 0, dto.required ?? false],
    );
    return param;
  }

  async updateRecipeParameter(ctx: CatalogContext, id: string, dto: UpdateRecipeParameterDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (dto.param_name !== undefined) push('param_name', dto.param_name);
    if (dto.param_type !== undefined) push('param_type', dto.param_type);
    if (dto.target_value !== undefined) push('target_value', dto.target_value);
    if (dto.min_value !== undefined) push('min_value', dto.min_value);
    if (dto.max_value !== undefined) push('max_value', dto.max_value);
    if (dto.unit !== undefined) push('unit', dto.unit);
    if (dto.seq !== undefined) push('seq', dto.seq);
    if (dto.required !== undefined) push('required', dto.required);

    if (!sets.length) {
      const [row] = await conn.query(`SELECT * FROM mrp_recipe_parameters WHERE id = $1`, [id]);
      return row;
    }
    const [updated] = await conn.query(
      `UPDATE mrp_recipe_parameters SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  async deleteRecipeParameter(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    await conn.query(`DELETE FROM mrp_recipe_parameters WHERE id = $1`, [id]);
  }
}
