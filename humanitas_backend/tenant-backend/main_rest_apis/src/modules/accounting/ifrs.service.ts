import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { HookConnection } from '../../common/modules/module-hooks.service';
import { companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible, resolveCompanyScope, type CompanyScope } from '../../common/records/record-scope';
import type {
  CreateNoteDto, CreateStatementLineDto, GenerateStatementQueryDto, MappingsQueryDto,
  NotesQueryDto, SetFrameworkDto, SetMappingsDto, StatementLinesQueryDto, UpdateNoteDto,
  UpdateStatementLineDto,
} from './accounting.dto';

type Row = Record<string, any>;

@Injectable()
export class IfrsService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext): Promise<{ conn: HookConnection; scope: CompanyScope }> {
    const conn = (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as unknown as HookConnection;
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  // ── Reporting framework ──────────────────────────────────────────────────

  /** The company a framework belongs to: the one asked for (when the user may see it) or the user's own. */
  private companyFor(scope: CompanyScope, companyId: string | null): string {
    const id = companyId ?? defaultRecordCompany(scope);
    if (!id) throw new BadRequestException('Choose a company first');
    if (!scope.canSeeAll && !(scope.companyIds ?? []).includes(id)) throw new NotFoundException('Company not found');
    return id;
  }

  async getFramework(ctx: CatalogContext, companyIdArg: string | null) {
    const { conn, scope } = await this.open(ctx);
    const companyId = this.companyFor(scope, companyIdArg);
    const rows: Row[] = await conn.query(
      `SELECT * FROM account_reporting_frameworks WHERE company_id = $1 ORDER BY effective_from DESC LIMIT 1`,
      [companyId],
    );
    return rows[0] ?? { company_id: companyId, framework: 'IFRS', notes: null };
  }

  async setFramework(ctx: CatalogContext, companyIdArg: string | null, dto: SetFrameworkDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = this.companyFor(scope, companyIdArg);
    const [r] = await conn.query(
      `INSERT INTO account_reporting_frameworks (company_id, framework, effective_from, notes, created_by)
       VALUES ($1, $2, COALESCE($3, CURRENT_DATE), $4, $5)
       ON CONFLICT (company_id, framework) DO UPDATE SET effective_from = COALESCE(EXCLUDED.effective_from, account_reporting_frameworks.effective_from),
         notes = COALESCE(EXCLUDED.notes, account_reporting_frameworks.notes), updated_at = now()
       RETURNING *`,
      [companyId, dto.framework, dto.effective_from ?? null, dto.notes ?? null, ctx.user?.sub ?? null],
    );
    return r;
  }

  // ── Statement lines ──────────────────────────────────────────────────────

  async listStatementLines(ctx: CatalogContext, q: StatementLinesQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.statement];
    const where = ['sl.statement = $1'];
    const f = companyFilter(scope, 'sl', params.length + 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    return conn.query(
      `SELECT sl.* FROM account_statement_lines sl WHERE ${where.join(' AND ')} ORDER BY sl.sequence, sl.code`,
      params,
    );
  }

  async createStatementLine(ctx: CatalogContext, dto: CreateStatementLineDto) {
    const { conn, scope } = await this.open(ctx);
    const [r] = await conn.query(
      `INSERT INTO account_statement_lines (statement, code, name, parent_id, section, sequence, is_total, sign, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
      [dto.statement, dto.code.trim(), dto.name.trim(), dto.parent_id ?? null, dto.section ?? null,
        dto.sequence ?? 0, dto.is_total ?? false, dto.sign ?? 1,
        scope.ownCompanyId ?? null, defaultRecordBranch(scope) ?? null],
    );
    return r;
  }

  async updateStatementLine(ctx: CatalogContext, id: string, dto: UpdateStatementLineDto) {
    const { conn, scope } = await this.open(ctx);
    const [existing] = await conn.query(`SELECT * FROM account_statement_lines WHERE id = $1`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) throw new NotFoundException('Statement line not found');
    const [r] = await conn.query(
      `UPDATE account_statement_lines SET
         code = COALESCE($2, code), name = COALESCE($3, name), parent_id = CASE WHEN $4::boolean THEN $5::uuid ELSE parent_id END,
         section = COALESCE($6, section), sequence = COALESCE($7, sequence),
         is_total = COALESCE($8, is_total), sign = COALESCE($9, sign), updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, dto.code?.trim() ?? null, dto.name?.trim() ?? null,
        dto.parent_id !== undefined, dto.parent_id ?? null,
        dto.section ?? null, dto.sequence ?? null, dto.is_total ?? null, dto.sign ?? null],
    );
    return r;
  }

