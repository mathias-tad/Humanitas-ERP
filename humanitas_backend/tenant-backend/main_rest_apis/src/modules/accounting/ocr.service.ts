import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, defaultRecordBranch, isVisible } from '../../common/records/record-scope';
import { AccountingService } from './accounting.service';

type Row = Record<string, unknown>;

@Injectable()
export class OcrService {
  private readonly logger = new Logger('OcrService');

  constructor(private readonly accounting: AccountingService) {}

  async listScans(ctx: CatalogContext, q: { status?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 's', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.status) { params.push(q.status); where.push(`s.status = $${params.length}`); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const limit = Math.min(q.limit ?? 40, 100);
    const offset = ((q.page ?? 1) - 1) * limit;
    params.push(limit, offset);
    const rows = await conn.query(
      `SELECT s.*, (SELECT COUNT(*) FROM account_ocr_lines l WHERE l.scan_id = s.id) AS line_count
         FROM account_ocr_scans s ${w}
        ORDER BY s.created_at DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );
    return rows;
  }

  async getScan(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const [scan] = await conn.query(`SELECT * FROM account_ocr_scans WHERE id = $1`, [id]);
    if (!scan || !isVisible(scope, scan.company_id as string, scan.branch_id as string)) {
      throw new NotFoundException('OCR scan not found');
    }
    const lines = await conn.query(
      `SELECT * FROM account_ocr_lines WHERE scan_id = $1 ORDER BY sequence`, [id],
    );
    return { ...scan, lines };
  }

  async createScan(ctx: CatalogContext, dto: {
    file_name: string; file_path?: string; file_size?: number; mime_type?: string;
  }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const [row] = await conn.query(
      `INSERT INTO account_ocr_scans (file_name, file_path, file_size, mime_type, status, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, 'pending', $5, $6, $7) RETURNING *`,
      [dto.file_name, dto.file_path ?? null, dto.file_size ?? null, dto.mime_type ?? null,
        scope.ownCompanyId ?? null, defaultRecordBranch(scope) ?? null, ctx.user?.sub ?? null],
    );
    return row;
  }

  async updateScanResults(ctx: CatalogContext, id: string, dto: {
    vendor_name?: string; vendor_tin?: string; invoice_number?: string;
    invoice_date?: string; due_date?: string; currency_code?: string;
    subtotal?: number; tax_amount?: number; total_amount?: number;
    raw_text?: string; extracted_lines?: unknown[]; confidence?: number;
    status?: string; error_message?: string;
  }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const [scan] = await conn.query(`SELECT * FROM account_ocr_scans WHERE id = $1`, [id]);
    if (!scan || !isVisible(scope, scan.company_id as string, scan.branch_id as string)) {
      throw new NotFoundException('OCR scan not found');
    }
    const [updated] = await conn.query(
      `UPDATE account_ocr_scans SET
         vendor_name = COALESCE($2, vendor_name), vendor_tin = COALESCE($3, vendor_tin),
         invoice_number = COALESCE($4, invoice_number), invoice_date = COALESCE($5::date, invoice_date),
         due_date = COALESCE($6::date, due_date), currency_code = COALESCE($7, currency_code),
         subtotal = COALESCE($8, subtotal), tax_amount = COALESCE($9, tax_amount),
         total_amount = COALESCE($10, total_amount), raw_text = COALESCE($11, raw_text),
         extracted_lines = COALESCE($12::jsonb, extracted_lines), confidence = COALESCE($13, confidence),
         status = COALESCE($14, status), error_message = COALESCE($15, error_message),
         updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, dto.vendor_name ?? null, dto.vendor_tin ?? null, dto.invoice_number ?? null,
        dto.invoice_date ?? null, dto.due_date ?? null, dto.currency_code ?? null,
        dto.subtotal ?? null, dto.tax_amount ?? null, dto.total_amount ?? null,
        dto.raw_text ?? null, dto.extracted_lines ? JSON.stringify(dto.extracted_lines) : null,
        dto.confidence ?? null, dto.status ?? null, dto.error_message ?? null],
    );
    return updated;
  }

  async saveLines(ctx: CatalogContext, scanId: string, lines: Array<{
    description?: string; quantity?: number; unit_price?: number;
    amount?: number; tax_code?: string; account_id?: string; sequence?: number;
  }>) {
    const { conn, scope } = await this.accounting.open(ctx);
    const [scan] = await conn.query(`SELECT * FROM account_ocr_scans WHERE id = $1`, [scanId]);
    if (!scan || !isVisible(scope, scan.company_id as string, scan.branch_id as string)) {
      throw new NotFoundException('OCR scan not found');
    }
    await conn.query(`DELETE FROM account_ocr_lines WHERE scan_id = $1`, [scanId]);
    const result: Row[] = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const [row] = await conn.query(
        `INSERT INTO account_ocr_lines (scan_id, description, quantity, unit_price, amount, tax_code, account_id, sequence)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
        [scanId, l.description ?? null, l.quantity ?? 1, l.unit_price ?? null,
          l.amount ?? null, l.tax_code ?? null, l.account_id ?? null, l.sequence ?? i],
      );
      result.push(row);
    }
    return result;
  }

  async confirmScan(ctx: CatalogContext, scanId: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const [scan] = await conn.query(`SELECT * FROM account_ocr_scans WHERE id = $1`, [scanId]);
    if (!scan || !isVisible(scope, scan.company_id as string, scan.branch_id as string)) {
      throw new NotFoundException('OCR scan not found');
    }
    if (scan.status !== 'completed') {
      throw new BadRequestException('Only completed scans can be confirmed');
    }
    await conn.query(
      `UPDATE account_ocr_scans SET status = 'confirmed', updated_at = now() WHERE id = $1`,
      [scanId],
    );
    return { confirmed: true, scan_id: scanId };
  }

  async deleteScan(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const [scan] = await conn.query(`SELECT * FROM account_ocr_scans WHERE id = $1`, [id]);
    if (!scan || !isVisible(scope, scan.company_id as string, scan.branch_id as string)) {
      throw new NotFoundException('OCR scan not found');
    }
    if (scan.status === 'confirmed') {
      throw new BadRequestException('Cannot delete a confirmed scan');
    }
    await conn.query(`DELETE FROM account_ocr_scans WHERE id = $1`, [id]);
    return { deleted: true };
  }
}
