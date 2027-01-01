import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ApprovalsService } from '../approvals/approvals.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  assertBranchAssignable, assertCompanyAssignable, companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible,
  resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';
import { REQUISITION_PERMISSIONS, PURCHASE_PERMISSIONS } from './purchasing.permissions';
import type {
  CancelRequisitionDto, CreateRequisitionDto, ListRequisitionsQueryDto,
  RejectRequisitionDto, RequisitionLineDto, UpdateRequisitionDto,
} from './purchase-requisitions.dto';
import type { CreatePurchaseOrderDto, PurchaseLineDto } from './purchasing.dto';
import { PurchaseOrdersService } from './purchasing.service';
import { dayText } from '../../common/dates/day-text';
import { csvCell } from '../../common/records/csv';

type Row = Record<string, unknown>;
const ENTITY_TYPE = 'purchase_requisition';
const MODULE_KEY = 'purchasing';
const ADMIN_ROLES = ['owner', 'admin', 'administrator'];
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);
const today = () => new Date().toISOString().slice(0, 10);

const STATE_LABELS: Record<string, string> = {
  draft: 'Draft',
  to_approve: 'To Approve',
  approved: 'Approved',
  rejected: 'Rejected',
  done: 'Done',
  cancel: 'Cancelled',
};

/**
 * Purchase requisitions: internal requests that go through the general-purpose approval workflow
 * before being converted into purchase orders. The flow is:
 *
 *   draft -> to_approve -> approved / rejected -> done (converted to PO)
 *                                               -> cancel
 *
 * Scope (rule 16): requisitions belong to a company and branch; only the requester or people with
 * view_purchase_requisitions see them.
 */
