import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { InvoicesService } from '../invoicing/invoices.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { HookConnection, HookEvents } from '../../common/modules/module-hooks.service';
import { POS_PAYMENT_TO_INVOICING, PosInvoicingBridgeService, posInvoicePaymentMode } from './pos-invoicing.service';
import { PAYMENT_MODES } from '../invoicing/invoicing.rules';

type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]): HookConnection & { calls: { sql: string; params: unknown[] }[] } {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  return { query, calls, transaction: (async (fn: (m: { query: typeof query }) => Promise<unknown>) => fn({ query })) as HookConnection['transaction'] };
}

const ctx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: 'cashier@test.com', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

function buildBridge(opts: { createResult?: object; creditResult?: object; postThrows?: boolean } = {}) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue({}) } as unknown as DatabaseService;
  const invoicesService = {
    createFromSource: jest.fn().mockResolvedValue(opts.createResult ?? { id: 'inv1', name: 'INV/2026/00001' }),
    post: opts.postThrows ? jest.fn().mockRejectedValue(new Error('post failed')) : jest.fn().mockResolvedValue({ id: 'inv1', state: 'posted' }),
    registerPayment: jest.fn().mockResolvedValue({ id: 'pay1' }),
    creditNote: jest.fn().mockResolvedValue(opts.creditResult ?? { id: 'cre1', name: 'CRE/2026/00001' }),
  } as unknown as InvoicesService;

  return {
    bridge: new PosInvoicingBridgeService(db, invoicesService),
    invoicesService,
  };
}

function basePaidPayload(conn: ReturnType<typeof fakeConn>, overrides: Partial<HookEvents['pos.paid']> = {}): HookEvents['pos.paid'] {
  return {
    tenantId: 't1', ctx, conn,
    order: {
      id: 'o1', name: 'POS001-00001', config_id: 'cfg1', session_id: 'sess1',
      customer_id: 'cust1', customer_name: 'Test Customer', transaction_type: 'B2C',
      amount_total: 115.00, company_id: 'c1', branch_id: 'b1',
    },
    lines: [
      {
        id: 'l1', product_id: 'p1', product_name: 'Coffee', quantity: 2, unit_price: 50,
        discount_percent: 0, tax_code: 'VAT15', excise_rate: 0, item_code: 'COF001',
        invoice_description: 'Coffee (medium)', uom_mor_code: 'EA', harmonization_code: null,
      },
    ],
    payments: [
      { payment_method_id: 'pm1', payment_method_name: 'Cash', amount: 115.00, type: 'cash' },
    ],
    config: { warehouse_id: 'wh1' },
    ...overrides,
  };
}

