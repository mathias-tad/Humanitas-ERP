import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { DatabaseService } from '../database/database.service';
import { AuthService } from '../auth/auth.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, isVisible, resolveCompanyScope, type Queryable } from '../../common/records/record-scope';
import type { OpenSessionDto, CashMoveDto, CloseSessionDto, ListSessionsQueryDto, SwitchUserDto, SetPosPinDto, SetPosBadgeCodeDto } from './pos.dto';
import { POS_REPORT_PERMISSIONS } from './pos.permissions';

type Row = Record<string, any>;

const ADMIN_ROLES = ['owner', 'admin', 'administrator'];

/** Who may see the expected cash and the difference of a blind-close terminal: report viewers and admins. */
export function seesBlindFigures(user: CatalogContext['user']): boolean {
  const perms = user?.permissions ?? [];
  return ADMIN_ROLES.includes(user?.role ?? '') || perms.includes('*') || perms.includes(POS_REPORT_PERMISSIONS.view);
}

/** Blind close: the cashier never receives the expected cash or the difference, not only on screen. */
export function hideBlindFigures<T extends Row | null>(row: T, user: CatalogContext['user']): T {
  if (!row || !row.blind_close || seesBlindFigures(user)) return row;
  return { ...row, expected_balance: null, difference: null };
}

/** POS session management: open, close, cash in/out. */
const BCRYPT_ROUNDS = 10;

