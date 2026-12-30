import * as fs from 'fs';
import * as path from 'path';

const MIGRATION_DIR = path.join(__dirname, '../../migrations/tenant');

describe('AI OCR vendor bills', () => {
  describe('migration 20270105000900', () => {
    const sql = fs.readFileSync(path.join(MIGRATION_DIR, '20270105000900_ai_ocr_vendor_bills.sql'), 'utf8');

    it('creates the ocr_scans and ocr_lines tables', () => {
      expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS account_ocr_scans/);
      expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS account_ocr_lines/);
    });

    it('is idempotent (IF NOT EXISTS throughout)', () => {
      const creates = sql.match(/CREATE TABLE\b/gi) ?? [];
      const ine = sql.match(/CREATE TABLE IF NOT EXISTS/gi) ?? [];
      expect(creates.length).toBe(ine.length);
    });

    it('contains no destructive statements', () => {
      expect(sql).not.toMatch(/\bDROP TABLE\b|\bDELETE FROM\b|\bTRUNCATE\b/);
    });

    it('has status check constraint on scans', () => {
      expect(sql).toMatch(/pending.*processing.*completed.*failed.*confirmed/);
    });

    it('ocr_lines references scans with ON DELETE CASCADE', () => {
      expect(sql).toMatch(/REFERENCES account_ocr_scans.*ON DELETE CASCADE/);
    });
  });

  describe('migration 20270105000901 scope triggers', () => {
    const sql = fs.readFileSync(path.join(MIGRATION_DIR, '20270105000901_ai_ocr_scope.sql'), 'utf8');

    it('creates scope triggers for both tables', () => {
      expect(sql).toMatch(/trg_set_company_branch_ocr_scans/);
      expect(sql).toMatch(/trg_inherit_company_branch_ocr_lines/);
    });
  });
});