describe('PosInvoicingBridgeService', () => {
  it('creates a draft invoice, posts it, and registers payment on pos.paid', async () => {
    const conn = fakeConn([
      [/UPDATE pos_order SET invoice_id/, () => []],
    ]);
    const { bridge, invoicesService } = buildBridge();

    await bridge.onPaid(basePaidPayload(conn));

    // Invoice created from POS order
    expect(invoicesService.createFromSource).toHaveBeenCalledTimes(1);
    const src = (invoicesService.createFromSource as jest.Mock).mock.calls[0][1];
    expect(src.source_model).toBe('pos_order');
    expect(src.source_id).toBe('o1');
    expect(src.origin).toBe('POS001-00001');
    expect(src.customer_id).toBe('cust1');
    expect(src.transaction_type).toBe('B2C');
    expect(src.lines).toHaveLength(1);
    expect(src.lines[0].product_id).toBe('p1');
    expect(src.lines[0].quantity).toBe(2);
    expect(src.lines[0].unit_price).toBe(50);
    expect(src.lines[0].item_code).toBe('COF001');

    // Invoice posted
    expect(invoicesService.post).toHaveBeenCalledWith(ctx, 'inv1');

    // Payment registered
    expect(invoicesService.registerPayment).toHaveBeenCalledWith(ctx, 'inv1', {
      amount: 115.00,
      payment_mode: 'CASH',
      memo: 'POS POS001-00001',
    });

    // POS order linked and state updated
    const updateCall = conn.calls.find((c) => /UPDATE pos_order SET invoice_id/.test(c.sql));
    expect(updateCall).toBeDefined();
    expect(updateCall!.params[0]).toBe('inv1');
  });

  it('maps payment types correctly', async () => {
    const conn = fakeConn([
      [/UPDATE pos_order SET invoice_id/, () => []],
    ]);
    const { bridge, invoicesService } = buildBridge();
    const payload = basePaidPayload(conn, {
      payments: [
        { payment_method_id: 'pm1', payment_method_name: 'Card', amount: 50, type: 'card' },
        { payment_method_id: 'pm2', payment_method_name: 'TeleBirr', amount: 65, type: 'telebirr' },
      ],
    });

    await bridge.onPaid(payload);

    expect(invoicesService.registerPayment).toHaveBeenCalledTimes(2);
    // 'CARD' was not an Invoicing payment mode, so MoR got the card payment as CASH.
    expect((invoicesService.registerPayment as jest.Mock).mock.calls[0][2].payment_mode).toBe('Card');
    expect((invoicesService.registerPayment as jest.Mock).mock.calls[1][2].payment_mode).toBe('Telebirr');
    // The invoice's payment mode (MoR PaymentDetails.Mode) is the method that paid most.
    expect((invoicesService.createFromSource as jest.Mock).mock.calls[0][1].payment_mode).toBe('Telebirr');
  });

  it('maps every POS method to an Invoicing payment mode MoR knows', () => {
    for (const mode of Object.values(POS_PAYMENT_TO_INVOICING)) expect(PAYMENT_MODES).toContain(mode);
    expect(POS_PAYMENT_TO_INVOICING.bank_transfer).toBe('Local Bank Transfer');
    expect(POS_PAYMENT_TO_INVOICING.other).toBe('CASH');
    expect(posInvoicePaymentMode([{ type: 'cash', amount: 10 }, { type: 'card', amount: 90 }])).toBe('Card');
    expect(posInvoicePaymentMode([{ type: 'customer_account', amount: 100 }])).toBe('CASH');
    expect(posInvoicePaymentMode([])).toBe('CASH');
  });

  it('customer_account maps to Store Credit (no MoR receipt)', async () => {
    const conn = fakeConn([
      [/UPDATE pos_order SET invoice_id/, () => []],
    ]);
    const { bridge, invoicesService } = buildBridge();
    const payload = basePaidPayload(conn, {
      payments: [
        { payment_method_id: 'pm1', payment_method_name: 'On Account', amount: 115, type: 'customer_account' },
      ],
    });

    await bridge.onPaid(payload);
    expect((invoicesService.registerPayment as jest.Mock).mock.calls[0][2].payment_mode).toBe('Store Credit');
  });

  it('creates walk-in customer for B2C without customer', async () => {
    const conn = fakeConn([
      [/SELECT id FROM contacts WHERE 'pos_walk_in'/, () => [{ id: 'walk1' }]],
      [/UPDATE pos_order SET invoice_id/, () => []],
    ]);
    const { bridge, invoicesService } = buildBridge();
    const payload = basePaidPayload(conn, {
      order: {
        id: 'o2', name: 'POS001-00002', config_id: 'cfg1', session_id: 'sess1',
        customer_id: null, customer_name: null, transaction_type: 'B2C',
        amount_total: 100, company_id: 'c1', branch_id: 'b1',
      },
    });

    await bridge.onPaid(payload);
    expect(invoicesService.createFromSource).toHaveBeenCalledTimes(1);
    expect((invoicesService.createFromSource as jest.Mock).mock.calls[0][1].customer_id).toBe('walk1');
  });

  it('skips invoice when no customer and not B2C', async () => {
    const conn = fakeConn([]);
    const { bridge, invoicesService } = buildBridge();
    const payload = basePaidPayload(conn, {
      order: {
        id: 'o3', name: 'POS001-00003', config_id: 'cfg1', session_id: 'sess1',
        customer_id: null, customer_name: null, transaction_type: 'B2B',
        amount_total: 100, company_id: 'c1', branch_id: 'b1',
      },
    });

    await bridge.onPaid(payload);
    expect(invoicesService.createFromSource).not.toHaveBeenCalled();
  });

  it('creates a credit note on pos.refunded', async () => {
    const conn = fakeConn([
      [/UPDATE pos_order SET invoice_id/, () => []],
    ]);
    const { bridge, invoicesService } = buildBridge();
    const payload: HookEvents['pos.refunded'] = {
      tenantId: 't1', ctx, conn,
      refundOrder: {
        id: 'ro1', name: 'POS001-00001-REF', config_id: 'cfg1', session_id: 'sess1',
        customer_id: 'cust1', customer_name: 'Test Customer', transaction_type: 'B2C',
        amount_total: 115.00, company_id: 'c1', branch_id: 'b1',
      },
      originalOrder: { id: 'o1', name: 'POS001-00001', invoice_id: 'inv1' },
      lines: [{ id: 'l1', product_id: 'p1', product_name: 'Coffee', quantity: 2, unit_price: 50 }],
      payments: [{ type: 'cash', amount: 115 }],
      config: { warehouse_id: 'wh1' },
    };

    await bridge.onRefunded(payload);

    expect(invoicesService.creditNote).toHaveBeenCalledWith(ctx, 'inv1', {
      reason: 'POS refund POS001-00001-REF',
    });
    expect(invoicesService.post).toHaveBeenCalledWith(ctx, 'cre1');
    expect(invoicesService.registerPayment).toHaveBeenCalledWith(ctx, 'cre1', expect.objectContaining({
      amount: 115.00,
      payment_mode: 'CASH',
    }));
  });

  it('skips credit note when original has no invoice', async () => {
    const conn = fakeConn([]);
    const { bridge, invoicesService } = buildBridge();
    const payload: HookEvents['pos.refunded'] = {
      tenantId: 't1', ctx, conn,
      refundOrder: {
        id: 'ro2', name: 'POS001-00002-REF', config_id: 'cfg1', session_id: 'sess1',
        customer_id: null, customer_name: null, transaction_type: 'B2C',
        amount_total: 50, company_id: 'c1', branch_id: 'b1',
      },
      originalOrder: { id: 'o2', name: 'POS001-00002', invoice_id: null },
      lines: [],
      payments: [{ type: 'cash', amount: 50 }],
      config: { warehouse_id: null },
    };

    await bridge.onRefunded(payload);
    expect(invoicesService.creditNote).not.toHaveBeenCalled();
  });

  it('is idempotent — skips when invoice already exists', async () => {
    const conn = fakeConn([
      [/SELECT id FROM invoices WHERE source_model/, () => [{ id: 'inv-existing' }]],
      [/UPDATE pos_order SET invoice_id/, () => []],
    ]);
    const { bridge, invoicesService } = buildBridge();

    await bridge.onPaid(basePaidPayload(conn));

    expect(invoicesService.createFromSource).not.toHaveBeenCalled();
    const updateCall = conn.calls.find((c) => /UPDATE pos_order SET invoice_id/.test(c.sql));
    expect(updateCall).toBeDefined();
    expect(updateCall!.params[0]).toBe('inv-existing');
  });

  it('sets invoice_status=failed on error and does not throw', async () => {
    const conn = fakeConn([
      [/UPDATE pos_order SET invoice_status = 'failed'/, () => []],
    ]);
    const { bridge } = buildBridge({ postThrows: true });

    await expect(bridge.onPaid(basePaidPayload(conn))).resolves.toBeUndefined();

    const failCall = conn.calls.find((c) => /invoice_status = 'failed'/.test(c.sql));
    expect(failCall).toBeDefined();
  });

  it('retry succeeds after failure (idempotent)', async () => {
    const conn = fakeConn([
      [/SELECT id FROM invoices WHERE source_model/, () => []],
      [/UPDATE pos_order SET invoice_id/, () => []],
    ]);
    const { bridge, invoicesService } = buildBridge();

    await bridge.onPaid(basePaidPayload(conn));
    expect(invoicesService.createFromSource).toHaveBeenCalledTimes(1);

    // Calling again (retry) with the invoice now existing
    const conn2 = fakeConn([
      [/SELECT id FROM invoices WHERE source_model/, () => [{ id: 'inv1' }]],
      [/UPDATE pos_order SET invoice_id/, () => []],
    ]);

    await bridge.onPaid(basePaidPayload(conn2));
    // createFromSource not called again — idempotent
    expect(invoicesService.createFromSource).toHaveBeenCalledTimes(1);
  });

  it('module should be importable', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { PosInvoicingModule } = require('./pos-invoicing.module');
    expect(PosInvoicingModule).toBeDefined();
  });
});
