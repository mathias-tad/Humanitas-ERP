import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter, defaultRecordCompany, defaultRecordBranch, isVisible,
  resolveCompanyScope, assertCompanyAssignable, assertBranchAssignable, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';
import type { CreateCarrierDto, ListCarriersDto, UpdateCarrierDto } from './sales-carriers.dto';

type Row = Record<string, any>;

// ── Carrier adapter interface (featureslist §4) ──────────────────────────────

export interface ShipmentRequest {
  origin: { name: string; address: string; city: string; country: string };
  destination: { name: string; address: string; city: string; country: string };
  packages: { weight_kg: number; length_cm?: number; width_cm?: number; height_cm?: number }[];
}

export interface ShipmentResult {
  tracking_number: string;
  label_url?: string;
  estimated_delivery?: string;
}

export interface TrackingEvent {
  timestamp: string;
  status: string;
  location?: string;
  description: string;
}

export interface CarrierAdapter {
  getRate(request: ShipmentRequest): Promise<{ amount: number; currency: string; estimated_days?: number }>;
  createShipment(request: ShipmentRequest): Promise<ShipmentResult>;
  getTracking(trackingNumber: string): Promise<TrackingEvent[]>;
  cancelShipment(trackingNumber: string): Promise<{ cancelled: boolean }>;
}

class LocalCourierAdapter implements CarrierAdapter {
  async getRate(request: ShipmentRequest): Promise<{ amount: number; currency: string; estimated_days?: number }> {
    const totalWeight = request.packages.reduce((s, p) => s + (p.weight_kg || 0), 0);
    return { amount: Math.max(50, totalWeight * 10), currency: 'ETB', estimated_days: 1 };
  }

  async createShipment(request: ShipmentRequest): Promise<ShipmentResult> {
    const tracking = `LC${Date.now()}`;
    return { tracking_number: tracking };
  }

  async getTracking(_trackingNumber: string): Promise<TrackingEvent[]> {
    return [{ timestamp: new Date().toISOString(), status: 'in_transit', description: 'Package dispatched with local courier' }];
  }

  async cancelShipment(_trackingNumber: string): Promise<{ cancelled: boolean }> {
    return { cancelled: true };
  }
}

function comingSoonAdapter(name: string): CarrierAdapter {
  const err = async () => { throw new BadRequestException(`${name} integration is coming soon`); };
  return { getRate: err, createShipment: err, getTracking: err, cancelShipment: err };
}

const ADAPTERS: Record<string, () => CarrierAdapter> = {
  local: () => new LocalCourierAdapter(),
  dhl: () => comingSoonAdapter('DHL'),
  fedex: () => comingSoonAdapter('FedEx'),
  ups: () => comingSoonAdapter('UPS'),
  other: () => new LocalCourierAdapter(),
};

/** Build the full tracking URL by substituting {tracking} in the carrier's URL template. */
export function buildTrackingUrl(urlTemplate: string | null | undefined, trackingNumber: string): string | null {
  if (!urlTemplate || !trackingNumber) return null;
  return urlTemplate.replace(/\{tracking\}/gi, encodeURIComponent(trackingNumber));
}

/**
 * Carrier management and delivery tracking (featureslist §4). Carriers are set-up records
 * (shared or per company); assigning one to a delivery puts the tracking number on its transfer.
 */