  async deleteStatementLine(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [existing] = await conn.query(`SELECT * FROM account_statement_lines WHERE id = $1`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) throw new NotFoundException('Statement line not found');
    const [child] = await conn.query(`SELECT id FROM account_statement_lines WHERE parent_id = $1 LIMIT 1`, [id]);
    if (child) throw new BadRequestException('Remove child lines first');
    await conn.query(`DELETE FROM account_statement_mappings WHERE statement_line_id = $1`, [id]);
    await conn.query(`DELETE FROM account_statement_lines WHERE id = $1`, [id]);
    return { deleted: true };
  }

  // ── Account-to-line mappings ─────────────────────────────────────────────

  async listMappings(ctx: CatalogContext, q: MappingsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'm', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.statement_line_id) { params.push(q.statement_line_id); where.push(`m.statement_line_id = $${params.length}`); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return conn.query(
      `SELECT m.*, a.code AS account_code, a.name AS account_name, sl.code AS line_code, sl.name AS line_name
         FROM account_statement_mappings m
         JOIN account_accounts a ON a.id = m.account_id
         JOIN account_statement_lines sl ON sl.id = m.statement_line_id
         ${w} ORDER BY sl.sequence, a.code`,
      params,
    );
  }

  async setMappings(ctx: CatalogContext, lineId: string, dto: SetMappingsDto) {
    const { conn, scope } = await this.open(ctx);
    const [line] = await conn.query(`SELECT * FROM account_statement_lines WHERE id = $1`, [lineId]);
    if (!line || !isVisible(scope, line.company_id, line.branch_id)) throw new NotFoundException('Statement line not found');
    await conn.query(`DELETE FROM account_statement_mappings WHERE statement_line_id = $1`, [lineId]);
    const inserted: Row[] = [];
    for (const accountId of dto.account_ids) {
      const [r] = await conn.query(
        `INSERT INTO account_statement_mappings (account_id, statement_line_id, company_id, branch_id)
         VALUES ($1, $2, $3, $4) ON CONFLICT (account_id, statement_line_id) DO NOTHING RETURNING *`,
        [accountId, lineId, scope.ownCompanyId ?? null, defaultRecordBranch(scope) ?? null],
      );
      if (r) inserted.push(r);
    }
    return { line_id: lineId, mapped_accounts: inserted.length };
  }

  // ── Generate IFRS statement ──────────────────────────────────────────────

