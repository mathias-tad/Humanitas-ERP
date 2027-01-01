import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ValuationClient, type ValuationMove } from '../inventory/valuation-client';
import type { CatalogContext } from '../../common/records/record-context';
import {
  assertBranchAssignable, assertCompanyAssignable, companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible,
  resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';
import { formatNumber } from '../invoicing/invoicing.rules';
import type {
  AllocationMethod, CancelLandedCostDto, CreateLandedCostDto, ListLandedCostsQueryDto, UpdateLandedCostDto,
} from './landed-costs.dto';

type Row = Record<string, unknown>;

const ENTITY = 'landed_cost';
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);
const today = () => new Date().toISOString().slice(0, 10);
const num = (v: unknown): number => (v === null || v === undefined || v === '' ? 0 : Number(v));

interface MoveRow {
  id: string;
  product_id: string;
  quantity: number;
  unit_cost: number;
  company_id: string | null;
  branch_id: string | null;
}

interface ProductWeightVolume {
  id: string;
  weight: number;
  volume: number;
}

/**
 * Landed costs: freight, insurance, customs duties and other charges allocated across receipt lines
 * to adjust product valuations (AGENTS.md rule 8 -- valuation calculation delegated to Python).
 *
 * Lifecycle: draft -> posted -> cancelled.
 * On posting: each cost line's amount is allocated pro-rata across the moves of the linked receipts,
 * adjustments are recorded, and the valuation engine is notified.
 */
