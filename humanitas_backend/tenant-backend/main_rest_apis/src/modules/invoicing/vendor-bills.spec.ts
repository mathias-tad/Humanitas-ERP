import * as fs from 'fs';
import * as path from 'path';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { PERMISSION_CATALOG } from '../roles/permission-catalog';
import {
  ALL_VENDOR_BILL_PERMISSIONS, VENDOR_BILL_ADMIN_ONLY_PERMISSIONS, VENDOR_BILL_EMPLOYEE_PERMISSIONS, VENDOR_BILL_MANAGER_PERMISSIONS,
} from './invoicing.permissions';
import {
  billCancelProblem, billDaysOverdue, billDueDate, billLineAmounts, billLinesProblem, billPaymentProblem, billPaymentState, billPostProblem,
  billResetProblem, billTotals, computeWithholding, defaultBillTax,
} from './vendor-bills.rules';
import { VendorBillsService } from './vendor-bills.service';

describe('vendor bills', () => {
  it('charges VAT 15% for a VAT-registered vendor, else turnover tax 2% on goods and 10% on services', () => {
    expect(defaultBillTax('1234567', 'storable')).toBe('VAT15');
    expect(defaultBillTax(null, 'storable')).toBe('TOT2');
    expect(defaultBillTax('', 'service')).toBe('TOT10');
    expect(billLineAmounts(100, 850, 0, 'VAT15')).toEqual({ pre_tax_value: 85000, tax_amount: 12750, total: 97750 });
    expect(billLineAmounts(3, 99.99, 10, 'TOT2')).toEqual({ pre_tax_value: 269.97, tax_amount: 5.4, total: 275.37 });
  });

  it('totals a bill and pays the vendor the total less the tax withheld', () => {
    const t = billTotals([{ pre_tax_value: 1000, tax_amount: 150 }, { display_type: 'note', pre_tax_value: 0, tax_amount: 0 }, { pre_tax_value: 500, tax_amount: 10 }], 30);
    expect(t).toEqual({ amount_untaxed: 1500, amount_tax: 160, amount_total: 1660, amount_due: 1630 });
    expect(billPaymentState(1630, 0)).toBe('not_paid');
    expect(billPaymentState(1630, 1000)).toBe('partial');
    expect(billPaymentState(1630, 1630)).toBe('paid');
    expect(billDueDate('2026-12-13', 30)).toBe('2027-01-12');
    expect(billDaysOverdue('2026-12-01', '2026-12-13')).toBe(12);
    expect(billDaysOverdue('2026-12-20', '2026-12-13')).toBe(0);
  });

  it('checks lines, posting, resets, cancellations and payments', () => {
    expect(billLinesProblem([{ name: 'Rent', quantity: 1, unit_price: 100 }, { display_type: 'section', name: 'Goods' }])).toBeNull();
    expect(billLinesProblem([{ name: 'Rent', quantity: 0, unit_price: 100 }])).toMatch(/more than zero/);
    expect(billLinesProblem([{ name: 'Rent', quantity: 1 }])).toMatch(/price/);
    expect(billLinesProblem([{ name: 'Rent', quantity: 1, unit_price: 1, tax_code: 'XX' }])).toMatch(/Unknown tax/);
    expect(billPostProblem({ state: 'draft', vendor_reference: '', amount_total: 10 }, 1)).toMatch(/invoice number/);
    expect(billPostProblem({ state: 'draft', vendor_reference: 'A-1', amount_total: 10 }, 0)).toMatch(/at least one line/);
    expect(billPostProblem({ state: 'draft', vendor_reference: 'A-1', amount_total: 10, amount_withholding: 11 }, 1)).toMatch(/withheld/);
    expect(billPostProblem({ state: 'draft', vendor_reference: 'A-1', amount_total: 10 }, 1)).toBeNull();
    expect(billResetProblem({ state: 'posted', amount_paid: 5 })).toMatch(/payments first/);
    expect(billCancelProblem({ state: 'posted', amount_paid: 0 })).toBeNull();
    expect(billPaymentProblem(101, 100, 'posted')).toMatch(/more than the 100.00/);
    expect(billPaymentProblem(10.555, 100, 'posted')).toMatch(/2 decimals/);
    expect(billPaymentProblem(10, 100, 'draft')).toMatch(/posted/);
    expect(billPaymentProblem(100, 100, 'posted')).toBeNull();
  });

  it('keeps deleting, resetting and cancelling payments for administrators; employees do not see bills', () => {
    for (const p of VENDOR_BILL_ADMIN_ONLY_PERMISSIONS) expect(VENDOR_BILL_MANAGER_PERMISSIONS).not.toContain(p);
    expect(VENDOR_BILL_MANAGER_PERMISSIONS).toContain('post_vendor_bills');
    expect(VENDOR_BILL_EMPLOYEE_PERMISSIONS).toEqual([]);
    expect(new Set(ALL_VENDOR_BILL_PERMISSIONS).size).toBe(ALL_VENDOR_BILL_PERMISSIONS.length);
  });

  it('lists every vendor bill permission in Access Control and in the AI knowledge base, with mobile steps', () => {
    const catalog = new Map(PERMISSION_CATALOG.map((p) => [p.id, p.module]));
    expect(ALL_VENDOR_BILL_PERMISSIONS.filter((p) => catalog.get(p) !== 'invoicing')).toEqual([]);
    const billKb = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', 'tenant', '20261213000601_ai_knowledge_vendor_bills.sql'), 'utf8');
    const allKb = billKb + fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', 'tenant', '20270117000102_ai_knowledge_purchasing_round3.sql'), 'utf8');
    expect(ALL_VENDOR_BILL_PERMISSIONS.filter((p) => !allKb.includes(`"${p}"`))).toEqual([]);
    expect(billKb.split('"mobile": [').length - 1).toBe(2);
  });

  describe('withholding thresholds (Proclamation 1395/2025)', () => {
    const rate3pct = { rate: 3, goods_threshold: 20000, services_threshold: 10000 };

    it('gives 0 when goods and services are both below their thresholds', () => {
      const lines = [
        { pre_tax_value: 19999, product_type: 'storable' },
        { pre_tax_value: 9999, product_type: 'service' },
      ];
      expect(computeWithholding(rate3pct, lines)).toBe(0);
    });

    it('withholds 3% on goods of ETB 25,000 (above 20,000 threshold) → 750.00', () => {
      const lines = [{ pre_tax_value: 25000, product_type: 'storable' }];
      expect(computeWithholding(rate3pct, lines)).toBe(750);
    });

    it('withholds on goods that meet the threshold but not services below theirs', () => {
      const lines = [
        { pre_tax_value: 25000, product_type: 'storable' },
        { pre_tax_value: 5000, product_type: 'service' },
      ];
      expect(computeWithholding(rate3pct, lines)).toBe(750);
    });

    it('withholds on both goods and services when each meets its threshold', () => {
      const lines = [
        { pre_tax_value: 20000, product_type: 'storable' },
        { pre_tax_value: 10000, product_type: 'service' },
      ];
      expect(computeWithholding(rate3pct, lines)).toBe(900);
    });

    it('skips display-type lines (sections, notes)', () => {
      const lines = [
        { display_type: 'section', pre_tax_value: 0, product_type: null },
        { pre_tax_value: 25000, product_type: 'storable' },
      ];
      expect(computeWithholding(rate3pct, lines)).toBe(750);
    });

    it('gives 0 when rate is 0', () => {
      expect(computeWithholding({ rate: 0, goods_threshold: 0, services_threshold: 0 }, [{ pre_tax_value: 50000, product_type: 'storable' }])).toBe(0);
    });

    it('treats null product_type as goods', () => {
      const lines = [{ pre_tax_value: 25000, product_type: null }];
      expect(computeWithholding(rate3pct, lines)).toBe(750);
    });
  });

  describe('one certificate per bill (not per payment)', () => {
    it('registerPayment creates a certificate on first payment but not on second', async () => {
      const ctx = { tenantId: 't1', user: { sub: 'u1', role: 'admin', permissions: ['*'] } } as any;

      const billFirstPayment = {
        id: 'b1', name: 'BILL/2026/01', state: 'posted', vendor_id: 'v1', vendor_name: 'Acme',
        vendor_reference: 'V-01', amount_total: 25750, amount_residual: 25750, amount_paid: 0,
        amount_untaxed: 25000, amount_withholding: 750, withholding_certificate_id: null,
        withholding_rate_id: 'wr1', vendor_invoice_irn: 'IRN-01',
        company_id: 'c1', branch_id: 'b1', currency: 'ETB',
      };
      const billSecondPayment = {
        ...billFirstPayment, amount_residual: 15750, amount_paid: 10000,
        withholding_certificate_id: 'cert1',
      };

      let callCount = 0;
      let certCreateCalled = 0;

      const mockConn = {
        query: jest.fn(async (sql: string, _params: unknown[] = []) => {
          if (sql.includes('FROM vendor_bills WHERE') && sql.includes('SELECT')) {
            callCount++;
            return callCount <= 2 ? [billFirstPayment] : [billSecondPayment];
          }
          if (sql.includes('INSERT INTO vendor_bill_payments')) return [{ id: 'pay1' }];
          if (sql.includes('INSERT INTO invoice_sequences')) return [{ prefix: 'BPAY', n: 1 }];
          if (sql.includes('UPDATE vendor_bills SET amount_paid')) return [];
          if (sql.includes('SELECT amount_residual FROM vendor_bills')) return [{ amount_residual: 25750 }];
          if (sql.includes('withholding_tax_rates')) return [{ id: 'wr1', rate: 3, goods_threshold: 20000, services_threshold: 10000, mor_type: 'TWHT' }];
          if (sql.includes('UPDATE vendor_bills SET withholding_certificate_id')) return [];
          if (sql.includes('INSERT INTO activity_timeline')) return [];
          return [];
        }),
        transaction: jest.fn(async (fn: (m: unknown) => Promise<unknown>) => fn(mockConn)),
      };

      const mockCerts = {
        create: jest.fn(async () => {
          certCreateCalled++;
          return { id: 'cert1', certificate_number: 'WHC/2026/00001' };
        }),
      };

      const service = new VendorBillsService(
        { getTenantConnectionById: async () => mockConn } as any,
        { record: jest.fn() } as any,
        { notify: jest.fn(), onVeto: jest.fn() } as any,
        mockCerts as any,
      );

      await service.registerPayment(ctx, 'b1', { amount: 10000 } as any);
      expect(certCreateCalled).toBe(1);

      callCount = 2;
      await service.registerPayment(ctx, 'b1', { amount: 15000 } as any);
      expect(certCreateCalled).toBe(1);
    });
  });

  describe('posting', () => {
    const ctx = { tenantId: 't1', user: { sub: 'u1', role: 'admin', permissions: ['*'] } } as any;
    const draft = {
      id: 'b1', name: null, state: 'draft', vendor_id: 'v1', vendor_name: 'Abay', vendor_reference: 'A-1', bill_date: '2026-12-13', payment_terms_days: 30,
      amount_total: 1150, amount_due: 1150, amount_paid: 0, source_model: 'purchase_order', source_id: 'po1', company_id: null, branch_id: null,
    };
    const setup = (veto: (p: any) => Promise<string | null>) => {
      const sqls: Array<[string, unknown[]]> = [];
      const conn = {
        query: jest.fn(async (sql: string, params: unknown[] = []) => {
          sqls.push([sql, params]);
          if (sql.startsWith('SELECT * FROM vendor_bills')) return [draft];
          if (sql.includes('FROM vendor_bill_lines WHERE bill_id')) return [{ id: 'l1', name: 'Cement', product_id: 'p1', source_line_id: 'ol1', quantity: 1, unit_price: 1000, discount_percent: 0 }];
          if (sql.includes('INSERT INTO invoice_sequences')) return [{ prefix: 'BILL', n: 7 }];
          return [];
        }),
        transaction: async (fn: (m: unknown) => Promise<unknown>) => fn(conn),
      };
      const hooks = new ModuleHooksService();
      hooks.onVeto('vendor_bill.post', 'test', veto);
      const service = new VendorBillsService({ getTenantConnectionById: async () => conn } as any, { record: jest.fn() } as any, hooks, {} as any);
      return { service, sqls };
    };
    it('refuses a bill that differs from its order unless the differences are accepted, and records them', async () => {
      const veto = async (p: any) => {
        p.differences.push('Cement: price 1,000.00 on the bill, 950.00 on the order (+5.3%)');
        return p.acceptDifferences ? null : 'This bill differs from its purchase order';
      };
      const { service, sqls } = setup(veto);
      await expect(service.post(ctx, 'b1')).rejects.toThrow('differs from its purchase order');
      expect(sqls.some(([s]) => s.includes("SET name = $2, state = 'posted'"))).toBe(false);
      await service.post(ctx, 'b1', { accept_differences: true }).catch(() => undefined);
      const post = sqls.find(([s]) => s.includes("SET name = $2, state = 'posted'"))!;
      expect(post[1].slice(1, 2)).toEqual(['BILL/2026/00007']);
      expect(post[1][3]).toBe('exception');
      expect(String(post[1][4])).toContain('+5.3%');
    });

    it('refuses the same vendor invoice number twice', async () => {
      const { service } = setup(async () => null);
      const conn = await (service as any).databaseService.getTenantConnectionById();
      const original = conn.query;
      conn.query = jest.fn(async (sql: string, params: unknown[]) => (sql.includes('lower(trim(vendor_reference))') ? [{ name: 'BILL/2026/00001' }] : original(sql, params)));
      await expect(service.post(ctx, 'b1')).rejects.toThrow("Abay's invoice A-1 is already on BILL/2026/00001");
    });
  });
});
