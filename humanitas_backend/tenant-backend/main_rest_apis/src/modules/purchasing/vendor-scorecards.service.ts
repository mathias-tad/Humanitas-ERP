import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter, defaultRecordCompany, defaultRecordBranch, isVisible,
  resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';
import { csvCell } from '../../common/records/csv';

type Row = Record<string, unknown>;
const ENTITY_TYPE = 'vendor_scorecard';
const MODULE_KEY = 'purchasing';

interface ScorecardQuery {
  vendor_id?: string;
  period?: string;
  search?: string;
  page?: number;
  limit?: number;
}

interface DirectoryQuery {
  search?: string;
  page?: number;
  limit?: number;
}

function parsePeriod(period: string): { start: string; end: string } {
  const m = period.match(/^(\d{4})-Q([1-4])$/);
  if (!m) throw new BadRequestException('Period must be YYYY-QN (e.g. 2027-Q1)');
  const year = Number(m[1]);
  const q = Number(m[2]);
  const startMonth = (q - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  const lastDay = new Date(year, endMonth, 0).getDate();
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    start: `${year}-${pad(startMonth)}-01`,
    end: `${year}-${pad(endMonth)}-${pad(lastDay)}`,
  };
}

@Injectable()
export class VendorScorecardsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
  ) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  // ── Scorecard list & get ───────────────────────────────────────────────────

  async list(ctx: CatalogContext, q: ScorecardQuery) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.vendor_id ?? null,
      q.period ?? null,
      q.search ? `%${q.search.trim()}%` : null,
    ];
    const where = [
      '($1::uuid IS NULL OR s.vendor_id = $1)',
      '($2::text IS NULL OR s.period = $2)',
      '($3::text IS NULL OR c.name ILIKE $3 OR s.period ILIKE $3)',
    ];
    const f = companyFilter(scope, 's', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM vendor_scorecards s LEFT JOIN contacts c ON c.id = s.vendor_id ${w}`, params,
    );
    const data = await conn.query(
      `SELECT s.*, c.name AS vendor_name, u.full_name AS calculated_by_name
         FROM vendor_scorecards s
         LEFT JOIN contacts c ON c.id = s.vendor_id
         LEFT JOIN users u ON u.id = s.calculated_by
         ${w}
        ORDER BY s.period DESC, c.name
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [s] = await conn.query(`SELECT * FROM vendor_scorecards WHERE id = $1`, [id]);
    if (!s || !isVisible(scope, s.company_id as string | null, s.branch_id as string | null)) {
      throw new NotFoundException('That vendor scorecard was not found');
    }
    const [extra] = await conn.query(
      `SELECT c.name AS vendor_name, c.phone AS vendor_phone, c.email AS vendor_email,
              u.full_name AS calculated_by_name
         FROM (SELECT 1) one
         LEFT JOIN contacts c ON c.id = $1
         LEFT JOIN users u ON u.id = $2`,
      [s.vendor_id, s.calculated_by ?? null],
    );
    return { ...s, ...(extra ?? {}) };
  }

  // ── Calculate ──────────────────────────────────────────────────────────────

  async calculate(ctx: CatalogContext, vendorId: string, period: string) {
    const { conn, scope } = await this.open(ctx);
    const [vendor] = await conn.query(`SELECT id, name, company_id FROM contacts WHERE id = $1`, [vendorId]);
    if (!vendor || !isVisible(scope, vendor.company_id as string | null)) {
      throw new NotFoundException('That vendor was not found');
    }

    const { start, end } = parsePeriod(period);
    const company = defaultRecordCompany(scope) ?? null;
    const branch = defaultRecordBranch(scope);

    const scopeParams: unknown[] = [vendorId, start, end];
    const scopeWhere: string[] = [];
    const sf = companyFilter(scope, 'o', scopeParams.length + 1);
    if (sf) { scopeParams.push(sf.param); scopeWhere.push(`AND ${sf.sql}`); }
    const scopeSql = scopeWhere.join(' ');

    const [delivery] = await conn.query(
      `SELECT count(*)::int AS total_lines,
              count(*) FILTER (WHERE l.qty_received >= l.quantity)::int AS received_lines,
              count(*) FILTER (WHERE l.qty_received >= l.quantity
                AND o.date_planned IS NOT NULL AND o.confirmed_at IS NOT NULL
                AND o.confirmed_at::date <= o.date_planned::date + interval '1 day')::int AS on_time_lines
         FROM purchase_order_lines l
         JOIN purchase_orders o ON o.id = l.order_id
        WHERE o.vendor_id = $1 AND o.state IN ('purchase', 'done')
          AND o.order_date::date >= $2::date AND o.order_date::date <= $3::date
          AND l.display_type IS NULL ${scopeSql}`,
      scopeParams,
    );

    const totalLines = Number(delivery?.total_lines ?? 0);
    const onTimeDelivery = totalLines > 0
      ? Math.round(Number(delivery?.on_time_lines ?? 0) / totalLines * 10000) / 100
      : 100;

    const [priceData] = await conn.query(
      `SELECT COALESCE(avg(LEAST(CASE WHEN l.unit_price > 0 THEN
                COALESCE(
                  (SELECT min(vp.price) FROM product_vendor_prices vp WHERE vp.product_id = l.product_id AND vp.vendor_id = o.vendor_id),
                  l.unit_price
                ) / l.unit_price * 100
              ELSE 100 END, 100)), 100)::numeric AS score
         FROM purchase_order_lines l
         JOIN purchase_orders o ON o.id = l.order_id
        WHERE o.vendor_id = $1 AND o.state IN ('purchase', 'done')
          AND o.order_date::date >= $2::date AND o.order_date::date <= $3::date
          AND l.display_type IS NULL AND l.unit_price > 0 ${scopeSql}`,
      scopeParams,
    );
    const priceScore = Math.round(Number(priceData?.score ?? 100) * 100) / 100;

    const [returnData] = await conn.query(
      `SELECT count(DISTINCT rl.id)::int AS return_lines
         FROM purchase_return_lines rl
         JOIN purchase_returns pr ON pr.id = rl.return_id
        WHERE pr.vendor_id = $1 AND pr.state NOT IN ('cancel', 'draft')
          AND pr.created_at::date >= $2::date AND pr.created_at::date <= $3::date`,
      [vendorId, start, end],
    );
    const returnLines = Number(returnData?.return_lines ?? 0);
    const qualityScore = totalLines > 0
      ? Math.max(0, Math.round((1 - returnLines / totalLines) * 10000) / 100)
      : 100;

    const responsivenessScore = 80;

    const overallScore = Math.round(
      (onTimeDelivery * 0.3 + priceScore * 0.25 + qualityScore * 0.3 + responsivenessScore * 0.15) * 100,
    ) / 100;

    const ordersEvaluated = totalLines > 0
      ? Number((await conn.query(
          `SELECT count(DISTINCT o.id)::int AS cnt FROM purchase_orders o
            WHERE o.vendor_id = $1 AND o.state IN ('purchase', 'done')
              AND o.order_date::date >= $2::date AND o.order_date::date <= $3::date ${scopeSql}`,
          scopeParams,
        ))[0]?.cnt ?? 0)
      : 0;

    const [saved] = await conn.query(
      `INSERT INTO vendor_scorecards
         (vendor_id, period, on_time_delivery, price_score, quality_score, responsiveness_score,
          overall_score, orders_evaluated, receipts_evaluated, company_id, branch_id, calculated_by, calculated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, now())
       ON CONFLICT (vendor_id, period, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET on_time_delivery = EXCLUDED.on_time_delivery, price_score = EXCLUDED.price_score,
                     quality_score = EXCLUDED.quality_score, responsiveness_score = EXCLUDED.responsiveness_score,
                     overall_score = EXCLUDED.overall_score, orders_evaluated = EXCLUDED.orders_evaluated,
                     receipts_evaluated = EXCLUDED.receipts_evaluated, calculated_by = EXCLUDED.calculated_by,
                     calculated_at = EXCLUDED.calculated_at, updated_at = now()
       RETURNING id`,
      [vendorId, period, onTimeDelivery, priceScore, qualityScore, responsivenessScore,
       overallScore, ordersEvaluated, Number(delivery?.received_lines ?? 0),
       company, branch, ctx.user?.sub ?? null],
    );

    await this.timeline.record(ctx.tenantId, {
      entityType: ENTITY_TYPE, entityId: String(saved.id), eventType: 'updated', moduleKey: MODULE_KEY,
      summary: `Scorecard for ${vendor.name} (${period}) calculated: ${overallScore}%`,
      payload: { on_time_delivery: onTimeDelivery, price_score: priceScore, quality_score: qualityScore, overall_score: overallScore },
      actorId: ctx.user?.sub, client: ctx.client,
    });

    return this.get(ctx, String(saved.id));
  }

  // ── Vendor detail (for the scorecard page) ─────────────────────────────────

  async getVendorDetail(ctx: CatalogContext, vendorId: string) {
    const { conn, scope } = await this.open(ctx);
    const [vendor] = await conn.query(
      `SELECT c.id, c.name, c.legal_name, c.tin, c.vat_number, c.phone, c.email,
              c.city, c.region, c.is_active, c.company_id
         FROM contacts c WHERE c.id = $1 AND c.is_vendor = true`,
      [vendorId],
    );
    if (!vendor || !isVisible(scope, vendor.company_id as string | null)) {
      throw new NotFoundException('That vendor was not found');
    }

    const [latest] = await conn.query(
      `SELECT id, period, overall_score, on_time_delivery, price_score, quality_score,
              responsiveness_score, orders_evaluated, receipts_evaluated, calculated_at
         FROM vendor_scorecards WHERE vendor_id = $1
        ORDER BY period DESC LIMIT 1`,
      [vendorId],
    );

    const [counts] = await conn.query(
      `SELECT
         (SELECT count(*)::int FROM purchase_orders WHERE vendor_id = $1 AND state IN ('purchase', 'done')) AS total_orders,
         (SELECT count(*)::int FROM purchase_returns WHERE vendor_id = $1 AND state NOT IN ('cancel', 'draft')) AS total_returns`,
      [vendorId],
    );

    const orderHistory = await conn.query(
      `SELECT o.id, o.name, o.order_date AS date, o.amount_total,
              CASE WHEN o.date_planned IS NOT NULL AND o.confirmed_at IS NOT NULL
                AND o.confirmed_at::date <= o.date_planned::date + interval '1 day' THEN true ELSE false END AS on_time
         FROM purchase_orders o
        WHERE o.vendor_id = $1 AND o.state IN ('purchase', 'done')
        ORDER BY o.order_date DESC LIMIT 20`,
      [vendorId],
    );

    const returnHistory = await conn.query(
      `SELECT pr.id, pr.name, pr.created_at AS date, pr.amount_total AS amount
         FROM purchase_returns pr
        WHERE pr.vendor_id = $1 AND pr.state NOT IN ('cancel', 'draft')
        ORDER BY pr.created_at DESC LIMIT 20`,
      [vendorId],
    );

    return {
      vendor_name: vendor.name as string,
      vendor_tin: vendor.tin as string | null,
      vendor_phone: vendor.phone as string | null,
      vendor_email: vendor.email as string | null,
      overall_score: latest ? Number(latest.overall_score) : null,
      on_time_score: latest ? Number(latest.on_time_delivery) : null,
      price_score: latest ? Number(latest.price_score) : null,
      quality_score: latest ? Number(latest.quality_score) : null,
      responsiveness_score: latest ? Number(latest.responsiveness_score) : null,
      total_orders: Number(counts?.total_orders ?? 0),
      total_returns: Number(counts?.total_returns ?? 0),
      last_calculated_at: latest?.calculated_at as string | null ?? null,
      order_history: (orderHistory as Row[]).map((o) => ({
        id: o.id as string,
        name: o.name as string,
        date: o.date as string,
        amount_total: Number(o.amount_total ?? 0),
        on_time: o.on_time as boolean,
      })),
      return_history: (returnHistory as Row[]).map((r) => ({
        id: r.id as string,
        name: r.name as string,
        date: r.date as string,
        amount: Number(r.amount ?? 0),
      })),
    };
  }

  // ── Vendor directory ───────────────────────────────────────────────────────

  async vendorDirectory(ctx: CatalogContext, q: DirectoryQuery) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.search ? `%${q.search.trim()}%` : null];
    const where = [
      'c.is_vendor = true',
      'COALESCE(c.is_active, true) = true',
      '($1::text IS NULL OR c.name ILIKE $1 OR c.legal_name ILIKE $1 OR c.tin ILIKE $1)',
    ];
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM contacts c ${w}`, params);
    const data = await conn.query(
      `SELECT c.id, c.name AS vendor_name, c.tin AS vendor_tin, c.vat_number,
              c.phone, c.email, c.city, c.region, c.is_active, c.company_id,
              s.overall_score, s.on_time_delivery AS on_time_score,
              s.price_score, s.quality_score, s.responsiveness_score,
              s.calculated_at AS last_calculated_at,
              (SELECT count(*)::int FROM purchase_orders o WHERE o.vendor_id = c.id AND o.state IN ('purchase', 'done')) AS total_orders,
              (SELECT count(*)::int FROM purchase_returns pr WHERE pr.vendor_id = c.id AND pr.state NOT IN ('cancel', 'draft')) AS total_returns
         FROM contacts c
         LEFT JOIN LATERAL (
           SELECT vs.overall_score, vs.on_time_delivery, vs.price_score,
                  vs.quality_score, vs.responsiveness_score, vs.period,
                  vs.orders_evaluated, vs.calculated_at
             FROM vendor_scorecards vs
            WHERE vs.vendor_id = c.id ORDER BY vs.period DESC LIMIT 1
         ) s ON true
         ${w}
        ORDER BY c.name
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async exportVendorDirectoryCsv(ctx: CatalogContext, q: DirectoryQuery): Promise<string> {
    const { data } = await this.vendorDirectory(ctx, { ...q, page: 1, limit: 200 });
    const head = ['Vendor', 'TIN', 'Phone', 'Email', 'City', 'Orders', 'Returns', 'Overall', 'On-time', 'Price', 'Quality', 'Responsiveness'];
    const rows = (data as Row[]).map((r) => [
      r.vendor_name, r.vendor_tin ?? '', r.phone ?? '', r.email ?? '',
      r.city ?? '', r.total_orders, r.total_returns, r.overall_score ?? '',
      r.on_time_score ?? '', r.price_score ?? '', r.quality_score ?? '', r.responsiveness_score ?? '',
    ]);
    return [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
  }
}
