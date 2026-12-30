import { BarcodeGenerationService } from './barcode-generation.service';
import { gs1CheckDigit, ean13, isValidGtin } from './product-structure';
import type { DatabaseService } from '../database/database.service';

describe('Barcode Generation', () => {
  describe('gs1CheckDigit (from product-structure)', () => {
    it('computes EAN-13 check digit for 629000000001', () => {
      expect(gs1CheckDigit('629000000001')).toBe(6);
    });
    it('computes UPC-A check digit for 01234567890', () => {
      expect(gs1CheckDigit('01234567890')).toBe(5);
    });
    it('throws on non-digits', () => {
      expect(() => gs1CheckDigit('abc')).toThrow('digits only');
    });
  });

  describe('ean13', () => {
    it('generates a valid 13-digit EAN from prefix 20 and sequence 1', () => {
      const code = ean13('20', 1);
      expect(code).toHaveLength(13);
      expect(code.startsWith('20')).toBe(true);
      expect(isValidGtin(code)).toBe(true);
    });
    it('generates a valid EAN for sequence 999999', () => {
      const code = ean13('20', 999999);
      expect(code).toHaveLength(13);
      expect(isValidGtin(code)).toBe(true);
    });
  });

  describe('isValidGtin', () => {
    it('accepts a valid EAN-13', () => expect(isValidGtin('6290000000016')).toBe(true));
    it('rejects an invalid check digit', () => expect(isValidGtin('6290000000017')).toBe(false));
    it('accepts a valid UPC-A', () => expect(isValidGtin('012345678905')).toBe(true));
    it('rejects too-short codes', () => expect(isValidGtin('12345')).toBe(false));
  });

  describe('BarcodeGenerationService', () => {
    const svc = new BarcodeGenerationService({} as unknown as DatabaseService);

    describe('code128Value', () => {
      it('returns the identifier trimmed', () => {
        expect(svc.code128Value('  SKU-001 ')).toBe('SKU-001');
      });
      it('throws on empty identifier', () => {
        expect(() => svc.code128Value('')).toThrow('SKU or item code');
      });
    });

    describe('upcaValue', () => {
      it('generates a valid 12-digit UPC-A', () => {
        const code = svc.upcaValue('0', 1);
        expect(code).toHaveLength(12);
        expect(isValidGtin(code)).toBe(true);
      });
    });

    describe('signQr / verifyQr', () => {
      const originalEnv = process.env;

      beforeEach(() => {
        process.env = { ...originalEnv, PRODUCT_QR_HMAC_KEY: 'test-key-current', PRODUCT_QR_HMAC_KEY_PREV: 'test-key-previous' };
      });
      afterEach(() => { process.env = originalEnv; });

      it('signs and verifies with the current key', () => {
        const { payload, signature, keyVersion } = svc.signQr({ id: 'p1', sku: 'SKU-1', name: 'Test Product' });
        expect(keyVersion).toBe(2);
        expect(signature).toHaveLength(64);
        const result = svc.verifyQr(payload, signature);
        expect(result.valid).toBe(true);
        expect(result.data?.id).toBe('p1');
        expect(result.keyVersion).toBe(2);
      });

      it('verifies with the previous key after rotation', () => {
        process.env.PRODUCT_QR_HMAC_KEY = 'test-key-previous';
        const { payload, signature } = svc.signQr({ id: 'p2', sku: null, name: 'Product 2' });
        process.env.PRODUCT_QR_HMAC_KEY = 'test-key-new';
        process.env.PRODUCT_QR_HMAC_KEY_PREV = 'test-key-previous';
        const result = svc.verifyQr(payload, signature);
        expect(result.valid).toBe(true);
        expect(result.keyVersion).toBe(1);
      });

      it('rejects a tampered payload', () => {
        const { payload, signature } = svc.signQr({ id: 'p3', sku: 'X', name: 'Y' });
        const tampered = payload.replace('"p3"', '"hacked"');
        const result = svc.verifyQr(tampered, signature);
        expect(result.valid).toBe(false);
      });

      it('rejects when no key is configured', () => {
        delete process.env.PRODUCT_QR_HMAC_KEY;
        delete process.env.PRODUCT_QR_HMAC_KEY_PREV;
        const result = svc.verifyQr('{}', 'abc');
        expect(result.valid).toBe(false);
      });

      it('throws on sign when no key is configured', () => {
        delete process.env.PRODUCT_QR_HMAC_KEY;
        expect(() => svc.signQr({ id: 'p4', sku: null, name: 'T' })).toThrow('QR code signing is not configured');
      });
    });
  });
});

describe('Digital product type', () => {
  it('is included in PRODUCT_TYPES', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { PRODUCT_TYPES } = require('./dto/products.dto');
    expect(PRODUCT_TYPES).toContain('digital');
  });

  it('digital products skip the no_barcode and no_cost issue checks', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { ISSUE_SQL } = require('./product-structure');
    expect(ISSUE_SQL.no_barcode).toContain("'digital'");
    expect(ISSUE_SQL.no_cost).toContain("'digital'");
  });
});
