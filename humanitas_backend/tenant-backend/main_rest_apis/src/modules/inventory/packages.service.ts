import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { Queryable } from '../../common/records/record-scope';
import { InventoryBase, ENTITY, blankToNull, type InventoryScope, type LedgerMove } from './inventory.base';
import { canPutInPack, contentsSummary, packProblem, packageWhere } from './packages.rules';
import type { AddPackageDto, CreatePackageDto, ListPackagesQueryDto, MovePackageDto, PackDto, PutInPackDto, UpdatePackageDto } from './packages.dto';

type Row = Record<string, unknown>;
type Tx = Queryable & { transaction<T>(fn: (m: Queryable) => Promise<T>): Promise<T> };
const PACKAGE = 'inventory_package';

/**
 * Packages and pallets (featureslist §2; Odoo packages, and more).
 *
 * A package groups quants: its contents are the quants carrying its id, so stock, lots and value
 * stay where they always were. Packing, unpacking and moving a package are done moves of source
 * 'package' in the append-only ledger, each in one transaction. A package is in one location at a
 * time. Transfers can take a whole package (Add package) and put what they move into a new one
 * (Put in pack); the route steps keep a packed package whole.
 */
@Injectable()
export class InventoryPackagesService extends InventoryBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  async list(ctx: CatalogContext, q: ListPackagesQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.search ? `%${q.search.trim()}%` : null, q.location_id ?? null, q.warehouse_id ?? null, q.package_type ?? null];
    const where = [
      '($1::text IS NULL OR k.name ILIKE $1 OR EXISTS (SELECT 1 FROM inventory_quants q JOIN products p ON p.id = q.product_id WHERE q.package_id = k.id AND q.quantity > 0 AND (p.name ILIKE $1 OR p.sku ILIKE $1)))',
      '($2::uuid IS NULL OR k.location_id = $2)',
      '($3::uuid IS NULL OR loc.warehouse_id = $3)',
      '($4::text IS NULL OR k.package_type = $4)',
      q.state === 'empty' ? 'k.location_id IS NULL' : q.state === 'in_use' ? 'k.location_id IS NOT NULL' : 'true',
      q.include_archived ? 'true' : 'k.is_active',
    ];
    const f = this.scopeFilter(scope, 'k', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const data = (await conn.query(
      `SELECT k.*, loc.code AS location_code, w.name AS warehouse_name,
              (SELECT count(DISTINCT q.product_id)::int FROM inventory_quants q WHERE q.package_id = k.id AND q.quantity > 0) AS product_count,
              (SELECT COALESCE(sum(q.quantity), 0) FROM inventory_quants q WHERE q.package_id = k.id AND q.quantity > 0) AS quantity
         FROM inventory_packages k
         LEFT JOIN inventory_locations loc ON loc.id = k.location_id
         LEFT JOIN inventory_warehouses w ON w.id = loc.warehouse_id
        WHERE ${where.join(' AND ')}
        ORDER BY k.created_at DESC, k.name LIMIT 500`,
      params,
    )) as Row[];
    return { data: data.map((r) => ({ ...r, quantity: Number(r.quantity ?? 0) })) };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const pkg = await this.findPackage(conn, scope, id);
    return this.detail(conn, pkg);
  }

  /** A package by its number (scanned label) or id. */
  async lookup(ctx: CatalogContext, code: string) {
    const { conn, scope } = await this.open(ctx);
    const [row] = (await conn.query(`SELECT id FROM inventory_packages WHERE lower(name) = lower($1) OR id::text = $1 LIMIT 1`, [code.trim()])) as Row[];
    if (!row) throw new NotFoundException(`No package ${code}`);
    return this.detail(conn, await this.findPackage(conn, scope, String(row.id)));
  }

  async create(ctx: CatalogContext, dto: CreatePackageDto) {
    const { conn, scope } = await this.open(ctx);
    const place = this.placement(scope, dto.company_id, dto.branch_id);
    const pkg = await this.newPackage(conn, place, dto, ctx.user?.sub);
    await this.record(ctx, PACKAGE, String(pkg.id), 'created', `Package ${pkg.name} created (${pkg.package_type})`);
    return this.detail(conn, pkg);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdatePackageDto) {
    const { conn, scope } = await this.open(ctx);
    const before = await this.findPackage(conn, scope, id);
    if (dto.is_active === false && before.location_id) throw new BadRequestException(`${before.name} still holds stock; unpack it first`);
    const cols = (['package_type', 'max_weight_kg', 'notes', 'is_active'] as const).filter((c) => dto[c] !== undefined);
    if (!cols.length) return this.detail(conn, before);
    const values = cols.map((c) => (c === 'notes' ? blankToNull(dto.notes) : dto[c]));
    await conn.query(
      `UPDATE inventory_packages SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now() WHERE id = $${cols.length + 2}`,
      [...values, ctx.user?.sub ?? null, id],
    );
    const after = await this.findPackage(conn, scope, id);
    await this.timeline.recordChanges(ctx.tenantId, {
      entityType: PACKAGE, entityId: id, moduleKey: 'inventory', before, after,
      fields: { package_type: 'Type', max_weight_kg: 'Max weight', notes: 'Notes', is_active: 'Active' }, actorId: ctx.user?.sub, client: ctx.client,
    });
    return this.detail(conn, after);
  }

  /** Put loose stock of one location into the package (all of a package sits in one location). */
  async pack(ctx: CatalogContext, id: string, dto: PackDto) {
    const { conn, scope } = await this.open(ctx);
    const pkg = await this.findPackage(conn, scope, id);
    if (!pkg.is_active) throw new BadRequestException(`${pkg.name} is archived`);
    const loc = await this.usableLocation(conn, scope, dto.location_id);
    if (loc.usage !== 'internal') throw new BadRequestException('Pack in a storage location of a warehouse');
    if (pkg.location_id && pkg.location_id !== dto.location_id) {
      throw new BadRequestException(`${pkg.name} is in another location; move it here first or use another package`);
    }
    const names: Record<string, string> = {};
    const tracking: Record<string, string> = {};
    const loose: Record<string, number> = {};
    for (const l of dto.lines) {
      const p = await this.visibleProduct(conn, scope, l.product_id);
      names[l.product_id] = String(p.name);
      if (l.lot_id) await this.visibleLot(conn, scope, l.lot_id, l.product_id);
      const [c] = (await conn.query(`SELECT tracking FROM inventory_product_config WHERE product_id = $1`, [l.product_id])) as Row[];
      tracking[l.product_id] = String(c?.tracking ?? 'none');
      const [q] = (await conn.query(
        `SELECT COALESCE(sum(quantity), 0) AS qty FROM inventory_quants
          WHERE product_id = $1 AND location_id = $2 AND lot_id IS NOT DISTINCT FROM $3 AND package_id IS NULL AND owner_id IS NULL`,
        [l.product_id, dto.location_id, l.lot_id ?? null],
      )) as Row[];
      loose[`${l.product_id}|${l.lot_id ?? ''}`] = Number(q?.qty ?? 0);
    }
    const problem = packProblem(dto.lines, loose, tracking, names);
    if (problem) throw new BadRequestException(problem);
    await (conn as Tx).transaction(async (m: Queryable) => {
      for (const l of dto.lines) {
        await this.post(m, pkg, { product_id: l.product_id, lot_id: l.lot_id ?? null, quantity: l.quantity, from: dto.location_id, to: dto.location_id, package_id: null, result_package_id: id },
          `Packed into ${pkg.name}`, ctx.user?.sub);
      }
      await m.query(`UPDATE inventory_packages SET location_id = $1, updated_by = $2, updated_at = now() WHERE id = $3`, [dto.location_id, ctx.user?.sub ?? null, id]);
    });
    await this.record(ctx, PACKAGE, id, 'updated', `Packed ${dto.lines.length} line${dto.lines.length === 1 ? '' : 's'} into ${pkg.name} at ${loc.code}`);
    return this.detail(conn, await this.findPackage(conn, scope, id));
  }

  /** Everything in the package back to loose stock where it is; the package is empty again. */
  async unpack(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const pkg = await this.findPackage(conn, scope, id);
    const contents = await this.contents(conn, id);
    if (!contents.length) throw new BadRequestException(`${pkg.name} is empty`);
    await (conn as Tx).transaction(async (m: Queryable) => {
      for (const c of contents) {
        await this.post(m, pkg, { product_id: String(c.product_id), lot_id: (c.lot_id as string | null) ?? null, quantity: Number(c.quantity), from: String(c.location_id), to: String(c.location_id), package_id: id, result_package_id: null },
          `Unpacked from ${pkg.name}`, ctx.user?.sub);
      }
      await m.query(`UPDATE inventory_packages SET location_id = NULL, updated_by = $1, updated_at = now() WHERE id = $2`, [ctx.user?.sub ?? null, id]);
    });
    await this.record(ctx, PACKAGE, id, 'updated', `${pkg.name} unpacked`);
    return this.detail(conn, await this.findPackage(conn, scope, id));
  }

  /** Move the whole package, everything in it, to another storage location. */
  async move(ctx: CatalogContext, id: string, dto: MovePackageDto) {
    const { conn, scope } = await this.open(ctx);
    const pkg = await this.findPackage(conn, scope, id);
    const contents = await this.contents(conn, id);
    if (!contents.length) throw new BadRequestException(`${pkg.name} is empty; pack it first`);
    const to = await this.usableLocation(conn, scope, dto.location_id);
    if (to.usage !== 'internal') throw new BadRequestException('Move a package to a storage location; ship it with a delivery');
    if (contents.every((c) => c.location_id === dto.location_id)) throw new BadRequestException(`${pkg.name} is already in ${to.code}`);
    await (conn as Tx).transaction(async (m: Queryable) => {
      for (const c of contents) {
        if (c.location_id === dto.location_id) continue;
        await this.post(m, pkg, { product_id: String(c.product_id), lot_id: (c.lot_id as string | null) ?? null, quantity: Number(c.quantity), from: String(c.location_id), to: dto.location_id, package_id: id, result_package_id: id },
          blankToNull(dto.note) as string | null ?? `Package ${pkg.name} moved`, ctx.user?.sub);
      }
      await m.query(`UPDATE inventory_packages SET location_id = $1, updated_by = $2, updated_at = now() WHERE id = $3`, [dto.location_id, ctx.user?.sub ?? null, id]);
    });
    await this.record(ctx, PACKAGE, id, 'updated', `${pkg.name} moved to ${to.code}`);
    return this.detail(conn, await this.findPackage(conn, scope, id));
  }

  // ── On transfers ───────────────────────────────────────────────────────────────────

  /** Odoo "Put in pack": every open line without a package goes into a new package when done. */
  async putInPack(ctx: CatalogContext, transferId: string, dto: PutInPackDto) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.openTransfer(conn, scope, transferId);
    if (!canPutInPack(String(t.transfer_type), t.step as string | null)) {
      throw new BadRequestException('A delivery leaves the warehouse; pack it on its Pick or Pack step instead');
    }
    const lines = (await conn.query(
      `SELECT id FROM inventory_moves WHERE transfer_id = $1 AND state IN ('draft', 'confirmed', 'assigned') AND result_package_id IS NULL`, [transferId],
    )) as Row[];
    if (!lines.length) throw new BadRequestException('Every line is in a package already');
    let pkg: Row = {};
    await (conn as Tx).transaction(async (m: Queryable) => {
      pkg = await this.newPackage(m, { company_id: (t.company_id as string | null) ?? null, branch_id: (t.branch_id as string | null) ?? null }, dto, ctx.user?.sub);
      await m.query(`UPDATE inventory_moves SET result_package_id = $1, updated_at = now() WHERE id = ANY($2::uuid[])`, [pkg.id, lines.map((l) => l.id)]);
    });
    await this.record(ctx, ENTITY.transfer, transferId, 'updated', `${lines.length} line${lines.length === 1 ? '' : 's'} put in package ${pkg.name}`);
    return { package: await this.detail(conn, pkg), lines: lines.length };
  }

  /** Add a whole package to a transfer: one line per product and lot it holds, taken as the package. */
  async addPackage(ctx: CatalogContext, transferId: string, dto: AddPackageDto) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.openTransfer(conn, scope, transferId);
    if (['receipt', 'return_in'].includes(String(t.transfer_type))) {
      throw new BadRequestException('A receipt brings new stock; use Put in pack to receive it in a package');
    }
    const pkg = await this.findPackage(conn, scope, dto.package_id);
    const contents = await this.contents(conn, dto.package_id);
    if (!contents.length) throw new BadRequestException(`${pkg.name} is empty`);
    const where = packageWhere(contents as never);
    if (where.state === 'split') throw new BadRequestException(`${pkg.name} is split over several locations; move it to one first`);
    const [loc] = (await conn.query(`SELECT warehouse_id, code FROM inventory_locations WHERE id = $1`, [where.location_id])) as Row[];
    if (t.from_warehouse_id && loc?.warehouse_id !== t.from_warehouse_id) {
      throw new BadRequestException(`${pkg.name} is in ${loc?.code ?? 'another warehouse'}, not in this transfer's warehouse`);
    }
    const [already] = (await conn.query(
      `SELECT 1 FROM inventory_moves WHERE transfer_id = $1 AND package_id = $2 AND state <> 'cancelled' LIMIT 1`, [transferId, dto.package_id],
    )) as Row[];
    if (already) throw new BadRequestException(`${pkg.name} is on this transfer already`);
    // Internal moves keep the package whole; a delivery or vendor return ships its contents out.
    const keep = String(t.transfer_type) === 'internal';
    await (conn as Tx).transaction(async (m: Queryable) => {
      for (const c of contents) {
        await m.query(
          `INSERT INTO inventory_moves
             (transfer_id, move_type, product_id, lot_id, from_location_id, to_location_id, quantity, unit_cost,
              state, source, operator_user_id, company_id, branch_id, created_by, updated_by, package_id, result_package_id)
           VALUES ($1, $2, $3, $4, $5, NULL, $6, 0, 'draft', 'transfer', $7, $8, $9, $7, $7, $10, $11)`,
          [transferId, String(t.transfer_type) === 'internal' ? 'internal' : 'delivery', c.product_id, c.lot_id ?? null, c.location_id, c.quantity,
            ctx.user?.sub ?? null, t.company_id ?? null, t.branch_id ?? null, dto.package_id, keep ? dto.package_id : null],
        );
      }
    });
    await this.record(ctx, ENTITY.transfer, transferId, 'updated', `Package ${pkg.name} added (${contents.length} line${contents.length === 1 ? '' : 's'})`);
    return { package_id: dto.package_id, lines: contents.length };
  }

  // ── Helpers ────────────────────────────────────────────────────────────────────────

  private async findPackage(conn: Queryable, scope: InventoryScope, id: string) {
    return this.findVisible<Row & { company_id?: string | null; branch_id?: string | null }>(conn, scope, 'inventory_packages', id, 'package');
  }

  private async openTransfer(conn: Queryable, scope: InventoryScope, id: string) {
    const t = await this.findVisible<Row & { company_id?: string | null; branch_id?: string | null }>(conn, scope, 'inventory_transfers', id, 'transfer');
    if (['done', 'cancelled'].includes(String(t.state))) throw new BadRequestException(`${t.name} is ${t.state}`);
    if (t.state === 'waiting' && t.previous_transfer_id) throw new BadRequestException(`${t.name} waits for an earlier step; change that step instead`);
    return t;
  }

  private async newPackage(conn: Queryable, place: { company_id: string | null; branch_id?: string | null }, dto: { package_type?: string; name?: string; notes?: string; max_weight_kg?: number }, actorId?: string | null) {
    const name = blankToNull(dto.name) as string | null ?? await this.nextNumber(conn, 'package', place.company_id);
    try {
      const [row] = (await conn.query(
        `INSERT INTO inventory_packages (name, package_type, max_weight_kg, notes, company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING *`,
        [name, dto.package_type ?? 'box', dto.max_weight_kg ?? null, blankToNull(dto.notes) ?? null, place.company_id, place.branch_id ?? null, actorId ?? null],
      )) as Row[];
      return row;
    } catch (e) {
      const err = e as { code?: string };
      if (err?.code === '23505') throw new BadRequestException(`A package called ${name} exists already`);
      throw e;
    }
  }

  private async contents(conn: Queryable, packageId: string): Promise<Row[]> {
    return (await conn.query(
      `SELECT q.product_id, q.lot_id, q.location_id, q.quantity, q.unit_cost, p.name AS product_name, p.sku, l.name AS lot_name, l.expiry_date, loc.code AS location_code
         FROM inventory_quants q
         JOIN products p ON p.id = q.product_id
         LEFT JOIN inventory_lots l ON l.id = q.lot_id
         JOIN inventory_locations loc ON loc.id = q.location_id
        WHERE q.package_id = $1 AND q.quantity > 0
        ORDER BY p.name, l.name`,
      [packageId],
    )) as Row[];
  }

  private async detail(conn: Queryable, pkg: Row) {
    const contents = await this.contents(conn, String(pkg.id));
    const where = packageWhere(contents as never);
    const [loc] = where.location_id
      ? ((await conn.query(`SELECT l.code, w.name AS warehouse_name FROM inventory_locations l LEFT JOIN inventory_warehouses w ON w.id = l.warehouse_id WHERE l.id = $1`, [where.location_id])) as Row[])
      : [];
    const history = (await conn.query(
      `SELECT m.id, m.done_at, m.quantity, m.reason, m.source, p.name AS product_name, fl.code AS from_location_code, tl.code AS to_location_code,
              t.name AS transfer_name, (m.result_package_id = $1) AS into_package
         FROM inventory_moves m
         JOIN products p ON p.id = m.product_id
         LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
         LEFT JOIN inventory_locations tl ON tl.id = m.to_location_id
         LEFT JOIN inventory_transfers t ON t.id = m.transfer_id
        WHERE (m.package_id = $1 OR m.result_package_id = $1) AND m.state = 'done'
        ORDER BY m.done_at DESC NULLS LAST LIMIT 50`,
      [pkg.id],
    )) as Row[];
    const summary = contentsSummary(contents as never);
    return {
      ...pkg, location_code: loc?.code ?? null, warehouse_name: loc?.warehouse_name ?? null, state: where.state,
      contents: contents.map((c) => ({ ...c, quantity: Number(c.quantity) })), summary: summary.text, product_count: summary.products, quantity: summary.quantity,
      history,
    };
  }

  /** One done move of the package ledger (source 'package'), applied to the quants. */
  private async post(
    m: Queryable, pkg: Row,
    line: { product_id: string; lot_id: string | null; quantity: number; from: string; to: string; package_id: string | null; result_package_id: string | null },
    reason: string, actorId?: string | null,
  ) {
    const [row] = (await m.query(
      `INSERT INTO inventory_moves
         (move_type, product_id, lot_id, from_location_id, to_location_id, quantity, unit_cost, state, source, source_document_id, reason,
          operator_user_id, company_id, branch_id, created_by, updated_by, package_id, result_package_id)
       VALUES ('internal', $1, $2, $3, $4, $5, 0, 'draft', 'package', $6, $7, $8, $9, $10, $8, $8, $11, $12) RETURNING id`,
      [line.product_id, line.lot_id, line.from, line.to, line.quantity, pkg.id, reason, actorId ?? null,
        (pkg.company_id as string | null) ?? null, (pkg.branch_id as string | null) ?? null, line.package_id, line.result_package_id],
    )) as Row[];
    const lm: LedgerMove = {
      id: String(row.id), product_id: line.product_id, lot_id: line.lot_id, from_location_id: line.from, to_location_id: line.to,
      quantity: line.quantity, inbound_cost: null, package_id: line.package_id, result_package_id: line.result_package_id,
      company_id: (pkg.company_id as string | null) ?? null, branch_id: (pkg.branch_id as string | null) ?? null,
    };
    // Packing never makes stock: the loose side must hold it (checked before), so no negative stock.
    await this.applyMove(m, lm, { allowNegative: false, actorId });
  }
}
