import { ALL_POS_PERMISSIONS, POS_ADMIN_ONLY_PERMISSIONS, POS_MANAGER_PERMISSIONS, POS_CASHIER_PERMISSIONS } from './pos.permissions';
import { PosOrderService } from './pos-order.service';
import type { DatabaseService } from '../database/database.service';
import type { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { TaxClient } from '../invoicing/tax.client';

describe('POS Permissions', () => {
  it('all permission constants should be strings', () => {
    expect(ALL_POS_PERMISSIONS.every((p) => typeof p === 'string')).toBe(true);
  });

  it('ALL_POS_PERMISSIONS should have no duplicates', () => {
    const unique = new Set(ALL_POS_PERMISSIONS);
    expect(unique.size).toBe(ALL_POS_PERMISSIONS.length);
  });

  it('admin-only permissions should be a subset of all permissions', () => {
    POS_ADMIN_ONLY_PERMISSIONS.forEach((p) => {
      expect(ALL_POS_PERMISSIONS).toContain(p);
    });
  });

  it('manager permissions should be a subset of all permissions', () => {
    POS_MANAGER_PERMISSIONS.forEach((p) => {
      expect(ALL_POS_PERMISSIONS).toContain(p);
    });
  });

  it('cashier permissions should be a subset of all permissions', () => {
    POS_CASHIER_PERMISSIONS.forEach((p) => {
      expect(ALL_POS_PERMISSIONS).toContain(p);
    });
  });

  it('cashier should not have admin-only permissions', () => {
    POS_CASHIER_PERMISSIONS.forEach((p) => {
      expect(POS_ADMIN_ONLY_PERMISSIONS).not.toContain(p);
    });
  });
});

describe('PosModule', () => {
  it('module should be importable', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { PosModule } = require('./pos.module');
    expect(PosModule).toBeDefined();
  });
});

/* ------------------------------------------------------------------ */
/*  PosOrderService unit tests                                        */
/* ------------------------------------------------------------------ */

type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  const transaction = jest.fn(async (fn: (m: any) => Promise<any>) => fn({ query }));
  return { query, transaction, calls };
}

function fakeTaxClient(): TaxClient {
  return {
    calculate: jest.fn(async (_tenantId: string, _tt: string, lines: any[]) => ({
      lines: lines.map((l: any) => {
        const qty = Number(l.quantity);
        const price = Number(l.unit_price);
        const disc = Number(l.discount_percent ?? 0);
        const excRate = Number(l.excise_rate ?? 0);
        const gross = qty * price;
        const excise = gross * excRate / 100;
        const discAmt = (gross + excise) * disc / 100;
        const preTax = gross + excise - discAmt;
        const rate = l.tax_code === 'VAT15' ? 0.15 : l.tax_code === 'TOT2' ? 0.02 : l.tax_code === 'TOT10' ? 0.10 : 0;
        const tax = Math.round(preTax * rate * 100) / 100;
        return { line_total: String(gross), excise_amount: String(excise), discount_amount: String(discAmt), pre_tax_value: String(preTax), tax_amount: String(tax), total: String(preTax + tax), tax_code: l.tax_code ?? 'VAT15' };
      }),
      totals: (() => {
        let total = 0, tax = 0, untaxed = 0, discount = 0, excise = 0;
        for (const l of lines) {
          const qty = Number(l.quantity);
          const price = Number(l.unit_price);
          const disc = Number(l.discount_percent ?? 0);
          const excRate = Number(l.excise_rate ?? 0);
          const gross = qty * price;
          const exc = gross * excRate / 100;
          const discAmt = (gross + exc) * disc / 100;
          const preTax = gross + exc - discAmt;
          const rate = l.tax_code === 'VAT15' ? 0.15 : l.tax_code === 'TOT2' ? 0.02 : l.tax_code === 'TOT10' ? 0.10 : 0;
          const t = Math.round(preTax * rate * 100) / 100;
          total += preTax + t; tax += t; untaxed += preTax; discount += discAmt; excise += exc;
        }
        return { grand_total: String(total), tax_amount: String(tax), untaxed_amount: String(untaxed), total_discount: String(discount), total_excise: String(excise), vat_withheld: '0', total_amount: String(total) };
      })(),
    })),
  } as unknown as TaxClient;
}

function makeSvc(conn: ReturnType<typeof fakeConn>, hooks?: Partial<ModuleHooksService>, taxes?: TaxClient) {
  const db = {
    getTenantConnectionById: jest.fn().mockResolvedValue(conn),
  } as unknown as DatabaseService;
  const hooksService = hooks ? (hooks as ModuleHooksService) : undefined;
  return new PosOrderService(db, hooksService, taxes ?? fakeTaxClient());
}

