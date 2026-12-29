import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, resolveCompanyScope } from '../../common/records/record-scope';
import { parseCsvRows } from '../../common/records/csv';
import { EIMS_TAX_CODE_LIST, HS_CODE_PATTERN, ITEM_CODE_PATTERN } from './products.eims';
import type { BulkProductEimsDto } from './dto/product-eims-bulk.dto';

type Row = Record<string, any>;

/** What one change sets (only the fields given). */
export interface EimsFieldChange {
  tax_code?: string;
  harmonization_code?: string | null;
  excise_rate?: number | null;
  invoice_description?: string | null;
  item_code?: string;
}

const FIELD_LABELS: Record<keyof EimsFieldChange, string> = {
  tax_code: 'MoR tax code', harmonization_code: 'HS code', excise_rate: 'Excise rate', invoice_description: 'Invoice description', item_code: 'MoR item code',
};

/** CSV headers accepted for each field (case and spaces ignored). */
const HEADERS: Record<string, keyof EimsFieldChange | 'sku' | 'id'> = {
  sku: 'sku', id: 'id', product_id: 'id', item_code: 'item_code', mor_item_code: 'item_code', tax_code: 'tax_code', mor_tax_code: 'tax_code',
  hs_code: 'harmonization_code', harmonization_code: 'harmonization_code', excise_rate: 'excise_rate', excise: 'excise_rate',
  invoice_description: 'invoice_description', description_on_invoice: 'invoice_description',
};

export const MAX_BULK = 500;
export const MAX_CSV_ROWS = 5000;

/** Check one change; returns the problems (empty when it can be saved). */
export function changeProblems(c: EimsFieldChange): string[] {
  const p: string[] = [];
  if (c.tax_code !== undefined && !(EIMS_TAX_CODE_LIST as string[]).includes(c.tax_code)) p.push(`tax code ${c.tax_code} is not one of ${EIMS_TAX_CODE_LIST.join(', ')}`);
  if (c.harmonization_code !== undefined && c.harmonization_code !== null && !HS_CODE_PATTERN.test(c.harmonization_code)) p.push('the HS code is 2 to 15 digits or letters');
  if (c.excise_rate !== undefined && c.excise_rate !== null && !(Number.isFinite(c.excise_rate) && c.excise_rate >= 0 && c.excise_rate <= 500)) p.push('the excise rate is a percentage from 0 to 500');
  if (c.invoice_description !== undefined && c.invoice_description !== null && c.invoice_description.length > 100) p.push('the invoice description has at most 100 characters');
  if (c.item_code !== undefined && !ITEM_CODE_PATTERN.test(c.item_code)) p.push('the item code is 1 to 15 letters, digits, dot, dash, underscore or slash');
  return p;
}

/**
 * MoR fields of many products at once (featureslist §39 "Bulk update of MoR fields from the product
 * list and CSV import"): one change to the selected products, or a CSV keyed by SKU (or product id)
 * checked row by row first and then saved all together, or not at all.
 */
