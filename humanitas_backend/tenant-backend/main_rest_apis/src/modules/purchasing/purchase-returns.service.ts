import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  assertBranchAssignable, assertCompanyAssignable, companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible,
  resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';
import { PURCHASE_RETURN_PERMISSIONS } from './purchasing.permissions';
import {
  PURCHASE_RETURN_STATE_LABELS, purchaseReturnActions, validateReturnInspection, type PurchaseReturnState,
} from './purchase-returns.rules';
import type {
  CancelPurchaseReturnDto, CreatePurchaseReturnDto, InspectPurchaseReturnDto,
  ListPurchaseReturnsQueryDto, ReturnLineDto, UpdatePurchaseReturnDto,
} from './purchase-returns.dto';
import { dayText } from '../../common/dates/day-text';
import { csvCell } from '../../common/records/csv';

type Row = Record<string, unknown>;
const ENTITY_TYPE = 'purchase_return';
const MODULE_KEY = 'purchasing';
const ADMIN_ROLES = ['owner', 'admin', 'administrator'];
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);
const today = () => new Date().toISOString().slice(0, 10);

@Injectable()
export class PurchaseReturnsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly hooks: ModuleHooksService,
  ) {}

  // ── Plumbing ───────────────────────────────────────────────────────────────────

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private can(ctx: CatalogContext, permission: string): boolean {
    const user = ctx.user;
    if (!user) return false;
    if (ADMIN_ROLES.includes(String(user.role ?? '').toLowerCase())) return true;
    const perms = user.permissions ?? [];
    return perms.includes('*') || perms.includes(permission);
  }

  private async findReturn(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [r] = await conn.query(
      `SELECT r.*, c.name AS vendor_name, rr.name AS reason_name FROM purchase_returns r
         LEFT JOIN contacts c ON c.id = r.vendor_id LEFT JOIN purchase_return_reasons rr ON rr.id = r.reason_id
        WHERE r.id = $1`,
      [id],
    );
    if (!r || !isVisible(scope, r.company_id as string | null, r.branch_id as string | null)) {
      throw new NotFoundException('That purchase return was not found');
    }
    return r;
  }

  private record(
    ctx: CatalogContext, id: string,
    eventType: 'created' | 'updated' | 'deleted' | 'stage_changed' | 'note',
    summary: string, payload?: Row,
  ) {
    return this.timeline.record(ctx.tenantId, {
      entityType: ENTITY_TYPE, entityId: id, eventType, moduleKey: MODULE_KEY,
      summary, payload, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  private async nextNumber(conn: Queryable, companyId: string | null, date: string): Promise<string> {
    const year = Number(date.slice(0, 4));
    const [row] = await conn.query(
      `INSERT INTO invoice_sequences (kind, prefix, year, next_number, company_id)
       VALUES ('RET', COALESCE((SELECT s.prefix FROM invoice_sequences s WHERE s.kind = 'RET' AND s.company_id IS NULL AND s.year = 0 LIMIT 1), 'RET'), $1, 2, $2::uuid)
       ON CONFLICT (kind, year, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET next_number = invoice_sequences.next_number + 1, updated_at = now()
       RETURNING prefix, next_number - 1 AS n`,
      [year, companyId],
    );
    const prefix = String(row?.prefix ?? 'RET').trim();
    const n = Number(row?.n ?? 1);
    return `${prefix}/${year}/${String(n).padStart(5, '0')}`;
  }

  private async vendor(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [c] = await conn.query(
      `SELECT id, name, legal_name, tin, vat_number, is_vendor, is_active, phone, email, company_id FROM contacts WHERE id = $1`,
      [id],
    );
    if (!c || !isVisible(scope, c.company_id as string | null)) throw new NotFoundException('That vendor was not found');
    if (c.is_active === false) throw new BadRequestException(`${c.name} is archived; restore the contact first`);
    return c;
  }

  // ── Reading ────────────────────────────────────────────────────────────────────

  async list(ctx: CatalogContext, q: ListPurchaseReturnsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.state ?? null,
      q.vendor_id ?? null,
      q.search ? `%${q.search.trim()}%` : null,
    ];
    const where = [
      '($1::text IS NULL OR r.state = $1)',
      '($2::uuid IS NULL OR r.vendor_id = $2)',
      '($3::text IS NULL OR r.name ILIKE $3 OR c.name ILIKE $3 OR r.reason_notes ILIKE $3)',
    ];
    const f = companyFilter(scope, 'r', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM purchase_returns r LEFT JOIN contacts c ON c.id = r.vendor_id ${w}`, params,
    );
    const data = await conn.query(
      `SELECT r.id, r.name, r.state, r.order_id, po.name AS order_name,
              r.vendor_id, c.name AS vendor_name,
              r.reason_id, rr.name AS reason_name, r.reason_notes,
              r.credit_note_id, cn.name AS credit_note_name,
              COALESCE(ls.line_count, 0)::int AS line_count,
              COALESCE(ls.amount_total, 0)::numeric AS amount_total,
              r.company_id, r.branch_id, r.created_at
         FROM purchase_returns r
         LEFT JOIN contacts c ON c.id = r.vendor_id
         LEFT JOIN purchase_return_reasons rr ON rr.id = r.reason_id
         LEFT JOIN purchase_orders po ON po.id = r.order_id
         LEFT JOIN vendor_bills cn ON cn.id = r.credit_note_id
         LEFT JOIN LATERAL (
           SELECT count(*)::int AS line_count,
                  sum(l.quantity * l.unit_price) AS amount_total
             FROM purchase_return_lines l WHERE l.return_id = r.id
         ) ls ON true
         ${w}
        ORDER BY r.created_at DESC, r.name DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return {
      data: (data as Row[]).map((r) => ({
        ...r,
        state_label: PURCHASE_RETURN_STATE_LABELS[r.state as PurchaseReturnState] ?? r.state,
      })),
      meta: { page, limit, total },
    };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findReturn(conn, scope, id);
    return this.detail(ctx, conn, r);
  }

  private async detail(ctx: CatalogContext, conn: Queryable, r: Row) {
    const lines: Row[] = await conn.query(
      `SELECT l.*, p.name AS product_name, p.sku, u.name AS uom_name
         FROM purchase_return_lines l
         LEFT JOIN products p ON p.id = l.product_id
         LEFT JOIN uoms u ON u.id = l.uom_id
        WHERE l.return_id = $1
        ORDER BY l.sequence, l.created_at`,
      [r.id],
    );
    const [extra] = await conn.query(
      `SELECT c.name AS vendor_name, c.phone AS vendor_phone, c.email AS vendor_email,
              c.tin AS vendor_tin, c.vat_number AS vendor_vat_number,
              rr.name AS reason_name, rr.code AS reason_code, rr.requires_inspection,
              ab.full_name AS approved_by_name, ib.full_name AS inspected_by_name,
              cb.full_name AS completed_by_name, cn.name AS credit_note_name,
              po.name AS order_name, tr.name AS transfer_name, tr.state AS transfer_state
         FROM (SELECT 1) one
         LEFT JOIN contacts c ON c.id = $1
         LEFT JOIN purchase_return_reasons rr ON rr.id = $2
         LEFT JOIN users ab ON ab.id = $3
         LEFT JOIN users ib ON ib.id = $4
         LEFT JOIN users cb ON cb.id = $5
         LEFT JOIN vendor_bills cn ON cn.id = $6
         LEFT JOIN purchase_orders po ON po.id = $7
         LEFT JOIN inventory_transfers tr ON tr.id = $8`,
      [r.vendor_id ?? null, r.reason_id ?? null, r.approved_by ?? null,
       r.inspected_by ?? null, r.completed_by ?? null, r.credit_note_id ?? null,
       r.order_id ?? null, r.transfer_id ?? null],
    );
    const needsInspection = extra?.requires_inspection === true;
    return {
      ...r,
      ...(extra ?? {}),
      lines,
      needs_inspection: needsInspection,
      state_label: PURCHASE_RETURN_STATE_LABELS[r.state as PurchaseReturnState] ?? r.state,
      actions: purchaseReturnActions(r.state as PurchaseReturnState, needsInspection, (p) => this.can(ctx, p)),
    };
  }

  async timelineFor(ctx: CatalogContext, id: string, opts: { limit?: number; before?: string }) {
    const { conn, scope } = await this.open(ctx);
    await this.findReturn(conn, scope, id);
    return this.timeline.list(ctx.tenantId, ENTITY_TYPE, id, opts);
  }

  async exportCsv(ctx: CatalogContext, q: ListPurchaseReturnsQueryDto): Promise<string> {
    const { data } = await this.list(ctx, { ...q, page: 1, limit: 200 });
    const head = ['Number', 'Vendor', 'Reason', 'Notes', 'State', 'Created'];
    const rows = (data as Row[]).map((r) => [
      r.name, r.vendor_name, r.reason_name ?? '', r.reason_notes ?? '',
      PURCHASE_RETURN_STATE_LABELS[r.state as PurchaseReturnState] ?? r.state,
      r.created_at ? dayText(r.created_at as string) : '',
    ]);
    return [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
  }

  async listReasons(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = ['rr.is_active = true'];
    const f = companyFilter(scope, 'rr', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    return conn.query(
      `SELECT rr.id, rr.code, rr.name, rr.requires_inspection
         FROM purchase_return_reasons rr
        WHERE ${where.join(' AND ')}
        ORDER BY rr.name`,
      params,
    );
  }

  // ── Writing ────────────────────────────────────────────────────────────────────

  async create(ctx: CatalogContext, dto: CreatePurchaseReturnDto) {
    const { conn, scope } = await this.open(ctx);
    const vendor = await this.vendor(conn, scope, dto.vendor_id);
    if (dto.order_id) {
      const [order] = await conn.query(`SELECT id FROM purchase_orders WHERE id = $1`, [dto.order_id]);
      if (!order) throw new BadRequestException('That purchase order was not found');
    }
    const company = defaultRecordCompany(scope) ?? null;
    const branch = defaultRecordBranch(scope);
    const actor = ctx.user?.sub ?? null;

    const created = await conn.transaction(async (m: Queryable) => {
      const name = await this.nextNumber(m, company, today());
      const [r] = await m.query(
        `INSERT INTO purchase_returns
           (name, order_id, vendor_id, reason_id, reason_notes,
            company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)
         RETURNING id, name`,
        [name, dto.order_id ?? null, vendor.id, dto.reason_id ?? null,
         blank(dto.reason_notes), company, branch, actor],
      );
      await this.writeLines(m, String(r.id), dto.lines);
      return r;
    });

    await this.record(ctx, String(created.id), 'created', `Purchase return ${created.name} created for ${vendor.name}`, { lines: dto.lines.length });
    return this.get(ctx, String(created.id));
  }

  async update(ctx: CatalogContext, id: string, dto: UpdatePurchaseReturnDto) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findReturn(conn, scope, id);
    if (r.state !== 'draft') {
      throw new BadRequestException(`${r.name} is ${PURCHASE_RETURN_STATE_LABELS[r.state as PurchaseReturnState] ?? r.state}; only drafts can be edited`);
    }
    if (dto.vendor_id) await this.vendor(conn, scope, dto.vendor_id);

    await conn.transaction(async (m: Queryable) => {
      await m.query(
        `UPDATE purchase_returns
         SET vendor_id = COALESCE($2, vendor_id), reason_id = COALESCE($3, reason_id),
             reason_notes = $4, updated_by = $5, updated_at = now()
         WHERE id = $1`,
        [id, dto.vendor_id ?? null, dto.reason_id ?? null,
         dto.reason_notes !== undefined ? blank(dto.reason_notes) : r.reason_notes,
         ctx.user?.sub ?? null],
      );
      if (dto.lines) await this.writeLines(m, id, dto.lines);
    });

    await this.record(ctx, id, 'updated', `${r.name} updated`);
    return this.get(ctx, id);
  }

  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findReturn(conn, scope, id);
    if (r.state !== 'draft') {
      throw new BadRequestException(`Only draft returns can be deleted; ${r.name} is ${PURCHASE_RETURN_STATE_LABELS[r.state as PurchaseReturnState] ?? r.state}`);
    }
    await conn.query(`DELETE FROM purchase_returns WHERE id = $1`, [id]);
    await this.record(ctx, id, 'deleted', `${r.name} deleted`);
    return { id, deleted: true };
  }

  // ── State transitions ──────────────────────────────────────────────────────────

  async approve(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findReturn(conn, scope, id);
    if (r.state !== 'draft') {
      throw new BadRequestException(`${r.name} is ${PURCHASE_RETURN_STATE_LABELS[r.state as PurchaseReturnState] ?? r.state}; only drafts can be approved`);
    }
    const actor = ctx.user?.sub ?? null;
    await conn.query(
      `UPDATE purchase_returns SET state = 'approved', approved_by = $2, approved_at = now(), updated_by = $2, updated_at = now()
       WHERE id = $1`,
      [id, actor],
    );
    await this.record(ctx, id, 'stage_changed', `${r.name} approved`);
    return this.get(ctx, id);
  }

  /**
   * Send the goods back to the vendor: Inventory (through the Purchasing-Inventory bridge) makes the
   * return transfer out of the order's warehouse; validating it there takes the goods out of stock and
   * lowers the order's received quantities.
   */
  async receive(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findReturn(conn, scope, id);
    if (r.state !== 'approved') {
      throw new BadRequestException(`${r.name} is ${PURCHASE_RETURN_STATE_LABELS[r.state as PurchaseReturnState] ?? r.state}; only approved returns can be sent to the vendor`);
    }
    const lines: Row[] = await conn.query(
      `SELECT l.product_id, COALESCE(p.name, l.name) AS name, l.quantity FROM purchase_return_lines l
         LEFT JOIN products p ON p.id = l.product_id WHERE l.return_id = $1 ORDER BY l.sequence, l.created_at`,
      [id],
    );
    await this.hooks.notify('purchase.return.send', {
      tenantId: ctx.tenantId, ctx, conn,
      ret: { id, name: String(r.name), vendor_id: String(r.vendor_id), vendor_name: String(r.vendor_name ?? ''), order_id: (r.order_id as string | null) ?? null,
        company_id: (r.company_id as string | null) ?? null, branch_id: (r.branch_id as string | null) ?? null },
      lines: lines.filter((l) => l.product_id).map((l) => ({ product_id: String(l.product_id), name: String(l.name ?? ''), quantity: Number(l.quantity) })),
    });
    const [t] = await conn.query(
      `SELECT t.name FROM purchase_returns r JOIN inventory_transfers t ON t.id = r.transfer_id WHERE r.id = $1`, [id],
    ).catch(() => []);
    await conn.query(`UPDATE purchase_return_lines SET received_qty = quantity, updated_at = now() WHERE return_id = $1`, [id]);
    await conn.query(
      `UPDATE purchase_returns SET state = 'received', updated_by = $2, updated_at = now() WHERE id = $1`,
      [id, ctx.user?.sub ?? null],
    );
    await this.record(ctx, id, 'stage_changed', t
      ? `${r.name} sent to the vendor: validate return transfer ${t.name} in Inventory when the goods leave`
      : `${r.name} sent to the vendor (no stock moved: no stocked products or no warehouse)`);
    return this.get(ctx, id);
  }

  async inspect(ctx: CatalogContext, id: string, dto: InspectPurchaseReturnDto) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findReturn(conn, scope, id);
    if (r.state !== 'received') {
      throw new BadRequestException(`${r.name} must be in "Goods Received" state before inspection`);
    }

    const storedLines: Row[] = await conn.query(
      `SELECT id, received_qty FROM purchase_return_lines WHERE return_id = $1`, [id],
    );
    const storedMap = new Map(storedLines.map((l) => [String(l.id), Number(l.received_qty)]));

    const inspectionInput = dto.lines.map((l) => ({
      id: l.id,
      received_qty: storedMap.get(l.id) ?? 0,
      restock_qty: Number(l.restock_qty),
      scrap_qty: Number(l.scrap_qty),
    }));

    const validation = validateReturnInspection(inspectionInput);
    if (!validation.ok) throw new BadRequestException(validation.error);

    const actor = ctx.user?.sub ?? null;
    await conn.transaction(async (m: Queryable) => {
      for (const l of dto.lines) {
        await m.query(
          `UPDATE purchase_return_lines SET restock_qty = $2, scrap_qty = $3, updated_at = now()
           WHERE id = $1 AND return_id = $4`,
          [l.id, Number(l.restock_qty), Number(l.scrap_qty), id],
        );
      }
      await m.query(
        `UPDATE purchase_returns SET state = 'inspected', inspection_notes = $2,
                inspected_by = $3, inspected_at = now(), updated_by = $3, updated_at = now()
         WHERE id = $1`,
        [id, blank(dto.inspection_notes), actor],
      );
    });

    await this.record(ctx, id, 'stage_changed', `${r.name} inspection completed`);
    return this.get(ctx, id);
  }

  /**
   * Complete the return once its goods have left: Invoicing (through the Purchasing-Invoicing bridge)
   * drafts the vendor credit note from the order's posted bill for what the vendor accepted (the
   * quantity sent back when nothing was checked). Post the note from Vendor bills.
   */
  async complete(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findReturn(conn, scope, id);
    if (r.state !== 'received' && r.state !== 'inspected') {
      throw new BadRequestException(`${r.name} must be sent to the vendor before it is completed`);
    }
    if (r.credit_note_id) throw new BadRequestException(`${r.name} already has a credit note`);
    if (r.transfer_id) {
      const [t] = await conn.query(`SELECT name, state FROM inventory_transfers WHERE id = $1`, [r.transfer_id]);
      if (t && t.state !== 'done') throw new BadRequestException(`Validate return transfer ${t.name} in Inventory first: the goods have not left yet`);
    }
    const lines: Row[] = await conn.query(
      `SELECT product_id, quantity, received_qty, restock_qty FROM purchase_return_lines WHERE return_id = $1 ORDER BY sequence, created_at`, [id],
    );
    const credited = lines.map((l) => ({
      product_id: (l.product_id as string | null) ?? null,
      quantity: Number(r.state === 'inspected' ? l.restock_qty ?? 0 : l.received_qty ?? l.quantity ?? 0),
    })).filter((l) => l.quantity > 0);
    if (credited.length) {
      await this.hooks.notify('purchase.return.completed', {
        tenantId: ctx.tenantId, ctx, conn,
        ret: { id, name: String(r.name), vendor_id: String(r.vendor_id), order_id: (r.order_id as string | null) ?? null,
          reason: (r.reason_name as string | null) ?? (r.reason_notes as string | null) ?? null },
        lines: credited,
      });
    }
    const [after] = await conn.query(
      `SELECT r.credit_note_id, b.name FROM purchase_returns r LEFT JOIN vendor_bills b ON b.id = r.credit_note_id WHERE r.id = $1`, [id],
    );
    const actor = ctx.user?.sub ?? null;
    await conn.query(
      `UPDATE purchase_returns SET state = 'done', completed_at = now(), completed_by = $2, updated_by = $2, updated_at = now() WHERE id = $1`,
      [id, actor],
    );
    await this.record(ctx, id, 'stage_changed', after?.credit_note_id
      ? `${r.name} completed: a draft credit note was made from the order's bill; post it in Vendor bills`
      : `${r.name} completed with no credit note: ${credited.length ? "the order has no posted bill yet, so its next bill is for what was kept" : 'the vendor accepted nothing'}`);
    return this.get(ctx, id);
  }

  async cancel(ctx: CatalogContext, id: string, dto: CancelPurchaseReturnDto) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findReturn(conn, scope, id);
    if (r.state === 'done') throw new BadRequestException(`${r.name} is completed and cannot be cancelled`);
    if (r.state === 'cancel') throw new BadRequestException(`${r.name} is already cancelled`);
    if (r.transfer_id) {
      const [t] = await conn.query(`SELECT name, state FROM inventory_transfers WHERE id = $1`, [r.transfer_id]);
      if (t?.state === 'done') throw new BadRequestException(`The goods of ${r.name} already left (${t.name}); complete the return instead`);
      if (t && t.state !== 'cancel') throw new BadRequestException(`Cancel return transfer ${t.name} in Inventory first`);
    }

    await conn.query(
      `UPDATE purchase_returns SET state = 'cancel', cancel_reason = $2, cancelled_at = now(),
              updated_by = $3, updated_at = now()
       WHERE id = $1`,
      [id, blank(dto.reason), ctx.user?.sub ?? null],
    );
    await this.record(ctx, id, 'stage_changed', `${r.name} cancelled${dto.reason ? `: ${dto.reason}` : ''}`);
    return this.get(ctx, id);
  }

  async setDraft(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findReturn(conn, scope, id);
    if (r.state !== 'cancel') throw new BadRequestException(`${r.name} is not cancelled`);

    await conn.query(
      `UPDATE purchase_returns SET state = 'draft', transfer_id = NULL, approved_by = NULL, approved_at = NULL,
              inspected_by = NULL, inspected_at = NULL, inspection_notes = NULL,
              cancelled_at = NULL, cancel_reason = NULL, completed_at = NULL, completed_by = NULL,
              updated_by = $2, updated_at = now()
       WHERE id = $1`,
      [id, ctx.user?.sub ?? null],
    );
    await conn.query(
      `UPDATE purchase_return_lines SET received_qty = 0, restock_qty = 0, scrap_qty = 0, updated_at = now()
       WHERE return_id = $1`,
      [id],
    );
    await this.record(ctx, id, 'stage_changed', `${r.name} set back to draft`);
    return this.get(ctx, id);
  }

  // ── Helpers ────────────────────────────────────────────────────────────────────

  private async writeLines(m: Queryable, returnId: string, lines: ReturnLineDto[]) {
    const keep = lines.filter((l) => l.id).map((l) => l.id);
    await m.query(
      `DELETE FROM purchase_return_lines WHERE return_id = $1 AND NOT (id = ANY($2::uuid[]))`,
      [returnId, keep],
    );
    for (const [i, l] of lines.entries()) {
      const values = [
        returnId, (i + 1) * 10, l.product_id ?? null, String(l.name ?? '').trim(),
        Number(l.quantity), l.uom_id ?? null, Number(l.unit_price ?? 0), l.tax_code ?? null,
      ];
      if (l.id) {
        await m.query(
          `UPDATE purchase_return_lines
           SET sequence = $2, product_id = $3, name = $4, quantity = $5, uom_id = $6,
               unit_price = $7, tax_code = $8, updated_at = now()
           WHERE id = $9 AND return_id = $1`,
          [...values, l.id],
        );
      } else {
        await m.query(
          `INSERT INTO purchase_return_lines
             (return_id, sequence, product_id, name, quantity, uom_id, unit_price, tax_code)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          values,
        );
      }
    }
  }
}
