import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import { companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible, resolveCompanyScope, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import { InvoicesService } from '../invoicing/invoices.service';
import {
  maxRefundableAmount,
  maxReturnableQty,
  RETURN_REASONS,
  RETURN_RESOLUTIONS,
  round2,
  round4,
  validateInspectionLines,
  withinReturnWindow,
  type ReturnReason,
  type ReturnResolution,
} from './sales-returns.rules';
import { dayText } from '../../common/dates/day-text';

type Row = Record<string, any>;
type Conn = Queryable & { transaction: <T>(fn: (m: Queryable) => Promise<T>) => Promise<T> };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isoDay = (d = new Date()) => d.toISOString().slice(0, 10);

export interface CreateReturnLineInput {
  sale_order_line_id?: string | null;
  invoice_line_id?: string | null;
  product_id: string;
  product_name?: string;
  quantity: number;
  unit_price?: number;
}

export interface CreateReturnInput {
  customer_id: string;
  sale_order_id?: string | null;
  invoice_id?: string | null;
  reason: ReturnReason;
  reason_note?: string | null;
  lines: CreateReturnLineInput[];
}

export interface InspectReturnInput {
  lines: Array<{
    id: string;
    received_qty?: number;
    restock_qty: number;
    scrap_qty: number;
    replace_qty: number;
  }>;
}

export interface ResolveReturnInput {
  resolution_type: ReturnResolution;
  payment_mode?: string;
  reference?: string;
  refund_date?: string;
  amount?: number;
  reason?: string;
}

export interface ListReturnsQuery {
  state?: string;
  customer_id?: string;
  reason?: string;
  sale_order_id?: string;
  invoice_id?: string;
  search?: string;
  page?: number;
  limit?: number;
}

/**
 * Customer Returns (RMA), Inspection, Refunds & Store Credit (featureslist §4).
 * Uses only Sales, Invoicing, Products & Contacts tables; communicates with Inventory
 * exclusively through ModuleHooksService (`sale.return_approved`, `sale.return_inspected`).
 * Every query applies companyFilter with ONE uuid[] parameter (rule 16).
 */
@Injectable()
export class SalesReturnsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly hooks: ModuleHooksService,
    private readonly invoices: InvoicesService,
  ) {}

  private async open(ctx: CatalogContext): Promise<{ conn: Conn; scope: CompanyScope }> {
    const conn = (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as Conn;
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private applyScope(scope: CompanyScope, alias: string, params: unknown[], where: string[]) {
    const f = companyFilter(scope, alias, params.length + 1);
    if (f) {
      params.push(f.param);
      where.push(f.sql);
    }
  }

  private async nextRmaNumber(conn: Queryable, companyId: string | null, day: string): Promise<string> {
    const year = Number(day.slice(0, 4)) || new Date().getUTCFullYear();
    const [row] = await conn.query(
      `INSERT INTO sales_return_sequences (company_id, year, next_number)
       VALUES ($1, $2, 2)
       ON CONFLICT (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), year)
       DO UPDATE SET next_number = sales_return_sequences.next_number + 1
       RETURNING next_number - 1 AS seq`,
      [companyId, year],
    );
    const seq = Number(row?.seq ?? 1);
    return `RMA/${year}/${String(seq).padStart(5, '0')}`;
  }

  private async settingsFor(conn: Queryable, companyId: string | null): Promise<{ return_window_days: number; return_approval_required: boolean }> {
    let s: Row | undefined;
    if (companyId) s = (await conn.query(`SELECT return_window_days, return_approval_required FROM sales_settings WHERE company_id = $1 LIMIT 1`, [companyId]))[0];
    if (!s) s = (await conn.query(`SELECT return_window_days, return_approval_required FROM sales_settings WHERE company_id IS NULL LIMIT 1`))[0];
    return {
      return_window_days: Number(s?.return_window_days ?? 0),
      return_approval_required: s?.return_approval_required !== undefined ? Boolean(s.return_approval_required) : true,
    };
  }

  async list(ctx: CatalogContext, q: ListReturnsQuery) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = ['1=1'];
    this.applyScope(scope, 'r', params, where);
    if (q.state) { params.push(q.state); where.push(`r.state = $${params.length}`); }
    if (q.customer_id) { params.push(q.customer_id); where.push(`r.customer_id = $${params.length}`); }
    if (q.reason) { params.push(q.reason); where.push(`r.reason = $${params.length}`); }
    if (q.sale_order_id) { params.push(q.sale_order_id); where.push(`r.sale_order_id = $${params.length}`); }
    if (q.invoice_id) { params.push(q.invoice_id); where.push(`r.invoice_id = $${params.length}`); }
    if (q.search?.trim()) {
      params.push(`%${q.search.trim()}%`);
      where.push(`(r.name ILIKE $${params.length} OR r.customer_name ILIKE $${params.length} OR COALESCE(so.name, '') ILIKE $${params.length})`);
    }
    const limit = Math.min(Math.max(Number(q.limit) || 40, 1), 200);
    const page = Math.max(Math.floor(Number(q.page) || 1), 1);
    const w = `WHERE ${where.join(' AND ')}`;
    const [countRow] = await conn.query(
      `SELECT COUNT(*)::int AS total FROM sales_returns r LEFT JOIN sales_orders so ON so.id = r.sale_order_id ${w}`,
      params,
    );
    const data = await conn.query(
      `SELECT r.*, so.name AS order_name, inv.name AS invoice_name, cn.name AS credit_note_name,
              (SELECT COALESCE(SUM(l.quantity), 0)::float8 FROM sales_return_lines l WHERE l.return_id = r.id) AS total_qty
       FROM sales_returns r
       LEFT JOIN sales_orders so ON so.id = r.sale_order_id
       LEFT JOIN invoices inv ON inv.id = r.invoice_id
       LEFT JOIN invoices cn ON cn.id = r.credit_note_id
       ${w}
       ORDER BY r.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total: Number(countRow?.total ?? 0) } };
  }

  async get(ctx: CatalogContext, id: string) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid return id');
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [id];
    const where = ['r.id = $1'];
    this.applyScope(scope, 'r', params, where);
    const [rma] = await conn.query(
      `SELECT r.*, so.name AS order_name, inv.name AS invoice_name, cn.name AS credit_note_name, cn.state AS credit_note_state, cn.amount_residual::float8 AS credit_note_residual
       FROM sales_returns r
       LEFT JOIN sales_orders so ON so.id = r.sale_order_id
       LEFT JOIN invoices inv ON inv.id = r.invoice_id
       LEFT JOIN invoices cn ON cn.id = r.credit_note_id
       WHERE ${where.join(' AND ')}`,
      params,
    );
    if (!rma) throw new NotFoundException('Return authorization (RMA) not found');
    const lines = await conn.query(
      `SELECT l.*, p.sku
       FROM sales_return_lines l
       LEFT JOIN products p ON p.id = l.product_id
       WHERE l.return_id = $1
       ORDER BY l.created_at ASC`,
      [id],
    );
    return { ...rma, lines };
  }

  async create(ctx: CatalogContext, body: CreateReturnInput) {
    if (!body?.customer_id || !UUID_RE.test(body.customer_id)) throw new BadRequestException('A valid customer_id is required');
    if (!RETURN_REASONS.includes(body.reason)) throw new BadRequestException('Invalid return reason');
    if (!Array.isArray(body.lines) || body.lines.length === 0) throw new BadRequestException('At least one return line is required');

    const { conn, scope } = await this.open(ctx);
    let companyId = defaultRecordCompany(scope);
    let branchId = defaultRecordBranch(scope);

    const [customer] = await conn.query(`SELECT id, name, company_id, branch_id FROM contacts WHERE id = $1`, [body.customer_id]);
    if (!customer || !isVisible(scope, customer.company_id, customer.branch_id)) throw new NotFoundException('Customer not found');

    let originDate: string | null = null;
    if (body.sale_order_id) {
      const [order] = await conn.query(
        `SELECT id, customer_id, confirmed_at, order_date, company_id, branch_id FROM sales_orders WHERE id = $1`,
        [body.sale_order_id],
      );
      if (!order || !isVisible(scope, order.company_id, order.branch_id)) throw new NotFoundException('Sales order not found');
      if (String(order.customer_id) !== body.customer_id) {
        throw new BadRequestException('Sales order does not belong to this customer');
      }
      originDate = order.confirmed_at ?? order.order_date ?? null;
      // The return belongs to the company and branch of what it returns, not to the user's default.
      companyId = order.company_id ?? null;
      branchId = order.branch_id ?? null;
    }
    if (body.invoice_id) {
      const [inv] = await conn.query(
        `SELECT id, customer_id, invoice_date, state, amount_total, company_id, branch_id FROM invoices WHERE id = $1`,
        [body.invoice_id],
      );
      if (!inv || !isVisible(scope, inv.company_id, inv.branch_id)) throw new NotFoundException('Invoice not found');
      if (String(inv.customer_id) !== body.customer_id) {
        throw new BadRequestException('Invoice does not belong to this customer');
      }
      if (inv.state !== 'posted') throw new BadRequestException('Returns can only reference a posted invoice');
      originDate = originDate ?? inv.invoice_date ?? null;
      if (!body.sale_order_id) {
        companyId = inv.company_id ?? null;
        branchId = inv.branch_id ?? null;
      }
    }
    const settings = await this.settingsFor(conn, companyId);

    const todayStr = isoDay();
    if (!withinReturnWindow(originDate, todayStr, settings.return_window_days)) {
      throw new BadRequestException(`This order/invoice is outside the ${settings.return_window_days}-day return window`);
    }

    // Validate line consistency, product matching, server-derived unit_price, and returnable quantities
    const resolvedLines: Array<CreateReturnLineInput & { product_name: string; unit_price: number }> = [];
    for (const l of body.lines) {
      if (!l.product_id || !UUID_RE.test(l.product_id)) throw new BadRequestException('A valid product_id is required on every return line');
      const qty = Number(l.quantity);
      if (!Number.isFinite(qty) || qty <= 0) throw new BadRequestException('Return quantity must be greater than zero');

      let linkedPrice: number | null = null;
      let linkedName: string | null = null;

      if (l.sale_order_line_id) {
        if (!body.sale_order_id) throw new BadRequestException('sale_order_id is required when linking sale_order_line_id');
        const [sol] = await conn.query(
          `SELECT id, order_id, product_id, name, qty_delivered, unit_price FROM sales_order_lines WHERE id = $1`,
          [l.sale_order_line_id],
        );
        if (!sol || String(sol.order_id) !== body.sale_order_id) {
          throw new BadRequestException('Linked sales order line does not belong to this sales order');
        }
        if (String(sol.product_id) !== l.product_id) {
          throw new BadRequestException('Return line product does not match the linked sales order line');
        }
        linkedPrice = round2(Number(sol.unit_price ?? 0));
        linkedName = sol.name ?? null;
        // A done return transfer already lowered qty_delivered (and moved its RMA to received), so subtract only
        // returns not yet received back that way. Sales never reads Inventory tables (rule 30).
        const [prev] = await conn.query(
          `SELECT COALESCE(SUM(rl.quantity), 0)::float8 AS returned
           FROM sales_return_lines rl
           JOIN sales_returns r ON r.id = rl.return_id
           WHERE rl.sale_order_line_id = $1
             AND r.state <> 'cancelled'
             AND NOT (r.return_transfer_id IS NOT NULL AND r.state IN ('received', 'inspected', 'done'))`,
          [l.sale_order_line_id],
        );
        const limit = maxReturnableQty(Number(sol?.qty_delivered ?? 0), Number(prev?.returned ?? 0));
        if (qty > limit + 0.0001) {
          throw new BadRequestException(`Cannot return ${qty}; at most ${limit} delivered unit(s) remain returnable`);
        }
      }

      if (l.invoice_line_id) {
        if (!body.invoice_id) throw new BadRequestException('invoice_id is required when linking invoice_line_id');
        const [il] = await conn.query(
          `SELECT id, invoice_id, product_id, name, quantity, unit_price FROM invoice_lines WHERE id = $1`,
          [l.invoice_line_id],
        );
        if (!il || String(il.invoice_id) !== body.invoice_id) {
          throw new BadRequestException('Linked invoice line does not belong to this invoice');
        }
        if (String(il.product_id) !== l.product_id) {
          throw new BadRequestException('Return line product does not match the linked invoice line');
        }
        linkedPrice = round2(Number(il.unit_price ?? 0));
        linkedName = linkedName ?? il.name ?? null;
        const [prev] = await conn.query(
          `SELECT COALESCE(SUM(rl.quantity), 0)::float8 AS returned
           FROM sales_return_lines rl JOIN sales_returns r ON r.id = rl.return_id
           WHERE rl.invoice_line_id = $1 AND r.state <> 'cancelled'`,
          [l.invoice_line_id],
        );
        const limit = maxReturnableQty(Number(il?.quantity ?? 0), Number(prev?.returned ?? 0));
        if (qty > limit + 0.0001) {
          throw new BadRequestException(`Cannot return ${qty}; at most ${limit} invoiced unit(s) remain returnable`);
        }
      }

      const [prod] = await conn.query(`SELECT id, name, sales_price, company_id, branch_id FROM products WHERE id = $1`, [l.product_id]);
      if (!prod || !isVisible(scope, prod.company_id, prod.branch_id)) throw new NotFoundException('Product not found');
      const productName = l.product_name?.trim() || linkedName || prod.name || '';
      const unitPrice = linkedPrice !== null ? linkedPrice : round2(Number(prod.sales_price ?? 0));
      resolvedLines.push({ ...l, product_name: productName, unit_price: unitPrice });
    }

    const name = await this.nextRmaNumber(conn, companyId, todayStr);
    const [created] = await conn.query(
      `INSERT INTO sales_returns
         (name, state, customer_id, customer_name, sale_order_id, invoice_id, reason, reason_note, company_id, branch_id, created_by, updated_by)
       VALUES ($1, 'draft', $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)
       RETURNING *`,
      [name, customer.id, customer.name ?? '', body.sale_order_id ?? null, body.invoice_id ?? null, body.reason, body.reason_note?.trim() || null,
        companyId ?? customer.company_id ?? null, branchId ?? customer.branch_id ?? null, ctx.user?.sub ?? null],
    );

    for (const l of resolvedLines) {
      await conn.query(
        `INSERT INTO sales_return_lines
           (return_id, sale_order_line_id, invoice_line_id, product_id, product_name, quantity, unit_price, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [created.id, l.sale_order_line_id ?? null, l.invoice_line_id ?? null, l.product_id, l.product_name, round4(Number(l.quantity)), l.unit_price,
          created.company_id, created.branch_id],
      );
    }

    await this.timeline.record(ctx.tenantId, {
      entityType: 'sale_return', entityId: created.id, eventType: 'created', moduleKey: 'sales',
      summary: `RMA ${name} created (${body.reason})`, actorId: ctx.user?.sub, client: ctx.client,
    });

    if (!settings.return_approval_required) {
      return this.approve(ctx, created.id);
    }
    return this.get(ctx, created.id);
  }

  async approve(ctx: CatalogContext, id: string) {
    const rma = await this.get(ctx, id);
    if (rma.state !== 'draft') throw new BadRequestException('Only draft returns can be approved');
    const conn = (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as Conn;
    await conn.transaction(async (m) => {
      const [updated] = await m.query(
        `UPDATE sales_returns SET state = 'approved', approved_at = now(), approved_by = $2, updated_by = $2, updated_at = now()
          WHERE id = $1 AND state = 'draft' RETURNING id`,
        [id, ctx.user?.sub ?? null],
      );
      if (!updated) throw new ConflictException('This RMA was already approved or changed');
      await this.hooks.notify('sale.return_approved', {
        tenantId: ctx.tenantId,
        ctx,
        conn: m as any,
        rma: {
          id: rma.id,
          name: rma.name,
          customer_id: rma.customer_id,
          customer_name: rma.customer_name,
          sale_order_id: rma.sale_order_id ?? null,
          company_id: rma.company_id ?? null,
          branch_id: rma.branch_id ?? null,
        },
        lines: (rma.lines as Row[]).map((l) => ({ id: l.id, product_id: l.product_id, quantity: Number(l.quantity) })),
      });
    });
    return this.get(ctx, id);
  }

  async receive(ctx: CatalogContext, id: string, receivedMap?: Record<string, number>) {
    const rma = await this.get(ctx, id);
    if (rma.state !== 'approved') throw new BadRequestException('Only approved returns can be marked received');
    const conn = (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as Conn;
    if (rma.return_transfer_id) {
      throw new BadRequestException(`The goods come back through the return transfer for ${rma.name}: validate it in Inventory`);
    }
    await conn.transaction(async (m) => {
      const [updated] = await m.query(
        `UPDATE sales_returns SET state = 'received', received_at = now(), updated_by = $2, updated_at = now()
          WHERE id = $1 AND state = 'approved' RETURNING id`,
        [id, ctx.user?.sub ?? null],
      );
      if (!updated) throw new ConflictException('This RMA was already received or changed');
      for (const l of rma.lines as Row[]) {
        const qty = receivedMap?.[l.id] !== undefined ? round4(Number(receivedMap[l.id])) : round4(Number(l.quantity));
        if (qty < 0 || qty > Number(l.quantity) + 0.0001) {
          throw new BadRequestException(`Received quantity for ${l.product_name} must be between 0 and ${l.quantity}`);
        }
        await m.query(`UPDATE sales_return_lines SET received_qty = $2 WHERE id = $1`, [l.id, qty]);
      }
    });
    return this.get(ctx, id);
  }

  async inspect(ctx: CatalogContext, id: string, body: InspectReturnInput) {
    const rma = await this.get(ctx, id);
    if (rma.state !== 'received') throw new BadRequestException('Only received returns can be inspected');
    const byId = new Map((rma.lines as Row[]).map((l) => [String(l.id), l]));
    const checkInput = (body.lines ?? []).map((l) => ({
      id: l.id,
      received_qty: l.received_qty !== undefined ? Number(l.received_qty) : Number(byId.get(l.id)?.received_qty ?? byId.get(l.id)?.quantity ?? 0),
      restock_qty: Number(l.restock_qty || 0),
      scrap_qty: Number(l.scrap_qty || 0),
      replace_qty: Number(l.replace_qty || 0),
    }));
    const valid = validateInspectionLines(checkInput);
    if (!valid.ok) throw new BadRequestException(valid.error);

    const conn = (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as Conn;
    await conn.transaction(async (m) => {
      const [updated] = await m.query(
        `UPDATE sales_returns SET state = 'inspected', inspected_at = now(), inspected_by = $2, updated_by = $2, updated_at = now()
          WHERE id = $1 AND state = 'received' RETURNING id`,
        [id, ctx.user?.sub ?? null],
      );
      if (!updated) throw new ConflictException('This RMA was already inspected or changed');
      for (const l of checkInput) {
        await m.query(
          `UPDATE sales_return_lines SET received_qty = $2, restock_qty = $3, scrap_qty = $4, replace_qty = $5 WHERE id = $1 AND return_id = $6`,
          [l.id, l.received_qty, l.restock_qty, l.scrap_qty, l.replace_qty, id],
        );
      }
      const refusal = await this.hooks.veto('sale.return_inspected', {
        tenantId: ctx.tenantId,
        ctx,
        conn: m as any,
        rma: {
          id: rma.id,
          name: rma.name,
          customer_id: rma.customer_id,
          customer_name: rma.customer_name,
          sale_order_id: rma.sale_order_id ?? null,
          return_transfer_id: rma.return_transfer_id ?? null,
          company_id: rma.company_id ?? null,
          branch_id: rma.branch_id ?? null,
        },
        lines: checkInput.map((l) => ({
          id: l.id,
          product_id: String(byId.get(l.id)?.product_id ?? ''),
          restock_qty: l.restock_qty,
          scrap_qty: l.scrap_qty,
          replace_qty: l.replace_qty,
        })),
        reason: rma.reason,
      });
      if (refusal) throw new BadRequestException(refusal);
    });
    return this.get(ctx, id);
  }

  async resolve(ctx: CatalogContext, id: string, body: ResolveReturnInput) {
    if (!RETURN_RESOLUTIONS.includes(body.resolution_type)) throw new BadRequestException('Invalid resolution_type');
    const rma = await this.get(ctx, id);
    if (rma.state !== 'inspected') throw new BadRequestException('Inspect the returned goods before resolving the RMA');
    const conn = (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as Conn;
    const rmaLines = rma.lines as Row[];

    let creditNoteId: string | null = rma.credit_note_id ?? null;
    let refundAmount = round2(Number(body.amount ?? 0));
    const paymentMode = body.resolution_type === 'store_credit' ? 'Store Credit' : body.payment_mode ?? 'CASH';
    const refundDate = body.refund_date ?? isoDay();

    const totalCreditedValue = round2(
      rmaLines.reduce((sum, l) => sum + (Number(l.restock_qty ?? 0) + Number(l.scrap_qty ?? 0)) * Number(l.unit_price ?? 0), 0),
    );
    const totalReplaceQty = rmaLines.reduce((sum, l) => sum + Number(l.replace_qty ?? 0), 0);

    if (body.resolution_type === 'replacement') {
      if (totalReplaceQty <= 0) {
        throw new BadRequestException('Replacement resolution requires at least one unit marked for replacement during inspection');
      }
      // The replacement delivery is made below, in the same transaction that closes the return.
    } else if (body.resolution_type === 'credit_note' || body.resolution_type === 'refund' || body.resolution_type === 'store_credit') {
      if (body.resolution_type === 'credit_note' && !rma.invoice_id) {
        throw new BadRequestException('A posted invoice is required to issue a credit note');
      }

      if (rma.invoice_id && !creditNoteId) {
        const [inv] = await conn.query(`SELECT id, amount_total FROM invoices WHERE id = $1`, [rma.invoice_id]);
        const [prevCr] = await conn.query(
          `SELECT COALESCE(SUM(amount_total), 0)::float8 AS credited FROM invoices WHERE reversed_invoice_id = $1 AND document_type = 'CRE' AND state <> 'cancel'`,
          [rma.invoice_id],
        );
        const maxRef = maxRefundableAmount(Number(inv?.amount_total ?? 0), Number(prevCr?.credited ?? 0));
        if (refundAmount > 0 && refundAmount > maxRef + 0.01) {
          throw new BadRequestException(`Refund amount (${refundAmount.toFixed(2)}) exceeds creditable balance (${maxRef.toFixed(2)})`);
        }
        const cnLines = rmaLines
          .filter((l) => l.invoice_line_id && Number(l.restock_qty ?? 0) + Number(l.scrap_qty ?? 0) > 0)
          .map((l) => ({ line_id: String(l.invoice_line_id), quantity: round4(Number(l.restock_qty ?? 0) + Number(l.scrap_qty ?? 0)) }));
        if (!cnLines.length) {
          throw new BadRequestException('No restocked or scrapped invoice line quantities to credit');
        }
        const note = (await this.invoices.creditNote(ctx, rma.invoice_id, {
          reason: body.reason || `RMA ${rma.name}: ${rma.reason}`,
          invoice_date: refundDate,
          lines: cnLines,
        })) as Row;
        creditNoteId = String(note.id);
        await this.invoices.post(ctx, creditNoteId);
        await conn.query(`UPDATE sales_returns SET credit_note_id = $2, updated_at = now() WHERE id = $1`, [id, creditNoteId]);
        refundAmount = refundAmount || round2(Number(note.amount_total ?? 0));
      }

      if (body.resolution_type === 'refund' || body.resolution_type === 'store_credit') {
        if (!creditNoteId) {
          if (body.resolution_type === 'store_credit') {
            if (rma.sale_order_id) {
              const [existingInv] = await conn.query(
                `SELECT id FROM invoices WHERE source_model = 'sale_order' AND source_id = $1 AND state <> 'cancel' LIMIT 1`,
                [rma.sale_order_id],
              );
              if (existingInv) {
                throw new BadRequestException('This order has an invoice; link the invoice to issue a credit note and store credit');
              }
            }
            const amountToCredit = refundAmount > 0 ? refundAmount : totalCreditedValue;
            if (amountToCredit <= 0 || amountToCredit > totalCreditedValue + 0.01) {
              throw new BadRequestException(`Store credit amount (${amountToCredit.toFixed(2)}) must be between 0.01 and ${totalCreditedValue.toFixed(2)}`);
            }
            refundAmount = amountToCredit;
            await conn.query(
              `INSERT INTO customer_store_credits (customer_id, amount, source_type, source_id, reference, note, company_id, branch_id, created_by)
               VALUES ($1, $2, 'rma_refund', $3, $4, $5, $6, $7, $8)`,
              [rma.customer_id, refundAmount, rma.id, body.reference ?? rma.name, `Store credit from ${rma.name}`, rma.company_id, rma.branch_id, ctx.user?.sub ?? null],
            );
          } else {
            throw new BadRequestException('A posted invoice or credit note is required to register a cash/bank refund');
          }
        } else {
          if (!(refundAmount > 0)) {
            // A retry after a failed refund: the credit note exists; refund what it still owes.
            const [cn] = await conn.query(`SELECT amount_residual FROM invoices WHERE id = $1`, [creditNoteId]);
            refundAmount = round2(Number(cn?.amount_residual ?? 0));
            if (!(refundAmount > 0)) throw new BadRequestException('The credit note for this return is already refunded');
          }
          await this.invoices.registerPayment(ctx, creditNoteId, {
            amount: refundAmount,
            payment_date: refundDate,
            payment_mode: paymentMode,
            transaction_number: body.reference ?? rma.name,
            memo: `Refund for ${rma.name}`,
          });
        }
      }
    }

    await conn.transaction(async (m) => {
      const [done] = await m.query(
        `UPDATE sales_returns
         SET state = 'done', resolution_type = $2, credit_note_id = $3, refund_payment_mode = $4,
             refund_reference = $5, refund_date = $6, refund_amount = $7, done_at = now(), updated_by = $8, updated_at = now()
         WHERE id = $1 AND state = 'inspected' RETURNING id`,
        [id, body.resolution_type, creditNoteId, paymentMode, body.reference ?? null, refundDate, refundAmount, ctx.user?.sub ?? null],
      );
      if (!done) throw new ConflictException('This RMA was already resolved or changed');
      if (body.resolution_type === 'replacement') {
        await this.hooks.notify('sale.return_resolved', {
          tenantId: ctx.tenantId,
          ctx,
          conn: m as any,
          rma: {
            id: rma.id,
            name: rma.name,
            customer_id: rma.customer_id,
            customer_name: rma.customer_name,
            sale_order_id: rma.sale_order_id ?? null,
            company_id: rma.company_id ?? null,
            branch_id: rma.branch_id ?? null,
          },
          lines: rmaLines.map((l) => ({
            id: l.id,
            product_id: String(l.product_id),
            replace_qty: Number(l.replace_qty ?? 0),
          })),
        });
      }
    });
    return this.get(ctx, id);
  }

  async cancel(ctx: CatalogContext, id: string) {
    const rma = await this.get(ctx, id);
    if (['done', 'cancelled'].includes(rma.state)) throw new BadRequestException(`Cannot cancel an RMA in state ${rma.state}`);
    const conn = (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as Conn;
    await conn.transaction(async (m) => {
      const [cancelled] = await m.query(
        `UPDATE sales_returns SET state = 'cancelled', cancelled_at = now(), updated_by = $2, updated_at = now()
          WHERE id = $1 AND state NOT IN ('done', 'cancelled') RETURNING id`,
        [id, ctx.user?.sub ?? null],
      );
      if (!cancelled) throw new ConflictException('This RMA was already completed or cancelled');
      if (rma.return_transfer_id) {
        const refusal = await this.hooks.veto('sale.return_cancelled', {
          tenantId: ctx.tenantId,
          ctx,
          conn: m as any,
          rma: { id: rma.id, name: rma.name, return_transfer_id: rma.return_transfer_id },
        });
        if (refusal) throw new BadRequestException(refusal);
      }
    });
    return this.get(ctx, id);
  }

  async exportCsv(ctx: CatalogContext, q: ListReturnsQuery): Promise<string> {
    const header = ['RMA', 'Customer', 'Order', 'Invoice', 'Reason', 'State', 'Qty', 'Resolution', 'Refund Amount', 'Created'];
    const lines = [header.map(csvCell).join(',')];
    for (let page = 1; page <= 500; page++) {
      const res = await this.list(ctx, { ...q, page, limit: 200 });
      const rows = res.data as Row[];
      for (const r of rows) {
        lines.push(
          [r.name, r.customer_name, r.order_name ?? '', r.invoice_name ?? '', r.reason, r.state, r.total_qty ?? 0, r.resolution_type ?? '', Number(r.refund_amount ?? 0).toFixed(2), dayText(r.created_at)]
            .map(csvCell)
            .join(','),
        );
      }
      if (rows.length < 200) break;
    }
    return lines.join('\n');
  }
}
