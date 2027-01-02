import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';

type Row = Record<string, unknown>;

interface PlanningRunDto {
  run_type: string;
  parameters?: Record<string, unknown>;
}

interface QualityAnalysisDto {
  analysis_type: string;
  input_data?: Record<string, unknown>;
}

@Injectable()
export class AiManufacturingService {
  private readonly logger = new Logger(AiManufacturingService.name);

  constructor(private readonly db: DatabaseService) {}

  // ── AI Planning Runs ──────────────────────────────────────────────────

  async listPlanningRuns(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'ap', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.run_type) { params.push(query.run_type); where.push(`ap.run_type = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`ap.status = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_ai_planning_runs ap ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT ap.* FROM mrp_ai_planning_runs ap ${w} ORDER BY ap.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createPlanningRun(ctx: CatalogContext, dto: PlanningRunDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_ai_planning_runs
         (run_type, parameters, status,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [dto.run_type, dto.parameters ? JSON.stringify(dto.parameters) : null,
       'pending', companyId, branchId, userId],
    );
    this.logger.log(`AI planning run created: type=${dto.run_type}`);
    return row;
  }

  async getPlanningRun(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [row] = await conn.query(
      `SELECT ap.* FROM mrp_ai_planning_runs ap WHERE ap.id = $1`, [id],
    );
    if (!row) throw new BadRequestException('AI planning run not found');
    return row;
  }

  // ── AI Quality Analyses ───────────────────────────────────────────────

  async listQualityAnalyses(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'qa', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.analysis_type) { params.push(query.analysis_type); where.push(`qa.analysis_type = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`qa.status = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_ai_quality_analyses qa ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT qa.* FROM mrp_ai_quality_analyses qa ${w} ORDER BY qa.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createQualityAnalysis(ctx: CatalogContext, dto: QualityAnalysisDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_ai_quality_analyses
         (analysis_type, input_data, status,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [dto.analysis_type, dto.input_data ? JSON.stringify(dto.input_data) : null,
       'pending', companyId, branchId, userId],
    );
    this.logger.log(`AI quality analysis created: type=${dto.analysis_type}`);
    return row;
  }

  async getQualityAnalysis(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [row] = await conn.query(
      `SELECT qa.* FROM mrp_ai_quality_analyses qa WHERE qa.id = $1`, [id],
    );
    if (!row) throw new BadRequestException('AI quality analysis not found');
    return row;
  }
}
