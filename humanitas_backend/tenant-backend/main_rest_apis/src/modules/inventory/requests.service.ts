import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { Queryable } from '../../common/records/record-scope';
import { InventoryBase, blankToNull } from './inventory.base';
import { TransfersService } from './transfers.service';
import {
  approvedLines, canDo, cleanLines, fulfilment, selfDecision, stateMessage, type RequestLine,
} from './requests.rules';
import type {
  ApproveStockRequestDto, CreateStockRequestDto, ListStockRequestsQueryDto, RejectStockRequestDto, UpdateStockRequestDto,
} from './requests.dto';

type Row = Record<string, unknown>;
type Scope = Parameters<InventoryBase['scopeFilter']>[0];
const ENTITY_REQUEST = 'inventory_stock_request';

/**
 * Stock requests between warehouses (featureslist §2, transfer requisition):
 *  - a warehouse asks another for products and quantities, by a date, with a reason (draft);
 *  - submitted, it waits for someone with approve_stock_requests who did not ask for it;
 *  - approving decides the supplying warehouse and the quantity to send of each line and creates
 *    the internal transfer through TransfersService (through transit when the company uses it);
 *    rejecting needs a reason; drafts and submitted requests can be cancelled;
 *  - the request then shows where its goods are: to ship, on the road, received.
 * Company/branch scope like every Inventory document (rule 16).
 */