@Injectable()
export class LandedCostsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly valuation: ValuationClient,
  ) {}

  // -- Plumbing ---------------------------------------------------------------

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private async findOne(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [row] = await conn.query(`SELECT * FROM inventory_landed_costs WHERE id = $1`, [id]);
    if (!row || !isVisible(scope, row.company_id as string | null, row.branch_id as string | null)) {
      throw new NotFoundException('That landed cost was not found');
    }
    return row;
  }

  private record(ctx: CatalogContext, id: string, eventType: 'created' | 'updated' | 'deleted' | 'stage_changed', summary: string, payload?: Record<string, unknown>) {
    return this.timeline.record(ctx.tenantId, {
      entityType: ENTITY, entityId: id, eventType, moduleKey: 'purchasing', summary, payload, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  /** The company's next landed cost number: LC/2027/00001. */
  private async nextNumber(conn: Queryable, companyId: string | null, date: string): Promise<string> {
    const year = Number(date.slice(0, 4));
    const [row] = await conn.query(
      `INSERT INTO invoice_sequences (kind, prefix, year, next_number, company_id)
       VALUES ('LC', COALESCE((SELECT s.prefix FROM invoice_sequences s WHERE s.kind = 'LC' AND s.company_id IS NULL AND s.year = 0 LIMIT 1), 'LC'), $1, 2, $2::uuid)
       ON CONFLICT (kind, year, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET next_number = invoice_sequences.next_number + 1, updated_at = now()
       RETURNING prefix, next_number - 1 AS n`,
      [year, companyId],
    );
    return formatNumber(String(row?.prefix ?? 'LC'), year, Number(row?.n ?? 1));
  }

  // -- Reading ----------------------------------------------------------------

  async list(ctx: CatalogContext, q: ListLandedCostsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.state ?? null, q.search ? `%${q.search.trim()}%` : null];
    const where = [
      '($1::text IS NULL OR lc.state = $1)',
      '($2::text IS NULL OR lc.name ILIKE $2 OR lc.notes ILIKE $2)',
    ];
    const f = companyFilter(scope, 'lc', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM inventory_landed_costs lc ${w}`, params);
    const data = await conn.query(
      `SELECT lc.id, lc.name, lc.state, lc.vendor_bill_id, lc.date, lc.allocation_method, lc.amount_total,
              lc.company_id, lc.branch_id, lc.posted_at, lc.cancelled_at, lc.created_at
         FROM inventory_landed_costs lc
         ${w}
        ORDER BY lc.created_at DESC, lc.name DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const lc = await this.findOne(conn, scope, id);
    return this.detail(conn, lc);
  }

  private async detail(conn: Queryable, lc: Row) {
    const lines = await conn.query(
      `SELECT * FROM inventory_landed_cost_lines WHERE landed_cost_id = $1 ORDER BY sequence, created_at`, [lc.id],
    );
    const receipts = await conn.query(
      `SELECT r.id, r.transfer_id, t.name AS transfer_name, t.state AS transfer_state
         FROM inventory_landed_cost_receipts r
         LEFT JOIN inventory_transfers t ON t.id = r.transfer_id
        WHERE r.landed_cost_id = $1 ORDER BY r.created_at`,
      [lc.id],
    );
    const adjustments = String(lc.state) === 'posted'
      ? await conn.query(
          `SELECT a.*, p.name AS product_name
             FROM inventory_landed_cost_adjustments a
             LEFT JOIN products p ON p.id = a.product_id
            WHERE a.landed_cost_id = $1 ORDER BY a.created_at`,
          [lc.id],
        )
      : [];
    return { ...lc, lines, receipts, adjustments };
  }

  // -- Writing ----------------------------------------------------------------

  async create(ctx: CatalogContext, dto: CreateLandedCostDto) {
    const { conn, scope } = await this.open(ctx);
    if (dto.company_id) assertCompanyAssignable(scope, dto.company_id);
    if (dto.branch_id) assertBranchAssignable(scope, dto.branch_id);
    const company = dto.company_id ?? defaultRecordCompany(scope) ?? null;
    const branch = dto.branch_id ?? defaultRecordBranch(scope) ?? null;
    const actor = ctx.user?.sub ?? null;
    const date = dto.date ?? today();
    const method = dto.allocation_method ?? 'by_value';

    const [lc] = await conn.query(
      `INSERT INTO inventory_landed_costs (vendor_bill_id, date, allocation_method, notes, company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING id`,
      [dto.vendor_bill_id ?? null, date, method, blank(dto.notes), company, branch, actor],
    );
    const id = String(lc.id);

    await this.writeLines(conn, id, dto.lines ?? []);
    await this.writeReceipts(conn, id, dto.receipt_ids ?? []);
    await this.refreshTotal(conn, id);
    await this.record(ctx, id, 'created', 'Landed cost created');
    return this.get(ctx, id);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateLandedCostDto) {
    const { conn, scope } = await this.open(ctx);
    const lc = await this.findOne(conn, scope, id);
    if (lc.state !== 'draft') throw new BadRequestException('Only draft landed costs can be edited');

    const sets: string[] = [];
    const params: unknown[] = [id];
    if (dto.vendor_bill_id !== undefined) { params.push(dto.vendor_bill_id ?? null); sets.push(`vendor_bill_id = $${params.length}`); }
    if (dto.date !== undefined) { params.push(dto.date); sets.push(`date = $${params.length}`); }
    if (dto.allocation_method !== undefined) { params.push(dto.allocation_method); sets.push(`allocation_method = $${params.length}`); }
    if (dto.notes !== undefined) { params.push(blank(dto.notes)); sets.push(`notes = $${params.length}`); }
    if (sets.length) {
      params.push(ctx.user?.sub ?? null);
      await conn.query(
        `UPDATE inventory_landed_costs SET ${sets.join(', ')}, updated_by = $${params.length}, updated_at = now() WHERE id = $1`,
        params,
      );
    }
    if (dto.lines !== undefined) await this.writeLines(conn, id, dto.lines);
    if (dto.receipt_ids !== undefined) await this.writeReceipts(conn, id, dto.receipt_ids);
    if (dto.lines !== undefined || dto.receipt_ids !== undefined) await this.refreshTotal(conn, id);
    await this.record(ctx, id, 'updated', 'Landed cost updated');
    return this.get(ctx, id);
  }

  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const lc = await this.findOne(conn, scope, id);
    if (lc.state === 'posted') throw new BadRequestException('A posted landed cost cannot be deleted; cancel it first');
    await conn.query(`DELETE FROM inventory_landed_costs WHERE id = $1`, [id]);
    await this.record(ctx, id, 'deleted', `Landed cost ${lc.name ?? '(draft)'} deleted`);
    return { id, deleted: true };
  }

  // -- Posting ----------------------------------------------------------------

  async post(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const lc = await this.findOne(conn, scope, id);
    if (lc.state !== 'draft') throw new BadRequestException('Only draft landed costs can be posted');

    const lines: Row[] = await conn.query(
      `SELECT * FROM inventory_landed_cost_lines WHERE landed_cost_id = $1 ORDER BY sequence`, [id],
    );
    if (!lines.length) throw new BadRequestException('Add at least one cost line before posting');

    const receiptRows: Row[] = await conn.query(
      `SELECT transfer_id FROM inventory_landed_cost_receipts WHERE landed_cost_id = $1`, [id],
    );
    if (!receiptRows.length) throw new BadRequestException('Add at least one receipt before posting');

    const transferIds = receiptRows.map((r) => String(r.transfer_id));

    // Gather all stock moves from the linked receipts
    const moves: MoveRow[] = (await conn.query(
      `SELECT m.id, m.product_id, m.quantity, m.unit_cost, m.company_id, m.branch_id
         FROM inventory_moves m
         JOIN inventory_transfers t ON t.id = m.transfer_id
        WHERE m.transfer_id = ANY($1::uuid[]) AND t.state = 'done' AND m.quantity > 0`,
      [transferIds],
    )).map((r: Record<string, unknown>) => ({
      id: String(r.id),
      product_id: String(r.product_id),
      quantity: num(r.quantity),
      unit_cost: num(r.unit_cost),
      company_id: r.company_id ? String(r.company_id) : null,
      branch_id: r.branch_id ? String(r.branch_id) : null,
    }));

    if (!moves.length) throw new BadRequestException('The selected receipts have no completed stock moves to allocate costs to');

    const method = String(lc.allocation_method ?? 'by_value') as AllocationMethod;

    // For weight/volume allocation, load product data
    let productData: Map<string, ProductWeightVolume> | null = null;
    if (method === 'by_weight' || method === 'by_volume') {
      const productIds = [...new Set(moves.map((m) => m.product_id))];
      const products: Row[] = await conn.query(
        `SELECT id, COALESCE(weight, 0) AS weight, COALESCE(volume, 0) AS volume FROM products WHERE id = ANY($1::uuid[])`,
        [productIds],
      );
      productData = new Map(products.map((p) => [String(p.id), { id: String(p.id), weight: num(p.weight), volume: num(p.volume) }]));
    }

    // Allocate each cost line across the moves
    const adjustments: { cost_line_id: string; move_id: string; product_id: string; original_value: number; additional_cost: number; new_cost: number }[] = [];
    const valuationMoves: ValuationMove[] = [];

    for (const line of lines) {
      const lineAmount = num(line.amount);
      if (lineAmount <= 0) continue;

      const shares = this.computeShares(moves, method, productData);
      const totalShare = shares.reduce((sum, s) => sum + s.share, 0);
      if (totalShare <= 0) continue;

      for (const { move, share } of shares) {
        const allocated = Math.round((lineAmount * share / totalShare) * 100) / 100;
        if (allocated <= 0) continue;
        const originalValue = move.quantity * move.unit_cost;
        const additionalPerUnit = move.quantity > 0 ? allocated / move.quantity : 0;
        adjustments.push({
          cost_line_id: String(line.id),
          move_id: move.id,
          product_id: move.product_id,
          original_value: Math.round(originalValue * 100) / 100,
          additional_cost: allocated,
          new_cost: Math.round((originalValue + allocated) * 100) / 100,
        });
        valuationMoves.push({
          move_id: move.id,
          product_id: move.product_id,
          quantity: move.quantity,
          unit_cost: additionalPerUnit,
          company_id: move.company_id,
          branch_id: move.branch_id,
        });
      }
    }

    const actor = ctx.user?.sub ?? null;
    const lcDate = String(lc.date ?? today());

    await conn.transaction(async (m: Queryable) => {
      // Assign the sequence number
      const name = await this.nextNumber(m, (lc.company_id as string | null) ?? null, lcDate);

      // Insert adjustments
      for (const adj of adjustments) {
        await m.query(
          `INSERT INTO inventory_landed_cost_adjustments (landed_cost_id, cost_line_id, move_id, product_id, original_value, additional_cost, new_cost)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [id, adj.cost_line_id, adj.move_id, adj.product_id, adj.original_value, adj.additional_cost, adj.new_cost],
        );
      }

      // Update state
      await m.query(
        `UPDATE inventory_landed_costs SET name = $2, state = 'posted', posted_at = now(), posted_by = $3, updated_by = $3, updated_at = now() WHERE id = $1`,
        [id, name, actor],
      );
    });

    // Notify valuation engine (best-effort, rule 8)
    if (valuationMoves.length) {
      await this.valuation.notify(ctx.tenantId, valuationMoves);
    }

    await this.record(ctx, id, 'stage_changed', `Landed cost posted with ${adjustments.length} adjustments across ${moves.length} moves`);
    return this.get(ctx, id);
  }

  // -- Cancellation -----------------------------------------------------------

  async cancel(ctx: CatalogContext, id: string, dto: CancelLandedCostDto) {
    const { conn, scope } = await this.open(ctx);
    const lc = await this.findOne(conn, scope, id);
    if (lc.state === 'cancelled') throw new BadRequestException('This landed cost is already cancelled');
    if (lc.state === 'draft') throw new BadRequestException('A draft landed cost does not need to be cancelled; delete it instead');

    const actor = ctx.user?.sub ?? null;
    await conn.query(
      `UPDATE inventory_landed_costs SET state = 'cancelled', cancelled_at = now(), cancel_reason = $2, updated_by = $3, updated_at = now() WHERE id = $1`,
      [id, blank(dto.reason), actor],
    );
    await this.record(ctx, id, 'stage_changed', `Landed cost ${lc.name ?? ''} cancelled${dto.reason ? `: ${dto.reason}` : ''}`);
    return this.get(ctx, id);
  }

  // -- Helpers ----------------------------------------------------------------

  private computeShares(moves: MoveRow[], method: AllocationMethod, productData: Map<string, ProductWeightVolume> | null): { move: MoveRow; share: number }[] {
    return moves.map((move) => {
      let share: number;
      switch (method) {
        case 'by_value':
          share = move.quantity * move.unit_cost;
          break;
        case 'by_quantity':
          share = move.quantity;
          break;
        case 'by_weight': {
          const pw = productData?.get(move.product_id);
          share = move.quantity * (pw?.weight ?? 0);
          break;
        }
        case 'by_volume': {
          const pv = productData?.get(move.product_id);
          share = move.quantity * (pv?.volume ?? 0);
          break;
        }
        case 'equal':
          share = 1;
          break;
        default:
          share = move.quantity * move.unit_cost;
      }
      return { move, share };
    });
  }

  private async writeLines(conn: Queryable, landedCostId: string, lines: { id?: string; name: string; cost_type: string; amount: number; vendor_bill_line_id?: string }[]) {
    const keep = lines.filter((l) => l.id).map((l) => l.id);
    await conn.query(`DELETE FROM inventory_landed_cost_lines WHERE landed_cost_id = $1 AND NOT (id = ANY($2::uuid[]))`, [landedCostId, keep]);
    for (const [i, l] of lines.entries()) {
      const values = [landedCostId, (i + 1) * 10, l.name, l.cost_type, l.amount, l.vendor_bill_line_id ?? null];
      if (l.id) {
        await conn.query(
          `UPDATE inventory_landed_cost_lines SET sequence = $2, name = $3, cost_type = $4, amount = $5, vendor_bill_line_id = $6, updated_at = now()
            WHERE id = $7 AND landed_cost_id = $1`,
          [...values, l.id],
        );
      } else {
        await conn.query(
          `INSERT INTO inventory_landed_cost_lines (landed_cost_id, sequence, name, cost_type, amount, vendor_bill_line_id)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          values,
        );
      }
    }
  }

  private async writeReceipts(conn: Queryable, landedCostId: string, receiptIds: string[]) {
    const keep = receiptIds.length ? receiptIds : [];
    await conn.query(`DELETE FROM inventory_landed_cost_receipts WHERE landed_cost_id = $1 AND NOT (transfer_id = ANY($2::uuid[]))`, [landedCostId, keep]);
    for (const transferId of receiptIds) {
      await conn.query(
        `INSERT INTO inventory_landed_cost_receipts (landed_cost_id, transfer_id)
         VALUES ($1, $2)
         ON CONFLICT (landed_cost_id, transfer_id) DO NOTHING`,
        [landedCostId, transferId],
      );
    }
  }

  private async refreshTotal(conn: Queryable, landedCostId: string) {
    await conn.query(
      `UPDATE inventory_landed_costs SET amount_total = COALESCE((SELECT sum(amount) FROM inventory_landed_cost_lines WHERE landed_cost_id = $1), 0), updated_at = now() WHERE id = $1`,
      [landedCostId],
    );
  }
}
