import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  assertBranchAssignable, assertCompanyAssignable, companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible,
  resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';
import { AGREEMENT_PERMISSIONS } from './purchasing.permissions';
import { AGREEMENT_STATE_LABELS, AGREEMENT_TYPE_LABELS, agreementActions, type AgreementState, type AgreementType } from './purchase-agreements.rules';
import type {
  AgreementLineDto, CancelAgreementDto, CreateAgreementDto, CreateOrderFromAgreementDto,
  ListAgreementsQueryDto, UpdateAgreementDto,
} from './purchase-agreements.dto';
import { PurchaseOrdersService } from './purchasing.service';
import type { PurchaseTaxCode } from './purchasing.rules';
import { dayText } from '../../common/dates/day-text';
import { csvCell } from '../../common/records/csv';

type Row = Record<string, unknown>;
const ENTITY_TYPE = 'purchase_agreement';
const MODULE_KEY = 'purchasing';
const ADMIN_ROLES = ['owner', 'admin', 'administrator'];
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);
const today = () => new Date().toISOString().slice(0, 10);

@Injectable()
export class PurchaseAgreementsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly purchaseOrders: PurchaseOrdersService,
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

  private async findAgreement(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [r] = await conn.query(`SELECT * FROM purchase_agreements WHERE id = $1`, [id]);
    if (!r || !isVisible(scope, r.company_id as string | null, r.branch_id as string | null)) {
      throw new NotFoundException('That purchase agreement was not found');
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
       VALUES ('PA', COALESCE((SELECT s.prefix FROM invoice_sequences s WHERE s.kind = 'PA' AND s.company_id IS NULL AND s.year = 0 LIMIT 1), 'PA'), $1, 2, $2::uuid)
       ON CONFLICT (kind, year, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET next_number = invoice_sequences.next_number + 1, updated_at = now()
       RETURNING prefix, next_number - 1 AS n`,
      [year, companyId],
    );
    const prefix = String(row?.prefix ?? 'PA').trim();
    const n = Number(row?.n ?? 1);
    return `${prefix}/${year}/${String(n).padStart(5, '0')}`;
  }

  private async vendor(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [c] = await conn.query(
      `SELECT id, name, legal_name, tin, vat_number, is_vendor, is_active, phone, email, city, region, company_id FROM contacts WHERE id = $1`,
      [id],
    );
    if (!c || !isVisible(scope, c.company_id as string | null)) throw new NotFoundException('That vendor was not found');
    if (c.is_active === false) throw new BadRequestException(`${c.name} is archived; restore the contact first`);
    return c;
  }

  // ── Reading ────────────────────────────────────────────────────────────────────

  async list(ctx: CatalogContext, q: ListAgreementsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.agreement_type ?? null,
      q.state ?? null,
      q.vendor_id ?? null,
      q.search ? `%${q.search.trim()}%` : null,
    ];
    const where = [
      '($1::text IS NULL OR a.agreement_type = $1)',
      '($2::text IS NULL OR a.state = $2)',
      '($3::uuid IS NULL OR a.vendor_id = $3)',
      '($4::text IS NULL OR a.name ILIKE $4 OR c.name ILIKE $4 OR a.notes ILIKE $4)',
    ];
    const f = companyFilter(scope, 'a', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM purchase_agreements a LEFT JOIN contacts c ON c.id = a.vendor_id ${w}`, params,
    );
    const data = await conn.query(
      `SELECT a.id, a.name, a.agreement_type, a.state, a.vendor_id, c.name AS vendor_name,
              a.buyer_id, u.full_name AS buyer_name, a.start_date, a.end_date, a.currency,
              a.amount_limit, a.amount_ordered, a.company_id, a.branch_id, a.created_at,
              COALESCE(lc.line_count, 0)::int AS line_count
         FROM purchase_agreements a
         LEFT JOIN contacts c ON c.id = a.vendor_id
         LEFT JOIN users u ON u.id = a.buyer_id
         LEFT JOIN LATERAL (
           SELECT count(*)::int AS line_count FROM purchase_agreement_lines al WHERE al.agreement_id = a.id
         ) lc ON true
         ${w}
        ORDER BY a.created_at DESC, a.name DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return {
      data: (data as Row[]).map((r) => ({
        ...r,
        state_label: AGREEMENT_STATE_LABELS[r.state as AgreementState] ?? r.state,
        type_label: AGREEMENT_TYPE_LABELS[r.agreement_type as AgreementType] ?? r.agreement_type,
      })),
      meta: { page, limit, total },
    };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findAgreement(conn, scope, id);
    return this.detail(ctx, conn, r);
  }

  private async detail(ctx: CatalogContext, conn: Queryable, r: Row) {
    const lines: Row[] = await conn.query(
      `SELECT l.*, p.name AS product_name, p.sku, u.name AS uom_name
         FROM purchase_agreement_lines l
         LEFT JOIN products p ON p.id = l.product_id
         LEFT JOIN uoms u ON u.id = l.uom_id
        WHERE l.agreement_id = $1
        ORDER BY l.sequence, l.created_at`,
      [r.id],
    );
    const [extra] = await conn.query(
      `SELECT u.full_name AS buyer_name, c.name AS vendor_name, c.phone AS vendor_phone,
              c.email AS vendor_email, c.city AS vendor_city, c.region AS vendor_region,
              c.tin AS vendor_tin, c.vat_number AS vendor_vat_number,
              cb.full_name AS confirmed_by_name
         FROM (SELECT 1) one
         LEFT JOIN users u ON u.id = $1
         LEFT JOIN contacts c ON c.id = $2
         LEFT JOIN users cb ON cb.id = $3`,
      [r.buyer_id ?? null, r.vendor_id ?? null, r.confirmed_by ?? null],
    );
    const [counts] = await conn.query(
      `SELECT count(*)::int AS order_count, COALESCE(sum(amount_total), 0)::numeric AS orders_total
         FROM purchase_orders WHERE agreement_id = $1`,
      [r.id],
    );
    return {
      ...r,
      ...(extra ?? {}),
      lines,
      order_count: Number(counts?.order_count ?? 0),
      orders_total: Number(counts?.orders_total ?? 0),
      state_label: AGREEMENT_STATE_LABELS[r.state as AgreementState] ?? r.state,
      type_label: AGREEMENT_TYPE_LABELS[r.agreement_type as AgreementType] ?? r.agreement_type,
      actions: agreementActions(r.state as AgreementState, (p) => this.can(ctx, p)),
    };
  }

  async timelineFor(ctx: CatalogContext, id: string, opts: { limit?: number; before?: string }) {
    const { conn, scope } = await this.open(ctx);
    await this.findAgreement(conn, scope, id);
    return this.timeline.list(ctx.tenantId, ENTITY_TYPE, id, opts);
  }

  async exportCsv(ctx: CatalogContext, q: ListAgreementsQueryDto): Promise<string> {
    const { data } = await this.list(ctx, { ...q, page: 1, limit: 200 });
    const head = ['Number', 'Type', 'Vendor', 'Buyer', 'Start', 'End', 'Limit', 'Ordered', 'Currency', 'State'];
    const rows = (data as Row[]).map((r) => [
      r.name, AGREEMENT_TYPE_LABELS[r.agreement_type as AgreementType] ?? r.agreement_type,
      r.vendor_name, r.buyer_name ?? '', r.start_date ? dayText(r.start_date as string) : '',
      r.end_date ? dayText(r.end_date as string) : '', r.amount_limit, r.amount_ordered, r.currency,
      AGREEMENT_STATE_LABELS[r.state as AgreementState] ?? r.state,
    ]);
    return [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
  }

  // ── Writing ────────────────────────────────────────────────────────────────────

  async create(ctx: CatalogContext, dto: CreateAgreementDto) {
    const { conn, scope } = await this.open(ctx);
    if (dto.vendor_id) await this.vendor(conn, scope, dto.vendor_id);
    const company = defaultRecordCompany(scope) ?? null;
    const branch = defaultRecordBranch(scope);
    const actor = ctx.user?.sub ?? null;

    const created = await conn.transaction(async (m: Queryable) => {
      const name = await this.nextNumber(m, company, today());
      const [r] = await m.query(
        `INSERT INTO purchase_agreements
           (name, agreement_type, vendor_id, buyer_id, start_date, end_date,
            amount_limit, currency, notes, terms, company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13)
         RETURNING id, name`,
        [name, dto.agreement_type, dto.vendor_id ?? null, dto.buyer_id ?? actor,
         dto.start_date ?? null, dto.end_date ?? null,
         dto.amount_limit ?? 0, dto.currency ?? 'ETB',
         blank(dto.notes), blank(dto.terms), company, branch, actor],
      );
      if (dto.lines?.length) await this.writeLines(m, String(r.id), dto.lines);
      return r;
    });

    await this.record(ctx, String(created.id), 'created', `Purchase agreement ${created.name} created`, { type: dto.agreement_type });
    return this.get(ctx, String(created.id));
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateAgreementDto) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findAgreement(conn, scope, id);
    if (r.state !== 'draft') {
      throw new BadRequestException(`${r.name} is ${AGREEMENT_STATE_LABELS[r.state as AgreementState] ?? r.state}; only drafts can be edited`);
    }
    if (dto.vendor_id) await this.vendor(conn, scope, dto.vendor_id);

    await conn.transaction(async (m: Queryable) => {
      await m.query(
        `UPDATE purchase_agreements
         SET vendor_id = COALESCE($2, vendor_id), buyer_id = COALESCE($3, buyer_id),
             start_date = COALESCE($4, start_date), end_date = COALESCE($5, end_date),
             amount_limit = COALESCE($6, amount_limit), currency = COALESCE($7, currency),
             notes = $8, terms = $9, updated_by = $10, updated_at = now()
         WHERE id = $1`,
        [id, dto.vendor_id ?? null, dto.buyer_id ?? null,
         dto.start_date ?? null, dto.end_date ?? null,
         dto.amount_limit ?? null, dto.currency ?? null,
         dto.notes !== undefined ? blank(dto.notes) : r.notes,
         dto.terms !== undefined ? blank(dto.terms) : r.terms,
         ctx.user?.sub ?? null],
      );
      if (dto.lines !== undefined) await this.writeLines(m, id, dto.lines);
    });

    await this.record(ctx, id, 'updated', `${r.name} updated`);
    return this.get(ctx, id);
  }

  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findAgreement(conn, scope, id);
    if (r.state !== 'draft') {
      throw new BadRequestException(`Only draft agreements can be deleted; ${r.name} is ${AGREEMENT_STATE_LABELS[r.state as AgreementState] ?? r.state}`);
    }
    await conn.query(`DELETE FROM purchase_agreements WHERE id = $1`, [id]);
    await this.record(ctx, id, 'deleted', `${r.name} deleted`);
    return { id, deleted: true };
  }

  // ── State transitions ──────────────────────────────────────────────────────────

  async confirm(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findAgreement(conn, scope, id);
    if (r.state !== 'draft') {
      throw new BadRequestException(`${r.name} is ${AGREEMENT_STATE_LABELS[r.state as AgreementState] ?? r.state}; only drafts can be confirmed`);
    }
    if (!r.vendor_id) throw new BadRequestException('Set a vendor before confirming');
    const lines: Row[] = await conn.query(
      `SELECT id FROM purchase_agreement_lines WHERE agreement_id = $1`, [id],
    );
    if (!lines.length) throw new BadRequestException('Add at least one line before confirming');

    const actor = ctx.user?.sub ?? null;
    await conn.query(
      `UPDATE purchase_agreements SET state = 'confirmed', confirmed_at = now(), confirmed_by = $2,
              ordering_date = COALESCE(ordering_date, CURRENT_DATE), updated_by = $2, updated_at = now()
       WHERE id = $1`,
      [id, actor],
    );
    await this.record(ctx, id, 'stage_changed', `${r.name} confirmed`);
    return this.get(ctx, id);
  }

  async close(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findAgreement(conn, scope, id);
    if (r.state !== 'confirmed') {
      throw new BadRequestException(`${r.name} is ${AGREEMENT_STATE_LABELS[r.state as AgreementState] ?? r.state}; only confirmed agreements can be closed`);
    }
    await conn.query(
      `UPDATE purchase_agreements SET state = 'closed', closed_at = now(), updated_by = $2, updated_at = now() WHERE id = $1`,
      [id, ctx.user?.sub ?? null],
    );
    await this.record(ctx, id, 'stage_changed', `${r.name} closed`);
    return this.get(ctx, id);
  }

  async cancel(ctx: CatalogContext, id: string, dto: CancelAgreementDto) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findAgreement(conn, scope, id);
    if (r.state === 'closed') throw new BadRequestException(`${r.name} is closed and cannot be cancelled`);
    if (r.state === 'cancel') throw new BadRequestException(`${r.name} is already cancelled`);

    await conn.query(
      `UPDATE purchase_agreements SET state = 'cancel', cancel_reason = $2, cancelled_at = now(), updated_by = $3, updated_at = now()
       WHERE id = $1`,
      [id, blank(dto.reason), ctx.user?.sub ?? null],
    );
    await this.record(ctx, id, 'stage_changed', `${r.name} cancelled${dto.reason ? `: ${dto.reason}` : ''}`);
    return this.get(ctx, id);
  }

  async setDraft(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findAgreement(conn, scope, id);
    if (r.state !== 'cancel') throw new BadRequestException(`${r.name} is not cancelled`);

    await conn.query(
      `UPDATE purchase_agreements SET state = 'draft', confirmed_at = NULL, confirmed_by = NULL,
              cancelled_at = NULL, cancel_reason = NULL, closed_at = NULL,
              updated_by = $2, updated_at = now()
       WHERE id = $1`,
      [id, ctx.user?.sub ?? null],
    );
    await this.record(ctx, id, 'stage_changed', `${r.name} set back to draft`);
    return this.get(ctx, id);
  }

  async createOrder(ctx: CatalogContext, id: string, dto: CreateOrderFromAgreementDto) {
    const { conn, scope } = await this.open(ctx);
    const r = await this.findAgreement(conn, scope, id);
    if (r.state !== 'confirmed') {
      throw new BadRequestException(`${r.name} must be confirmed before creating an order`);
    }
    if (!r.vendor_id) throw new BadRequestException('Agreement has no vendor');

    const allLines: Row[] = await conn.query(
      `SELECT l.*, p.name AS product_name FROM purchase_agreement_lines l
       LEFT JOIN products p ON p.id = l.product_id
       WHERE l.agreement_id = $1 ORDER BY l.sequence, l.created_at`,
      [id],
    );

    const selected = dto.line_ids?.length
      ? allLines.filter((l) => dto.line_ids!.includes(String(l.id)))
      : allLines;
    if (!selected.length) throw new BadRequestException('No lines selected');

    const poLines = selected.map((l) => ({
      product_id: l.product_id as string | undefined,
      name: String(l.product_name ?? l.name ?? ''),
      quantity: Number(l.quantity ?? 1),
      unit_price: Number(l.unit_price ?? 0),
      ...(l.tax_code ? { tax_code: l.tax_code as PurchaseTaxCode } : {}),
    }));

    const po = await this.purchaseOrders.create(ctx, {
      vendor_id: String(r.vendor_id),
      origin: String(r.name ?? ''),
      company_id: r.company_id as string | undefined,
      branch_id: r.branch_id as string | undefined,
      notes: r.notes as string | undefined,
      lines: poLines,
    }) as Row;

    await conn.query(`UPDATE purchase_orders SET agreement_id = $2 WHERE id = $1`, [po.id, id]);

    for (const l of selected) {
      await conn.query(
        `UPDATE purchase_agreement_lines SET quantity_ordered = quantity_ordered + $2, updated_at = now()
         WHERE id = $1`,
        [l.id, Number(l.quantity ?? 0)],
      );
    }
    const [totals] = await conn.query(
      `SELECT COALESCE(sum(amount_total), 0)::numeric AS total FROM purchase_orders WHERE agreement_id = $1`,
      [id],
    );
    await conn.query(
      `UPDATE purchase_agreements SET amount_ordered = $2, updated_at = now() WHERE id = $1`,
      [id, Number(totals?.total ?? 0)],
    );

    await this.record(ctx, id, 'stage_changed', `Order ${po.name} created from ${r.name}`, { order_id: po.id });
    return this.get(ctx, id);
  }

  // ── Helpers ────────────────────────────────────────────────────────────────────

  private async writeLines(m: Queryable, agreementId: string, lines: AgreementLineDto[]) {
    const keep = lines.filter((l) => l.id).map((l) => l.id);
    await m.query(
      `DELETE FROM purchase_agreement_lines WHERE agreement_id = $1 AND NOT (id = ANY($2::uuid[]))`,
      [agreementId, keep],
    );
    for (const [i, l] of lines.entries()) {
      const values = [
        agreementId, (i + 1) * 10, l.product_id ?? null, String(l.name ?? '').trim(),
        Number(l.quantity ?? 0), Number(l.unit_price ?? 0), l.uom_id ?? null, l.tax_code ?? null,
      ];
      if (l.id) {
        await m.query(
          `UPDATE purchase_agreement_lines
           SET sequence = $2, product_id = $3, name = $4, quantity = $5, unit_price = $6,
               uom_id = $7, tax_code = $8, updated_at = now()
           WHERE id = $9 AND agreement_id = $1`,
          [...values, l.id],
        );
      } else {
        await m.query(
          `INSERT INTO purchase_agreement_lines
             (agreement_id, sequence, product_id, name, quantity, unit_price, uom_id, tax_code)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          values,
        );
      }
    }
  }
}
