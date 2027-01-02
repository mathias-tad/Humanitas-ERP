import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  defaultRecordCompany,
  resolveCompanyScope,
  type Queryable,
} from '../../common/records/record-scope';
import type { UpdateMrpSettingsDto } from './manufacturing.dto';

type Row = Record<string, unknown>;

const SETTING_COLUMNS = [
  'auto_reserve_materials', 'auto_create_work_orders', 'allow_overproduction',
  'default_location_src', 'default_location_dest',
  'mo_numbering_prefix', 'next_mo_number',
] as const;

const DEFAULTS: Record<(typeof SETTING_COLUMNS)[number], unknown> = {
  auto_reserve_materials: true,
  auto_create_work_orders: true,
  allow_overproduction: false,
  default_location_src: null,
  default_location_dest: null,
  mo_numbering_prefix: 'MO',
  next_mo_number: 1,
};

@Injectable()
export class MrpSettingsService {
  constructor(private readonly db: DatabaseService) {}

  async get(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const company = defaultRecordCompany(scope);
    const s = await this.settingsFor(conn, company);
    return {
      company_id: company,
      own: !!s.id && (s.company_id ?? null) === company,
      ...Object.fromEntries(SETTING_COLUMNS.map((c) => [c, s[c] ?? DEFAULTS[c]])),
    };
  }

  async update(ctx: CatalogContext, dto: UpdateMrpSettingsDto) {
    const { conn, scope } = await this.open(ctx);
    const company = defaultRecordCompany(scope);
    if (!company) throw new BadRequestException('Pick a company in the switcher: settings belong to one company');

    const before = await this.settingsFor(conn, company);
    const cols = SETTING_COLUMNS.filter((c) => (dto as Row)[c] !== undefined);
    if (!cols.length) return this.get(ctx);

    const values = Object.fromEntries(
      SETTING_COLUMNS.map((c) => [c, (dto as Row)[c] !== undefined ? (dto as Row)[c] : before[c] ?? DEFAULTS[c]]),
    );

    // Update the company's row, or add it on the first save. (An upsert needs a unique index on
    // the company, which older databases with duplicate rows cannot get; this works either way.)
    // The lock keeps two first saves of one company from both inserting.
    await conn.transaction(async (tx: Queryable) => {
      await tx.query(`SELECT pg_advisory_xact_lock(hashtext('mrp_settings:' || $1::text))`, [company]);
      const updated = await tx.query(
        `UPDATE mrp_settings SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_at = now()
          WHERE company_id = $1 RETURNING id`,
        [company, ...cols.map((c) => values[c])],
      );
      if (!(updated as Row[]).length) {
        await tx.query(
          `INSERT INTO mrp_settings (company_id, ${SETTING_COLUMNS.join(', ')})
           VALUES ($1, ${SETTING_COLUMNS.map((_, i) => `$${i + 2}`).join(', ')})`,
          [company, ...SETTING_COLUMNS.map((c) => values[c])],
        );
      }
    });

    return this.get(ctx);
  }

  private async settingsFor(conn: Queryable, company: string | null): Promise<Row> {
    if (company) {
      const [s] = await conn.query(`SELECT * FROM mrp_settings WHERE company_id = $1 LIMIT 1`, [company]);
      if (s) return s;
    }
    const [s] = await conn.query(`SELECT * FROM mrp_settings WHERE company_id IS NULL LIMIT 1`);
    return s ?? { ...DEFAULTS };
  }

  // ── Sector Templates ───────────────────────────────────────────────────

  async listSectorTemplates(ctx: CatalogContext) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    return conn.query(`SELECT * FROM mrp_sector_templates ORDER BY sort_order, name`);
  }

  async getSectorTemplate(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [row] = await conn.query(`SELECT * FROM mrp_sector_templates WHERE id = $1`, [id]);
    if (!row) throw new BadRequestException('Sector template not found');
    const items = await conn.query(
      `SELECT * FROM mrp_sector_template_items WHERE template_id = $1 ORDER BY sort_order`, [id]);
    return { ...row, items };
  }

  private async open(ctx: CatalogContext) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }
}
