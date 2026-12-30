import { BadRequestException, Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, resolveCompanyScope, type CompanyScope, type Queryable } from './products.scope';
import { gs1CheckDigit, ean13, gtinType, isValidGtin } from './product-structure';

const QR_KEY_ENV = 'PRODUCT_QR_HMAC_KEY';
const QR_PREV_KEY_ENV = 'PRODUCT_QR_HMAC_KEY_PREV';

export interface QrPayload {
  id: string;
  sku: string | null;
  name: string;
  t: string;
}

@Injectable()
export class BarcodeGenerationService {
  constructor(private readonly databaseService: DatabaseService) {}

  /** Generate a Code-128 barcode value from a product's SKU or item code. */
  code128Value(identifier: string): string {
    const val = identifier.trim();
    if (!val) throw new BadRequestException('Product needs a SKU or item code for a Code-128 barcode');
    return val;
  }

  /** Generate an EAN-13 barcode with a check digit from an in-store prefix and sequence number. */
  ean13Value(prefix: string, sequence: number): string {
    return ean13(prefix, sequence);
  }

  /** Generate a UPC-A (12-digit GTIN-12) barcode from a prefix and sequence. */
  upcaValue(prefix: string, sequence: number): string {
    const body = prefix + String(sequence).padStart(11 - prefix.length, '0');
    if (!/^\d{11}$/.test(body)) throw new BadRequestException(`The UPC prefix ${prefix} leaves no room for number ${sequence}`);
    return body + gs1CheckDigit(body);
  }

  /** Sign a QR code payload with HMAC-SHA256. Returns { payload, signature, keyVersion }. */
  signQr(product: { id: string; sku: string | null; name: string }): { payload: string; signature: string; keyVersion: number } {
    const key = process.env[QR_KEY_ENV];
    if (!key) throw new BadRequestException('QR code signing is not configured (missing HMAC key)');
    const data: QrPayload = { id: product.id, sku: product.sku, name: product.name, t: new Date().toISOString() };
    const payload = JSON.stringify(data);
    const signature = createHmac('sha256', key).update(payload).digest('hex');
    return { payload, signature, keyVersion: 2 };
  }

  /** Verify a signed QR code. Checks current key, then previous key for rotation. */
  verifyQr(payload: string, signature: string): { valid: boolean; data: QrPayload | null; keyVersion: number } {
    const currentKey = process.env[QR_KEY_ENV];
    const prevKey = process.env[QR_PREV_KEY_ENV];
    if (currentKey) {
      const expected = createHmac('sha256', currentKey).update(payload).digest('hex');
      if (sameHex(expected, signature)) {
        try { return { valid: true, data: JSON.parse(payload), keyVersion: 2 }; } catch { /* invalid JSON */ }
      }
    }
    if (prevKey) {
      const expected = createHmac('sha256', prevKey).update(payload).digest('hex');
      if (sameHex(expected, signature)) {
        try { return { valid: true, data: JSON.parse(payload), keyVersion: 1 }; } catch { /* invalid JSON */ }
      }
    }
    return { valid: false, data: null, keyVersion: 0 };
  }

  /** Generate a barcode for a product, save it, and log to the audit. */
  async generateBarcode(
    ctx: CatalogContext,
    productId: string,
    barcodeType: 'code128' | 'ean13' | 'upca',
  ): Promise<{ barcode: string; barcode_type: string }> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const product = await this.getProduct(conn, scope, productId);

    let barcode: string;
    let resolvedType: string;
    if (barcodeType === 'code128') {
      barcode = this.code128Value(product.sku || product.item_code || product.name);
      resolvedType = 'code128';
    } else if (barcodeType === 'ean13') {
      const settings = await this.loadSettings(conn);
      const seq = await this.nextSequence(conn, 'barcode');
      barcode = this.ean13Value(settings.barcode_prefix || '20', seq);
      resolvedType = 'ean13';
    } else {
      const settings = await this.loadSettings(conn);
      const seq = await this.nextSequence(conn, 'barcode');
      barcode = this.upcaValue(settings.barcode_prefix || '0', seq);
      resolvedType = 'upca';
    }