  async generateStatement(ctx: CatalogContext, q: GenerateStatementQueryDto) {
    const { conn, scope } = await this.open(ctx);

    const lineParams: unknown[] = [q.statement];
    const lineWhere = ['sl.statement = $1'];
    const lf = companyFilter(scope, 'sl', lineParams.length + 1);
    if (lf) { lineWhere.push(lf.sql); lineParams.push(lf.param); }
    const lines: Row[] = await conn.query(
      `SELECT sl.* FROM account_statement_lines sl WHERE ${lineWhere.join(' AND ')} ORDER BY sl.sequence, sl.code`,
      lineParams,
    );

    const balParams: unknown[] = [];
    const balWhere = ["je.state = 'posted'"];
    balParams.push(q.date_to); balWhere.push(`je.entry_date <= $${balParams.length}`);
    if (q.date_from) { balParams.push(q.date_from); balWhere.push(`je.entry_date >= $${balParams.length}`); }
    const bf = companyFilter(scope, 'je', balParams.length + 1);
    if (bf) { balWhere.push(bf.sql); balParams.push(bf.param); }

    const balRows: Row[] = await conn.query(
      `SELECT m.statement_line_id,
              COALESCE(SUM((ji.debit - ji.credit) * m.weight), 0) AS raw_balance
         FROM account_statement_mappings m
         JOIN journal_items ji ON ji.account_id = m.account_id
         JOIN journal_entries je ON je.id = ji.entry_id
        WHERE ${balWhere.join(' AND ')}
        GROUP BY m.statement_line_id`,
      balParams,
    );
    const balByLine = new Map<string, number>();
    for (const br of balRows) balByLine.set(br.statement_line_id, Number(br.raw_balance));

    const lineMap = new Map<string, Row & { children: any[]; amount: number }>();
    for (const l of lines) {
      lineMap.set(l.id, { ...l, children: [], amount: (balByLine.get(l.id) ?? 0) * (l.sign ?? 1) });
    }

    const roots: any[] = [];
    for (const l of lineMap.values()) {
      if (l.parent_id && lineMap.has(l.parent_id)) {
        lineMap.get(l.parent_id)!.children.push(l);
      } else {
        roots.push(l);
      }
    }

    const format = (node: any): any => ({
      id: node.id, code: node.code, name: node.name, section: node.section,
      is_total: node.is_total, amount: Math.round(node.amount * 100) / 100,
      children: node.children.map(format),
    });

    return {
      statement: q.statement,
      date_from: q.date_from ?? null,
      date_to: q.date_to,
      lines: roots.map(format),
    };
  }

  // ── Notes ────────────────────────────────────────────────────────────────

  async listNotes(ctx: CatalogContext, q: NotesQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.statement];
    const where = ['n.statement = $1'];
    const f = companyFilter(scope, 'n', params.length + 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.period_from) { params.push(q.period_from); where.push(`n.period_from >= $${params.length}`); }
    if (q.period_to) { params.push(q.period_to); where.push(`n.period_to <= $${params.length}`); }
    return conn.query(
      `SELECT n.* FROM account_ifrs_notes n WHERE ${where.join(' AND ')} ORDER BY n.sequence, n.title`,
      params,
    );
  }

  async createNote(ctx: CatalogContext, dto: CreateNoteDto) {
    const { conn, scope } = await this.open(ctx);
    const [r] = await conn.query(
      `INSERT INTO account_ifrs_notes (statement, statement_line_id, period_from, period_to, title, body, sequence, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
      [dto.statement, dto.statement_line_id ?? null, dto.period_from, dto.period_to,
        dto.title.trim(), dto.body ?? null, dto.sequence ?? 0,
        scope.ownCompanyId ?? null, defaultRecordBranch(scope) ?? null, ctx.user?.sub ?? null],
    );
    return r;
  }

  async updateNote(ctx: CatalogContext, id: string, dto: UpdateNoteDto) {
    const { conn, scope } = await this.open(ctx);
    const [existing] = await conn.query(`SELECT * FROM account_ifrs_notes WHERE id = $1`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) throw new NotFoundException('Note not found');
    const [r] = await conn.query(
      `UPDATE account_ifrs_notes SET title = COALESCE($2, title), body = COALESCE($3, body),
         sequence = COALESCE($4, sequence), updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, dto.title?.trim() ?? null, dto.body ?? null, dto.sequence ?? null],
    );
    return r;
  }

  async deleteNote(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [existing] = await conn.query(`SELECT * FROM account_ifrs_notes WHERE id = $1`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) throw new NotFoundException('Note not found');
    await conn.query(`DELETE FROM account_ifrs_notes WHERE id = $1`, [id]);
    return { deleted: true };
  }
}
