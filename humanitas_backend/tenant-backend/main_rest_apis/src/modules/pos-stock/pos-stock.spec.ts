import 'reflect-metadata';
import type { TransfersService } from '../inventory/transfers.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { HookConnection, HookEvents } from '../../common/modules/module-hooks.service';
import { PosStockBridgeService } from './pos-stock.service';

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

function buildBridge(overrides: Partial<TransfersService> = {}) {
  const transfers = {
    create: jest.fn().mockResolvedValue({ id: 'del1', name: 'DEL/2026/00001' }),
    validate: jest.fn().mockResolvedValue({}),
    ...overrides,
  } as unknown as TransfersService;

  return { bridge: new PosStockBridgeService(transfers), transfers };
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

describe('PosStockBridgeService', () => {
  it('creates a delivery from terminal warehouse and validates it on pos.paid', async () => {
    const conn = fakeConn([
      [/UPDATE pos_order SET delivery_id/, () => []],
    ]);
    const { bridge, transfers } = buildBridge();

    await bridge.onPaid(basePaidPayload(conn));

    expect(transfers.create).toHaveBeenCalledTimes(1);
    const createArgs = (transfers.create as jest.Mock).mock.calls[0];
    expect(createArgs[0]).toBe(ctx);
    const dto = createArgs[1];
    expect(dto.transfer_type).toBe('delivery');
    expect(dto.origin).toBe('POS001-00001');
    expect(dto.from_warehouse_id).toBe('wh1');
    expect(dto.moves).toEqual([{ product_id: 'p1', quantity: 2 }]);
    expect(dto.company_id).toBe('c1');
    expect(dto.branch_id).toBe('b1');

    expect(transfers.validate).toHaveBeenCalledWith(ctx, 'del1');

    const updateCall = conn.calls.find((c) => /UPDATE pos_order SET delivery_id/.test(c.sql));
    expect(updateCall).toBeDefined();
    expect(updateCall!.params[0]).toBe('del1');
    expect(updateCall!.params[1]).toBe('o1');
  });

  it('skips delivery when terminal has no warehouse', async () => {
    const conn = fakeConn([]);
    const { bridge, transfers } = buildBridge();

    await bridge.onPaid(basePaidPayload(conn, { config: { warehouse_id: null } }));

    expect(transfers.create).not.toHaveBeenCalled();
    expect(transfers.validate).not.toHaveBeenCalled();
  });

  it('skips delivery when no lines have positive quantity', async () => {
    const conn = fakeConn([]);
    const { bridge, transfers } = buildBridge();

    await bridge.onPaid(basePaidPayload(conn, {
      lines: [
        {
          id: 'l1', product_id: 'p1', product_name: 'Coffee', quantity: 0, unit_price: 50,
          discount_percent: 0, tax_code: 'VAT15', excise_rate: 0, item_code: null,
          invoice_description: null, uom_mor_code: null, harmonization_code: null,
        },
      ],
    }));

    expect(transfers.create).not.toHaveBeenCalled();
  });

  it('creates a return_in transfer on pos.refunded', async () => {
    const conn = fakeConn([
      [/UPDATE pos_order SET delivery_id/, () => []],
    ]);
    const { bridge, transfers } = buildBridge({
      create: jest.fn().mockResolvedValue({ id: 'ret1', name: 'RET/2026/00001' }),
      validate: jest.fn().mockResolvedValue({}),
    });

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

    expect(transfers.create).toHaveBeenCalledTimes(1);
    const dto = (transfers.create as jest.Mock).mock.calls[0][1];
    expect(dto.transfer_type).toBe('return_in');
    expect(dto.to_warehouse_id).toBe('wh1');
    expect(dto.origin).toBe('POS001-00001-REF');
    expect(dto.moves).toEqual([{ product_id: 'p1', quantity: 2 }]);

    expect(transfers.validate).toHaveBeenCalledWith(ctx, 'ret1');
  });

  it('skips return when warehouse is null on refund', async () => {
    const conn = fakeConn([]);
    const { bridge, transfers } = buildBridge();

    const payload: HookEvents['pos.refunded'] = {
      tenantId: 't1', ctx, conn,
      refundOrder: {
        id: 'ro2', name: 'POS001-00002-REF', config_id: 'cfg1', session_id: 'sess1',
        customer_id: null, customer_name: null, transaction_type: 'B2C',
        amount_total: 50, company_id: 'c1', branch_id: 'b1',
      },
      originalOrder: { id: 'o2', name: 'POS001-00002', invoice_id: null },
      lines: [{ id: 'l1', product_id: 'p1', product_name: 'Item', quantity: 1, unit_price: 50 }],
      payments: [{ type: 'cash', amount: 50 }],
      config: { warehouse_id: null },
    };

    await bridge.onRefunded(payload);
    expect(transfers.create).not.toHaveBeenCalled();
  });

  it('module should be importable', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { PosStockModule } = require('./pos-stock.module');
    expect(PosStockModule).toBeDefined();
  });
});