@Injectable()
export class SalesCarriersService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
  ) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  // ── CRUD ────────────────────────────────────────────────────────────────────

  async list(ctx: CatalogContext, q: ListCarriersDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.search ? `%${q.search.trim()}%` : null];
    const where = ['($1::text IS NULL OR c.name ILIKE $1 OR c.code ILIKE $1)'];
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM sales_carriers c ${w}`, params);
    const data = await conn.query(
      `SELECT c.id, c.name, c.code, c.carrier_type, c.is_active, c.tracking_url, c.company_id, c.branch_id, c.created_at
         FROM sales_carriers c ${w}
        ORDER BY c.name LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [carrier] = await conn.query(`SELECT * FROM sales_carriers WHERE id = $1`, [id]);
    if (!carrier || !isVisible(scope, carrier.company_id, carrier.branch_id)) {
      throw new NotFoundException('That carrier was not found');
    }
    return carrier;
  }

  async create(ctx: CatalogContext, dto: CreateCarrierDto) {
    const { conn, scope } = await this.open(ctx);
    const company = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    if (company) assertCompanyAssignable(scope, company);
    const branch = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    if (branch) assertBranchAssignable(scope, branch);
    const [carrier] = await conn.query(
      `INSERT INTO sales_carriers (name, code, carrier_type, tracking_url, is_active, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [dto.name.trim(), dto.code.trim(), dto.carrier_type, dto.tracking_url?.trim() ?? null,
        dto.is_active ?? true, company ?? null, branch ?? null, ctx.user?.sub ?? null],
    );
    return carrier;
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateCarrierDto) {
    const carrier = await this.get(ctx, id);
    const { conn } = await this.open(ctx);
    const row: Row = {};
    if (dto.name !== undefined) row.name = dto.name.trim();
    if (dto.code !== undefined) row.code = dto.code.trim();
    if (dto.carrier_type !== undefined) row.carrier_type = dto.carrier_type;
    if (dto.tracking_url !== undefined) row.tracking_url = dto.tracking_url?.trim() ?? null;
    if (dto.is_active !== undefined) row.is_active = dto.is_active;
    const cols = Object.keys(row);
    if (!cols.length) return carrier;
    const [updated] = await conn.query(
      `UPDATE sales_carriers SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = now()
        WHERE id = $${cols.length + 1} RETURNING *`,
      [...cols.map((c) => row[c]), id],
    );
    return updated ?? carrier;
  }

  async archive(ctx: CatalogContext, id: string) {
    const carrier = await this.get(ctx, id);
    const { conn } = await this.open(ctx);
    await conn.query(`UPDATE sales_carriers SET is_active = NOT COALESCE(is_active, true), updated_at = now() WHERE id = $1`, [id]);
    return { ...carrier, is_active: !carrier.is_active };
  }

  // ── Delivery assignment ────────────────────────────────────────────────────

  async assignToDelivery(ctx: CatalogContext, transferId: string, carrierId: string, trackingNumber?: string) {
    const { conn } = await this.open(ctx);
    const [transfer] = await conn.query(`SELECT id, name, carrier_id FROM inventory_transfers WHERE id = $1`, [transferId]);
    if (!transfer) throw new NotFoundException('That delivery was not found');
    const carrier = await this.get(ctx, carrierId);
    const url = buildTrackingUrl(carrier.tracking_url, trackingNumber ?? '');
    await conn.query(
      `UPDATE inventory_transfers SET carrier_id = $1, tracking_number = $2, tracking_url = $3, updated_at = now() WHERE id = $4`,
      [carrierId, trackingNumber ?? null, url, transferId],
    );
    await this.timeline.record(ctx.tenantId, {
      entityType: 'inventory_transfer', entityId: transferId, eventType: 'updated', moduleKey: 'sales',
      summary: `Carrier set to ${carrier.name}${trackingNumber ? ` (tracking: ${trackingNumber})` : ''}`,
      actorId: ctx.user?.sub, client: ctx.client,
    });
    return { transfer_id: transferId, carrier_id: carrierId, carrier_name: carrier.name, tracking_number: trackingNumber ?? null, tracking_url: url };
  }

  // ── Adapter access ─────────────────────────────────────────────────────────

  adapterFor(carrierType: string): CarrierAdapter {
    const factory = ADAPTERS[carrierType];
    if (!factory) throw new BadRequestException(`Unknown carrier type: ${carrierType}`);
    return factory();
  }
}
