import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { Queryable } from '../../common/records/record-scope';
import { InventoryBase, ENTITY } from './inventory.base';
import type { UpdateInventorySettingsDto, UpdateNumberingDto } from './settings.dto';

type Row = Record<string, unknown>;

/** The documents Inventory numbers, in the order the settings page lists them (Odoo operation types). */
export const NUMBERED_KINDS: { kind: string; label: string; defaultPrefix: string }[] = [
  { kind: 'receipt', label: 'Receipts (and returns in)', defaultPrefix: 'WH/IN/' },
  { kind: 'delivery', label: 'Deliveries (and returns out)', defaultPrefix: 'WH/OUT/' },
  { kind: 'internal', label: 'Internal transfers', defaultPrefix: 'WH/INT/' },
  { kind: 'count', label: 'Stocktakes', defaultPrefix: 'WH/CNT/' },
  { kind: 'scrap_order', label: 'Scrap', defaultPrefix: 'WH/SP/' },
  { kind: 'scrap', label: 'Stock adjustments', defaultPrefix: 'WH/SCR/' },
  { kind: 'lot', label: 'Lots without a product prefix', defaultPrefix: 'LOT/' },
  { kind: 'batch', label: 'Batch transfers', defaultPrefix: 'BATCH/' },
  { kind: 'wave', label: 'Wave transfers', defaultPrefix: 'WAVE/' },
  { kind: 'request', label: 'Stock requests', defaultPrefix: 'WH/REQ/' },
];

const SETTING_COLUMNS = ['default_costing_method', 'default_removal_strategy', 'allow_negative_stock', 'expiry_warn_days', 'low_stock_alert',
  'transit_between_warehouses', 'transit_alert_days', 'count_approval_value', 'dispatch_scan_required'] as const;

/** What a setting is when no row says otherwise (the same as the column defaults). */
const DEFAULTS: Record<(typeof SETTING_COLUMNS)[number], unknown> = {
  default_costing_method: 'fifo', default_removal_strategy: 'fefo', allow_negative_stock: false, expiry_warn_days: 30,
  low_stock_alert: true, transit_between_warehouses: true, transit_alert_days: 7, count_approval_value: null, dispatch_scan_required: false,
};

/** How the next number will look: "WH/IN/00042". */
export function sampleNumber(prefix: string, next: number): string {
  const p = (prefix ?? '').trim();
  return `${p}${String(Math.max(1, Math.floor(next || 1))).padStart(p ? 5 : 1, '0')}`;
}

/**
 * Inventory settings and numbering (featureslist §2; Odoo Inventory -> Configuration -> Settings and
 * Operation Types). Settings belong to the company picked in the switcher (rule 16): its own row,
 * else the shared one, else the built-in defaults; saving writes the company's own row. Numbering
 * works the same way: a company can number its documents its own way.
 */