@Injectable()
export class PurchaseRequisitionsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly approvals: ApprovalsService,
    private readonly purchaseOrders: PurchaseOrdersService,
  ) {}

  // ── Plumbing ───────────────────────────────────────────────────────────────────

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  /** Owners, Administrators and '*' hold every permission. */
  private can(ctx: CatalogContext, permission: string): boolean {
    const user = ctx.user;
    if (!user) return false;
    if (ADMIN_ROLES.includes(String(user.role ?? '').toLowerCase())) return true;
    const perms = user.permissions ?? [];
    return perms.includes('*') || perms.includes(permission);
  }

  private async findRequisition(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [r] = await conn.query(`SELECT * FROM purchase_requisitions WHERE id = $1`, [id]);
    if (!r || !isVisible(scope, r.company_id as string | null, r.branch_id as string | null)) {
      throw new NotFoundException('That purchase requisition was not found');
    }
    return r;
  }

  private record(
    ctx: CatalogContext,
    id: string,
    eventType: 'created' | 'updated' | 'deleted' | 'stage_changed' | 'note',
    summary: string,
    payload?: Row,
  ) {
    return this.timeline.record(ctx.tenantId, {
      entityType: ENTITY_TYPE, entityId: id, eventType, moduleKey: MODULE_KEY,
      summary, payload, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  /** Next PR number from the invoice_sequences table (kind = 'PR'). */
  private async nextNumber(conn: Queryable, companyId: string | null, date: string): Promise<string> {
    const year = Number(date.slice(0, 4));
    const [row] = await conn.query(
      `INSERT INTO invoice_sequences (kind, prefix, year, next_number, company_id)
       VALUES ('PR', COALESCE((SELECT s.prefix FROM invoice_sequences s WHERE s.kind = 'PR' AND s.company_id IS NULL AND s.year = 0 LIMIT 1), 'PR'), $1, 2, $2::uuid)
       ON CONFLICT (kind, year, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET next_number = invoice_sequences.next_number + 1, updated_at = now()
       RETURNING prefix, next_number - 1 AS n`,
      [year, companyId],
    );
    const prefix = String(row?.prefix ?? 'PR').trim();
    const n = Number(row?.n ?? 1);
    return `${prefix}/${year}/${String(n).padStart(5, '0')}`;
  }

  /** Compute the estimated total from lines. */
  private estimatedTotal(lines: RequisitionLineDto[]): number {
    return lines.reduce((sum, l) => sum + Number(l.quantity ?? 0) * Number(l.estimated_price ?? 0), 0);
  }

  // ── Reading ────────────────────────────────────────────────────────────────────

  async list(ctx: CatalogContext, q: ListRequisitionsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.state ?? null,
      q.requester_id ?? null,
      q.search ? `%${q.search.trim()}%` : null,
    ];
    const where = [
      '($1::text IS NULL OR r.state = $1)',
      '($2::uuid IS NULL OR r.requester_id = $2)',
      '($3::text IS NULL OR r.name ILIKE $3 OR r.requester_name ILIKE $3 OR r.description ILIKE $3)',
    ];
    const f = companyFilter(scope, 'r', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM purchase_requisitions r ${w}`, params);
    const data = await conn.query(
      `SELECT r.id, r.name, r.state, r.requester_id, r.requester_name, r.department,
              r.description, r.priority, r.required_date, r.amount_estimated, r.currency,
              r.approval_request_id, r.purchase_order_id, r.approved_by, r.approved_at,
              r.rejected_by, r.rejected_at, r.reject_reason, r.cancelled_at, r.cancel_reason,
              r.company_id, r.branch_id, r.created_at
         FROM purchase_requisitions r
         ${w}
        ORDER BY r.created_at DESC, r.name DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return {
      data: (data as Row[]).map((r) => ({ ...r, state_label: STATE_LABELS[r.state as string] ?? r.state })),
      meta: { page, limit, total },
    };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findRequisition(conn, scope, id);
    return this.detail(ctx, conn, r);
  }

  private async detail(ctx: CatalogContext, conn: Queryable, r: Row) {
    const lines: Row[] = await conn.query(
      `SELECT l.*, p.name AS product_name, p.sku, u.name AS uom_name
         FROM purchase_requisition_lines l
         LEFT JOIN products p ON p.id = l.product_id
         LEFT JOIN uoms u ON u.id = l.uom_id
        WHERE l.requisition_id = $1
        ORDER BY l.sequence, l.created_at`,
      [r.id],
    );
    // Fetch approval status if we have an approval_request_id
    let approval: Row | null = null;
    if (r.approval_request_id) {
      const [ar] = await conn.query(
        `SELECT id, status, current_step_order, total_steps, workflow_type FROM approval_requests WHERE id = $1`,
        [r.approval_request_id],
      );
      approval = ar ?? null;
    }
    // Fetch extra user names
    const [extra] = await conn.query(
      `SELECT ab.full_name AS approved_by_name, rb.full_name AS rejected_by_name
         FROM (SELECT 1) one
         LEFT JOIN users ab ON ab.id = $1
         LEFT JOIN users rb ON rb.id = $2`,
      [r.approved_by ?? null, r.rejected_by ?? null],
    );
    return {
      ...r,
      ...(extra ?? {}),
      lines,
      approval,
      state_label: STATE_LABELS[r.state as string] ?? r.state,
    };
  }

  async timelineFor(ctx: CatalogContext, id: string, opts: { limit?: number; before?: string }) {
    const { conn, scope } = await this.open(ctx);
    await this.findRequisition(conn, scope, id);
    return this.timeline.list(ctx.tenantId, ENTITY_TYPE, id, opts);
  }

  async exportCsv(ctx: CatalogContext, q: ListRequisitionsQueryDto): Promise<string> {
    const { data } = await this.list(ctx, { ...q, page: 1, limit: 200 });
    const head = ['Number', 'Requester', 'Department', 'Description', 'Priority', 'Required date', 'Estimated amount', 'Currency', 'State'];
    const rows = (data as Row[]).map((r) => [
      r.name, r.requester_name, r.department ?? '', r.description ?? '',
      r.priority, r.required_date ? dayText(r.required_date as string) : '',
      r.amount_estimated, r.currency, STATE_LABELS[r.state as string] ?? r.state,
    ]);
    return [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
  }

  // ── Writing ────────────────────────────────────────────────────────────────────

  async create(ctx: CatalogContext, dto: CreateRequisitionDto) {
    const { conn, scope } = await this.open(ctx);
    if (dto.company_id) assertCompanyAssignable(scope, dto.company_id);
    if (dto.branch_id) assertBranchAssignable(scope, dto.branch_id);

    const company = dto.company_id ?? defaultRecordCompany(scope) ?? null;
    const branch = dto.branch_id ?? defaultRecordBranch(scope);
    const actor = ctx.user?.sub ?? null;
    const requesterName = ctx.user?.email ?? 'Unknown';

    // Look up requester's full_name from users table
    let fullName = requesterName;
    if (actor) {
      const [u] = await conn.query(`SELECT full_name FROM users WHERE id = $1`, [actor]);
      if (u?.full_name) fullName = String(u.full_name);
    }

    const amount = this.estimatedTotal(dto.lines);
    const priority = dto.priority && ['low', 'normal', 'urgent'].includes(dto.priority) ? dto.priority : 'normal';

    const created = await conn.transaction(async (m: Queryable) => {
      const name = await this.nextNumber(m, company, today());
      const [r] = await m.query(
        `INSERT INTO purchase_requisitions
           (name, state, requester_id, requester_name, department, description, priority,
            required_date, amount_estimated, currency, notes, company_id, branch_id, created_by, updated_by)
         VALUES ($1, 'draft', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $2, $2)
         RETURNING id, name`,
        [name, actor, fullName, blank(dto.department), blank(dto.description), priority,
         dto.required_date ?? null, amount, 'ETB', blank(dto.notes), company, branch],
      );
      await this.writeLines(m, String(r.id), dto.lines);
      return r;
    });

    await this.record(ctx, String(created.id), 'created', `Purchase requisition ${created.name} created`, { lines: dto.lines.length });
    return this.get(ctx, String(created.id));
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateRequisitionDto) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findRequisition(conn, scope, id);
    if (r.state !== 'draft') {
      throw new BadRequestException(`${r.name} is ${STATE_LABELS[r.state as string] ?? r.state}; only drafts can be edited`);
    }

    const amount = this.estimatedTotal(dto.lines);
    const priority = dto.priority && ['low', 'normal', 'urgent'].includes(dto.priority) ? dto.priority : (r.priority as string);

    await conn.transaction(async (m: Queryable) => {
      await m.query(
        `UPDATE purchase_requisitions
         SET description = $2, department = $3, priority = $4, required_date = $5,
             amount_estimated = $6, notes = $7, updated_by = $8, updated_at = now()
         WHERE id = $1`,
        [id, blank(dto.description), blank(dto.department), priority,
         dto.required_date ?? r.required_date ?? null, amount, blank(dto.notes), ctx.user?.sub ?? null],
      );
      await this.writeLines(m, id, dto.lines);
    });

    await this.record(ctx, id, 'updated', `${r.name} updated`, { lines: dto.lines.length });
    return this.get(ctx, id);
  }

  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findRequisition(conn, scope, id);
    if (r.state !== 'draft') {
      throw new BadRequestException(`Only draft requisitions can be deleted; ${r.name} is ${STATE_LABELS[r.state as string] ?? r.state}`);
    }
    await conn.query(`DELETE FROM purchase_requisitions WHERE id = $1`, [id]);
    await this.record(ctx, id, 'deleted', `${r.name} deleted`);
    return { id, deleted: true };
  }

  // ── State transitions ──────────────────────────────────────────────────────────

  /** Submit a draft for approval through the general-purpose approvals engine. */
  async submit(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findRequisition(conn, scope, id);
    if (r.state !== 'draft') {
      throw new BadRequestException(`${r.name} is ${STATE_LABELS[r.state as string] ?? r.state}; only drafts can be submitted`);
    }
    const lines: Row[] = await conn.query(
      `SELECT id FROM purchase_requisition_lines WHERE requisition_id = $1`, [id],
    );
    if (!lines.length) throw new BadRequestException('Add at least one line before submitting');

    const actor = ctx.user?.sub ?? null;
    const requesterName = r.requester_name as string;

    // Submit through the general-purpose approval workflow
    const approvalResult = await this.approvals.submitRequest(ctx.tenantId, {
      workflow_type: 'purchase_requisition',
      entity_type: ENTITY_TYPE,
      entity_id: id,
      title: `${r.name}: ${r.description ?? 'Purchase requisition'}`,
      amount: Number(r.amount_estimated ?? 0),
      currency: String(r.currency ?? 'ETB'),
      submitter_id: actor ?? undefined,
      submitter_name: requesterName,
      company_id: r.company_id as string | undefined,
      branch_id: r.branch_id as string | undefined,
      department: r.department as string | undefined,
    });

    await conn.query(
      `UPDATE purchase_requisitions SET state = 'to_approve', approval_request_id = $2, updated_by = $3, updated_at = now() WHERE id = $1`,
      [id, approvalResult.id, actor],
    );

    await this.record(ctx, id, 'stage_changed', `${r.name} submitted for approval`);
    return this.get(ctx, id);
  }

  /** Approve a requisition that is awaiting approval. */
  async approve(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findRequisition(conn, scope, id);
    if (r.state !== 'to_approve') {
      throw new BadRequestException(`${r.name} is not waiting for approval`);
    }

    const actor = ctx.user?.sub ?? null;
    const userName = ctx.user?.email ?? 'Approver';

    // Look up user's full_name
    let fullName = userName;
    if (actor) {
      const [u] = await conn.query(`SELECT full_name FROM users WHERE id = $1`, [actor]);
      if (u?.full_name) fullName = String(u.full_name);
    }

    // Decide through the approvals engine
    if (r.approval_request_id) {
      await this.approvals.decideRequest(
        ctx.tenantId,
        String(r.approval_request_id),
        { id: actor ?? '', name: fullName, role: ctx.user?.role ?? 'reviewer' },
        { action: 'approved' as const, comments: 'Approved' },
      );
    }

    await conn.query(
      `UPDATE purchase_requisitions
       SET state = 'approved', approved_by = $2, approved_at = now(), updated_by = $2, updated_at = now()
       WHERE id = $1`,
      [id, actor],
    );

    await this.record(ctx, id, 'stage_changed', `${r.name} approved by ${fullName}`);
    return this.get(ctx, id);
  }

  /** Reject a requisition that is awaiting approval. */
  async reject(ctx: CatalogContext, id: string, dto: RejectRequisitionDto) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findRequisition(conn, scope, id);
    if (r.state !== 'to_approve') {
      throw new BadRequestException(`${r.name} is not waiting for approval`);
    }

    const actor = ctx.user?.sub ?? null;
    const userName = ctx.user?.email ?? 'Reviewer';

    let fullName = userName;
    if (actor) {
      const [u] = await conn.query(`SELECT full_name FROM users WHERE id = $1`, [actor]);
      if (u?.full_name) fullName = String(u.full_name);
    }

    // Decide through the approvals engine
    if (r.approval_request_id) {
      await this.approvals.decideRequest(
        ctx.tenantId,
        String(r.approval_request_id),
        { id: actor ?? '', name: fullName, role: ctx.user?.role ?? 'reviewer' },
        { action: 'rejected' as const, comments: blank(dto.reason) as string | undefined },
      );
    }

    await conn.query(
      `UPDATE purchase_requisitions
       SET state = 'rejected', rejected_by = $2, rejected_at = now(), reject_reason = $3,
           updated_by = $2, updated_at = now()
       WHERE id = $1`,
      [id, actor, blank(dto.reason)],
    );

    await this.record(ctx, id, 'stage_changed', `${r.name} rejected by ${fullName}${dto.reason ? `: ${dto.reason}` : ''}`);
    return this.get(ctx, id);
  }

  /** Cancel a requisition (any state except done). */
  async cancel(ctx: CatalogContext, id: string, dto: CancelRequisitionDto) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findRequisition(conn, scope, id);
    if (r.state === 'done') throw new BadRequestException(`${r.name} is already converted to a purchase order`);
    if (r.state === 'cancel') throw new BadRequestException(`${r.name} is already cancelled`);

    await conn.query(
      `UPDATE purchase_requisitions
       SET state = 'cancel', cancel_reason = $2, cancelled_at = now(), updated_by = $3, updated_at = now()
       WHERE id = $1`,
      [id, blank(dto.reason), ctx.user?.sub ?? null],
    );

    await this.record(ctx, id, 'stage_changed', `${r.name} cancelled${dto.reason ? `: ${dto.reason}` : ''}`);
    return this.get(ctx, id);
  }

  /**
   * Convert an approved requisition into a purchase order (RFQ). The requisition moves to "done"
   * and stores the resulting PO id. The purchase order is created through the PurchaseOrdersService
   * so that all PO logic (pricing, vendor lookup, numbering) is applied consistently.
   */
  async convertToOrder(ctx: CatalogContext, id: string, vendorId: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findRequisition(conn, scope, id);
    if (r.state !== 'approved') {
      throw new BadRequestException(`${r.name} must be approved before converting to a purchase order`);
    }
    if (r.purchase_order_id) {
      throw new BadRequestException(`${r.name} has already been converted to a purchase order`);
    }

    const lines: Row[] = await conn.query(
      `SELECT l.*, p.name AS product_name FROM purchase_requisition_lines l
       LEFT JOIN products p ON p.id = l.product_id
       WHERE l.requisition_id = $1 ORDER BY l.sequence, l.created_at`,
      [id],
    );

    // Build PO lines from requisition lines
    const poLines: PurchaseLineDto[] = lines.map((l) => ({
      product_id: l.product_id as string | undefined,
      name: String(l.product_name ?? l.name ?? ''),
      quantity: Number(l.quantity ?? 1),
      unit_price: Number(l.estimated_price ?? 0),
    }));

    // Create the purchase order through the existing service
    const poDto: CreatePurchaseOrderDto = {
      vendor_id: vendorId,
      origin: String(r.name ?? ''),
      company_id: r.company_id as string | undefined,
      branch_id: r.branch_id as string | undefined,
      notes: r.notes as string | undefined,
      lines: poLines,
    };

    const po = await this.purchaseOrders.create(ctx, poDto) as Row;

    // Mark the requisition as done with the PO reference
    await conn.query(
      `UPDATE purchase_requisitions
       SET state = 'done', purchase_order_id = $2, updated_by = $3, updated_at = now()
       WHERE id = $1`,
      [id, po.id, ctx.user?.sub ?? null],
    );

    await this.record(ctx, id, 'stage_changed', `${r.name} converted to purchase order ${po.name}`);
    return this.get(ctx, id);
  }

  // ── Helpers ────────────────────────────────────────────────────────────────────

  /** Write (insert/update/delete) the lines of a requisition, keeping existing ids. */
  private async writeLines(m: Queryable, requisitionId: string, lines: RequisitionLineDto[]) {
    const keep = lines.filter((l) => l.id).map((l) => l.id);
    await m.query(
      `DELETE FROM purchase_requisition_lines WHERE requisition_id = $1 AND NOT (id = ANY($2::uuid[]))`,
      [requisitionId, keep],
    );
    for (const [i, l] of lines.entries()) {
      const values = [
        requisitionId, (i + 1) * 10, l.product_id ?? null, String(l.name ?? '').trim(),
        Number(l.quantity), l.uom_id ?? null, Number(l.estimated_price ?? 0), blank(l.notes),
      ];
      if (l.id) {
        await m.query(
          `UPDATE purchase_requisition_lines
           SET sequence = $2, product_id = $3, name = $4, quantity = $5, uom_id = $6,
               estimated_price = $7, notes = $8, updated_at = now()
           WHERE id = $9 AND requisition_id = $1`,
          [...values, l.id],
        );
      } else {
        await m.query(
          `INSERT INTO purchase_requisition_lines
             (requisition_id, sequence, product_id, name, quantity, uom_id, estimated_price, notes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          values,
        );
      }
    }
    // Update the estimated total on the parent
    const total = this.estimatedTotal(lines);
    await m.query(
      `UPDATE purchase_requisitions SET amount_estimated = $2, updated_at = now() WHERE id = $1`,
      [requisitionId, total],
    );
  }
}
