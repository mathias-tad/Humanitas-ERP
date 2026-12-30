import 'reflect-metadata';
import { GenerateDescriptionDto, SuggestCategoryDto } from './dto/product-ai-helpers.dto';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import * as fs from 'fs';
import * as path from 'path';

describe('Product AI helpers', () => {
  describe('GenerateDescriptionDto', () => {
    it('accepts an empty body', async () => {
      const dto = plainToInstance(GenerateDescriptionDto, {});
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('accepts tone and language', async () => {
      const dto = plainToInstance(GenerateDescriptionDto, { tone: 'casual', language: 'am' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });

    it('rejects a tone longer than 30 chars', async () => {
      const dto = plainToInstance(GenerateDescriptionDto, { tone: 'x'.repeat(31) });
      const errors = await validate(dto);
      expect(errors.length).toBeGreaterThan(0);
    });
  });

  describe('SuggestCategoryDto', () => {
    it('requires a name', async () => {
      const dto = plainToInstance(SuggestCategoryDto, {});
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'name')).toBe(true);
    });

    it('accepts name and optional description', async () => {
      const dto = plainToInstance(SuggestCategoryDto, { name: 'Teff flour', description: 'Fine ground teff' });
      const errors = await validate(dto);
      expect(errors).toHaveLength(0);
    });
  });

  describe('AI knowledge migration', () => {
    it('inserts knowledge entries for product AI helpers', () => {
      const sql = fs.readFileSync(
        path.join(__dirname, '../../migrations/tenant/20270107000105_ai_knowledge_product_ai_helpers.sql'), 'utf-8',
      );
      expect(sql).toContain('ai_knowledge_entries');
      expect(sql).toContain('AI Product Description');
      expect(sql).toContain('AI Category Suggestion');
      expect(sql).toContain('AI Image Background Cleanup');
      expect(sql).toContain('ON CONFLICT');
    });
  });

  describe('endpoint permissions', () => {
    it('generate-description requires edit_products', () => {
      const src = fs.readFileSync(path.join(__dirname, 'product-ai-helpers.controller.ts'), 'utf-8');
      expect(src).toContain("RequirePermissions(P.edit)");
      expect(src).toContain("'products'");
    });

    it('suggest-category requires view_products', () => {
      const src = fs.readFileSync(path.join(__dirname, 'product-ai-helpers.controller.ts'), 'utf-8');
      expect(src).toContain("RequirePermissions(P.view)");
    });
  });
});