@Injectable()
export class InventorySettingsService extends InventoryBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  async get(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const company = this.placement(scope).company_id;
    const s = await this.settingsFor(conn, company);
    return {
      company_id: company,
      own: !!s.id && (s.company_id ?? null) === company,
      ...Object.fromEntries(SETTING_COLUMNS.map((c) => [c, s[c] ?? DEFAULTS[c]])),
      warehouses: await this.counts(conn, company),
    };
  }

  async update(ctx: CatalogContext, dto: UpdateInventorySettingsDto) {
    const { conn, scope } = await this.open(ctx);
    const company = this.placement(scope).company_id;
    if (!company) throw new BadRequestException('Pick a company in the switcher: settings belong to one company');
    const before = await this.settingsFor(conn, company);
    const cols = SETTING_COLUMNS.filter((c) => (dto as Row)[c] !== undefined);
    if (!cols.length) return this.get(ctx);
    // Start from what applies today, so a company's first save keeps every setting it did not touch.
    const values = Object.fromEntries(SETTING_COLUMNS.map((c) => [c, (dto as Row)[c] !== undefined ? (dto as Row)[c] : before[c] ?? DEFAULTS[c]]));
    await conn.query(
      `INSERT INTO inventory_settings (company_id, ${SETTING_COLUMNS.join(', ')}, created_by, updated_by)
       VALUES ($1, ${SETTING_COLUMNS.map((_, i) => `$${i + 2}`).join(', ')}, $${SETTING_COLUMNS.length + 2}, $${SETTING_COLUMNS.length + 2})
       ON CONFLICT ((COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid)))
       DO UPDATE SET ${cols.map((c) => `${c} = EXCLUDED.${c}`).join(', ')}, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [company, ...SETTING_COLUMNS.map((c) => values[c]), ctx.user?.sub ?? null],
    );
    const after = await this.settingsFor(conn, company);
    await this.timeline.recordChanges(ctx.tenantId, {
      entityType: ENTITY.settings, entityId: company, moduleKey: 'inventory', before, after,
      fields: { default_costing_method: 'Default costing', default_removal_strategy: 'Removal strategy', allow_negative_stock: 'Negative stock',
        expiry_warn_days: 'Expiry alert (days)', low_stock_alert: 'Low-stock alerts',
        transit_between_warehouses: 'Transfers between warehouses go through transit', transit_alert_days: 'In transit too long after (days)',
        count_approval_value: 'Second stocktake approval from (value)', dispatch_scan_required: 'Scan every item before deliveries leave' },
      actorId: ctx.user?.sub, client: ctx.client,
    });
    return this.get(ctx);
  }

  /** Every numbered document with its prefix, next number and how the next one will look. */
  async numbering(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const company = this.placement(scope).company_id;
    const rows = (await conn.query(
      `SELECT kind, prefix, next_number, company_id FROM inventory_sequences
        WHERE company_id IS NULL OR company_id IS NOT DISTINCT FROM $1`,
      [company],
    )) as Row[];
    const open = (await conn.query(
      `SELECT transfer_type, count(*)::int AS n FROM inventory_transfers
        WHERE state NOT IN ('done', 'cancelled') AND (company_id IS NULL OR company_id IS NOT DISTINCT FROM $1)
        GROUP BY transfer_type`,
      [company],
    )) as Row[];
    const openBy = new Map(open.map((r) => [String(r.transfer_type), Number(r.n)]));
    return {
      company_id: company,
      data: NUMBERED_KINDS.map((k) => {
        const own = rows.find((r) => r.kind === k.kind && r.company_id && r.company_id === company);
        const shared = rows.find((r) => r.kind === k.kind && !r.company_id);
        const row = own ?? shared;
        // A company row made before its prefix was copied has none: it numbers with the shared prefix's look.
        const prefix = String((own && String(own.prefix ?? '').trim() ? own.prefix : shared?.prefix) ?? k.defaultPrefix);
        const next = Number(row?.next_number ?? 1);
        const openCount = k.kind === 'receipt' ? (openBy.get('receipt') ?? 0) + (openBy.get('return_in') ?? 0)
          : k.kind === 'delivery' ? (openBy.get('delivery') ?? 0) + (openBy.get('return_out') ?? 0)
            : k.kind === 'internal' ? (openBy.get('internal') ?? 0) : null;
        return { kind: k.kind, label: k.label, prefix, next_number: next, sample: sampleNumber(prefix, next), own: !!own, open: openCount };
      }),
    };
  }

  /** Change a kind's prefix or next number for the company (its own counter from now on). */
  async updateNumbering(ctx: CatalogContext, kind: string, dto: UpdateNumberingDto) {
    const known = NUMBERED_KINDS.find((k) => k.kind === kind);
    if (!known) throw new BadRequestException(`Unknown kind: ${kind}`);
    const { conn, scope } = await this.open(ctx);
    const company = this.placement(scope).company_id;
    if (!company) throw new BadRequestException('Pick a company in the switcher: numbering belongs to one company');
    const current = (await this.numbering(ctx)).data.find((d) => d.kind === kind)!;
    const prefix = dto.prefix !== undefined ? dto.prefix.trim() : current.prefix;
    const next = dto.next_number ?? current.next_number;
    if (dto.next_number !== undefined && dto.next_number < current.next_number) {
      // Going back could hand out a number that is already used.
      const used = await this.numberUsed(conn, kind, sampleNumber(prefix, dto.next_number), company);
      if (used) throw new BadRequestException(`${sampleNumber(prefix, dto.next_number)} is already used; choose a higher number`);
    }
    await conn.query(
      `INSERT INTO inventory_sequences (kind, prefix, next_number, company_id) VALUES ($1, $2, $3, $4)
       ON CONFLICT (kind, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET prefix = EXCLUDED.prefix, next_number = EXCLUDED.next_number, updated_at = now()`,
      [kind, prefix, next, company],
    );
    await this.record(ctx, ENTITY.settings, company, 'updated', `${known.label}: numbered from ${sampleNumber(prefix, next)}`);
    return this.numbering(ctx);
  }

  private async numberUsed(conn: Queryable, kind: string, name: string, company: string): Promise<boolean> {
    const sql: Record<string, string> = {
      receipt: `SELECT 1 FROM inventory_transfers WHERE name = $1 AND company_id IS NOT DISTINCT FROM $2 LIMIT 1`,
      delivery: `SELECT 1 FROM inventory_transfers WHERE name = $1 AND company_id IS NOT DISTINCT FROM $2 LIMIT 1`,
      internal: `SELECT 1 FROM inventory_transfers WHERE name = $1 AND company_id IS NOT DISTINCT FROM $2 LIMIT 1`,
      count: `SELECT 1 FROM inventory_counts WHERE name = $1 AND company_id IS NOT DISTINCT FROM $2 LIMIT 1`,
      scrap_order: `SELECT 1 FROM inventory_moves WHERE reference = $1 AND company_id IS NOT DISTINCT FROM $2 LIMIT 1`,
      scrap: `SELECT 1 FROM inventory_moves WHERE reference = $1 AND company_id IS NOT DISTINCT FROM $2 LIMIT 1`,
      lot: `SELECT 1 FROM inventory_lots WHERE name = $1 AND company_id IS NOT DISTINCT FROM $2 LIMIT 1`,
      batch: `SELECT 1 FROM inventory_batches WHERE name = $1 AND company_id IS NOT DISTINCT FROM $2 LIMIT 1`,
      wave: `SELECT 1 FROM inventory_batches WHERE name = $1 AND company_id IS NOT DISTINCT FROM $2 LIMIT 1`,
      request: `SELECT 1 FROM inventory_stock_requests WHERE name = $1 AND company_id IS NOT DISTINCT FROM $2 LIMIT 1`,
    };
    const rows = await conn.query(sql[kind], [name, company]);
    return rows.length > 0;
  }

  private async counts(conn: Queryable, company: string | null) {
    const [r] = await conn.query(
      `SELECT count(*)::int AS warehouses FROM inventory_warehouses WHERE is_active AND (company_id IS NULL OR company_id IS NOT DISTINCT FROM $1)`,
      [company],
    );
    return Number(r?.warehouses ?? 0);
  }

  /** Each visible active warehouse and its internal staging location (created on first use). */
  async stagingLocations(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where = ['w.is_active'];
    const f = this.scopeFilter(scope, 'w', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const warehouses = (await conn.query(
      `SELECT w.id, w.code, w.name FROM inventory_warehouses w WHERE ${where.join(' AND ')} ORDER BY w.code`,
      params,
    )) as Row[];
    const data: { warehouse_id: string; warehouse_code: string; warehouse_name: string; location_id: string; code: string; name: string }[] = [];
    for (const wh of warehouses) {
      const loc = await this.stagingLocation(conn, String(wh.id), ctx.user?.sub);
      data.push({
        warehouse_id: String(wh.id),
        warehouse_code: String(wh.code),
        warehouse_name: String(wh.name),
        location_id: loc.id,
        code: loc.code,
        name: loc.name,
      });
    }
    return { data };
  }

  /** Rename the Damaged / Quarantine staging location of a warehouse. */
  async renameStagingLocation(ctx: CatalogContext, warehouseId: string, name: string) {
    const clean = name.trim();
    if (!clean) throw new BadRequestException('Enter a name for the staging location');
    const { conn, scope } = await this.open(ctx);
    await this.findVisible(conn, scope, 'inventory_warehouses', warehouseId, 'warehouse');
    const loc = await this.stagingLocation(conn, warehouseId, ctx.user?.sub);
    await conn.query(
      `UPDATE inventory_locations SET name = $1, updated_by = $2, updated_at = now() WHERE id = $3`,
      [clean, ctx.user?.sub ?? null, loc.id],
    );
    await this.record(ctx, ENTITY.location, loc.id, 'updated', `Staging location renamed to "${clean}"`);
    return { ...loc, warehouse_id: warehouseId, name: clean };
  }
}