@Injectable()
export class ProductEimsBulkService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
  ) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  /** The same change on the selected products. Item codes are unique, so they are not set this way. */
  async bulkUpdate(ctx: CatalogContext, dto: BulkProductEimsDto) {
    const ids = [...new Set(dto.ids)];
    if (!ids.length) throw new BadRequestException('Select the products to change');
    if (ids.length > MAX_BULK) throw new BadRequestException(`At most ${MAX_BULK} products at a time`);
    const change: EimsFieldChange = {};
    if (dto.tax_code !== undefined) change.tax_code = dto.tax_code;
    if (dto.harmonization_code !== undefined) change.harmonization_code = dto.harmonization_code ? dto.harmonization_code.trim().toUpperCase() : null;
    if (dto.excise_rate !== undefined) change.excise_rate = dto.excise_rate;
    if (!Object.keys(change).length) throw new BadRequestException('Choose what to change: tax code, HS code or excise rate');
    const problems = changeProblems(change);
    if (problems.length) throw new BadRequestException(`Not saved: ${problems.join('; ')}`);
    const { conn, scope } = await this.open(ctx);
    const f = companyFilter(scope, 'p', 2);
    const found: Row[] = await conn.query(
      `SELECT p.id, p.name, p.tax_code, p.harmonization_code, p.excise_rate FROM products p
        WHERE p.id = ANY($1::uuid[]) AND ${f ? f.sql : '$2::uuid[] IS NULL'}`,
      [ids, f?.param ?? null],
    );
    if (found.length !== ids.length) throw new BadRequestException(`${ids.length - found.length} of the selected products were not found or are not yours to change`);
    const updated = await this.apply(ctx, conn, found.map((p) => ({ before: p, change })));
    return { updated };
  }

  /**
   * A CSV of MoR fields: a header row naming sku (or id) and any of item_code, tax_code, hs_code,
   * excise_rate, invoice_description. With dry_run the rows are checked and the changes listed;
   * otherwise they are saved together only when every row is right. An empty cell leaves the field
   * as it is; "-" clears an optional field (HS code, excise rate back to the category's, description).
   */
  async importCsv(ctx: CatalogContext, csv: string, dryRun: boolean) {
    const rows = parseCsvRows(csv ?? '');
    if (rows.length < 2) throw new BadRequestException('The file has no rows under its header');
    if (rows.length - 1 > MAX_CSV_ROWS) throw new BadRequestException(`At most ${MAX_CSV_ROWS} rows in one file`);
    const header = rows[0].map((h) => HEADERS[h.trim().toLowerCase().replace(/[\s-]+/g, '_')] ?? null);
    const keyCol = header.indexOf('sku') >= 0 ? 'sku' : header.indexOf('id') >= 0 ? 'id' : null;
    if (!keyCol) throw new BadRequestException('The header needs a "sku" (or "id") column to find each product');
    const fields = header.filter((h): h is keyof EimsFieldChange => !!h && h !== 'sku' && h !== 'id');
    if (!fields.length) throw new BadRequestException('The header names no MoR field: item_code, tax_code, hs_code, excise_rate or invoice_description');
    const unknown = rows[0].filter((_, i) => header[i] === null).map((h) => h.trim()).filter(Boolean);

    const { conn, scope } = await this.open(ctx);
    const f = companyFilter(scope, 'p', 2);
    const keys = rows.slice(1).map((r) => (r[header.indexOf(keyCol)] ?? '').trim()).filter(Boolean);
    const products: Row[] = keys.length ? await conn.query(
      `SELECT p.id, p.sku, p.name, p.item_code, p.tax_code, p.harmonization_code, p.excise_rate, p.invoice_description FROM products p
        WHERE ${keyCol === 'sku' ? 'p.sku = ANY($1::text[])' : 'p.id::text = ANY($1::text[])'} AND ${f ? f.sql : '$2::uuid[] IS NULL'}`,
      [keys, f?.param ?? null],
    ) : [];
    const byKey = new Map(products.map((p) => [String(keyCol === 'sku' ? p.sku : p.id), p]));
    const seen = new Map<string, number>();
    const newCodes = new Map<string, number>();
    const result: { row: number; key: string; product: string | null; changes: string[]; problems: string[] }[] = [];
    const plan: { before: Row; change: EimsFieldChange }[] = [];
    rows.slice(1).forEach((r, i) => {
      const line = i + 2;
      const key = (r[header.indexOf(keyCol)] ?? '').trim();
      const problems: string[] = [];
      const p = key ? byKey.get(key) : undefined;
      if (!key) problems.push(`no ${keyCol}`);
      else if (!p) problems.push(`no product with ${keyCol} ${key}`);
      else if (seen.has(key)) problems.push(`${keyCol} ${key} is also on row ${seen.get(key)}`);
      if (key) seen.set(key, line);
      const change: EimsFieldChange = {};
      for (const field of fields) {
        const raw = (r[header.indexOf(field)] ?? '').trim();
        if (raw === '') continue;
        const clear = raw === '-';
        if (field === 'tax_code') { if (clear) problems.push('the tax code cannot be cleared'); else change.tax_code = raw.toUpperCase(); }
        else if (field === 'item_code') { if (clear) problems.push('the item code cannot be cleared'); else change.item_code = raw; }
        else if (field === 'harmonization_code') change.harmonization_code = clear ? null : raw.toUpperCase();
        else if (field === 'invoice_description') change.invoice_description = clear ? null : raw;
        else if (field === 'excise_rate') {
          if (clear) change.excise_rate = null;
          else {
            const n = Number(raw.replace('%', '').replace(',', '.'));
            if (Number.isFinite(n)) change.excise_rate = n; else problems.push(`excise rate "${raw}" is not a number`);
          }
        }
      }
      problems.push(...changeProblems(change));
      if (change.item_code) {
        const k = change.item_code.toUpperCase();
        if (newCodes.has(k)) problems.push(`item code ${change.item_code} is also given on row ${newCodes.get(k)}`);
        newCodes.set(k, line);
      }
      const changes = p ? (Object.keys(change) as (keyof EimsFieldChange)[])
        .filter((k) => String(p[k] ?? '') !== String(change[k] ?? ''))
        .map((k) => `${FIELD_LABELS[k]}: ${p[k] ?? '—'} → ${change[k] ?? '— (cleared)'}`) : [];
      result.push({ row: line, key, product: p?.name ?? null, changes, problems });
      if (p && !problems.length && changes.length) plan.push({ before: p, change });
    });
    // Item codes are unique across the catalog: a new one must not belong to another product.
    const wanted = plan.filter((x) => x.change.item_code && x.change.item_code !== x.before.item_code);
    if (wanted.length) {
      const taken: Row[] = await conn.query(
        `SELECT id, item_code, name FROM products WHERE upper(item_code) = ANY($1::text[])`,
        [wanted.map((x) => x.change.item_code!.toUpperCase())],
      );
      for (const t of taken) {
        const x = wanted.find((w) => w.change.item_code!.toUpperCase() === String(t.item_code).toUpperCase());
        const moving = plan.some((y) => y.before.id === t.id && y.change.item_code && y.change.item_code.toUpperCase() !== String(t.item_code).toUpperCase());
        if (x && t.id !== x.before.id && !moving) {
          const r = result.find((rr) => rr.key === String(keyCol === 'sku' ? x.before.sku : x.before.id))!;
          r.problems.push(`item code ${t.item_code} belongs to ${t.name}`);
        }
      }
    }
    const errors = result.filter((r) => r.problems.length).length;
    const summary = { rows: result.length, to_change: result.filter((r) => !r.problems.length && r.changes.length).length,
      unchanged: result.filter((r) => !r.problems.length && !r.changes.length).length, errors, ignored_columns: unknown };
    if (dryRun || errors) return { ...summary, saved: false, results: result };
    const ok = plan.filter((x) => !result.find((r) => r.key === String(keyCol === 'sku' ? x.before.sku : x.before.id))?.problems.length);
    const updated = await this.apply(ctx, conn, ok);
    return { ...summary, saved: true, updated, results: result };
  }

  /** Save the changes in one transaction, then note each on the product's timeline. */
  private async apply(ctx: CatalogContext, conn: { transaction: <T>(fn: (m: { query: (s: string, p?: unknown[]) => Promise<Row[]> }) => Promise<T>) => Promise<T> }, plan: { before: Row; change: EimsFieldChange }[]) {
    if (!plan.length) return 0;
    const actor = ctx.user?.sub ?? null;
    await conn.transaction(async (m) => {
      // Item codes are unique: park the changing ones on a temporary code first, so two products
      // can swap codes in one file.
      for (const { before, change } of plan) {
        if (change.item_code && change.item_code !== before.item_code) {
          await m.query(`UPDATE products SET item_code = $2 WHERE id = $1`, [before.id, `TMP${String(before.id).replace(/-/g, '').slice(0, 12).toUpperCase()}`]);
        }
      }
      for (const { before, change } of plan) {
        const cols = Object.keys(change) as (keyof EimsFieldChange)[];
        await m.query(
          `UPDATE products SET ${cols.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_by = $${cols.length + 2}, updated_at = now() WHERE id = $1`,
          [before.id, ...cols.map((c) => change[c] ?? null), actor],
        ).catch((e: { code?: string; constraint?: string }) => {
          if (e?.code === '23505') throw new BadRequestException(`${before.name}: that MoR item code is used by another product`);
          throw e;
        });
      }
    });
    for (const { before, change } of plan) {
      const changes = (Object.keys(change) as (keyof EimsFieldChange)[])
        .filter((k) => String(before[k] ?? '') !== String(change[k] ?? ''))
        .map((k) => ({ field: k, label: FIELD_LABELS[k], old: before[k] ?? null, new: change[k] ?? null }));
      if (!changes.length) continue;
      await this.timeline.record(ctx.tenantId, {
        entityType: 'product', entityId: before.id, eventType: 'updated', moduleKey: 'products',
        summary: `MoR fields changed in bulk: ${changes.map((c) => c.label).join(', ')}`,
        changes, actorId: ctx.user?.sub, client: ctx.client,
      }).catch(() => undefined);
    }
    return plan.length;
  }
}
