import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import type { CatalogContext } from '../../../common/records/record-context';
import { defaultRecordCompany, resolveCompanyScope, type Queryable } from '../../../common/records/record-scope';
import { EimsService } from './eims.service';
import type { CreateEimsSystemDto, UpdateEimsSystemDto } from './eims.dto';

type Row = Record<string, any>;
const NUMBER = /^[A-Za-z0-9]{1,10}$/;

/**
 * MoR source systems per branch, POS terminal or device (featureslist §39, EIMS_REFERENCE.md §6).
 * The system in E-invoicing settings is the company's main one; a branch or a POS terminal with a
 * system of its own sends its documents under that number, with its own counters and sign-in.
 */
@Injectable()
export class EimsSystemsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly eims: EimsService,
  ) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const company = defaultRecordCompany(scope);
    const settings = await this.eims.settingsRow(conn, company);
    return { conn, company: settings?.company_id ?? company ?? null, settings };
  }

  /** The main system and every source system, with their counters and last documents. */
  async list(ctx: CatalogContext) {
    const { conn, company, settings } = await this.open(ctx);
    const rows: Row[] = await conn.query(
      `SELECT x.id, x.name, x.system_type, x.system_number, x.branch_id, b.name AS branch_name, x.pos_config_id, pc.name AS pos_config_name,
              x.is_active, x.created_at, c.invoice_counter, c.receipt_counter, c.last_irn, c.updated_at AS last_used_at
         FROM eims_source_systems x
         LEFT JOIN branches b ON b.id = x.branch_id
         LEFT JOIN pos_config pc ON pc.id = x.pos_config_id
         LEFT JOIN eims_chain_state c ON c.company_id IS NOT DISTINCT FROM x.company_id AND upper(c.system_number) = upper(x.system_number)
        WHERE x.company_id IS NOT DISTINCT FROM $1
        ORDER BY x.is_active DESC, x.name`,
      [company],
    );
    const [main] = settings?.system_number
      ? await conn.query(
        `SELECT invoice_counter, receipt_counter, last_irn, updated_at FROM eims_chain_state
          WHERE company_id IS NOT DISTINCT FROM $1 AND upper(system_number) = upper($2)`, [settings.company_id ?? null, settings.system_number])
      : [];
    // What a system can be for: the company's branches and POS terminals.
    const branches: Row[] = await conn.query(
      `SELECT id, name FROM branches WHERE (company_id IS NOT DISTINCT FROM $1 OR $1::uuid IS NULL) AND COALESCE(is_active, true) ORDER BY name`, [company]);
    const terminals: Row[] = await conn.query(
      `SELECT id, name, branch_id FROM pos_config WHERE (company_id IS NOT DISTINCT FROM $1 OR $1::uuid IS NULL) AND COALESCE(is_active, true) ORDER BY name`, [company]);
    return {
      branches: branches.map((b) => ({ id: b.id, name: b.name })),
      terminals: terminals.map((t) => ({ id: t.id, name: t.name, branch_id: t.branch_id ?? null })),
      main: settings?.system_number
        ? { system_number: settings.system_number, system_type: settings.system_type, invoice_counter: Number(main?.invoice_counter ?? 0),
          receipt_counter: Number(main?.receipt_counter ?? 0), last_irn: main?.last_irn ?? null, last_used_at: main?.updated_at ?? null }
        : null,
      systems: rows.map((r) => ({
        id: r.id, name: r.name, system_type: r.system_type, system_number: r.system_number,
        branch_id: r.branch_id, branch_name: r.branch_name ?? null, pos_config_id: r.pos_config_id, pos_config_name: r.pos_config_name ?? null,
        is_active: r.is_active, invoice_counter: Number(r.invoice_counter ?? 0), receipt_counter: Number(r.receipt_counter ?? 0),
        last_irn: r.last_irn ?? null, last_used_at: r.last_used_at ?? null, created_at: r.created_at,
      })),
    };
  }

  /** Where a system applies: a POS terminal (and so its branch), or a branch. Checked against the company. */
  private async place(conn: Queryable, company: string | null, branchId: string | null | undefined, configId: string | null | undefined) {
    let branch = branchId ?? null;
    if (configId) {
      const [pc] = await conn.query(`SELECT id, name, branch_id, company_id FROM pos_config WHERE id = $1`, [configId]);
      if (!pc || (company && pc.company_id && pc.company_id !== company)) throw new BadRequestException('That POS terminal was not found in this company');
      if (branch && pc.branch_id && branch !== pc.branch_id) throw new BadRequestException(`${pc.name} belongs to another branch`);
      branch = pc.branch_id ?? branch;
    }
    if (branch) {
      const [b] = await conn.query(`SELECT id, company_id FROM branches WHERE id = $1`, [branch]);
      if (!b || (company && b.company_id && b.company_id !== company)) throw new BadRequestException('That branch was not found in this company');
    }
    if (!branch && !configId) throw new BadRequestException('Choose the branch or POS terminal this system is for');
    return { branch, config: configId ?? null };
  }

  private taken(e: unknown): never {
    const err = e as { code?: string; constraint?: string; message?: string };
    if (err?.code === '23505') {
      if (/terminal/.test(err.constraint ?? '')) throw new ConflictException('That POS terminal already has an active MoR system: switch that one off first');
      if (/branch/.test(err.constraint ?? '')) throw new ConflictException('That branch already has an active MoR system: switch that one off first');
      throw new ConflictException('That system number is already listed');
    }
    if (err?.code === '23514' && err.message && !err.message.startsWith('new row')) throw new BadRequestException(err.message);
    throw e;
  }

  async create(ctx: CatalogContext, dto: CreateEimsSystemDto) {
    const { conn, company, settings } = await this.open(ctx);
    if (!settings?.system_number) throw new BadRequestException('Save the main system in E-invoicing settings first');
    const number = String(dto.system_number ?? '').trim();
    const name = String(dto.name ?? '').trim();
    if (!NUMBER.test(number)) throw new BadRequestException('The system number is 1 to 10 letters or digits, as MoR registered it');
    if (!name) throw new BadRequestException('Give the system a name (for example the till or branch)');
    if (number.toUpperCase() === String(settings.system_number).toUpperCase()) {
      throw new BadRequestException(`${number} is the main system in E-invoicing settings; each source system has its own number from MoR`);
    }
    const where = await this.place(conn, company, dto.branch_id, dto.pos_config_id);
    let row: Row;
    try {
      [row] = await conn.query(
        `INSERT INTO eims_source_systems (company_id, name, system_type, system_number, branch_id, pos_config_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [company, name.slice(0, 100), dto.system_type, number, where.branch, where.config, ctx.user?.sub ?? null],
      );
    } catch (e) { this.taken(e); }
    await this.audit(conn, ctx, company, 'system_added', `System ${number} (${dto.system_type}) "${name}" added`);
    return this.one(conn, row!.id);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateEimsSystemDto) {
    const { conn, company } = await this.open(ctx);
    const [before] = await conn.query(`SELECT * FROM eims_source_systems WHERE id = $1 AND company_id IS NOT DISTINCT FROM $2`, [id, company]);
    if (!before) throw new NotFoundException('That MoR system was not found');
    const name = dto.name !== undefined ? String(dto.name).trim() : before.name;
    if (!name) throw new BadRequestException('The name cannot be empty');
    const moving = dto.branch_id !== undefined || dto.pos_config_id !== undefined;
    const where = moving
      ? await this.place(conn, company, dto.branch_id !== undefined ? dto.branch_id : before.branch_id, dto.pos_config_id !== undefined ? dto.pos_config_id : before.pos_config_id)
      : { branch: before.branch_id, config: before.pos_config_id };
    if (dto.system_type && dto.system_type !== before.system_type) {
      const [used] = await conn.query(
        `SELECT invoice_counter FROM eims_chain_state WHERE company_id IS NOT DISTINCT FROM $1 AND upper(system_number) = upper($2) AND invoice_counter > 0`,
        [company, before.system_number]);
      if (used) throw new BadRequestException('MoR has documents from this system, so its type stays as registered');
    }
    try {
      await conn.query(
        `UPDATE eims_source_systems SET name = $2, system_type = $3, branch_id = $4, pos_config_id = $5, is_active = $6 WHERE id = $1`,
        [id, name.slice(0, 100), dto.system_type ?? before.system_type, where.branch, where.config, dto.is_active ?? before.is_active],
      );
    } catch (e) { this.taken(e); }
    const what = [
      name !== before.name ? `renamed to "${name}"` : null,
      dto.system_type && dto.system_type !== before.system_type ? `type ${dto.system_type}` : null,
      moving && (where.branch !== before.branch_id || where.config !== before.pos_config_id) ? 'moved to another branch or terminal' : null,
      dto.is_active === false && before.is_active ? 'switched off (its documents go out under the main system)' : null,
      dto.is_active === true && !before.is_active ? 'switched on' : null,
    ].filter(Boolean);
    if (what.length) await this.audit(conn, ctx, company, 'system_changed', `System ${before.system_number}: ${what.join(', ')}`);
    return this.one(conn, id);
  }

  /** Sign in to MoR as this system with the company's credentials and certificate. */
  async test(ctx: CatalogContext, id: string) {
    const { conn, company, settings } = await this.open(ctx);
    const [sys] = await conn.query(`SELECT system_number FROM eims_source_systems WHERE id = $1 AND company_id IS NOT DISTINCT FROM $2`, [id, company]);
    if (!sys) throw new NotFoundException('That MoR system was not found');
    if (!settings) throw new BadRequestException('Save the e-invoicing settings first');
    const base = { s: settings, c: this.eims.connection(ctx.tenantId, settings) };
    const { c } = await this.eims.forNumber(conn, base, sys.system_number);
    const r = await this.eims.signInAs(c);
    await this.eims.audit(conn, { action: 'test_connection', endpoint: '/auth/login', success: r.ok, message: `${sys.system_number}: ${r.message}`,
      user_id: ctx.user?.sub ?? null, company_id: settings.company_id ?? null, duration_ms: r.ms });
    return { ok: r.ok, message: r.message };
  }

  private async one(conn: Queryable, id: string) {
    const [r] = await conn.query(
      `SELECT x.id, x.name, x.system_type, x.system_number, x.branch_id, b.name AS branch_name, x.pos_config_id, pc.name AS pos_config_name, x.is_active
         FROM eims_source_systems x LEFT JOIN branches b ON b.id = x.branch_id LEFT JOIN pos_config pc ON pc.id = x.pos_config_id WHERE x.id = $1`, [id]);
    return r;
  }

  private async audit(conn: Queryable, ctx: CatalogContext, company: string | null, action: string, message: string) {
    await conn.query(`INSERT INTO eims_audit_log (action, success, message, user_id, company_id) VALUES ($1, true, $2, $3, $4)`,
      [action, message.slice(0, 1000), ctx.user?.sub ?? null, company]).catch(() => undefined);
  }
}
