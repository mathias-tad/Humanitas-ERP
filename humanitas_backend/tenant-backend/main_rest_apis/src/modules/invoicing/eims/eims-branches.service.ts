import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import type { CatalogContext } from '../../../common/records/record-context';
import { defaultRecordCompany, resolveCompanyScope, type Queryable } from '../../../common/records/record-scope';
import { BRANCH_FIELDS, EimsService } from './eims.service';
import type { EimsBranchSettingsDto } from './eims.dto';

type Row = Record<string, any>;
const LABELS: Record<string, string> = {
  seller_sub_tin: 'sub-TIN', seller_trade_name: 'trade name', seller_region: 'region', seller_city: 'city', seller_zone: 'zone',
  seller_subcity: 'sub-city', seller_wereda: 'wereda', seller_kebele: 'kebele', seller_house_number: 'house number',
  seller_locality: 'locality', seller_phone: 'phone', seller_email: 'email', tax_center: 'tax center', auto_send_pos: 'POS auto-send',
};

/**
 * E-invoicing per branch (featureslist §39): each branch of the company may carry its own seller address,
 * sub-TIN, trade name, contact, tax center and POS auto-send; empty means the company's value. The TIN,
 * legal name, VAT number, credentials and certificate stay the company's.
 */
@Injectable()
export class EimsBranchesService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly eims: EimsService,
  ) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const company = defaultRecordCompany(scope) ?? null;
    return { conn, company, settings: await this.eims.settingsRow(conn, company) };
  }

  /** Every branch of the company with its own values, what it ends up sending, and the company's values. */
  async list(ctx: CatalogContext) {
    const { conn, company, settings } = await this.open(ctx);
    const rows: Row[] = await conn.query(
      `SELECT s.*, b.id AS branch_id, b.name AS branch_name
         FROM branches b LEFT JOIN eims_branch_settings s ON s.branch_id = b.id
        WHERE (b.company_id IS NOT DISTINCT FROM $1 OR $1::uuid IS NULL) AND COALESCE(b.is_active, true)
        ORDER BY b.name`,
      [company],
    );
    const pick = (r: Row | null | undefined) => Object.fromEntries([...BRANCH_FIELDS, 'auto_send_pos'].map((k) => [k, r?.[k] ?? null]));
    return {
      company: settings ? { ...pick(settings), seller_tin: settings.seller_tin ?? null, seller_legal_name: settings.seller_legal_name ?? null } : null,
      branches: rows.map((r) => ({
        branch_id: r.branch_id,
        branch_name: r.branch_name,
        own: r.id ? pick(r) : null,
        updated_at: r.updated_at ?? null,
        effective: settings ? pick(this.eims.withBranch(settings, r.id ? r : null)) : null,
      })),
    };
  }

  private async branchOf(conn: Queryable, company: string | null, branchId: string) {
    const [b] = await conn.query(`SELECT id, name, company_id FROM branches WHERE id = $1`, [branchId]);
    if (!b || (company && b.company_id && b.company_id !== company)) throw new NotFoundException('That branch was not found in this company');
    return b;
  }

  async save(ctx: CatalogContext, branchId: string, dto: EimsBranchSettingsDto) {
    const { conn, company, settings } = await this.open(ctx);
    if (!settings) throw new BadRequestException('Save the company\'s e-invoicing settings first');
    const branch = await this.branchOf(conn, company, branchId);
    const clean = (v: unknown) => (v === undefined ? undefined : v === null || (typeof v === 'string' && !v.trim()) ? null : typeof v === 'string' ? v.trim() : v);
    const values: Row = {};
    for (const k of [...BRANCH_FIELDS, 'auto_send_pos'] as const) {
      const v = clean((dto as Row)[k]);
      if (v !== undefined) values[k] = v;
    }
    if (values.seller_region) {
      const [code] = await conn.query(`SELECT 1 FROM eims_codes WHERE list_name = 'region' AND code = $1 AND is_active`, [values.seller_region]);
      if (!code) throw new BadRequestException(`Region ${values.seller_region} is not a MoR region code (E-invoicing settings -> MoR codes)`);
    }
    const [before] = await conn.query(`SELECT * FROM eims_branch_settings WHERE branch_id = $1`, [branchId]);
    const cols = Object.keys(values);
    if (!cols.length) return this.list(ctx);
    if (before) {
      await conn.query(
        `UPDATE eims_branch_settings SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_by = $${cols.length + 2}, updated_at = now() WHERE branch_id = $1`,
        [branchId, ...cols.map((c) => values[c]), ctx.user?.sub ?? null],
      );
    } else {
      await conn.query(
        `INSERT INTO eims_branch_settings (branch_id, company_id, ${cols.join(', ')}, created_by, updated_by)
         VALUES ($1, $2, ${cols.map((_, i) => `$${i + 3}`).join(', ')}, $${cols.length + 3}, $${cols.length + 3})`,
        [branchId, settings.company_id ?? company, ...cols.map((c) => values[c]), ctx.user?.sub ?? null],
      );
    }
    const changed = cols.filter((c) => String(before?.[c] ?? '') !== String(values[c] ?? '')).map((c) => LABELS[c]);
    if (changed.length) {
      await this.eims.audit(conn, { action: 'branch_settings_changed', success: true, message: `${branch.name}: ${changed.join(', ')}`,
        user_id: ctx.user?.sub ?? null, company_id: settings.company_id ?? null });
    }
    return this.list(ctx);
  }

  /** The branch goes back to the company's values. */
  async clear(ctx: CatalogContext, branchId: string) {
    const { conn, company, settings } = await this.open(ctx);
    const branch = await this.branchOf(conn, company, branchId);
    const [gone] = await conn.query(`DELETE FROM eims_branch_settings WHERE branch_id = $1 RETURNING id`, [branchId]);
    if (gone) {
      await this.eims.audit(conn, { action: 'branch_settings_changed', success: true, message: `${branch.name}: back to the company's values`,
        user_id: ctx.user?.sub ?? null, company_id: settings?.company_id ?? null });
    }
    return this.list(ctx);
  }
}