@Injectable()
export class StockRequestsService extends InventoryBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
    private readonly transfers: TransfersService,
  ) {
    super();
  }

  async list(ctx: CatalogContext, q: ListStockRequestsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.state && q.state !== 'open' ? q.state : null, q.warehouse_id ?? null, q.mine === 'true' ? ctx.user?.sub ?? null : null,
      q.search ? `%${q.search}%` : null,
    ];
    const where = [
      '($1::text IS NULL OR r.state = $1)',
      '($2::uuid IS NULL OR r.requesting_warehouse_id = $2 OR r.supplying_warehouse_id = $2)',
      '($3::uuid IS NULL OR r.requested_by = $3)',
      '($4::text IS NULL OR r.name ILIKE $4 OR r.reason ILIKE $4)',
    ];
    if (q.state === 'open') where.push(`r.state IN ('draft', 'submitted')`);
    const f = this.scopeFilter(scope, 'r', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const limit = Math.min(q.limit ?? 50, 200);
    const page = q.page ?? 1;
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM inventory_stock_requests r ${w}`, params);
    const rows = (await conn.query(
      `SELECT r.id, r.name, r.state, r.requesting_warehouse_id, r.supplying_warehouse_id, r.needed_by, r.reason, r.created_at,
              r.submitted_at, r.decided_at, r.transfer_id, jsonb_array_length(r.lines) AS line_count,
              rw.name AS requesting_warehouse_name, sw.name AS supplying_warehouse_name, u.full_name AS requested_by_name,
              t.state AS transfer_state, a.state AS arrival_state
         FROM inventory_stock_requests r
         LEFT JOIN inventory_warehouses rw ON rw.id = r.requesting_warehouse_id
         LEFT JOIN inventory_warehouses sw ON sw.id = r.supplying_warehouse_id
         LEFT JOIN users u ON u.id = r.requested_by
         LEFT JOIN inventory_transfers t ON t.id = r.transfer_id
         LEFT JOIN inventory_transfers a ON a.id = t.next_transfer_id AND a.step = 'arrival'
         ${w}
        ORDER BY CASE r.state WHEN 'submitted' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, r.needed_by NULLS LAST, r.created_at DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    )) as Row[];
    const data = rows.map(({ transfer_state, arrival_state, ...r }) => ({
      ...r, fulfilment: fulfilment(transfer_state as string | null, arrival_state as string | null),
    }));
    return { data, meta: { page, limit, total } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findVisible<Row & { company_id?: string | null; branch_id?: string | null }>(conn, scope, 'inventory_stock_requests', id, 'stock request');
    return this.describe(conn, r);
  }

  async create(ctx: CatalogContext, dto: CreateStockRequestDto) {
    const { conn, scope } = await this.open(ctx);
    const wh = await this.findVisible<Row & { company_id?: string | null; branch_id?: string | null }>(conn, scope, 'inventory_warehouses', dto.requesting_warehouse_id, 'warehouse');
    if (dto.supplying_warehouse_id) await this.supplier(conn, scope, dto.requesting_warehouse_id, dto.supplying_warehouse_id);
    const lines = await this.checkedLines(conn, scope, dto.lines);
    const company = (wh.company_id as string | null) ?? this.placement(scope).company_id;
    const id = await conn.transaction(async (m: Queryable) => {
      const name = await this.nextNumber(m, 'request', company);
      const [row] = (await m.query(
        `INSERT INTO inventory_stock_requests
           (name, requesting_warehouse_id, supplying_warehouse_id, needed_by, reason, lines, requested_by, company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $7, $7)
         RETURNING id`,
        [name, dto.requesting_warehouse_id, dto.supplying_warehouse_id ?? null, dto.needed_by ?? null, blankToNull(dto.reason) ?? null,
          JSON.stringify(lines), ctx.user?.sub ?? null, company, (wh.branch_id as string | null) ?? null],
      )) as Row[];
      return { id: String(row.id), name };
    });
    await this.record(ctx, ENTITY_REQUEST, id.id, 'created', `Stock request ${id.name} created (${lines.length} product${lines.length === 1 ? '' : 's'})`);
    return this.get(ctx, id.id);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateStockRequestDto) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.inState(conn, scope, id, 'edit');
    const sets: string[] = [];
    const vals: unknown[] = [];
    if (dto.supplying_warehouse_id !== undefined) {
      if (dto.supplying_warehouse_id) await this.supplier(conn, scope, String(r.requesting_warehouse_id), dto.supplying_warehouse_id);
      vals.push(dto.supplying_warehouse_id); sets.push(`supplying_warehouse_id = $${vals.length}`);
    }
    if (dto.needed_by !== undefined) { vals.push(dto.needed_by); sets.push(`needed_by = $${vals.length}`); }
    if (dto.reason !== undefined) { vals.push(blankToNull(dto.reason)); sets.push(`reason = $${vals.length}`); }
    if (dto.lines !== undefined) { vals.push(JSON.stringify(await this.checkedLines(conn, scope, dto.lines))); sets.push(`lines = $${vals.length}::jsonb`); }
    if (sets.length) {
      vals.push(ctx.user?.sub ?? null, r.id);
      await conn.query(`UPDATE inventory_stock_requests SET ${sets.join(', ')}, updated_by = $${vals.length - 1}, updated_at = now() WHERE id = $${vals.length}`, vals);
      await this.record(ctx, ENTITY_REQUEST, String(r.id), 'updated', `Stock request ${r.name} changed`);
    }
    return this.get(ctx, id);
  }

  async submit(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.inState(conn, scope, id, 'submit');
    await conn.query(
      `UPDATE inventory_stock_requests SET state = 'submitted', submitted_at = now(), updated_by = $1, updated_at = now() WHERE id = $2`,
      [ctx.user?.sub ?? null, r.id],
    );
    await this.record(ctx, ENTITY_REQUEST, String(r.id), 'updated', `Stock request ${r.name} submitted for approval`);
    return this.get(ctx, id);
  }

  /**
   * Approve: the quantities to send are decided, the request is claimed (so two approvers never
   * make two transfers), and the internal transfer is created from the supplying warehouse. If the
   * transfer cannot be made, the request goes back to waiting for approval.
   */
  async approve(ctx: CatalogContext, id: string, dto: ApproveStockRequestDto) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.inState(conn, scope, id, 'approve');
    if (selfDecision(r.requested_by as string | null, ctx.user?.sub, ctx.user?.role)) {
      throw new ForbiddenException('You asked for this stock; someone else approves it');
    }
    const supplying = dto.supplying_warehouse_id ?? (r.supplying_warehouse_id as string | null);
    if (!supplying) throw new BadRequestException('Choose the warehouse that sends the stock');
    await this.supplier(conn, scope, String(r.requesting_warehouse_id), supplying);
    const lines = approvedLines(this.linesOf(r), dto.lines ?? []);
    if (typeof lines === 'string') throw new BadRequestException(lines);

    const [claimed] = (await conn.query(
      `UPDATE inventory_stock_requests SET state = 'approved', supplying_warehouse_id = $1, lines = $2::jsonb, decided_by = $3, decided_at = now(),
              decision_note = $4, updated_by = $3, updated_at = now()
        WHERE id = $5 AND state = 'submitted' RETURNING id`,
      [supplying, JSON.stringify(lines), ctx.user?.sub ?? null, blankToNull(dto.note) ?? null, r.id],
    )) as Row[];
    if (!claimed) throw new BadRequestException(`${r.name} was decided by someone else just now`);
    let transfer: Row;
    try {
      transfer = await this.transfers.create(ctx, {
        transfer_type: 'internal',
        from_warehouse_id: supplying,
        to_warehouse_id: String(r.requesting_warehouse_id),
        origin: String(r.name),
        scheduled_date: r.needed_by ? String(r.needed_by).slice(0, 10) : undefined,
        reason: r.reason ? String(r.reason).slice(0, 255) : undefined,
        moves: lines.filter((l) => (l.approved_quantity ?? 0) > 0).map((l) => ({ product_id: l.product_id, quantity: Number(l.approved_quantity) })),
      } as never) as Row;
    } catch (e) {
      await conn.query(
        `UPDATE inventory_stock_requests SET state = 'submitted', decided_by = NULL, decided_at = NULL, decision_note = NULL, updated_at = now() WHERE id = $1`,
        [r.id],
      );
      throw e;
    }
    await conn.query(`UPDATE inventory_stock_requests SET transfer_id = $1 WHERE id = $2`, [transfer.id, r.id]);
    await this.record(ctx, ENTITY_REQUEST, String(r.id), 'updated', `Stock request ${r.name} approved; transfer ${transfer.name} created`);
    return this.get(ctx, id);
  }

  async reject(ctx: CatalogContext, id: string, dto: RejectStockRequestDto) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.inState(conn, scope, id, 'reject');
    if (selfDecision(r.requested_by as string | null, ctx.user?.sub, ctx.user?.role)) {
      throw new ForbiddenException('You asked for this stock; someone else decides on it');
    }
    const note = (dto.note ?? '').trim();
    if (!note) throw new BadRequestException('Say why the request is rejected');
    await conn.query(
      `UPDATE inventory_stock_requests SET state = 'rejected', decided_by = $1, decided_at = now(), decision_note = $2, updated_by = $1, updated_at = now()
        WHERE id = $3`,
      [ctx.user?.sub ?? null, note, r.id],
    );
    await this.record(ctx, ENTITY_REQUEST, String(r.id), 'updated', `Stock request ${r.name} rejected: ${note}`);
    return this.get(ctx, id);
  }

  async cancel(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.inState(conn, scope, id, 'cancel');
    await conn.query(`UPDATE inventory_stock_requests SET state = 'cancelled', updated_by = $1, updated_at = now() WHERE id = $2`, [ctx.user?.sub ?? null, r.id]);
    await this.record(ctx, ENTITY_REQUEST, String(r.id), 'note', `Stock request ${r.name} cancelled`);
    return this.get(ctx, id);
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────────

  private linesOf(r: Row): RequestLine[] {
    const raw = typeof r.lines === 'string' ? JSON.parse(r.lines as string) : r.lines;
    return Array.isArray(raw) ? (raw as RequestLine[]) : [];
  }

  private async inState(conn: Queryable, scope: Scope, id: string, action: 'edit' | 'submit' | 'approve' | 'reject' | 'cancel') {
    const r = await this.findVisible<Row & { company_id?: string | null; branch_id?: string | null }>(conn, scope, 'inventory_stock_requests', id, 'stock request');
    if (!canDo(String(r.state), action)) throw new BadRequestException(stateMessage(String(r.name), String(r.state), action));
    return r;
  }

  /** The supplying warehouse: visible, and another one than the warehouse that asks. */
  private async supplier(conn: Queryable, scope: Scope, requestingId: string, supplyingId: string) {
    if (supplyingId === requestingId) throw new BadRequestException('A warehouse cannot ask itself for stock; choose another warehouse to send it');
    await this.findVisible(conn, scope, 'inventory_warehouses', supplyingId, 'warehouse');
  }

  /** Lines cleaned and every product visible, storable and not a parent with variants (rule 20). */
  private async checkedLines(conn: Queryable, scope: Scope, raw: { product_id: string; quantity: number; notes?: string }[]): Promise<RequestLine[]> {
    const lines = cleanLines(raw);
    if (typeof lines === 'string') throw new BadRequestException(lines);
    for (const l of lines) {
      const p = await this.visibleProduct(conn, scope, l.product_id);
      if (p.product_type === 'service') throw new BadRequestException(`${p.name} is a service; it is not kept in stock`);
    }
    return lines;
  }

  private async describe(conn: Queryable, r: Row) {
    const lines = this.linesOf(r);
    const ids = lines.map((l) => l.product_id);
    const [extra] = (await conn.query(
      `SELECT rw.name AS requesting_warehouse_name, sw.name AS supplying_warehouse_name, ru.full_name AS requested_by_name,
              du.full_name AS decided_by_name, t.name AS transfer_name, t.state AS transfer_state, a.id AS arrival_id, a.name AS arrival_name, a.state AS arrival_state
         FROM (SELECT 1) one
         LEFT JOIN inventory_warehouses rw ON rw.id = $1
         LEFT JOIN inventory_warehouses sw ON sw.id = $2
         LEFT JOIN users ru ON ru.id = $3
         LEFT JOIN users du ON du.id = $4
         LEFT JOIN inventory_transfers t ON t.id = $5
         LEFT JOIN inventory_transfers a ON a.id = t.next_transfer_id AND a.step = 'arrival'`,
      [r.requesting_warehouse_id ?? null, r.supplying_warehouse_id ?? null, r.requested_by ?? null, r.decided_by ?? null, r.transfer_id ?? null],
    )) as Row[];
    const products = ids.length
      ? ((await conn.query(
        `SELECT p.id, p.name, p.sku, COALESCE(u.name, '') AS uom_name FROM products p LEFT JOIN uoms u ON u.id = p.uom_id WHERE p.id = ANY($1::uuid[])`,
        [ids],
      )) as Row[])
      : [];
    // On hand (storage locations only, rule 24.32) at both warehouses, so the approver sees what can be sent.
    const stock = ids.length
      ? ((await conn.query(
        `SELECT q.product_id, loc.warehouse_id, COALESCE(sum(q.quantity), 0) AS on_hand
           FROM inventory_quants q JOIN inventory_locations loc ON loc.id = q.location_id
          WHERE q.product_id = ANY($1::uuid[]) AND loc.usage = 'internal' AND loc.warehouse_id = ANY($2::uuid[]) AND q.owner_id IS NULL
          GROUP BY q.product_id, loc.warehouse_id`,
        [ids, [r.requesting_warehouse_id, r.supplying_warehouse_id].filter(Boolean)],
      )) as Row[])
      : [];
    const held = (pid: string, wh: unknown) => Number(stock.find((s) => s.product_id === pid && s.warehouse_id === wh)?.on_hand ?? 0);
    return {
      ...r,
      ...(extra ?? {}),
      fulfilment: fulfilment((extra?.transfer_state as string | null) ?? null, (extra?.arrival_state as string | null) ?? null),
      lines: lines.map((l) => {
        const p = products.find((x) => x.id === l.product_id);
        return {
          ...l,
          product_name: p?.name ?? null, sku: p?.sku ?? null, uom_name: p?.uom_name || null,
          on_hand_requesting: held(l.product_id, r.requesting_warehouse_id),
          on_hand_supplying: r.supplying_warehouse_id ? held(l.product_id, r.supplying_warehouse_id) : null,
        };
      }),
    };
  }
}