const ctx = {
  tenantId: 't1',
  user: {
    sub: 'u1', email: 'cashier@test.com', tenantId: 't1', tenantSlug: 't',
    role: 'cashier',
    permissions: ['view_pos_orders', 'create_pos_orders', 'edit_pos_orders', 'delete_pos_orders'],
  },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as any;

const baseSession = { id: 'sess1', config_id: 'cfg1', state: 'opened', company_id: 'c1', branch_id: 'b1' };
const baseConfig = {
  id: 'cfg1', receipt_prefix: 'POS', next_receipt_number: 1,
  max_discount_percent: 10, allow_price_override: false, allow_refunds: true,
  warehouse_id: 'wh1',
};
const baseOrder = {
  id: 'o1', name: 'POS001-00001', state: 'draft', config_id: 'cfg1', session_id: 'sess1',
  customer_id: null, customer_name: null, table_id: null, order_type: 'dine_in',
  amount_total: 115.00, amount_tax: 15, amount_untaxed: 100, amount_discount: 0,
  amount_vat_withheld: 0, transaction_type: 'B2C',
  company_id: 'c1', branch_id: 'b1',
};

function scopeRoutes() {
  return [
    [/SELECT company_id FROM users/, () => [{ company_id: 'c1' }]] as Route,
    [/user_company_access/, () => [{ company_id: 'c1', is_default: true }]] as Route,
    [/SELECT id FROM companies/, () => [{ id: 'c1' }]] as Route,
  ];
}

function getRoutes(order: Record<string, any>, lines: Record<string, any>[] = [], payments: Record<string, any>[] = []) {
  return [
    // get() query uses multi-line SQL with LEFT JOINs — match on the unique WHERE
    [/FROM pos_order o[\s\S]*WHERE o\.id/, () => [order]] as Route,
    [/FROM pos_order_line WHERE order_id/, () => lines] as Route,
    [/FROM pos_payment WHERE order_id/, () => payments] as Route,
  ];
}

describe('PosOrderService', () => {
  describe('tax engine integration', () => {
    it('calls TaxClient.calculate and uses its totals for the INSERT', async () => {
      const b2gOrder = { ...baseOrder, id: 'o2', transaction_type: 'B2G', customer_id: 'gov1' };
      const mockTax = fakeTaxClient();
      const conn = fakeConn([
        ...scopeRoutes(),
        [/SELECT \* FROM pos_session/, () => [baseSession]],
        [/SELECT \* FROM pos_config/, () => [baseConfig]],
        [/SELECT receipt_prefix/, () => [{ receipt_prefix: 'POS', next_receipt_number: 1 }]],
        [/SELECT COUNT\(\*\)/, () => [{ n: 0 }]],
        [/UPDATE pos_config SET next_receipt_number/, () => []],
        [/SELECT name FROM contacts/, () => [{ name: 'Gov Agency' }]],
        [/SELECT tin, region, city/, () => [{ tin: '1234567890', region: 'Addis Ababa', city: 'AA' }]],
        [/INSERT INTO pos_order \(/, () => [b2gOrder]],
        [/INSERT INTO pos_order_line/, () => []],
        ...getRoutes({ ...b2gOrder, amount_vat_withheld: 0 }),
      ]);

      const svc = makeSvc(conn, undefined, mockTax);
      const managerCtx = { ...ctx, user: { ...ctx.user, permissions: ['*'] } };

      await svc.create(managerCtx, {
        session_id: 'sess1', order_type: 'dine_in', transaction_type: 'B2G',
        customer_id: 'gov1',
        lines: [{ product_id: 'p1', product_name: 'Item', quantity: 1, unit_price: 100, tax_code: 'VAT15' }],
      } as any);

      expect(mockTax.calculate).toHaveBeenCalledTimes(1);
      expect(mockTax.calculate).toHaveBeenCalledWith('t1', 'B2G', expect.any(Array));

      const insertCall = conn.calls.find((c) => /INSERT INTO pos_order \(/.test(c.sql));
      expect(insertCall).toBeDefined();
    });

    it('refuses the sale when the tax calculator is unavailable', async () => {
      const { ServiceUnavailableException } = require('@nestjs/common');
      const failingTax = {
        calculate: jest.fn().mockRejectedValue(new ServiceUnavailableException('Offline')),
      } as unknown as TaxClient;
      const conn = fakeConn([
        ...scopeRoutes(),
        [/SELECT \* FROM pos_session/, () => [baseSession]],
        [/SELECT \* FROM pos_config/, () => [baseConfig]],
        [/SELECT receipt_prefix/, () => [{ receipt_prefix: 'POS', next_receipt_number: 1 }]],
        [/SELECT COUNT\(\*\)/, () => [{ n: 0 }]],
        [/UPDATE pos_config SET next_receipt_number/, () => []],
      ]);

      const svc = makeSvc(conn, undefined, failingTax);
      const managerCtx = { ...ctx, user: { ...ctx.user, permissions: ['*'] } };

      await expect(
        svc.create(managerCtx, {
          session_id: 'sess1', order_type: 'dine_in',
          lines: [{ product_id: 'p1', product_name: 'Item', quantity: 1, unit_price: 100, tax_code: 'VAT15' }],
        } as any),
      ).rejects.toThrow(/tax calculator/i);
    });
  });

  describe('server-side permission checks', () => {
    it('rejects discount above limit without approve_pos_discounts permission', async () => {
      const conn = fakeConn([
        ...scopeRoutes(),
        [/SELECT \* FROM pos_session/, () => [baseSession]],
        [/SELECT \* FROM pos_config/, () => [{ ...baseConfig, max_discount_percent: 10 }]],
      ]);

      const svc = makeSvc(conn);

      await expect(
        svc.create(ctx, {
          session_id: 'sess1', order_type: 'dine_in',
          lines: [{ product_id: 'p1', product_name: 'Item', quantity: 1, unit_price: 100, discount_percent: 15 }],
        } as any),
      ).rejects.toThrow(/Discount 15% exceeds the terminal limit of 10%/);
    });

    it('allows discount above limit with approve_pos_discounts permission', async () => {
      const conn = fakeConn([
        ...scopeRoutes(),
        [/SELECT \* FROM pos_session/, () => [baseSession]],
        [/SELECT \* FROM pos_config/, () => [baseConfig]],
        [/SELECT receipt_prefix/, () => [{ receipt_prefix: 'POS', next_receipt_number: 1 }]],
        [/SELECT COUNT\(\*\)/, () => [{ n: 0 }]],
        [/UPDATE pos_config SET next_receipt_number/, () => []],
        [/INSERT INTO pos_order \(/, () => [baseOrder]],
        [/INSERT INTO pos_order_line/, () => []],
        ...getRoutes(baseOrder),
      ]);

      const svc = makeSvc(conn);
      const managerCtx = { ...ctx, user: { ...ctx.user, permissions: [...ctx.user.permissions, 'approve_pos_discounts'] } };

      const order = await svc.create(managerCtx, {
        session_id: 'sess1', order_type: 'dine_in',
        lines: [{ product_id: 'p1', product_name: 'Item', quantity: 1, unit_price: 100, discount_percent: 15 }],
      } as any);
      expect(order).toBeDefined();
    });

    it('rejects price override without approve_pos_price_overrides permission', async () => {
      const conn = fakeConn([
        ...scopeRoutes(),
        [/SELECT \* FROM pos_session/, () => [baseSession]],
        [/SELECT \* FROM pos_config/, () => [{ ...baseConfig, allow_price_override: false }]],
      ]);

      const svc = makeSvc(conn);

      await expect(
        svc.create(ctx, {
          session_id: 'sess1', order_type: 'dine_in',
          lines: [{ product_id: 'p1', product_name: 'Item', quantity: 1, unit_price: 100, _price_overridden: true }],
        } as any),
      ).rejects.toThrow(/Price overrides are not allowed/);
    });

    it('rejects refund without approve_pos_refunds when terminal disallows refunds', async () => {
      const paidOrder = {
        ...baseOrder, id: 'o1', state: 'paid', is_refund: false,
        transaction_type: 'B2C', invoice_id: 'inv1',
      };
      const paidLines = [{ id: 'l1', product_id: 'p1', product_name: 'Item', quantity: 1, unit_price: 100 }];

      const conn = fakeConn([
        ...scopeRoutes(),
        ...getRoutes(paidOrder, paidLines),
        [/SELECT allow_refunds, warehouse_id FROM pos_config/, () => [{ allow_refunds: false, warehouse_id: 'wh1' }]],
      ]);

      const svc = makeSvc(conn);

      await expect(
        svc.refund(ctx, 'o1', { reason: 'Customer request' } as any),
      ).rejects.toThrow(/Refunds are not allowed on this terminal/);
    });
  });

  describe('hooks', () => {
    it('fires pos.paid hook with correct payload after pay()', async () => {
      const draftOrder = {
        ...baseOrder, state: 'draft', customer_id: 'cust1', customer_name: 'John',
      };
      const orderLines = [
        {
          id: 'l1', product_id: 'p1', product_name: 'Item', quantity: 2, unit_price: 50,
          discount_percent: 0, tax_code: 'VAT15', excise_rate: 0, item_code: 'I001',
          invoice_description: 'Item desc', uom_mor_code: 'EA', harmonization_code: null,
        },
      ];

      const notify = jest.fn();
      const conn = fakeConn([
        ...scopeRoutes(),
        ...getRoutes({ ...draftOrder, lines: orderLines, payments: [] }, orderLines),
        [/SELECT warehouse_id FROM pos_config/, () => [{ warehouse_id: 'wh1' }]],
        [/SELECT name, type FROM pos_payment_method/, () => [{ name: 'Cash', type: 'cash' }]],
        [/INSERT INTO pos_payment/, () => []],
        [/UPDATE pos_order SET state = 'paid'/, () => []],
        [/UPDATE pos_session/, () => []],
        [/UPDATE pos_table/, () => []],
      ]);

      const svc = makeSvc(conn, { notify });
      const managerCtx = { ...ctx, user: { ...ctx.user, permissions: ['*'] } };

      await svc.pay(managerCtx, 'o1', {
        payments: [{ payment_method_id: 'pm1', amount: 115 }],
      } as any);

      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenCalledWith('pos.paid', expect.objectContaining({
        tenantId: 't1',
        order: expect.objectContaining({ id: 'o1', name: 'POS001-00001' }),
        payments: expect.arrayContaining([expect.objectContaining({ type: 'cash', amount: 115 })]),
        config: { warehouse_id: 'wh1' },
      }));
    });

    it('fires pos.refunded hook with correct quantities for partial refund', async () => {
      const paidOrder = {
        ...baseOrder, id: 'o1', state: 'paid', is_refund: false,
        transaction_type: 'B2C', invoice_id: 'inv1',
      };
      const paidLines = [
        { id: 'l1', product_id: 'p1', product_name: 'Widget', quantity: 5, unit_price: 100,
          discount_percent: 0, tax_code: 'VAT15', excise_rate: 0, refunded_qty: 0,
          excise_amount: 0, discount_amount: 0, tax_amount: 75, line_total: 500,
          company_id: 'c1', branch_id: 'b1', sku: null },
        { id: 'l2', product_id: 'p2', product_name: 'Gadget', quantity: 3, unit_price: 200,
          discount_percent: 0, tax_code: 'VAT15', excise_rate: 0, refunded_qty: 0,
          excise_amount: 0, discount_amount: 0, tax_amount: 90, line_total: 600,
          company_id: 'c1', branch_id: 'b1', sku: null },
      ];

      const notify = jest.fn();
      const conn = fakeConn([
        ...scopeRoutes(),
        ...getRoutes({ ...paidOrder, lines: paidLines, payments: [] }, paidLines),
        [/SELECT allow_refunds, warehouse_id FROM pos_config/, () => [{ allow_refunds: true, warehouse_id: 'wh1' }]],
        [/SELECT COUNT\(\*\) AS n FROM pos_order WHERE original_order_id/, () => [{ n: 0 }]],
        [/INSERT INTO pos_order \(/, (p: any[]) => [{ ...paidOrder, id: 'ref1', name: p[0], is_refund: true, state: 'refunded' }]],
        [/INSERT INTO pos_order_line/, () => []],
        [/UPDATE pos_order_line SET refunded_qty/, () => []],
        [/SELECT quantity, refunded_qty FROM pos_order_line WHERE order_id/, () => paidLines.map((l) => ({ quantity: l.quantity, refunded_qty: l.id === 'l1' ? 2 : 0 }))],
        [/FROM pos_payment pp JOIN pos_payment_method/, () => [{ payment_method_id: 'pm1', payment_method_name: 'Cash', amount: 1175, type: 'cash' }]],
        [/INSERT INTO pos_payment/, () => []],
      ]);

      const svc = makeSvc(conn, { notify });
      const managerCtx = { ...ctx, user: { ...ctx.user, permissions: ['*'] } };

      await svc.refund(managerCtx, 'o1', {
        reason: 'Partial return', lines: [{ line_id: 'l1', quantity: 2 }],
      } as any);

      expect(notify).toHaveBeenCalledWith('pos.refunded', expect.objectContaining({
        lines: expect.arrayContaining([
          expect.objectContaining({ id: 'l1', quantity: 2, product_name: 'Widget' }),
        ]),
      }));
      expect(notify.mock.calls[0][1].lines).toHaveLength(1);
    });

    it('rejects refund exceeding remaining quantity', async () => {
      const paidOrder = {
        ...baseOrder, id: 'o1', state: 'paid', is_refund: false,
        transaction_type: 'B2C', invoice_id: 'inv1',
      };
      const paidLines = [
        { id: 'l1', product_id: 'p1', product_name: 'Widget', quantity: 3, unit_price: 100,
          discount_percent: 0, tax_code: 'VAT15', excise_rate: 0, refunded_qty: 2,
          excise_amount: 0, discount_amount: 0, tax_amount: 15, line_total: 100,
          company_id: 'c1', branch_id: 'b1', sku: null },
      ];

      const conn = fakeConn([
        ...scopeRoutes(),
        ...getRoutes({ ...paidOrder, lines: paidLines, payments: [] }, paidLines),
        [/SELECT allow_refunds, warehouse_id FROM pos_config/, () => [{ allow_refunds: true, warehouse_id: 'wh1' }]],
      ]);

      const svc = makeSvc(conn);
      const managerCtx = { ...ctx, user: { ...ctx.user, permissions: ['*'] } };

      await expect(
        svc.refund(managerCtx, 'o1', { reason: 'Too much', lines: [{ line_id: 'l1', quantity: 2 }] } as any),
      ).rejects.toThrow(/can still be refunded/i);
    });

    it('rejects refund when nothing left to refund', async () => {
      const paidOrder = {
        ...baseOrder, id: 'o1', state: 'paid', is_refund: false,
        transaction_type: 'B2C', invoice_id: 'inv1',
      };
      const paidLines = [
        { id: 'l1', product_id: 'p1', product_name: 'Widget', quantity: 3, unit_price: 100,
          discount_percent: 0, tax_code: 'VAT15', excise_rate: 0, refunded_qty: 3,
          excise_amount: 0, discount_amount: 0, tax_amount: 45, line_total: 300,
          company_id: 'c1', branch_id: 'b1', sku: null },
      ];

      const conn = fakeConn([
        ...scopeRoutes(),
        ...getRoutes({ ...paidOrder, lines: paidLines, payments: [] }, paidLines),
        [/SELECT allow_refunds, warehouse_id FROM pos_config/, () => [{ allow_refunds: true, warehouse_id: 'wh1' }]],
      ]);

      const svc = makeSvc(conn);
      const managerCtx = { ...ctx, user: { ...ctx.user, permissions: ['*'] } };

      await expect(
        svc.refund(managerCtx, 'o1', { reason: 'Already done' } as any),
      ).rejects.toThrow(/Nothing left to refund/);
    });

    it('uses original payment method for store-credit refund, not CASH', async () => {
      const paidOrder = {
        ...baseOrder, id: 'o1', state: 'paid', is_refund: false,
        transaction_type: 'B2C', invoice_id: 'inv1',
      };
      const paidLines = [
        { id: 'l1', product_id: 'p1', product_name: 'Gift Card Item', quantity: 2, unit_price: 50,
          discount_percent: 0, tax_code: 'VAT15', excise_rate: 0, refunded_qty: 0,
          excise_amount: 0, discount_amount: 0, tax_amount: 15, line_total: 100,
          company_id: 'c1', branch_id: 'b1', sku: null },
      ];
      const originalPayments = [
        { payment_method_id: 'pm_sc', payment_method_name: 'Store Credit', amount: 115, type: 'store_credit' },
      ];

      const notify = jest.fn();
      const conn = fakeConn([
        ...scopeRoutes(),
        ...getRoutes({ ...paidOrder, lines: paidLines, payments: [] }, paidLines),
        [/SELECT allow_refunds, warehouse_id FROM pos_config/, () => [{ allow_refunds: true, warehouse_id: 'wh1' }]],
        [/SELECT COUNT\(\*\) AS n FROM pos_order WHERE original_order_id/, () => [{ n: 0 }]],
        [/INSERT INTO pos_order \(/, (p: any[]) => [{ ...paidOrder, id: 'ref1', name: p[0], is_refund: true, state: 'refunded' }]],
        [/INSERT INTO pos_order_line/, () => []],
        [/UPDATE pos_order_line SET refunded_qty/, () => []],
        [/SELECT quantity, refunded_qty FROM pos_order_line WHERE order_id/, () => paidLines.map((l) => ({ quantity: l.quantity, refunded_qty: 2 }))],
        [/FROM pos_payment pp JOIN pos_payment_method/, () => originalPayments],
        [/INSERT INTO pos_payment/, () => []],
      ]);

      const svc = makeSvc(conn, { notify });
      const managerCtx = { ...ctx, user: { ...ctx.user, permissions: ['*'] } };

      await svc.refund(managerCtx, 'o1', { reason: 'Return store credit' } as any);

      const paymentInsert = conn.calls.find((c) => /INSERT INTO pos_payment/.test(c.sql));
      expect(paymentInsert).toBeDefined();
      expect(paymentInsert!.params).toEqual(
        expect.arrayContaining(['pm_sc']),
      );
    });

    it('does not fire hook when ModuleHooksService is not injected', async () => {
      const draftOrder = { ...baseOrder, state: 'draft' };
      const orderLines = [
        {
          id: 'l1', product_id: 'p1', product_name: 'Item', quantity: 1, unit_price: 100,
          discount_percent: 0, tax_code: null, excise_rate: 0, item_code: null,
          invoice_description: null, uom_mor_code: null, harmonization_code: null,
        },
      ];

      const conn = fakeConn([
        ...scopeRoutes(),
        ...getRoutes({ ...draftOrder, lines: orderLines, payments: [] }, orderLines),
        [/SELECT warehouse_id FROM pos_config/, () => [{ warehouse_id: null }]],
        [/SELECT name, type FROM pos_payment_method/, () => [{ name: 'Cash', type: 'cash' }]],
        [/INSERT INTO pos_payment/, () => []],
        [/UPDATE pos_order SET state = 'paid'/, () => []],
        [/UPDATE pos_session/, () => []],
      ]);

      // No hooks injected — should not throw
      const svc = makeSvc(conn);
      const managerCtx = { ...ctx, user: { ...ctx.user, permissions: ['*'] } };

      await expect(
        svc.pay(managerCtx, 'o1', {
          payments: [{ payment_method_id: 'pm1', amount: 115 }],
        } as any),
      ).resolves.toBeDefined();
    });
  });

  describe('mixed tax codes parity', () => {
    it('order with VAT15, TOT2, excise and discount uses TaxClient totals', async () => {
      const mockTax = fakeTaxClient();
      const conn = fakeConn([
        ...scopeRoutes(),
        [/SELECT \* FROM pos_session/, () => [baseSession]],
        [/SELECT \* FROM pos_config/, () => [baseConfig]],
        [/SELECT receipt_prefix/, () => [{ receipt_prefix: 'POS', next_receipt_number: 2 }]],
        [/SELECT COUNT\(\*\)/, () => [{ n: 0 }]],
        [/UPDATE pos_config SET next_receipt_number/, () => []],
        [/INSERT INTO pos_order \(/, (p: any[]) => [{
          id: 'o_mixed', name: p[0], state: 'draft', config_id: 'cfg1', session_id: 'sess1',
          customer_id: null, customer_name: null, table_id: null, order_type: 'takeaway',
          amount_total: 0, amount_tax: 0, amount_untaxed: 0, amount_discount: 0,
          amount_vat_withheld: 0, transaction_type: 'B2C',
          company_id: 'c1', branch_id: 'b1',
        }]],
        [/INSERT INTO pos_order_line/, () => []],
        ...getRoutes({
          id: 'o_mixed', name: 'POS001-00002', state: 'draft', config_id: 'cfg1',
          session_id: 'sess1', customer_id: null, customer_name: null, table_id: null,
          order_type: 'takeaway', amount_total: 362.5, amount_tax: 32.5, amount_untaxed: 330,
          amount_discount: 20, amount_vat_withheld: 0, transaction_type: 'B2C',
          company_id: 'c1', branch_id: 'b1',
        }),
      ]);

      const svc = makeSvc(conn, undefined, mockTax);
      const managerCtx = { ...ctx, user: { ...ctx.user, permissions: ['*'] } };

      await svc.create(managerCtx, {
        session_id: 'sess1', order_type: 'takeaway',
        lines: [
          { product_id: 'p1', product_name: 'VAT Item', quantity: 2, unit_price: 100, tax_code: 'VAT15', discount_percent: 10 },
          { product_id: 'p2', product_name: 'TOT Item', quantity: 1, unit_price: 200, tax_code: 'TOT2', excise_rate: 5 },
        ],
      } as any);

      expect(mockTax.calculate).toHaveBeenCalledTimes(1);
      const taxLines = (mockTax.calculate as jest.Mock).mock.calls[0][2];
      expect(taxLines).toHaveLength(2);
      expect(taxLines[0].tax_code).toBe('VAT15');
      expect(taxLines[1].tax_code).toBe('TOT2');
    });
  });

  describe('retryPendingBridges', () => {
    it('retries failed orders and re-fires the hooks', async () => {
      const failedOrders = [
        { ...baseOrder, id: 'o_fail1', state: 'paid', invoice_status: 'failed', stock_status: 'done', is_refund: false },
      ];
      const failedLines = [
        { id: 'l1', product_id: 'p1', product_name: 'Item', quantity: 1, unit_price: 100,
          discount_percent: 0, tax_code: 'VAT15', excise_rate: 0, item_code: 'I001',
          invoice_description: 'Item', uom_mor_code: 'EA', harmonization_code: null,
          company_id: 'c1', branch_id: 'b1', sku: null },
      ];
      const failedPayments = [
        { payment_method_id: 'pm1', payment_method_name: 'Cash', amount: 115, type: 'cash' },
      ];

      const notify = jest.fn();
      const conn = fakeConn([
        ...scopeRoutes(),
        [/FROM pos_order WHERE.*invoice_status|stock_status/, () => failedOrders],
        ...getRoutes(failedOrders[0], failedLines, failedPayments),
        [/SELECT warehouse_id FROM pos_config/, () => [{ warehouse_id: 'wh1' }]],
        [/FROM pos_payment pp JOIN pos_payment_method/, () => failedPayments],
      ]);

      const svc = makeSvc(conn, { notify });
      const retryCtx = { tenantId: 't1', conn } as any;

      await svc.retryPendingBridges(retryCtx);

      expect(notify).toHaveBeenCalledWith('pos.paid', expect.objectContaining({
        order: expect.objectContaining({ id: 'o_fail1' }),
      }));
    });
  });
});

/* ------------------------------------------------------------------ */
/*  v10 POS DTO, config and session fields                            */
/* ------------------------------------------------------------------ */

describe('POS v10 DTO fields', () => {
  it('CreatePosConfigDto accepts receipt_paper_size and blind_close', () => {
    const { CreatePosConfigDto } = require('./pos.dto');
    const dto = new CreatePosConfigDto();
    dto.name = 'Test Terminal';
    dto.receipt_paper_size = '80mm';
    dto.blind_close = true;
    expect(dto.receipt_paper_size).toBe('80mm');
    expect(dto.blind_close).toBe(true);
  });

  it('UpdatePosConfigDto accepts receipt_paper_size and blind_close', () => {
    const { UpdatePosConfigDto } = require('./pos.dto');
    const dto = new UpdatePosConfigDto();
    dto.receipt_paper_size = '58mm';
    dto.blind_close = false;
    expect(dto.receipt_paper_size).toBe('58mm');
    expect(dto.blind_close).toBe(false);
  });

  it('DenominationCountDto holds label, value, count', () => {
    const { DenominationCountDto } = require('./pos.dto');
    const d = new DenominationCountDto();
    d.label = 'ETB 100';
    d.value = 100;
    d.count = 5;
    expect(d.label).toBe('ETB 100');
    expect(d.value).toBe(100);
    expect(d.count).toBe(5);
  });

  it('OpenSessionDto accepts opening_denominations', () => {
    const { OpenSessionDto } = require('./pos.dto');
    const dto = new OpenSessionDto();
    dto.config_id = 'cfg1';
    dto.opening_balance = 500;
    dto.opening_denominations = [
      { label: 'ETB 100', value: 100, count: 5 },
    ];
    expect(dto.opening_denominations).toHaveLength(1);
    expect(dto.opening_denominations[0].value).toBe(100);
  });

  it('CloseSessionDto accepts closing_denominations', () => {
    const { CloseSessionDto } = require('./pos.dto');
    const dto = new CloseSessionDto();
    dto.closing_balance = 1200;
    dto.closing_denominations = [
      { label: 'ETB 200', value: 200, count: 3 },
      { label: 'ETB 100', value: 100, count: 6 },
    ];
    expect(dto.closing_denominations).toHaveLength(2);
    expect(dto.closing_denominations[0].count).toBe(3);
  });

  it('SwitchUserDto accepts pin and badge_code', () => {
    const { SwitchUserDto } = require('./pos.dto');
    const dto = new SwitchUserDto();
    dto.pin = '1234';
    expect(dto.pin).toBe('1234');

    const dto2 = new SwitchUserDto();
    dto2.badge_code = 'BADGE001';
    expect(dto2.badge_code).toBe('BADGE001');
  });

  it('SetPosPinDto accepts pin', () => {
    const { SetPosPinDto } = require('./pos.dto');
    const dto = new SetPosPinDto();
    dto.pin = '654321';
    expect(dto.pin).toBe('654321');
  });

  it('SetPosBadgeCodeDto accepts badge_code', () => {
    const { SetPosBadgeCodeDto } = require('./pos.dto');
    const dto = new SetPosBadgeCodeDto();
    dto.badge_code = 'BADGE-XYZ-123';
    expect(dto.badge_code).toBe('BADGE-XYZ-123');
  });
});

/* ------------------------------------------------------------------ */
/*  v10 Z-report CSV export                                           */
/* ------------------------------------------------------------------ */

describe('POS Z-report CSV export', () => {
  it('exportZReportsCsv produces CSV with correct headers', async () => {
    const { PosReportsService } = require('./pos-reports.service');
    const { DatabaseService } = require('../database/database.service');

    const mockSessions = [
      {
        config_name: 'Main Register', cashier: 'Alice Smith',
        opened_at: '2026-12-18T08:00:00Z', closed_at: '2026-12-18T17:00:00Z',
        opening_balance: 500, expected_balance: 2800, closing_balance: 2750, difference: -50,
        order_count: 42, company_id: 'c1', branch_id: 'b1', state: 'closed',
      },
    ];

    const mockConn = {
      query: jest.fn(async (sql: string) => {
        if (/SELECT company_id FROM users/.test(sql)) return [{ company_id: 'c1' }];
        if (/user_company_access/.test(sql)) return [{ company_id: 'c1', is_default: true }];
        if (/SELECT id FROM companies/.test(sql)) return [{ id: 'c1' }];
        if (/FROM pos_session/.test(sql)) return mockSessions;
        return [];
      }),
    };

    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(mockConn) } as unknown as typeof DatabaseService;
    const svc = new PosReportsService(db as any);

    const csv = await svc.exportZReportsCsv(
      { tenantId: 't1', user: { sub: 'u1', tenantId: 't1', role: 'admin', permissions: ['*'] }, companyHeader: undefined, branchHeader: undefined } as any,
      {},
    );

    const lines = csv.split('\n');
    expect(lines[0]).toBe('Terminal,Cashier,Opened,Closed,Opening Balance,Expected Balance,Closing Balance,Difference,Orders');
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('Main Register');
    expect(lines[1]).toContain('Alice Smith');
    expect(lines[1]).toContain('2750');
    expect(lines[1]).toContain('-50');
  });
});

/* ------------------------------------------------------------------ */
/*  v10 permission catalog coverage                                   */
/* ------------------------------------------------------------------ */

describe('POS permission catalog', () => {
  it('every POS permission constant is in the permission catalog', () => {
    const { ALL_POS_PERMISSIONS } = require('./pos.permissions');
    const { PERMISSION_IDS } = require('../roles/permission-catalog');

    for (const perm of ALL_POS_PERMISSIONS) {
      expect(PERMISSION_IDS.has(perm)).toBe(true);
    }
  });

  it('export_pos_orders is in the catalog (frontend uses it)', () => {
    const { PERMISSION_IDS } = require('../roles/permission-catalog');
    expect(PERMISSION_IDS.has('export_pos_orders')).toBe(true);
  });

  it('export_pos_reports is in the catalog', () => {
    const { PERMISSION_IDS } = require('../roles/permission-catalog');
    expect(PERMISSION_IDS.has('export_pos_reports')).toBe(true);
  });

  it('switch_pos_user is in the catalog', () => {
    const { PERMISSION_IDS } = require('../roles/permission-catalog');
    expect(PERMISSION_IDS.has('switch_pos_user')).toBe(true);
  });

  it('switch_pos_user is in the cashier permission set', () => {
    const { POS_CASHIER_PERMISSIONS } = require('./pos.permissions');
    expect(POS_CASHIER_PERMISSIONS).toContain('switch_pos_user');
  });
});

/* ------------------------------------------------------------------ */
/*  PosSessionService – user switching                                 */
/* ------------------------------------------------------------------ */

describe('PosSessionService', () => {
  const bcrypt = require('bcrypt');

  function fakeSessionConn(routes: Route[]) {
    const calls: { sql: string; params: unknown[] }[] = [];
    const query = jest.fn(async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
      return [];
    });
    return { query, calls };
  }

  function makeSessionSvc(conn: ReturnType<typeof fakeSessionConn>, auth?: any) {
    const db = {
      getTenantConnectionById: jest.fn().mockResolvedValue(conn),
    } as unknown as DatabaseService;
    const authService = auth ?? {
      issueTokensForPosSwitch: jest.fn().mockResolvedValue({
        access_token: 'tok1',
        refresh_token: 'ref1',
        user: { id: 'u2', email: 'user2@test.com', full_name: 'User Two', role: 'cashier', avatar_url: null },
      }),
    };
    const { PosSessionService } = require('./pos-session.service');
    return new PosSessionService(db, authService);
  }

  const sessionCtx = {
    tenantId: 't1',
    user: {
      sub: 'u1', email: 'cashier@test.com', tenantId: 't1', tenantSlug: 't',
      role: 'cashier',
      permissions: ['view_pos_sessions', 'create_pos_sessions', 'switch_pos_user'],
    },
    companyHeader: undefined, branchHeader: undefined,
  } as any;

  describe('switchUser', () => {
    it('rejects if neither pin nor badge_code provided', async () => {
      const conn = fakeSessionConn([]);
      const svc = makeSessionSvc(conn);

      await expect(svc.switchUser(sessionCtx, 'sess1', {})).rejects.toThrow(/Choose the cashier and enter their PIN, or scan a badge/);
    });

    it('switches user via badge code', async () => {
      const conn = fakeSessionConn([
        ...scopeRoutes(),
        [/SELECT s\.\*[\s\S]*FROM pos_session s/, () => [{ id: 'sess1', state: 'opened', company_id: 'c1', branch_id: 'b1', blind_close: false }]],
        [/SELECT id FROM users WHERE pos_badge_code/, () => [{ id: 'u2' }]],
        [/UPDATE pos_session SET user_id/, () => []],
      ]);

      const svc = makeSessionSvc(conn);
      const result = await svc.switchUser(sessionCtx, 'sess1', { badge_code: 'BADGE1234567' });

      expect(result.access_token).toBe('tok1');
      expect(result.user.id).toBe('u2');
    });

    it('switches user via PIN', async () => {
      const pinHash = await bcrypt.hash('1234', 10);
      const conn = fakeSessionConn([
        ...scopeRoutes(),
        [/SELECT s\.\*[\s\S]*FROM pos_session s/, () => [{ id: 'sess1', state: 'opened', company_id: 'c1', branch_id: 'b1', blind_close: false }]],
        [/SELECT id, pos_pin_hash, pos_pin_failed_count, pos_pin_locked_until FROM users/, () => [{ id: 'u2', pos_pin_hash: pinHash, pos_pin_failed_count: 0, pos_pin_locked_until: null }]],
        [/UPDATE pos_session SET user_id/, () => []],
      ]);

      const svc = makeSessionSvc(conn);
      const result = await svc.switchUser(sessionCtx, 'sess1', { user_id: 'u2', pin: '1234' });
      // A right PIN clears the wrong-PIN count, and the switch is in the audit log.
      expect(conn.calls.some((c) => /SET pos_pin_failed_count = 0/.test(c.sql))).toBe(true);
      expect(conn.calls.some((c) => /INSERT INTO audit_logs/.test(c.sql) && c.params[1] === 'pos_cashier_switched')).toBe(true);

      expect(result.access_token).toBe('tok1');
      expect(result.user.full_name).toBe('User Two');
    });

    it('rejects invalid PIN', async () => {
      const pinHash = await bcrypt.hash('5678', 10);
      const conn = fakeSessionConn([
        ...scopeRoutes(),
        [/SELECT s\.\*[\s\S]*FROM pos_session s/, () => [{ id: 'sess1', state: 'opened', company_id: 'c1', branch_id: 'b1', blind_close: false }]],
        [/SELECT id, pos_pin_hash, pos_pin_failed_count, pos_pin_locked_until FROM users/, () => [{ id: 'u2', pos_pin_hash: pinHash, pos_pin_failed_count: 0, pos_pin_locked_until: null }]],
      ]);

      const svc = makeSessionSvc(conn);
      await expect(svc.switchUser(sessionCtx, 'sess1', { user_id: 'u2', pin: '0000' })).rejects.toThrow(/Wrong PIN/);
      expect(conn.calls.some((c) => /pos_pin_failed_count = pos_pin_failed_count \+ 1/.test(c.sql))).toBe(true);
    });

    it('refuses a locked PIN even when it is right', async () => {
      const pinHash = await bcrypt.hash('1234', 10);
      const conn = fakeSessionConn([
        ...scopeRoutes(),
        [/SELECT s\.\*[\s\S]*FROM pos_session s/, () => [{ id: 'sess1', state: 'opened', company_id: 'c1', branch_id: 'b1', blind_close: false }]],
        [/SELECT id, pos_pin_hash, pos_pin_failed_count, pos_pin_locked_until FROM users/, () => [{ id: 'u2', pos_pin_hash: pinHash, pos_pin_failed_count: 5, pos_pin_locked_until: new Date(Date.now() + 600_000) }]],
      ]);
      const svc = makeSessionSvc(conn);
      await expect(svc.switchUser(sessionCtx, 'sess1', { user_id: 'u2', pin: '1234' })).rejects.toThrow(/Too many wrong PINs/);
    });

    it('needs the cashier with a PIN (a PIN alone could belong to anyone)', async () => {
      const svc = makeSessionSvc(fakeSessionConn([]));
      await expect(svc.switchUser(sessionCtx, 'sess1', { pin: '1234' })).rejects.toThrow(/Choose the cashier/);
    });

    it('rejects unknown badge code', async () => {
      const conn = fakeSessionConn([
        ...scopeRoutes(),
        [/SELECT s\.\*[\s\S]*FROM pos_session s/, () => [{ id: 'sess1', state: 'opened', company_id: 'c1', branch_id: 'b1', blind_close: false }]],
        [/SELECT id FROM users WHERE pos_badge_code/, () => []],
      ]);

      const svc = makeSessionSvc(conn);
      await expect(svc.switchUser(sessionCtx, 'sess1', { badge_code: 'INVALID' })).rejects.toThrow(/Badge not recognized/);
    });

    it('refuses to switch on a closed session', async () => {
      const conn = fakeSessionConn([
        ...scopeRoutes(),
        [/SELECT s\.\*[\s\S]*FROM pos_session s/, () => [{ id: 'sess1', state: 'closed', company_id: 'c1', branch_id: 'b1', blind_close: false }]],
      ]);

      const svc = makeSessionSvc(conn);
      await expect(svc.switchUser(sessionCtx, 'sess1', { user_id: 'u2', pin: '1234' })).rejects.toThrow(/not open/);
    });
  });

  describe('setPin', () => {
    it('rejects non-numeric PIN', async () => {
      const conn = fakeSessionConn([]);
      const svc = makeSessionSvc(conn);
      await expect(svc.setPin(sessionCtx, { pin: 'abc' })).rejects.toThrow(/4-6 digits/);
    });

    it('rejects too-short PIN', async () => {
      const conn = fakeSessionConn([]);
      const svc = makeSessionSvc(conn);
      await expect(svc.setPin(sessionCtx, { pin: '12' })).rejects.toThrow(/4-6 digits/);
    });

    it('hashes and stores a valid PIN', async () => {
      const conn = fakeSessionConn([
        [/UPDATE users SET pos_pin_hash/, () => []],
      ]);
      const svc = makeSessionSvc(conn);
      await expect(svc.setPin(sessionCtx, { pin: '4321' })).rejects.toThrow(/simple sequence/);
      await expect(svc.setPin(sessionCtx, { pin: '1111' })).rejects.toThrow(/simple sequence/);
      const result = await svc.setPin(sessionCtx, { pin: '4712' });
      expect(result.ok).toBe(true);

      const updateCall = conn.calls.find(c => /UPDATE users SET pos_pin_hash/.test(c.sql));
      expect(updateCall).toBeDefined();
      const stored = updateCall!.params[0] as string;
      expect(await bcrypt.compare('4712', stored)).toBe(true);
    });
  });

  describe('setBadgeCode', () => {
    it('rejects duplicate badge code', async () => {
      const conn = fakeSessionConn([
        [/SELECT id FROM users WHERE pos_badge_code/, () => [{ id: 'other-user' }]],
      ]);
      const svc = makeSessionSvc(conn);
      await expect(svc.setBadgeCode(sessionCtx, { badge_code: 'TAKEN-BADGE-01' })).rejects.toThrow(/already in use/);
      await expect(svc.setBadgeCode(sessionCtx, { badge_code: 'SHORT' })).rejects.toThrow(/at least 12/);
    });

    it('sets badge code when unique', async () => {
      const conn = fakeSessionConn([
        [/SELECT id FROM users WHERE pos_badge_code/, () => []],
        [/UPDATE users SET pos_badge_code/, () => []],
      ]);
      const svc = makeSessionSvc(conn);
      const result = await svc.setBadgeCode(sessionCtx, { badge_code: 'BADGE4567890' });
      expect(result.ok).toBe(true);
      // Left empty, the server issues a random code.
      const random = await svc.setBadgeCode(sessionCtx, {});
      expect(random.badge_code.length).toBeGreaterThanOrEqual(12);
    });
  });
});

// ── PosGatewayService ─────────────────────────────────────────────────────────

describe('PosGatewayService', () => {
  function fakeGatewayConn(routes: Route[]) {
    const calls: { sql: string; params: unknown[] }[] = [];
    const query = jest.fn(async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
      return [];
    });
    return { query, calls };
  }

  function makeGatewaySvc(conn: ReturnType<typeof fakeGatewayConn>) {
    const db = {
      getTenantConnectionById: jest.fn().mockResolvedValue(conn),
    } as unknown as DatabaseService;
    const { PosGatewayService } = require('./pos-gateway.service');
    return new PosGatewayService(db);
  }

  const gatewayCtx = {
    tenantId: 't1',
    user: {
      sub: 'u1', email: 'cashier@test.com', tenantId: 't1', tenantSlug: 't',
      role: 'cashier',
      permissions: ['view_pos_orders', 'create_pos_orders'],
    },
    companyHeader: undefined, branchHeader: undefined,
  } as any;

  describe('initiateTelebirrPayment', () => {
    it('starts a Telebirr payment to be recorded with its transaction ID (no invented QR)', async () => {
      const conn = fakeGatewayConn([
        ...scopeRoutes(),
        [/FROM pos_order WHERE id/, () => [{ id: 'o1', name: 'POS001-00001', state: 'draft', company_id: 'c1', branch_id: 'b1' }]],
        [/FROM pos_payment_method WHERE id/, () => [{ id: 'pm1', name: 'Telebirr', type: 'telebirr', gateway_config: null }]],
        [/INSERT INTO pos_payment_transaction/, (p: unknown[]) => [{ id: 'tx1', order_id: p[0], amount: p[3], status: p[4], qr_data: p[5], company_id: p[8], branch_id: p[9] }]],
      ]);
      const svc = makeGatewaySvc(conn);
      const tx = await svc.initiateTelebirrPayment(gatewayCtx, 'o1', 'pm1', 100);
      expect(tx.id).toBe('tx1');
      expect(tx.status).toBe('pending');
      expect(tx.qr_data).toBeNull();
    });

    it('creates a transaction without order_id (pre-order QR)', async () => {
      const conn = fakeGatewayConn([
        ...scopeRoutes(),
        [/FROM pos_payment_method WHERE id/, () => [{ id: 'pm1', name: 'Telebirr', type: 'telebirr', gateway_config: { short_code: 'SC001' } }]],
        [/INSERT INTO pos_payment_transaction/, (p: unknown[]) => [{ id: 'tx2', order_id: p[0], amount: p[3], status: p[4], qr_data: p[5] }]],
      ]);
      const svc = makeGatewaySvc(conn);
      const tx = await svc.initiateTelebirrPayment(gatewayCtx, undefined, 'pm1', 50);
      expect(tx.id).toBe('tx2');
      expect(tx.order_id).toBeNull();
      expect(tx.qr_data).toBeNull();
    });

    it('rejects non-telebirr payment method', async () => {
      const conn = fakeGatewayConn([
        ...scopeRoutes(),
        [/FROM pos_order WHERE id/, () => [{ id: 'o1', name: 'POS001-00001', state: 'draft', company_id: 'c1', branch_id: 'b1' }]],
        [/FROM pos_payment_method WHERE id/, () => [{ id: 'pm1', name: 'Cash', type: 'cash', gateway_config: null }]],
      ]);
      const svc = makeGatewaySvc(conn);
      await expect(svc.initiateTelebirrPayment(gatewayCtx, 'o1', 'pm1', 100)).rejects.toThrow(/not a Telebirr method/);
    });

    it('rejects already-paid order', async () => {
      const conn = fakeGatewayConn([
        ...scopeRoutes(),
        [/FROM pos_order WHERE id/, () => [{ id: 'o1', name: 'POS001-00001', state: 'paid', company_id: 'c1', branch_id: 'b1' }]],
      ]);
      const svc = makeGatewaySvc(conn);
      await expect(svc.initiateTelebirrPayment(gatewayCtx, 'o1', 'pm1', 100)).rejects.toThrow(/already paid/);
    });
  });

  describe('cancelTransaction', () => {
    it('cancels an initiated transaction', async () => {
      const conn = fakeGatewayConn([
        ...scopeRoutes(),
        [/SELECT \* FROM pos_payment_transaction WHERE id/, () => [{ id: 'tx1', status: 'initiated', company_id: 'c1', branch_id: 'b1' }]],
        [/UPDATE pos_payment_transaction SET status = 'cancelled'/, () => []],
      ]);
      const svc = makeGatewaySvc(conn);
      const tx = await svc.cancelTransaction(gatewayCtx, 'tx1');
      expect(tx.status).toBe('cancelled');
    });

    it('rejects cancelling a confirmed transaction', async () => {
      const conn = fakeGatewayConn([
        ...scopeRoutes(),
        [/SELECT \* FROM pos_payment_transaction WHERE id/, () => [{ id: 'tx1', status: 'confirmed', company_id: 'c1', branch_id: 'b1' }]],
      ]);
      const svc = makeGatewaySvc(conn);
      await expect(svc.cancelTransaction(gatewayCtx, 'tx1')).rejects.toThrow(/Only initiated or pending/);
    });
  });

  describe('confirmManually', () => {
    it('confirms a pending transaction with optional gateway ref', async () => {
      const conn = fakeGatewayConn([
        ...scopeRoutes(),
        [/SELECT \* FROM pos_payment_transaction WHERE id/, () => [{ id: 'tx1', status: 'pending', company_id: 'c1', branch_id: 'b1' }]],
        [/UPDATE pos_payment_transaction/, () => []],
      ]);
      const svc = makeGatewaySvc(conn);
      const tx = await svc.confirmManually(gatewayCtx, 'tx1', 'REF123');
      expect(tx.status).toBe('confirmed');
    });

    it('needs the Telebirr transaction ID or approval code', async () => {
      const conn = fakeGatewayConn([
        ...scopeRoutes(),
        [/SELECT \* FROM pos_payment_transaction WHERE id/, () => [{ id: 'tx1', status: 'pending', company_id: 'c1', branch_id: 'b1' }]],
      ]);
      const svc = makeGatewaySvc(conn);
      await expect(svc.confirmManually(gatewayCtx, 'tx1')).rejects.toThrow(/transaction ID or the card approval code/);
    });

    it('rejects confirming a cancelled transaction', async () => {
      const conn = fakeGatewayConn([
        ...scopeRoutes(),
        [/SELECT \* FROM pos_payment_transaction WHERE id/, () => [{ id: 'tx1', status: 'cancelled', company_id: 'c1', branch_id: 'b1' }]],
      ]);
      const svc = makeGatewaySvc(conn);
      await expect(svc.confirmManually(gatewayCtx, 'tx1')).rejects.toThrow(/Only initiated or pending/);
    });
  });

  describe('checkTransactionStatus', () => {
    it('auto-expires transactions past expiry time', async () => {
      const pastDate = new Date(Date.now() - 60_000).toISOString();
      const conn = fakeGatewayConn([
        ...scopeRoutes(),
        [/SELECT t\.\*[\s\S]*FROM pos_payment_transaction t/, () => [{ id: 'tx1', status: 'pending', expires_at: pastDate, company_id: 'c1', branch_id: 'b1' }]],
        [/UPDATE pos_payment_transaction SET status = 'expired'/, () => []],
      ]);
      const svc = makeGatewaySvc(conn);
      const tx = await svc.checkTransactionStatus(gatewayCtx, 'tx1');
      expect(tx.status).toBe('expired');
    });

    it('returns transaction as-is when not expired and no gateway config', async () => {
      const futureDate = new Date(Date.now() + 300_000).toISOString();
      const conn = fakeGatewayConn([
        ...scopeRoutes(),
        [/SELECT t\.\*[\s\S]*FROM pos_payment_transaction t/, () => [{ id: 'tx1', status: 'pending', expires_at: futureDate, company_id: 'c1', branch_id: 'b1', gateway_config: null }]],
      ]);
      const svc = makeGatewaySvc(conn);
      const tx = await svc.checkTransactionStatus(gatewayCtx, 'tx1');
      expect(tx.status).toBe('pending');
      expect(tx.gateway_config).toBeUndefined();
    });
  });

  describe('initiateCardTerminalPayment', () => {
    it('starts a card payment to be recorded with the approval code', async () => {
      const conn = fakeGatewayConn([
        ...scopeRoutes(),
        [/FROM pos_order WHERE id/, () => [{ id: 'o1', name: 'POS001-00001', state: 'draft', company_id: 'c1', branch_id: 'b1' }]],
        [/FROM pos_payment_method WHERE id/, () => [{ id: 'pm2', name: 'Card', type: 'card', gateway_config: null }]],
        [/INSERT INTO pos_payment_transaction/, (p: unknown[]) => [{ id: 'tx3', order_id: p[0], amount: p[3], status: p[4] }]],
      ]);
      const svc = makeGatewaySvc(conn);
      const tx = await svc.initiateCardTerminalPayment(gatewayCtx, 'o1', 'pm2', 200);
      expect(tx.id).toBe('tx3');
      // Charged on the terminal itself; waits for the cashier to record the approval code.
      expect(tx.status).toBe('pending');
    });

    it('rejects non-card payment method', async () => {
      const conn = fakeGatewayConn([
        ...scopeRoutes(),
        [/FROM pos_order WHERE id/, () => [{ id: 'o1', name: 'POS001-00001', state: 'draft', company_id: 'c1', branch_id: 'b1' }]],
        [/FROM pos_payment_method WHERE id/, () => [{ id: 'pm1', name: 'Telebirr', type: 'telebirr', gateway_config: null }]],
      ]);
      const svc = makeGatewaySvc(conn);
      await expect(svc.initiateCardTerminalPayment(gatewayCtx, 'o1', 'pm1', 200)).rejects.toThrow(/not a card method/);
    });
  });

  describe('gateway DTO validation', () => {
    it('InitiateGatewayPaymentDto accepts optional order_id', () => {
      const { InitiateGatewayPaymentDto } = require('./pos.dto');
      const dto = Object.assign(new InitiateGatewayPaymentDto(), {
        payment_method_id: '00000000-0000-0000-0000-000000000001',
        amount: 100,
      });
      expect(dto.order_id).toBeUndefined();
      expect(dto.payment_method_id).toBeTruthy();
    });

    it('GatewayConfigDto has expected fields', () => {
      const { GatewayConfigDto } = require('./pos.dto');
      const dto = Object.assign(new GatewayConfigDto(), {
        app_id: 'APP001',
        short_code: 'SC001',
      });
      expect(dto.app_id).toBe('APP001');
      expect(dto.short_code).toBe('SC001');
    });
  });
});
