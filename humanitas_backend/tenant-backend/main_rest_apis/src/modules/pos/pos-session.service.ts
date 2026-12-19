import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, isVisible, resolveCompanyScope, type Queryable } from '../../common/records/record-scope';
import type { OpenSessionDto, CashMoveDto, CloseSessionDto, ListSessionsQueryDto } from './pos.dto';

type Row = Record<string, any>;

/** POS session management: open, close, cash in/out. */
@Injectable()
export class PosSessionService {
  constructor(private readonly databaseService: DatabaseService) {}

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

    const [s] = await conn.query(
      `INSERT INTO pos_session (config_id, user_id, user_name, state, opening_balance, opening_notes, company_id, branch_id)
       VALUES ($1, $2, $3, 'opened', $4, $5, $6, $7) RETURNING *`,
      [dto.config_id, ctx.user?.sub, ctx.user?.email ?? ctx.user?.sub ?? null, dto.opening_balance ?? 0, dto.opening_notes ?? null, config.company_id, config.branch_id],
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
      `SELECT s.*, c.name AS config_name
         FROM pos_session s
         LEFT JOIN pos_config c ON c.id = s.config_id
        WHERE s.user_id = $1 AND s.state IN ('opening', 'opened')${configFilter}
        ORDER BY s.opened_at DESC LIMIT 1`,
      params,
    );
    return s ?? null;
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
    const [totals] = await conn.query(
      `SELECT
         COALESCE(SUM(CASE WHEN pm.is_cash_count THEN p.amount ELSE 0 END), 0) AS cash_in_orders,
         COALESCE(SUM(CASE WHEN cm.type = 'in' THEN cm.amount ELSE 0 END), 0) AS cash_in_moves,
         COALESCE(SUM(CASE WHEN cm.type = 'out' THEN cm.amount ELSE 0 END), 0) AS cash_out_moves
       FROM pos_session s
       LEFT JOIN pos_order o ON o.session_id = s.id
       LEFT JOIN pos_payment p ON p.order_id = o.id
       LEFT JOIN pos_payment_method pm ON pm.id = p.payment_method_id
       LEFT JOIN pos_cash_move cm ON cm.session_id = s.id
       WHERE s.id = $1`,
      [sessionId],
    );

    const cashInOrders = Number(totals?.cash_in_orders ?? 0);
    const cashInMoves = Number(totals?.cash_in_moves ?? 0);
    const cashOutMoves = Number(totals?.cash_out_moves ?? 0);
    const expectedBalance = Number(session.opening_balance) + cashInOrders + cashInMoves - cashOutMoves;
    const difference = dto.closing_balance - expectedBalance;

    const [s] = await conn.query(
      `UPDATE pos_session
          SET state = 'closed',
              closing_balance = $1,
              expected_balance = $2,
              difference = $3,
              closing_notes = $4,
              closed_at = now(),
              updated_at = now()
        WHERE id = $5 RETURNING *`,
      [dto.closing_balance, expectedBalance, difference, dto.closing_notes ?? null, sessionId],
    );
    return s;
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
      `SELECT s.*, c.name AS config_name, u.first_name, u.last_name
         FROM pos_session s
         LEFT JOIN pos_config c ON c.id = s.config_id
         LEFT JOIN users u ON u.id = s.user_id
        ${where}
        ORDER BY s.opened_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    return {
      sessions,
      meta: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  async getSession(ctx: CatalogContext, id: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const [s] = await conn.query(
      `SELECT s.*, c.name AS config_name
         FROM pos_session s
         LEFT JOIN pos_config c ON c.id = s.config_id
        WHERE s.id = $1`,
      [id],
    );
    if (!s || !isVisible(scope, s.company_id, s.branch_id)) {
      throw new NotFoundException('That session was not found');
    }
    return s;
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
}
