import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { Queryable } from '../../common/records/record-scope';
import { InventoryBase, blankToNull } from './inventory.base';
import { TransfersService } from './transfers.service';
import { OPEN_TRANSFER_STATES, batchProblem, pickList, pickingWarehouse, waveSize, type BatchCandidate, type PickLine } from './batches.rules';
import type {
  AddBatchTransfersDto, BatchCandidatesQueryDto, CreateBatchDto, CreateWaveDto, ListBatchesQueryDto, UpdateBatchDto,
} from './batches.dto';

type Row = Record<string, unknown>;
type TenantConnection = Awaited<ReturnType<DatabaseService['getTenantConnectionById']>>;
const ENTITY_BATCH = 'inventory_batch';

const CANDIDATE_SQL = `SELECT t.id, t.name, t.state, t.transfer_type, t.step, t.from_warehouse_id, t.to_warehouse_id, t.batch_id,
                              t.company_id, t.branch_id, b.state AS batch_state
                         FROM inventory_transfers t LEFT JOIN inventory_batches b ON b.id = t.batch_id`;

/**
 * Batch and wave picking (featureslist §2; Odoo Batch / Wave Transfers):
 *  - a batch groups open transfers of one warehouse, type and step; its pick list adds up the lines
 *    of all of them per location, product and lot, sorted by location;
 *  - Start starts every transfer; Mark done validates them one by one through TransfersService (each
 *    in its own transaction, with every rule a single transfer has), and reports the ones that could
 *    not be done instead of holding the rest up;
 *  - a wave is a batch of the oldest ready transfers of a warehouse (and type or step);
 *  - cancelling a batch frees its transfers without cancelling them.
 * Company/branch scope like every Inventory document (rule 16).
 */
