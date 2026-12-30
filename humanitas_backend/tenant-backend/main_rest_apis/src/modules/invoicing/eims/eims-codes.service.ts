import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import type { CatalogContext } from '../../../common/records/record-context';
import type { CreateEimsCodeDto, UpdateEimsCodeDto } from './eims.dto';

type Row = Record<string, any>;

/**
 * Lists a tenant may extend when MoR publishes a code (EIMS_REFERENCE.md §2: codes are data). The
 * others are read-only here because the tax calculation, the document rules or a database CHECK
 * depend on their exact values; MoR changes to them come with an update of the system.
 */
export const EDITABLE_LISTS: Record<string, { label: string; pattern: RegExp; hint: string }> = {
  unit: { label: 'Units of measure', pattern: /^[A-Z0-9]{2,10}$/, hint: '2 to 10 capital letters or digits, as MoR publishes it (e.g. HUR)' },
  region: { label: 'Regions', pattern: /^[0-9]{1,3}$/, hint: '1 to 3 digits, as MoR publishes it (e.g. 15)' },
};

export const LIST_LABELS: Record<string, string> = {
  unit: 'Units of measure', region: 'Regions', tax_code: 'Line tax codes', withholding_code: 'Withholding codes',
  nature_of_supply: 'Nature of supply', transaction_type: 'Transaction types', document_type: 'Document types',
  cancellation_reason: 'Cancellation reasons', currency: 'Currencies', source_type: 'Source system types',
  payment_mode: 'Payment modes', business_size: 'Business sizes',
};

/** MoR master-data codes: every list readable, units and regions extendable (featureslist §39). */
@Injectable()
export class EimsCodesService {
  constructor(private readonly databaseService: DatabaseService) {}

  private conn(ctx: CatalogContext) {
    return this.databaseService.getTenantConnectionById(ctx.tenantId);
  }

  async lists(ctx: CatalogContext) {
    const conn = await this.conn(ctx);
    const rows: Row[] = await conn.query(
      `SELECT c.list_name, c.code, c.name, c.rate, c.sort_order, c.is_active,
              CASE WHEN c.list_name = 'unit' THEN (SELECT count(*)::int FROM uoms u WHERE u.mor_code = c.code)
                   WHEN c.list_name = 'region' THEN (SELECT count(*)::int FROM eims_settings s WHERE s.seller_region = c.code)
                     + (SELECT count(*)::int FROM eims_branch_settings b WHERE b.seller_region = c.code)
                   ELSE 0 END AS used_by
         FROM eims_codes c ORDER BY c.list_name, c.sort_order, c.code`,
    );
    const byList = new Map<string, Row[]>();
    for (const r of rows) {
      if (!byList.has(r.list_name)) byList.set(r.list_name, []);
      byList.get(r.list_name)!.push({ code: r.code, name: r.name, rate: r.rate === null ? null : Number(r.rate), sort_order: r.sort_order,
        is_active: r.is_active, used_by: Number(r.used_by ?? 0) });
    }
    return [...byList.entries()].map(([list, codes]) => ({
      list_name: list, label: LIST_LABELS[list] ?? list, editable: !!EDITABLE_LISTS[list], hint: EDITABLE_LISTS[list]?.hint ?? null, codes,
    }));
  }

  private editable(list: string) {
    const spec = EDITABLE_LISTS[list];
    if (!spec) {
      throw new BadRequestException(`${LIST_LABELS[list] ?? list} cannot be changed here: the tax calculation and MoR's document rules depend on them. MoR changes to them come with an update of the system.`);
    }
    return spec;
  }

  async create(ctx: CatalogContext, dto: CreateEimsCodeDto) {
    const spec = this.editable(dto.list_name);
    const code = String(dto.code ?? '').trim().toUpperCase();
    const name = String(dto.name ?? '').trim();
    if (!spec.pattern.test(code)) throw new BadRequestException(`The code: ${spec.hint}`);
    if (!name) throw new BadRequestException('Give the code its name as MoR publishes it');
    const conn = await this.conn(ctx);
    const [exists] = await conn.query(`SELECT code, is_active FROM eims_codes WHERE list_name = $1 AND code = $2`, [dto.list_name, code]);
    if (exists) {
      throw new ConflictException(exists.is_active ? `${code} is already in ${spec.label}` : `${code} is in ${spec.label} but switched off: switch it on instead`);
    }
    const [{ next }] = await conn.query(`SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM eims_codes WHERE list_name = $1`, [dto.list_name]);
    await conn.query(`INSERT INTO eims_codes (list_name, code, name, sort_order) VALUES ($1, $2, $3, $4)`, [dto.list_name, code, name.slice(0, 100), next]);
    await this.audit(conn, ctx, 'code_added', `${spec.label}: ${code} ${name}`);
    return { list_name: dto.list_name, code, name, is_active: true };
  }

  async update(ctx: CatalogContext, list: string, rawCode: string, dto: UpdateEimsCodeDto) {
    const spec = this.editable(list);
    const code = String(rawCode).trim().toUpperCase();
    const conn = await this.conn(ctx);
    const [row] = await conn.query(`SELECT * FROM eims_codes WHERE list_name = $1 AND code = $2`, [list, code]);
    if (!row) throw new NotFoundException(`${code} is not in ${spec.label}`);
    if (dto.is_active === false && row.is_active) {
      // A code still in use cannot be switched off: documents would stop being accepted by MoR.
      const users: Row[] = list === 'unit'
        ? await conn.query(`SELECT name FROM uoms WHERE mor_code = $1 ORDER BY name LIMIT 5`, [code])
        : await conn.query(
          `SELECT seller_legal_name AS name FROM eims_settings WHERE seller_region = $1
           UNION ALL SELECT br.name FROM eims_branch_settings b JOIN branches br ON br.id = b.branch_id WHERE b.seller_region = $1 LIMIT 5`, [code]);
      if (users.length) {
        throw new BadRequestException(`${code} is still used by ${users.map((u) => u.name).join(', ')}: change ${list === 'unit' ? 'those units' : 'the seller region'} first`);
      }
    }
    const name = dto.name !== undefined ? String(dto.name).trim() : null;
    if (dto.name !== undefined && !name) throw new BadRequestException('The name cannot be empty');
    await conn.query(
      `UPDATE eims_codes SET name = COALESCE($3, name), is_active = COALESCE($4, is_active) WHERE list_name = $1 AND code = $2`,
      [list, code, name ? name.slice(0, 100) : null, dto.is_active ?? null],
    );
    const what = [name && name !== row.name ? `renamed to ${name}` : null,
      dto.is_active === false && row.is_active ? 'switched off' : null, dto.is_active === true && !row.is_active ? 'switched on' : null].filter(Boolean);
    if (what.length) await this.audit(conn, ctx, 'code_changed', `${spec.label}: ${code} ${what.join(', ')}`);
    const [saved] = await conn.query(`SELECT list_name, code, name, is_active FROM eims_codes WHERE list_name = $1 AND code = $2`, [list, code]);
    return saved;
  }

  private async audit(conn: { query: (s: string, p?: unknown[]) => Promise<Row[]> }, ctx: CatalogContext, action: string, message: string) {
    await conn.query(
      `INSERT INTO eims_audit_log (action, success, message, user_id) VALUES ($1, true, $2, $3)`,
      [action, message.slice(0, 1000), ctx.user?.sub ?? null],
    ).catch(() => undefined);
  }
}
