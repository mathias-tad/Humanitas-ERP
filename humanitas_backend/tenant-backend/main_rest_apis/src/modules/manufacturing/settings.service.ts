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
  'auto_reserve_materials', 'auto_create_work_orders',
  'default_location_src', 'default_location_dest',
  'mo_numbering_prefix', 'next_mo_number',
] as const;

const DEFAULTS: Record<(typeof SETTING_COLUMNS)[number], unknown> = {
  auto_reserve_materials: true,
  auto_create_work_orders: true,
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

    await conn.query(
      `INSERT INTO mrp_settings (company_id, ${SETTING_COLUMNS.join(', ')})
       VALUES ($1, ${SETTING_COLUMNS.map((_, i) => `$${i + 2}`).join(', ')})
       ON CONFLICT ((COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid)))
       DO UPDATE SET ${cols.map((c) => `${c} = EXCLUDED.${c}`).join(', ')}, updated_at = now()`,
      [company, ...SETTING_COLUMNS.map((c) => values[c])],
    );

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

  private async open(ctx: CatalogContext) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }
}
