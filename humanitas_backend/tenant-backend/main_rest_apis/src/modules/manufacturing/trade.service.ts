import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';

interface PageQuery { page?: number; limit?: number; search?: string }
interface LcAllocationDto { lc_number: string; bank_name?: string; supplier_name?: string; currency?: string; amount?: number; status?: string; issue_date?: string; expiry_date?: string; notes?: string }
interface CustomsDeclarationDto { declaration_number: string; declaration_type?: string; entry_date?: string; customs_office?: string; hs_code?: string; description?: string; cif_value?: number; duty_amount?: number; vat_amount?: number; sur_tax?: number; excise_amount?: number; withholding_amount?: number; total_tax?: number; currency?: string; status?: string; notes?: string }
interface DutyDrawbackDto { export_permit_id?: string; declaration_id?: string; product_id?: string; drawback_amount?: number; claim_date?: string; status?: string; reference_number?: string; notes?: string }
interface ExportPermitDto { permit_number: string; product_id?: string; destination_country?: string; quantity?: number; unit?: string; value?: number; currency?: string; issue_date?: string; expiry_date?: string; status?: string; notes?: string }
interface BuyerComplianceDto { buyer_name: string; country?: string; compliance_type?: string; certificate_ref?: string; valid_from?: string; valid_to?: string; status?: string; notes?: string }
interface CoffeeTraceabilityDto { lot_number: string; origin_region?: string; origin_woreda?: string; origin_kebele?: string; washing_station?: string; grade?: string; cupping_score?: number; process_method?: string; harvest_date?: string; export_date?: string; destination?: string; ecx_lot_id?: string; product_id?: string; notes?: string }

@Injectable()
export class TradeService {
  constructor(private readonly db: DatabaseService) {}

  // ── LC Allocations ────────────────────────────────────────────────────