@Injectable()
export class PosSessionService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly authService: AuthService,
  ) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  /** Open a new session on a terminal. */
  async openSession(ctx: CatalogContext, dto: OpenSessionDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);

    // Check config exists and is accessible
    const [config] = await conn.query(`SELECT * FROM pos_config WHERE id = $1`, [dto.config_id]);
    if (!config || !isVisible(scope, config.company_id, config.branch_id)) {
      throw new NotFoundException('That POS terminal was not found');
    }

    // Check no other session is open for this config
    const [existing] = await conn.query(
      `SELECT id FROM pos_session WHERE config_id = $1 AND state IN ('opening', 'opened') LIMIT 1`,
      [dto.config_id],
    );
    if (existing) {
      throw new BadRequestException('That terminal already has an open session. Close it first.');
    }

    const openingDenoms = dto.opening_denominations ? JSON.stringify(dto.opening_denominations) : null;
    const [s] = await conn.query(
      `INSERT INTO pos_session (config_id, user_id, user_name, state, opening_balance, opening_notes, opening_denominations, company_id, branch_id)
       VALUES ($1, $2, $3, 'opened', $4, $5, $6, $7, $8) RETURNING *`,
      [dto.config_id, ctx.user?.sub, ctx.user?.email ?? ctx.user?.sub ?? null, dto.opening_balance ?? 0, dto.opening_notes ?? null, openingDenoms, config.company_id, config.branch_id],
    );
    return s;
  }

  /** Get the current open session for a user (optionally filtered by config). */
  async currentSession(ctx: CatalogContext, configId?: string): Promise<Row | null> {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [ctx.user?.sub];
    let configFilter = '';
    if (configId) {
      configFilter = ` AND config_id = $2`;
      params.push(configId);
    }

    const [s] = await conn.query(
      `SELECT s.*, c.name AS config_name, c.blind_close
         FROM pos_session s
         LEFT JOIN pos_config c ON c.id = s.config_id
        WHERE s.user_id = $1 AND s.state IN ('opening', 'opened')${configFilter}
        ORDER BY s.opened_at DESC LIMIT 1`,
      params,
    );
    return hideBlindFigures(s ?? null, ctx.user);
  }

  /** Add cash to the register. */
  async cashIn(ctx: CatalogContext, sessionId: string, dto: CashMoveDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const session = await this.getSession(ctx, sessionId);

    if (session.state !== 'opened') {
      throw new BadRequestException('That session is not open');
    }

    const [move] = await conn.query(
      `INSERT INTO pos_cash_move (session_id, user_id, type, amount, reason, company_id, branch_id)
       VALUES ($1, $2, 'in', $3, $4, $5, $6) RETURNING *`,
      [sessionId, ctx.user?.sub, dto.amount, dto.reason ?? null, session.company_id, session.branch_id],
    );
    return move;
  }

  /** Remove cash from the register. */
  async cashOut(ctx: CatalogContext, sessionId: string, dto: CashMoveDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const session = await this.getSession(ctx, sessionId);

    if (session.state !== 'opened') {
      throw new BadRequestException('That session is not open');
    }

    const [move] = await conn.query(
      `INSERT INTO pos_cash_move (session_id, user_id, type, amount, reason, company_id, branch_id)
       VALUES ($1, $2, 'out', $3, $4, $5, $6) RETURNING *`,
      [sessionId, ctx.user?.sub, dto.amount, dto.reason ?? null, session.company_id, session.branch_id],
    );
    return move;
  }

  /** Close a session and reconcile cash. */
  async closeSession(ctx: CatalogContext, sessionId: string, dto: CloseSessionDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const session = await this.getSession(ctx, sessionId);

    if (session.state === 'closed') {
      throw new BadRequestException('That session is already closed');
    }

    // Refuse to close while any order has a failed or pending invoice/delivery (Item 3).
    const pendingOrders: { name: string; invoice_status: string; stock_status: string }[] = await conn.query(
      `SELECT name, invoice_status, stock_status FROM pos_order
       WHERE session_id = $1 AND (invoice_status IN ('pending', 'failed') OR stock_status IN ('pending', 'failed'))
       ORDER BY date_order`,
      [sessionId],
    );
    if (pendingOrders.length > 0) {
      const names = pendingOrders.map((o) => o.name).join(', ');
      throw new BadRequestException(
        `Cannot close this session — ${pendingOrders.length} order(s) have pending or failed invoices/deliveries: ${names}. Use Retry to fix them first.`,
      );
    }

    // Calculate expected balance from opening + orders + cash moves
    // Payments and cash moves are summed separately: joining both at once counts every payment once per cash move.
    const [totals] = await conn.query(
      `SELECT
         (SELECT COALESCE(SUM(p.amount), 0) FROM pos_payment p
            JOIN pos_order o ON o.id = p.order_id
            JOIN pos_payment_method pm ON pm.id = p.payment_method_id
           WHERE o.session_id = $1 AND pm.is_cash_count) AS cash_in_orders,
         (SELECT COALESCE(SUM(cm.amount), 0) FROM pos_cash_move cm WHERE cm.session_id = $1 AND cm.type = 'in') AS cash_in_moves,
         (SELECT COALESCE(SUM(cm.amount), 0) FROM pos_cash_move cm WHERE cm.session_id = $1 AND cm.type = 'out') AS cash_out_moves`,
      [sessionId],
    );

    const cashInOrders = Number(totals?.cash_in_orders ?? 0);
    const cashInMoves = Number(totals?.cash_in_moves ?? 0);
    const cashOutMoves = Number(totals?.cash_out_moves ?? 0);
    const expectedBalance = Number(session.opening_balance) + cashInOrders + cashInMoves - cashOutMoves;
    const difference = dto.closing_balance - expectedBalance;

    const closingDenoms = dto.closing_denominations ? JSON.stringify(dto.closing_denominations) : null;
    const [s] = await conn.query(
      `UPDATE pos_session
          SET state = 'closed',
              closing_balance = $1,
              expected_balance = $2,
              difference = $3,
              closing_notes = $4,
              closing_denominations = $5,
              closed_at = now(),
              updated_at = now()
        WHERE id = $6 AND state <> 'closed' RETURNING *`,
      [dto.closing_balance, expectedBalance, difference, dto.closing_notes ?? null, closingDenoms, sessionId],
    );
    if (!s) throw new BadRequestException('That session is already closed');
    return hideBlindFigures({ ...s, config_name: session.config_name, blind_close: session.blind_close }, ctx.user);
  }

  /** List sessions with pagination. */
  async list(ctx: CatalogContext, query: ListSessionsQueryDto): Promise<{ sessions: Row[]; meta: any }> {
    const { conn, scope } = await this.open(ctx);
    const page = query.page ?? 1;
    const limit = query.limit ?? 40;
    const offset = (page - 1) * limit;

    const params: any[] = [];
    const filters: string[] = [];
    const f = companyFilter(scope, 's', params.length + 1);
    if (f) { params.push(f.param); filters.push(f.sql); }

    if (query.config_id) {
      filters.push(`s.config_id = $${params.length + 1}`);
      params.push(query.config_id);
    }
    if (query.state) {
      filters.push(`s.state = $${params.length + 1}`);
      params.push(query.state);
    }
    if (query.from) {
      filters.push(`s.opened_at >= $${params.length + 1}`);
      params.push(query.from);
    }
    if (query.to) {
      filters.push(`s.opened_at <= $${params.length + 1}`);
      params.push(query.to);
    }

    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

    const [countRow] = await conn.query(`SELECT COUNT(*) AS total FROM pos_session s ${where}`, params);
    const total = Number(countRow?.total ?? 0);

    params.push(limit, offset);
    const sessions = await conn.query(
      `SELECT s.*, c.name AS config_name, c.blind_close, u.first_name, u.last_name
         FROM pos_session s
         LEFT JOIN pos_config c ON c.id = s.config_id
         LEFT JOIN users u ON u.id = s.user_id
        ${where}
        ORDER BY s.opened_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    return {
      sessions: sessions.map((r: Row) => hideBlindFigures(r, ctx.user)),
      meta: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  async getSession(ctx: CatalogContext, id: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const [s] = await conn.query(
      `SELECT s.*, c.name AS config_name, c.blind_close
         FROM pos_session s
         LEFT JOIN pos_config c ON c.id = s.config_id
        WHERE s.id = $1`,
      [id],
    );
    if (!s || !isVisible(scope, s.company_id, s.branch_id)) {
      throw new NotFoundException('That session was not found');
    }
    return hideBlindFigures(s, ctx.user);
  }

  /** Get cash moves for a session. */
  async getCashMoves(ctx: CatalogContext, sessionId: string): Promise<Row[]> {
    const { conn } = await this.open(ctx);
    const session = await this.getSession(ctx, sessionId);

    return conn.query(
      `SELECT cm.*, u.first_name, u.last_name
         FROM pos_cash_move cm
         LEFT JOIN users u ON u.id = cm.user_id
        WHERE cm.session_id = $1
        ORDER BY cm.created_at`,
      [sessionId],
    );
  }

  /** Cashiers who can take over a terminal with a PIN (they set one themselves). */
  async cashiers(ctx: CatalogContext) {
    const { conn } = await this.open(ctx);
    return conn.query(
      `SELECT id, full_name, avatar_url FROM users
        WHERE pos_pin_hash IS NOT NULL AND is_active = true AND COALESCE(login_enabled, true) = true
        ORDER BY full_name LIMIT 200`,
    );
  }

  /**
   * Another cashier takes over an open session: the chosen cashier with their PIN, or their badge.
   * They are signed in as themselves (their own permissions apply from then on). Five wrong PINs
   * lock that cashier's PIN for 15 minutes, and every switch is in the audit log.
   */
  async switchUser(ctx: CatalogContext, sessionId: string, dto: SwitchUserDto): Promise<{
    access_token: string;
    refresh_token: string;
    user: { id: string; email: string; full_name: string; role: string; avatar_url: string | null };
  }> {
    if (!dto.badge_code && !(dto.pin && dto.user_id)) {
      throw new BadRequestException('Choose the cashier and enter their PIN, or scan a badge');
    }
    const { conn } = await this.open(ctx);
    const session = await this.getSession(ctx, sessionId);
    if (session.state !== 'opened') throw new BadRequestException('That session is not open');

    let userId: string | null = null;
    if (dto.badge_code) {
      const code = String(dto.badge_code).trim();
      const [row] = code.length >= 12
        ? await conn.query(`SELECT id FROM users WHERE pos_badge_code = $1 AND is_active = true`, [code])
        : [];
      if (!row) throw new UnauthorizedException('Badge not recognized');
      userId = row.id;
    } else {
      const [u] = await conn.query(
        `SELECT id, pos_pin_hash, pos_pin_failed_count, pos_pin_locked_until FROM users WHERE id = $1 AND is_active = true`,
        [dto.user_id],
      );
      if (!u?.pos_pin_hash) throw new UnauthorizedException('That cashier has no POS PIN');
      if (u.pos_pin_locked_until && new Date(u.pos_pin_locked_until) > new Date()) {
        throw new UnauthorizedException('Too many wrong PINs; try again in 15 minutes or sign in normally');
      }
      if (!/^\d{4,6}$/.test(String(dto.pin)) || !(await bcrypt.compare(String(dto.pin), u.pos_pin_hash))) {
        await conn.query(
          `UPDATE users SET pos_pin_failed_count = pos_pin_failed_count + 1,
                  pos_pin_locked_until = CASE WHEN pos_pin_failed_count + 1 >= 5 THEN now() + interval '15 minutes' ELSE pos_pin_locked_until END
            WHERE id = $1`,
          [u.id],
        );
        await this.auditSwitch(conn, ctx, sessionId, u.id, false);
        throw new UnauthorizedException('Wrong PIN');
      }
      await conn.query(`UPDATE users SET pos_pin_failed_count = 0, pos_pin_locked_until = NULL WHERE id = $1`, [u.id]);
      userId = u.id;
    }

    const result = await this.authService.issueTokensForPosSwitch(ctx.tenantId, userId!);
    await conn.query(
      `UPDATE pos_session SET user_id = $1, user_name = $2, updated_at = now() WHERE id = $3`,
      [result.user.id, result.user.full_name || result.user.email, sessionId],
    );
    await this.auditSwitch(conn, ctx, sessionId, userId!, true);
    return result;
  }

  private async auditSwitch(conn: { query: (sql: string, p?: unknown[]) => Promise<unknown> }, ctx: CatalogContext, sessionId: string, toUser: string, ok: boolean) {
    await conn.query(
      `INSERT INTO audit_logs (user_id, action, target_id, details) VALUES ($1, $2, $3, $4::jsonb)`,
      [ctx.user?.sub ?? null, ok ? 'pos_cashier_switched' : 'pos_cashier_switch_failed', sessionId, JSON.stringify({ pos_session_id: sessionId, to_user_id: toUser })],
    ).catch(() => undefined);
  }

  /** Set or update the calling user's POS PIN. */
  async setPin(ctx: CatalogContext, dto: SetPosPinDto): Promise<{ ok: true }> {
    if (!/^\d{4,6}$/.test(dto.pin)) {
      throw new BadRequestException('PIN must be 4-6 digits');
    }
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    if (/^(\d)\1+$/.test(dto.pin) || '0123456789'.includes(dto.pin) || '9876543210'.includes(dto.pin)) {
      throw new BadRequestException('Choose a PIN that is not all one digit or a simple sequence');
    }
    const hash = await bcrypt.hash(dto.pin, BCRYPT_ROUNDS);
    await conn.query(
      `UPDATE users SET pos_pin_hash = $1, pos_pin_failed_count = 0, pos_pin_locked_until = NULL, updated_at = now() WHERE id = $2`,
      [hash, ctx.user?.sub],
    );
    return { ok: true };
  }

  /** Set the calling user's POS badge code: a new random one, or one of their own of at least 12 characters. */
  async setBadgeCode(ctx: CatalogContext, dto: SetPosBadgeCodeDto): Promise<{ ok: true; badge_code: string }> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const own = String(dto?.badge_code ?? '').trim();
    if (own && own.length < 12) throw new BadRequestException('A badge code needs at least 12 characters, or leave it empty for a random one');
    dto = { badge_code: own || randomBytes(9).toString('base64url').toUpperCase() };
    const existing = await conn.query(
      `SELECT id FROM users WHERE pos_badge_code = $1 AND id <> $2`,
      [dto.badge_code, ctx.user?.sub],
    );
    if (existing.length) throw new BadRequestException('That badge code is already in use');
    await conn.query(`UPDATE users SET pos_badge_code = $1, updated_at = now() WHERE id = $2`, [dto.badge_code, ctx.user?.sub]);
    return { ok: true, badge_code: dto.badge_code! };
  }
}
