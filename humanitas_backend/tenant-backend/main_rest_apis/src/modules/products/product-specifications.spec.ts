import 'reflect-metadata';
import { SPEC_TYPES } from './dto/product-specifications.dto';

describe('Product Specifications', () => {
  describe('SPEC_TYPES', () => {
    it('includes text, number, boolean and select', () => {
      expect(SPEC_TYPES).toEqual(['text', 'number', 'boolean', 'select']);
    });
  });

  describe('Migration 20270107000103', () => {
    it('creates product_spec_definitions table with company_id/branch_id', () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('fs');
      const sql = fs.readFileSync(
        require('path').join(__dirname, '../../migrations/tenant/20270107000103_product_specifications.sql'),
        'utf8',
      );
      expect(sql).toContain('product_spec_definitions');
      expect(sql).toContain('product_spec_values');
      expect(sql).toContain('company_id');
      expect(sql).toContain('branch_id');
      expect(sql).toContain('spec_type');
    });
  });

  describe('Migration 20270107000104 scope triggers', () => {
    it('creates scope triggers for both tables', () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fs = require('fs');
      const sql = fs.readFileSync(
        require('path').join(__dirname, '../../migrations/tenant/20270107000104_product_spec_scope.sql'),
        'utf8',
      );
      expect(sql).toContain('product_spec_definitions');
      expect(sql).toContain('product_spec_values');
      expect(sql).toContain('trg_inherit_');
      expect(sql).toContain('product_categories');
      expect(sql).toContain('products');
    });
  });
});