  async listLcAllocations(ctx: CatalogContext, query: PageQuery & { status?: string }) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'lc', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f) { where.push(f.sql); params.push(f.param); }
    if (query.status) { params.push(query.status); where.push(`lc.status = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(lc.lc_number ILIKE $${params.length} OR lc.supplier_name ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(`SELECT lc.* FROM mrp_lc_allocations lc ${w} ORDER BY lc.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      conn.query(`SELECT count(*)::int AS total FROM mrp_lc_allocations lc ${w}`, params.slice(0, -2)),
    ]);
    return { data: rows, meta: { total, page, limit } };
  }

  async createLcAllocation(ctx: CatalogContext, dto: LcAllocationDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_lc_allocations
         (lc_number, bank_name, supplier_name, currency, amount, status, issue_date, expiry_date, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [dto.lc_number, dto.bank_name ?? null, dto.supplier_name ?? null,
       dto.currency ?? 'USD', dto.amount ?? 0, dto.status ?? 'open',
       dto.issue_date ?? null, dto.expiry_date ?? null, dto.notes ?? null,
       companyId, branchId, ctx.user?.sub ?? null],
    );
    return row;
  }

  async updateLcAllocation(ctx: CatalogContext, id: string, dto: Partial<LcAllocationDto>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields: (keyof LcAllocationDto)[] = ['lc_number', 'bank_name', 'supplier_name', 'currency', 'amount', 'status', 'issue_date', 'expiry_date', 'notes'];
    for (const f of fields) {
      if (dto[f] !== undefined) { params.push(dto[f] as unknown); sets.push(`${f} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_lc_allocations', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(`UPDATE mrp_lc_allocations SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params);
    if (!row) throw new BadRequestException('LC allocation not found');
    return row;
  }

  async deleteLcAllocation(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_lc_allocations', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(`DELETE FROM mrp_lc_allocations WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params);
    if (!result.length) throw new BadRequestException('LC allocation not found');
  }

  // ── Customs Declarations ──────────────────────────────────────────────

  async listCustomsDeclarations(ctx: CatalogContext, query: PageQuery & { status?: string; declaration_type?: string }) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'cd', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f) { where.push(f.sql); params.push(f.param); }
    if (query.status) { params.push(query.status); where.push(`cd.status = $${params.length}`); }
    if (query.declaration_type) { params.push(query.declaration_type); where.push(`cd.declaration_type = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`cd.declaration_number ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(`SELECT cd.* FROM mrp_customs_declarations cd ${w} ORDER BY cd.entry_date DESC NULLS LAST LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      conn.query(`SELECT count(*)::int AS total FROM mrp_customs_declarations cd ${w}`, params.slice(0, -2)),
    ]);
    return { data: rows, meta: { total, page, limit } };
  }

  async createCustomsDeclaration(ctx: CatalogContext, dto: CustomsDeclarationDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_customs_declarations
         (declaration_number, declaration_type, entry_date, customs_office, hs_code, description,
          cif_value, duty_amount, vat_amount, sur_tax, excise_amount, withholding_amount, total_tax,
          currency, status, notes, company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
      [dto.declaration_number, dto.declaration_type ?? 'import', dto.entry_date ?? null,
       dto.customs_office ?? null, dto.hs_code ?? null, dto.description ?? null,
       dto.cif_value ?? 0, dto.duty_amount ?? 0, dto.vat_amount ?? 0,
       dto.sur_tax ?? 0, dto.excise_amount ?? 0, dto.withholding_amount ?? 0, dto.total_tax ?? 0,
       dto.currency ?? 'ETB', dto.status ?? 'draft', dto.notes ?? null,
       companyId, branchId, ctx.user?.sub ?? null],
    );
    return row;
  }

  async updateCustomsDeclaration(ctx: CatalogContext, id: string, dto: Partial<CustomsDeclarationDto>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields: (keyof CustomsDeclarationDto)[] = ['declaration_number', 'declaration_type', 'entry_date', 'customs_office', 'hs_code', 'description', 'cif_value', 'duty_amount', 'vat_amount', 'sur_tax', 'excise_amount', 'withholding_amount', 'total_tax', 'currency', 'status', 'notes'];
    for (const f of fields) {
      if (dto[f] !== undefined) { params.push(dto[f] as unknown); sets.push(`${f} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_customs_declarations', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(`UPDATE mrp_customs_declarations SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params);
    if (!row) throw new BadRequestException('Customs declaration not found');
    return row;
  }

  async deleteCustomsDeclaration(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_customs_declarations', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(`DELETE FROM mrp_customs_declarations WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params);
    if (!result.length) throw new BadRequestException('Customs declaration not found');
  }

  // ── Duty Drawbacks ────────────────────────────────────────────────────

  async listDutyDrawbacks(ctx: CatalogContext, query: PageQuery & { status?: string }) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'dd', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f) { where.push(f.sql); params.push(f.param); }
    if (query.status) { params.push(query.status); where.push(`dd.status = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`dd.reference_number ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(`SELECT dd.* FROM mrp_duty_drawbacks dd ${w} ORDER BY dd.claim_date DESC NULLS LAST LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      conn.query(`SELECT count(*)::int AS total FROM mrp_duty_drawbacks dd ${w}`, params.slice(0, -2)),
    ]);
    return { data: rows, meta: { total, page, limit } };
  }

  async createDutyDrawback(ctx: CatalogContext, dto: DutyDrawbackDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_duty_drawbacks
         (export_permit_id, declaration_id, product_id, drawback_amount, claim_date, status, reference_number, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [dto.export_permit_id ?? null, dto.declaration_id ?? null, dto.product_id ?? null,
       dto.drawback_amount ?? 0, dto.claim_date ?? null, dto.status ?? 'draft',
       dto.reference_number ?? null, dto.notes ?? null,
       companyId, branchId, ctx.user?.sub ?? null],
    );
    return row;
  }

  async updateDutyDrawback(ctx: CatalogContext, id: string, dto: Partial<DutyDrawbackDto>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields: (keyof DutyDrawbackDto)[] = ['drawback_amount', 'claim_date', 'status', 'reference_number', 'notes'];
    for (const f of fields) {
      if (dto[f] !== undefined) { params.push(dto[f] as unknown); sets.push(`${f} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_duty_drawbacks', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(`UPDATE mrp_duty_drawbacks SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params);
    if (!row) throw new BadRequestException('Duty drawback not found');
    return row;
  }

  // ── Export Permits ────────────────────────────────────────────────────

  async listExportPermits(ctx: CatalogContext, query: PageQuery & { status?: string; product_id?: string }) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'ep', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f) { where.push(f.sql); params.push(f.param); }
    if (query.status) { params.push(query.status); where.push(`ep.status = $${params.length}`); }
    if (query.product_id) { params.push(query.product_id); where.push(`ep.product_id = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`ep.permit_number ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT ep.*, p.name AS product_name FROM mrp_export_permits ep
         LEFT JOIN products p ON p.id = ep.product_id
         ${w} ORDER BY ep.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      conn.query(`SELECT count(*)::int AS total FROM mrp_export_permits ep ${w}`, params.slice(0, -2)),
    ]);
    return { data: rows, meta: { total, page, limit } };
  }

  async createExportPermit(ctx: CatalogContext, dto: ExportPermitDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_export_permits
         (permit_number, product_id, destination_country, quantity, unit, value, currency,
          issue_date, expiry_date, status, notes, company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [dto.permit_number, dto.product_id ?? null, dto.destination_country ?? null,
       dto.quantity ?? null, dto.unit ?? null, dto.value ?? null, dto.currency ?? 'USD',
       dto.issue_date ?? null, dto.expiry_date ?? null, dto.status ?? 'active', dto.notes ?? null,
       companyId, branchId, ctx.user?.sub ?? null],
    );
    return row;
  }

  async updateExportPermit(ctx: CatalogContext, id: string, dto: Partial<ExportPermitDto>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields: (keyof ExportPermitDto)[] = ['permit_number', 'destination_country', 'quantity', 'unit', 'value', 'currency', 'issue_date', 'expiry_date', 'status', 'notes'];
    for (const f of fields) {
      if (dto[f] !== undefined) { params.push(dto[f] as unknown); sets.push(`${f} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_export_permits', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(`UPDATE mrp_export_permits SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params);
    if (!row) throw new BadRequestException('Export permit not found');
    return row;
  }

  async deleteExportPermit(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_export_permits', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(`DELETE FROM mrp_export_permits WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params);
    if (!result.length) throw new BadRequestException('Export permit not found');
  }

  // ── Buyer Compliance ──────────────────────────────────────────────────

  async listBuyerCompliance(ctx: CatalogContext, query: PageQuery & { status?: string; compliance_type?: string }) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'bc', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f) { where.push(f.sql); params.push(f.param); }
    if (query.status) { params.push(query.status); where.push(`bc.status = $${params.length}`); }
    if (query.compliance_type) { params.push(query.compliance_type); where.push(`bc.compliance_type = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`bc.buyer_name ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(`SELECT bc.* FROM mrp_buyer_compliance bc ${w} ORDER BY bc.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      conn.query(`SELECT count(*)::int AS total FROM mrp_buyer_compliance bc ${w}`, params.slice(0, -2)),
    ]);
    return { data: rows, meta: { total, page, limit } };
  }

  async createBuyerCompliance(ctx: CatalogContext, dto: BuyerComplianceDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_buyer_compliance
         (buyer_name, country, compliance_type, certificate_ref, valid_from, valid_to, status, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [dto.buyer_name, dto.country ?? null, dto.compliance_type ?? 'general',
       dto.certificate_ref ?? null, dto.valid_from ?? null, dto.valid_to ?? null,
       dto.status ?? 'active', dto.notes ?? null,
       companyId, branchId, ctx.user?.sub ?? null],
    );
    return row;
  }

  async updateBuyerCompliance(ctx: CatalogContext, id: string, dto: Partial<BuyerComplianceDto>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields: (keyof BuyerComplianceDto)[] = ['buyer_name', 'country', 'compliance_type', 'certificate_ref', 'valid_from', 'valid_to', 'status', 'notes'];
    for (const f of fields) {
      if (dto[f] !== undefined) { params.push(dto[f] as unknown); sets.push(`${f} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_buyer_compliance', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(`UPDATE mrp_buyer_compliance SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params);
    if (!row) throw new BadRequestException('Buyer compliance record not found');
    return row;
  }

  async deleteBuyerCompliance(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_buyer_compliance', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(`DELETE FROM mrp_buyer_compliance WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params);
    if (!result.length) throw new BadRequestException('Buyer compliance record not found');
  }

  // ── Coffee Traceability ───────────────────────────────────────────────

  async listCoffeeTraceability(ctx: CatalogContext, query: PageQuery & { origin_region?: string; grade?: string }) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'ct', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f) { where.push(f.sql); params.push(f.param); }
    if (query.origin_region) { params.push(query.origin_region); where.push(`ct.origin_region = $${params.length}`); }
    if (query.grade) { params.push(query.grade); where.push(`ct.grade = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(ct.lot_number ILIKE $${params.length} OR ct.washing_station ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(`SELECT ct.* FROM mrp_coffee_traceability ct ${w} ORDER BY ct.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      conn.query(`SELECT count(*)::int AS total FROM mrp_coffee_traceability ct ${w}`, params.slice(0, -2)),
    ]);
    return { data: rows, meta: { total, page, limit } };
  }

  async createCoffeeTraceability(ctx: CatalogContext, dto: Record<string, unknown>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_coffee_traceability
         (lot_number, origin_region, origin_woreda, origin_kebele, washing_station, grade, cupping_score,
          process_method, harvest_date, export_date, destination, ecx_lot_id, product_id, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING *`,
      [dto.lot_number, dto.origin_region ?? null, dto.origin_woreda ?? null, dto.origin_kebele ?? null,
       dto.washing_station ?? null, dto.grade ?? null, dto.cupping_score ?? null,
       dto.process_method ?? null, dto.harvest_date ?? null, dto.export_date ?? null,
       dto.destination ?? null, dto.ecx_lot_id ?? null, dto.product_id ?? null, dto.notes ?? null,
       companyId, branchId, ctx.user?.sub ?? null],
    );
    return row;
  }

  async updateCoffeeTraceability(ctx: CatalogContext, id: string, dto: Partial<CoffeeTraceabilityDto>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields: (keyof CoffeeTraceabilityDto)[] = ['lot_number', 'origin_region', 'origin_woreda', 'origin_kebele', 'washing_station', 'grade', 'cupping_score', 'process_method', 'harvest_date', 'export_date', 'destination', 'ecx_lot_id', 'notes'];
    for (const f of fields) {
      if (dto[f] !== undefined) { params.push(dto[f] as unknown); sets.push(`${f} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_coffee_traceability', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(`UPDATE mrp_coffee_traceability SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params);
    if (!row) throw new BadRequestException('Coffee traceability record not found');
    return row;
  }
}