@Injectable()
export class BatchesService extends InventoryBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
    private readonly transfers: TransfersService,
  ) {
    super();
  }

  async list(ctx: CatalogContext, q: ListBatchesQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.state === 'open' ? null : q.state ?? null, q.kind ?? null, q.warehouse_id ?? null, q.search ? `%${q.search}%` : null];
    const where = [
      '($1::text IS NULL OR b.state = $1)', '($2::text IS NULL OR b.kind = $2)', '($3::uuid IS NULL OR b.warehouse_id = $3)',
      '($4::text IS NULL OR b.name ILIKE $4 OR EXISTS (SELECT 1 FROM inventory_transfers x WHERE x.batch_id = b.id AND x.name ILIKE $4))',
    ];
    if (q.state === 'open') where.push(`b.state IN ('draft', 'in_progress')`);
    const f = this.scopeFilter(scope, 'b', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const limit = Math.min(q.limit ?? 50, 200);
    const page = q.page ?? 1;
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM inventory_batches b ${w}`, params);
    const data = await conn.query(
      `SELECT b.*, w.name AS warehouse_name, u.full_name AS responsible_name,
              (SELECT count(*)::int FROM inventory_transfers t WHERE t.batch_id = b.id) AS transfer_count,
              (SELECT count(*)::int FROM inventory_transfers t WHERE t.batch_id = b.id AND t.state = 'done') AS done_count,
              (SELECT count(*)::int FROM inventory_moves m JOIN inventory_transfers t ON t.id = m.transfer_id
                WHERE t.batch_id = b.id AND m.state <> 'cancelled') AS line_count
         FROM inventory_batches b
         LEFT JOIN inventory_warehouses w ON w.id = b.warehouse_id
         LEFT JOIN users u ON u.id = b.responsible_user_id
         ${w}
        ORDER BY CASE b.state WHEN 'in_progress' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, b.scheduled_date NULLS LAST, b.created_at DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.findVisible<Row & { company_id?: string | null; branch_id?: string | null }>(conn, scope, 'inventory_batches', id, 'batch');
    return this.describe(conn, b);
  }

  /** Open transfers that are in no open batch, for the New batch dialog. */
  async candidates(ctx: CatalogContext, q: BatchCandidatesQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.warehouse_id ?? null, q.transfer_type ?? null, q.step ?? null, q.search ? `%${q.search}%` : null];
    const where = [
      `t.state IN ('draft', 'waiting', 'ready', 'in_progress')`,
      `(t.batch_id IS NULL OR b.state NOT IN ('draft', 'in_progress'))`,
      '($1::uuid IS NULL OR t.from_warehouse_id = $1 OR t.to_warehouse_id = $1)',
      '($2::text IS NULL OR t.transfer_type = $2)',
      `($3::text IS NULL OR COALESCE(t.step, '') = $3)`,
      '($4::text IS NULL OR t.name ILIKE $4 OR t.partner_name ILIKE $4 OR t.origin ILIKE $4)',
    ];
    const f = this.scopeFilter(scope, 't', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const data = await conn.query(
      `SELECT t.id, t.name, t.state, t.transfer_type, t.step, t.partner_name, t.origin, t.scheduled_date,
              t.from_warehouse_id, t.to_warehouse_id, fw.name AS from_warehouse_name, tw.name AS to_warehouse_name,
              (SELECT count(*)::int FROM inventory_moves m WHERE m.transfer_id = t.id AND m.state <> 'cancelled') AS move_count
         FROM inventory_transfers t
         LEFT JOIN inventory_batches b ON b.id = t.batch_id
         LEFT JOIN inventory_warehouses fw ON fw.id = t.from_warehouse_id
         LEFT JOIN inventory_warehouses tw ON tw.id = t.to_warehouse_id
        WHERE ${where.join(' AND ')}
        ORDER BY t.scheduled_date NULLS LAST, t.created_at
        LIMIT 200`,
      params,
    );
    return { data };
  }

  async create(ctx: CatalogContext, dto: CreateBatchDto) {
    const { conn, scope } = await this.open(ctx);
    const picked = await this.visibleCandidates(conn, scope, [...new Set(dto.transfer_ids)]);
    const problem = batchProblem(picked);
    if (problem) throw new BadRequestException(problem);
    if (dto.responsible_user_id) await this.activeUser(conn, dto.responsible_user_id);
    const created = await this.insert(ctx, conn, picked, 'batch', {
      responsible_user_id: dto.responsible_user_id ?? null, scheduled_date: dto.scheduled_date ?? null, notes: (blankToNull(dto.notes) as string | null | undefined) ?? null,
    });
    return this.get(ctx, created);
  }

  /** A wave: the oldest ready transfers of the warehouse (and type or step) that are in no open batch. */
  async wave(ctx: CatalogContext, dto: CreateWaveDto) {
    const { conn, scope } = await this.open(ctx);
    await this.findVisible(conn, scope, 'inventory_warehouses', dto.warehouse_id, 'warehouse');
    if (dto.responsible_user_id) await this.activeUser(conn, dto.responsible_user_id);
    const params: unknown[] = [dto.warehouse_id, dto.transfer_type ?? null, dto.step ?? null];
    const where = [
      `t.state = 'ready' OR (t.state = 'draft' AND t.step IS NULL)`,
      `(t.batch_id IS NULL OR b.state NOT IN ('draft', 'in_progress'))`,
      `(CASE WHEN t.transfer_type IN ('receipt', 'return_in') THEN t.to_warehouse_id ELSE COALESCE(t.from_warehouse_id, t.to_warehouse_id) END) = $1`,
      '($2::text IS NULL OR t.transfer_type = $2)',
      '($3::text IS NULL OR t.step = $3)',
      `EXISTS (SELECT 1 FROM inventory_moves m WHERE m.transfer_id = t.id AND m.state <> 'cancelled')`,
    ].map((c, i) => (i === 0 ? `(${c})` : c));
    const f = this.scopeFilter(scope, 't', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const rows = (await conn.query(
      `${CANDIDATE_SQL} WHERE ${where.join(' AND ')} ORDER BY t.scheduled_date NULLS LAST, t.created_at, t.name LIMIT $${params.length + 1}`,
      [...params, waveSize(dto.max_transfers) * 5],
    )) as BatchCandidate[];
    // One kind per wave: the kind of the oldest transfer (its type and step), up to the size asked.
    const first = rows[0];
    if (!first) throw new BadRequestException('Nothing is ready to put in a wave in this warehouse');
    const same = rows.filter((r) => r.transfer_type === first.transfer_type && (r.step ?? null) === (first.step ?? null)).slice(0, waveSize(dto.max_transfers));
    const problem = batchProblem(same);
    if (problem) throw new BadRequestException(problem);
    const created = await this.insert(ctx, conn, same, 'wave', { responsible_user_id: dto.responsible_user_id ?? null, scheduled_date: null, notes: null });
    return this.get(ctx, created);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateBatchDto) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.openBatch(conn, scope, id);
    if (dto.responsible_user_id) await this.activeUser(conn, dto.responsible_user_id);
    const sets: string[] = [];
    const vals: unknown[] = [];
    if (dto.responsible_user_id !== undefined) { vals.push(dto.responsible_user_id); sets.push(`responsible_user_id = $${vals.length}`); }
    if (dto.scheduled_date !== undefined) { vals.push(dto.scheduled_date); sets.push(`scheduled_date = $${vals.length}`); }
    if (dto.notes !== undefined) { vals.push(blankToNull(dto.notes)); sets.push(`notes = $${vals.length}`); }
    if (sets.length) {
      vals.push(ctx.user?.sub ?? null, b.id);
      await conn.query(`UPDATE inventory_batches SET ${sets.join(', ')}, updated_by = $${vals.length - 1}, updated_at = now() WHERE id = $${vals.length}`, vals);
    }
    return this.get(ctx, id);
  }

  async addTransfers(ctx: CatalogContext, id: string, dto: AddBatchTransfersDto) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.openBatch(conn, scope, id);
    const current = (await conn.query(`${CANDIDATE_SQL} WHERE t.batch_id = $1 AND t.state <> 'cancelled'`, [b.id])) as BatchCandidate[];
    const adding = await this.visibleCandidates(conn, scope, [...new Set(dto.transfer_ids)].filter((x) => !current.some((c) => c.id === x)));
    const problem = batchProblem([...current.filter((c) => OPEN_TRANSFER_STATES.includes(c.state)), ...adding], String(b.id));
    if (problem) throw new BadRequestException(problem);
    if (adding.length) {
      await conn.query(`UPDATE inventory_transfers SET batch_id = $1, updated_at = now() WHERE id = ANY($2::uuid[])`, [b.id, adding.map((a) => a.id)]);
      await this.record(ctx, ENTITY_BATCH, String(b.id), 'updated', `${adding.map((a) => a.name).join(', ')} added to ${b.name}`);
    }
    return this.get(ctx, id);
  }

  async removeTransfer(ctx: CatalogContext, id: string, transferId: string) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.openBatch(conn, scope, id);
    const [t] = (await conn.query(`SELECT id, name, state FROM inventory_transfers WHERE id = $1 AND batch_id = $2`, [transferId, b.id])) as Row[];
    if (!t) throw new BadRequestException('That transfer is not in this batch');
    if (t.state === 'done') throw new BadRequestException(`${t.name} is done; it stays in the batch for the record`);
    await conn.query(`UPDATE inventory_transfers SET batch_id = NULL, updated_at = now() WHERE id = $1`, [transferId]);
    await this.record(ctx, ENTITY_BATCH, String(b.id), 'updated', `${t.name} removed from ${b.name}`);
    return this.get(ctx, id);
  }

  /** Start: every transfer of the batch that is not started yet is started. */
  async start(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.openBatch(conn, scope, id);
    const rows = (await conn.query(`SELECT id, name, state FROM inventory_transfers WHERE batch_id = $1 ORDER BY name`, [b.id])) as Row[];
    const failed: { name: string; message: string }[] = [];
    for (const t of rows.filter((r) => ['draft', 'ready'].includes(String(r.state)))) {
      try {
        await this.transfers.start(ctx, String(t.id));
      } catch (e) {
        failed.push({ name: String(t.name), message: (e as Error).message });
      }
    }
    await conn.query(`UPDATE inventory_batches SET state = 'in_progress', updated_by = $1, updated_at = now() WHERE id = $2`, [ctx.user?.sub ?? null, b.id]);
    await this.record(ctx, ENTITY_BATCH, String(b.id), 'updated', `${b.name} started`);
    return { ...(await this.get(ctx, id)), failed };
  }

  /**
   * Mark done: every open transfer is validated on its own (its own transaction and checks); the
   * ones that cannot be done are listed with the reason and stay in the batch. The batch is done
   * when every transfer in it is done.
   */
  async validate(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.openBatch(conn, scope, id);
    const rows = (await conn.query(`SELECT id, name, state FROM inventory_transfers WHERE batch_id = $1 ORDER BY name`, [b.id])) as Row[];
    const open = rows.filter((r) => OPEN_TRANSFER_STATES.includes(String(r.state)));
    if (!open.length) throw new BadRequestException(`${b.name} has no open transfers to mark done`);
    const done: string[] = [];
    const failed: { name: string; message: string }[] = [];
    for (const t of open) {
      try {
        const r = await this.transfers.validate(ctx, String(t.id)) as Row;
        // A delivery that picks first gets its Pick instead of moving stock: not done yet.
        if (r?.planned) failed.push({ name: String(t.name), message: `waits for ${(r.planned as Row).name}; do that step first` });
        else done.push(String(t.name));
      } catch (e) {
        failed.push({ name: String(t.name), message: (e as Error).message });
      }
    }
    const left = (await conn.query(
      `SELECT count(*)::int AS n FROM inventory_transfers WHERE batch_id = $1 AND state NOT IN ('done', 'cancelled')`, [b.id],
    ))[0];
    const finished = Number(left?.n ?? 0) === 0;
    await conn.query(
      `UPDATE inventory_batches SET state = $1::varchar, done_at = CASE WHEN $1::varchar = 'done' THEN now() ELSE done_at END, updated_by = $2, updated_at = now() WHERE id = $3`,
      [finished ? 'done' : 'in_progress', ctx.user?.sub ?? null, b.id],
    );
    await this.record(ctx, ENTITY_BATCH, String(b.id), 'updated',
      `${b.name}: ${done.length} done${failed.length ? `, ${failed.length} not done (${failed.map((x) => x.name).join(', ')})` : ''}`);
    return { ...(await this.get(ctx, id)), done, failed };
  }

  /** Cancel the batch: its open transfers are freed (not cancelled) for another batch or alone. */
  async cancel(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.openBatch(conn, scope, id);
    await conn.transaction(async (m: Queryable) => {
      await m.query(`UPDATE inventory_transfers SET batch_id = NULL, updated_at = now() WHERE batch_id = $1 AND state <> 'done'`, [b.id]);
      await m.query(`UPDATE inventory_batches SET state = 'cancelled', updated_by = $1, updated_at = now() WHERE id = $2`, [ctx.user?.sub ?? null, b.id]);
    });
    await this.record(ctx, ENTITY_BATCH, String(b.id), 'note', `${b.name} cancelled; its transfers are free again`);
    return this.get(ctx, id);
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────────

  private async insert(
    ctx: CatalogContext, conn: TenantConnection, transfers: BatchCandidate[], kind: 'batch' | 'wave',
    extra: { responsible_user_id: string | null; scheduled_date: string | null; notes: string | null },
  ): Promise<string> {
    const first = transfers[0] as BatchCandidate & { company_id?: string | null; branch_id?: string | null };
    const company = first.company_id ?? null;
    const id = await conn.transaction(async (m: Queryable) => {
      const name = await this.nextNumber(m, kind, company);
      const [row] = (await m.query(
        `INSERT INTO inventory_batches
           (name, kind, warehouse_id, transfer_type, step, responsible_user_id, scheduled_date, notes, company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)
         RETURNING id`,
        [name, kind, pickingWarehouse(first), first.transfer_type, first.step ?? null, extra.responsible_user_id, extra.scheduled_date, extra.notes,
          company, first.branch_id ?? null, ctx.user?.sub ?? null],
      )) as Row[];
      await m.query(`UPDATE inventory_transfers SET batch_id = $1, updated_at = now() WHERE id = ANY($2::uuid[])`, [row.id, transfers.map((t) => t.id)]);
      return { id: String(row.id), name };
    });
    await this.record(ctx, ENTITY_BATCH, id.id, 'created',
      `${kind === 'wave' ? 'Wave' : 'Batch'} ${id.name} created with ${transfers.map((t) => t.name).join(', ')}`);
    return id.id;
  }

  /** The transfers asked for, each visible in the scope (404 otherwise, never leaking another company's). */
  private async visibleCandidates(conn: Queryable, scope: Parameters<InventoryBase['scopeFilter']>[0], ids: string[]): Promise<BatchCandidate[]> {
    const out: BatchCandidate[] = [];
    for (const tid of ids) {
      await this.findVisible(conn, scope, 'inventory_transfers', tid, 'transfer');
      const [row] = (await conn.query(`${CANDIDATE_SQL} WHERE t.id = $1`, [tid])) as BatchCandidate[];
      if (row) out.push(row);
    }
    return out;
  }

  private async openBatch(conn: Queryable, scope: Parameters<InventoryBase['scopeFilter']>[0], id: string) {
    const b = await this.findVisible<Row & { company_id?: string | null; branch_id?: string | null }>(conn, scope, 'inventory_batches', id, 'batch');
    if (b.state === 'done') throw new BadRequestException(`${b.name} is done`);
    if (b.state === 'cancelled') throw new BadRequestException(`${b.name} is cancelled`);
    return b;
  }

  private async activeUser(conn: Queryable, id: string) {
    const [u] = await conn.query(`SELECT id FROM users WHERE id = $1 AND COALESCE(is_active, true)`, [id]);
    if (!u) throw new BadRequestException('That responsible user is not an active user');
  }

  private async describe(conn: Queryable, b: Row) {
    const [extra] = (await conn.query(
      `SELECT w.name AS warehouse_name, u.full_name AS responsible_name
         FROM (SELECT 1) one LEFT JOIN inventory_warehouses w ON w.id = $1 LEFT JOIN users u ON u.id = $2`,
      [b.warehouse_id ?? null, b.responsible_user_id ?? null],
    )) as Row[];
    const transfers = (await conn.query(
      `SELECT t.id, t.name, t.state, t.transfer_type, t.step, t.partner_name, t.origin, t.scheduled_date, t.previous_transfer_id,
              (SELECT count(*)::int FROM inventory_moves m WHERE m.transfer_id = t.id AND m.state <> 'cancelled') AS move_count
         FROM inventory_transfers t WHERE t.batch_id = $1 ORDER BY t.name`,
      [b.id],
    )) as Row[];
    const lines = (await conn.query(
      `SELECT m.id, m.product_id, p.name AS product_name, p.sku, m.lot_id, l.name AS lot_name, m.quantity,
              m.from_location_id, fl.code AS from_location_code, tl.code AS to_location_code, t.name AS transfer_name,
              pk.name AS package_name
         FROM inventory_moves m
         JOIN inventory_transfers t ON t.id = m.transfer_id
         JOIN products p ON p.id = m.product_id
         LEFT JOIN inventory_lots l ON l.id = m.lot_id
         LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
         LEFT JOIN inventory_locations tl ON tl.id = m.to_location_id
         LEFT JOIN inventory_packages pk ON pk.id = m.package_id
        WHERE t.batch_id = $1 AND t.state NOT IN ('done', 'cancelled') AND m.state IN ('draft', 'confirmed', 'assigned')
        ORDER BY fl.code NULLS LAST, p.name`,
      [b.id],
    )) as Row[];
    return {
      ...b,
      warehouse_name: extra?.warehouse_name ?? null,
      responsible_name: extra?.responsible_name ?? null,
      transfers,
      transfer_count: transfers.length,
      done_count: transfers.filter((t) => t.state === 'done').length,
      lines,
      pick_list: pickList(lines as unknown as PickLine[]),
    };
  }
}