    await conn.transaction(async (m: Queryable) => {
      await m.query(
        `INSERT INTO product_barcodes (product_id, barcode, barcode_type, quantity, is_primary, is_generated, created_by)
         VALUES ($1, $2, $3, 1, false, true, $4)
         ON CONFLICT (barcode) DO NOTHING`,
        [productId, barcode, resolvedType, ctx.user?.sub ?? null],
      );
      await m.query(
        `INSERT INTO barcode_audit_log (product_id, barcode, barcode_type, generation_type, company_id, branch_id, generated_by)
         VALUES ($1, $2, $3, 'auto', $4, $5, $6)`,
        [productId, barcode, resolvedType, product.company_id ?? null, product.branch_id ?? null, ctx.user?.sub ?? null],
      );
    });
    return { barcode, barcode_type: resolvedType };
  }

  /** Generate and store a signed QR code for a product. */
  async generateSignedQr(ctx: CatalogContext, productId: string): Promise<{ qr_data: string; signature: string; keyVersion: number }> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const product = await this.getProduct(conn, scope, productId);
    const { payload, signature, keyVersion } = this.signQr(product);

    const qrValue = `${payload}|${signature}`;
    await conn.transaction(async (m: Queryable) => {
      await m.query(
        `INSERT INTO product_barcodes (product_id, barcode, barcode_type, quantity, is_primary, is_generated, created_by)
         VALUES ($1, $2, 'qr', 1, false, true, $3)
         ON CONFLICT (barcode) DO NOTHING`,
        [productId, qrValue, ctx.user?.sub ?? null],
      );
      await m.query(
        `INSERT INTO barcode_audit_log (product_id, barcode, barcode_type, generation_type, qr_payload, qr_signature, qr_key_version, company_id, branch_id, generated_by)
         VALUES ($1, $2, 'qr', 'qr_signed', $3, $4, $5, $6, $7, $8)`,
        [productId, qrValue, payload, signature, keyVersion, product.company_id ?? null, product.branch_id ?? null, ctx.user?.sub ?? null],
      );
    });
    return { qr_data: qrValue, signature, keyVersion };
  }

  /** Barcode generation audit log. */
  async auditLog(ctx: CatalogContext, query: { page?: number; limit?: number; product_id?: string; barcode_type?: string }) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(200, Math.max(1, Number(query.limit) || 25));
    const where: string[] = [];
    const params: unknown[] = [];

    if (query.product_id) {
      params.push(query.product_id);
      where.push(`a.product_id = $${params.length}`);
    }
    if (query.barcode_type) {
      params.push(query.barcode_type);
      where.push(`a.barcode_type = $${params.length}`);
    }
    const f = companyFilter(scope, 'a', params.length + 1);
    if (f) {
      params.push(f.param);
      where.push(f.sql);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM barcode_audit_log a ${whereSql}`, params);
    const rows = await conn.query(
      `SELECT a.*, p.name AS product_name, p.sku AS product_sku
         FROM barcode_audit_log a JOIN products p ON p.id = a.product_id
        ${whereSql} ORDER BY a.generated_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data: rows, meta: { page, limit, total } };
  }

  private async getProduct(conn: Queryable, scope: CompanyScope, id: string) {
    const params: unknown[] = [id];
    const f = companyFilter(scope, 'p', 2);
    if (f) params.push(f.param);
    const rows = await conn.query(
      `SELECT p.id, p.name, p.sku, p.item_code, p.company_id, p.branch_id FROM products p WHERE p.id = $1 AND p.is_active ${f ? `AND ${f.sql}` : ''}`,
      params,
    );
    if (!rows.length) throw new BadRequestException('Product not found');
    return rows[0] as { id: string; name: string; sku: string | null; item_code: string | null; company_id: string | null; branch_id: string | null };
  }

  private async loadSettings(conn: Queryable) {
    const rows = await conn.query(`SELECT * FROM product_settings LIMIT 1`);
    return rows[0] ?? { barcode_prefix: '20', barcode_next: 1 };
  }

  private async nextSequence(conn: Queryable, field: 'barcode' | 'sku'): Promise<number> {
    const col = field === 'barcode' ? 'barcode_next' : 'sku_next';
    const [row] = await conn.query(`UPDATE product_settings SET ${col} = ${col} + 1 RETURNING ${col} - 1 AS seq`);
    return Number(row?.seq ?? 1);
  }
}

export { gs1CheckDigit, ean13, isValidGtin, gtinType };

/** Constant-time comparison of two hex signatures. */
function sameHex(a: string, b: string): boolean {
  if (typeof b !== 'string' || a.length !== b.length || !/^[0-9a-f]+$/i.test(b)) return false;
  return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}
