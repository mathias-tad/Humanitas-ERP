import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  maxRefundableAmount,
  maxReturnableQty,
  validateInspectionLines,
  withinReturnWindow,
} from './sales-returns.rules';
import { SalesReturnsService } from './sales-returns.service';
import { RETURN_PERMISSIONS } from './sales.permissions';

function fakeConn(responses: Array<{ match: string | RegExp; rows: any[] }>) {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const conn: {
    calls: Array<{ sql: string; params?: unknown[] }>;
    query: jest.Mock;
    transaction: jest.Mock;
  } = {
    calls,
    query: jest.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      for (const r of responses) {
        if (typeof r.match === 'string' ? sql.includes(r.match) : r.match.test(sql)) {
          return r.rows;
        }
      }
      return [];
    }),
    transaction: jest.fn(async (fn: (m: any) => Promise<any>) => fn(conn)),
  };
  return conn;
}

const COMP_A = '11111111-1111-1111-1111-111111111111';
const BRANCH_A = '22222222-2222-2222-2222-222222222222';
const USER_1 = '33333333-3333-3333-3333-333333333333';
const CUST_1 = '44444444-4444-4444-4444-444444444444';
const PROD_1 = '55555555-5555-5555-5555-555555555555';
const SOL_1 = '66666666-6666-6666-6666-666666666666';
const RMA_1 = '77777777-7777-7777-7777-777777777777';
const INV_1 = '88888888-8888-8888-8888-888888888888';
const ORD_1 = '99999999-9999-9999-9999-999999999999';
const RL_1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

const ctx = {
  tenantId: 'tenant-1',
  user: {
    sub: USER_1,
    email: 'sales@test.com',
    tenantId: 'tenant-1',
    tenantSlug: 't1',
    role: 'salesperson',
    permissions: [RETURN_PERMISSIONS.view, RETURN_PERMISSIONS.create, RETURN_PERMISSIONS.inspect, RETURN_PERMISSIONS.refund],
  },
  companyHeader: COMP_A,
  branchHeader: BRANCH_A,
};

function buildService(conn: { query: jest.Mock; transaction?: jest.Mock }, hooksOverride?: any) {
  const db = { getTenantConnectionById: jest.fn(async () => conn) } as any;
  const timeline = { record: jest.fn(async () => undefined) } as any;
  const hooks = hooksOverride ?? ({ notify: jest.fn(async () => undefined), veto: jest.fn(async () => null) } as any);
  const invoices = {
    creditNote: jest.fn(async () => ({ id: 'cn-1', amount_total: 200 })),
    post: jest.fn(async () => ({ id: 'cn-1', state: 'posted' })),
    registerPayment: jest.fn(async () => ({ id: 'cn-1', payment_state: 'paid' })),
  } as any;
  return { service: new SalesReturnsService(db, timeline, hooks, invoices), hooks, invoices };
}

describe('Sales returns rules (pure arithmetic)', () => {
  it('computes max returnable quantity and refund limits', () => {
    expect(maxReturnableQty(10, 4)).toBe(6);
    expect(maxReturnableQty(5, 8)).toBe(0);
    expect(maxRefundableAmount(1000, 350)).toBe(650);
  });

  it('enforces return window days (0 = unlimited)', () => {
    expect(withinReturnWindow('2026-01-01', '2026-12-01', 0)).toBe(true);
    expect(withinReturnWindow('2026-12-01', '2026-12-10', 14)).toBe(true);
    expect(withinReturnWindow('2026-11-01', '2026-12-10', 14)).toBe(false);
  });

  it('requires inspection outcomes to sum strictly to received_qty', () => {
    expect(validateInspectionLines([{ id: 'l1', received_qty: 5, restock_qty: 3, scrap_qty: 2, replace_qty: 0 }]).ok).toBe(true);
    expect(validateInspectionLines([{ id: 'l1', received_qty: 5, restock_qty: 3, scrap_qty: 1, replace_qty: 0 }]).ok).toBe(false);
    expect(validateInspectionLines([{ id: 'l1', received_qty: 5, restock_qty: 6, scrap_qty: -1, replace_qty: 0 }]).ok).toBe(false);
  });
});

describe('SalesReturnsService', () => {
  it('applies companyFilter with ONE uuid[] param on list', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
      { match: /COUNT\(\*\)::int AS total/i, rows: [{ total: 1 }] },
      { match: /FROM sales_returns r/i, rows: [{ id: RMA_1, name: 'RMA/2026/00001', state: 'draft' }] },
    ]);
    const { service } = buildService(conn);
    const res = await service.list(ctx, {});
    expect(res.data).toHaveLength(1);
    const listCall = conn.calls.find((c) => /FROM sales_returns r/i.test(c.sql));
    expect(listCall?.params?.some((p) => Array.isArray(p) && p.includes(COMP_A))).toBe(true);
  });

  it('refuses creating an RMA above delivered less already returned', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
      { match: /FROM sales_settings/i, rows: [{ return_window_days: 0, return_approval_required: true }] },
      { match: /FROM contacts WHERE id/i, rows: [{ id: CUST_1, name: 'Abebe', company_id: COMP_A, branch_id: BRANCH_A }] },
      { match: /SELECT qty_delivered FROM sales_order_lines/i, rows: [{ qty_delivered: 5 }] },
      { match: /FROM sales_return_lines rl/i, rows: [{ returned: 3 }] },
    ]);
    const { service } = buildService(conn);
    await expect(
      service.create(ctx, {
        customer_id: CUST_1,
        reason: 'damaged',
        lines: [{ sale_order_line_id: SOL_1, product_id: PROD_1, quantity: 3 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuses inspection when outcome totals mismatch received quantity', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
      { match: /FROM sales_returns r/i, rows: [{ id: RMA_1, name: 'RMA/2026/00001', state: 'received', reason: 'damaged' }] },
      { match: /FROM sales_return_lines l/i, rows: [{ id: 'l1', product_id: PROD_1, quantity: 4, received_qty: 4 }] },
    ]);
    const { service } = buildService(conn);
    await expect(
      service.inspect(ctx, RMA_1, { lines: [{ id: 'l1', restock_qty: 2, scrap_qty: 1, replace_qty: 0 }] }),
    ).rejects.toThrow(BadRequestException);
  });

  it('resolves an inspected RMA with credit note + refund payment through Invoicing', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
      { match: /FROM sales_returns r/i, rows: [{ id: RMA_1, name: 'RMA/2026/00001', state: 'inspected', customer_id: CUST_1, invoice_id: INV_1, reason: 'damaged' }] },
      { match: /FROM sales_return_lines l/i, rows: [{ id: 'l1', invoice_line_id: 'il-1', product_id: PROD_1, quantity: 2, received_qty: 2, restock_qty: 2, scrap_qty: 0, replace_qty: 0 }] },
      { match: /SELECT id, amount_total FROM invoices/i, rows: [{ id: INV_1, amount_total: 500 }] },
      { match: /reversed_invoice_id/i, rows: [{ credited: 100 }] },
      { match: /UPDATE sales_returns/i, rows: [{ id: RMA_1 }] },
    ]);
    const { service, invoices } = buildService(conn);
    await service.resolve(ctx, RMA_1, { resolution_type: 'refund', payment_mode: 'Telebirr', reference: 'TX-99', amount: 200 });
    expect(invoices.creditNote).toHaveBeenCalledTimes(1);
    expect(invoices.post).toHaveBeenCalledWith(ctx, 'cn-1');
    expect(invoices.registerPayment).toHaveBeenCalledWith(
      ctx,
      'cn-1',
      expect.objectContaining({ amount: 200, payment_mode: 'Telebirr', transaction_number: 'TX-99' }),
    );
  });

  it('files the return under the company and branch of the order it returns, not the user default', async () => {
    const COMP_B = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const BRANCH_B = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }, { company_id: COMP_B, branch_id: BRANCH_B, is_default: false }] },
      { match: /FROM contacts WHERE id/i, rows: [{ id: CUST_1, name: 'Abebe', company_id: null, branch_id: null }] },
      { match: /FROM sales_orders WHERE id/i, rows: [{ id: ORD_1, customer_id: CUST_1, confirmed_at: '2026-12-10', company_id: COMP_B, branch_id: BRANCH_B }] },
      { match: /FROM sales_settings/i, rows: [{ return_window_days: 0, return_approval_required: true }] },
      { match: /FROM products WHERE id/i, rows: [{ id: PROD_1, name: 'Item', sales_price: 100, company_id: null, branch_id: null }] },
      { match: /INSERT INTO sales_return_sequences/i, rows: [{ seq: 1 }] },
      { match: /INSERT INTO sales_returns/i, rows: [{ id: RMA_1, company_id: COMP_B, branch_id: BRANCH_B }] },
    ]);
    const { service } = buildService(conn);
    await service.create({ ...ctx, companyHeader: undefined, branchHeader: undefined } as any, { customer_id: CUST_1, sale_order_id: ORD_1, reason: 'damaged', lines: [{ product_id: PROD_1, quantity: 1 }] })
      .catch(() => undefined);
    const ins = conn.calls.find((c) => /INSERT INTO sales_returns/.test(c.sql))!;
    expect(ins.params?.[7]).toBe(COMP_B);
    expect(ins.params?.[8]).toBe(BRANCH_B);
    const seq = conn.calls.find((c) => /INSERT INTO sales_return_sequences/.test(c.sql))!;
    expect(seq.params?.[0]).toBe(COMP_B);
  });

  it('keeps a line received as 0 at 0 when inspecting, instead of assuming the full quantity', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
      { match: /FROM sales_returns r/i, rows: [{ id: RMA_1, name: 'RMA/2026/00001', state: 'received', reason: 'damaged' }] },
      { match: /FROM sales_return_lines l/i, rows: [{ id: 'l1', product_id: PROD_1, quantity: 4, received_qty: 0 }] },
    ]);
    const { service } = buildService(conn);
    await expect(service.inspect(ctx, RMA_1, { lines: [{ id: 'l1', restock_qty: 4, scrap_qty: 0, replace_qty: 0 }] }))
      .rejects.toThrow(BadRequestException);
  });

  it('refunds what the credit note still owes when a failed refund is tried again', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
      { match: /FROM sales_returns r/i, rows: [{ id: RMA_1, name: 'RMA/2026/00001', state: 'inspected', customer_id: CUST_1, invoice_id: INV_1, credit_note_id: 'cn-1', reason: 'damaged' }] },
      { match: /FROM sales_return_lines l/i, rows: [{ id: 'l1', invoice_line_id: 'il-1', product_id: PROD_1, quantity: 2, received_qty: 2, restock_qty: 2, scrap_qty: 0, replace_qty: 0 }] },
      { match: /SELECT amount_residual FROM invoices/i, rows: [{ amount_residual: 230 }] },
      { match: /UPDATE sales_returns/i, rows: [{ id: RMA_1 }] },
    ]);
    const { service, invoices } = buildService(conn);
    await service.resolve(ctx, RMA_1, { resolution_type: 'refund', payment_mode: 'CASH' });
    expect(invoices.creditNote).not.toHaveBeenCalled();
    expect(invoices.registerPayment).toHaveBeenCalledWith(ctx, 'cn-1', expect.objectContaining({ amount: 230 }));
  });

  it('makes the replacement delivery only when the return is closed, in the same transaction', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
      { match: /FROM sales_returns r/i, rows: [{ id: RMA_1, name: 'RMA/2026/00001', state: 'inspected', customer_id: CUST_1, reason: 'defective' }] },
      { match: /FROM sales_return_lines l/i, rows: [{ id: 'l1', product_id: PROD_1, quantity: 1, received_qty: 1, restock_qty: 0, scrap_qty: 0, replace_qty: 1 }] },
      { match: /UPDATE sales_returns/i, rows: [] },
    ]);
    const { service, hooks } = buildService(conn);
    // Someone else closed it first: no delivery is made.
    await expect(service.resolve(ctx, RMA_1, { resolution_type: 'replacement' })).rejects.toThrow(/already resolved/);
    expect(hooks.notify).not.toHaveBeenCalled();
  });

  it('throws NotFoundException for missing RMA', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
    ]);
    const { service } = buildService(conn);
    await expect(service.get(ctx, RMA_1)).rejects.toThrow(NotFoundException);
  });

  it('grants inspect_returns to SALES_MANAGER_PERMISSIONS', () => {
    const { SALES_MANAGER_PERMISSIONS } = require('./sales.permissions');
    expect(SALES_MANAGER_PERMISSIONS).toContain('inspect_returns');
  });

  it('validates order/customer consistency, server unit_price, and done-transfer returnable qty', async () => {
    const conn = {
      query: jest.fn(async (sql: string) => {
        if (/FROM user_company_access/i.test(sql)) return [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }];
        if (/FROM contacts/.test(sql)) return [{ id: CUST_1, name: 'Abebe', company_id: COMP_A, branch_id: BRANCH_A }];
        if (/FROM sales_orders/.test(sql)) return [{ id: ORD_1, customer_id: '00000000-0000-4000-8000-000000000099', company_id: COMP_A, branch_id: BRANCH_A }];
        return [];
      }),
      transaction: jest.fn(async (fn: any) => fn(conn)),
    };
    const { service } = buildService(conn);
    await expect(service.create(ctx, {
      customer_id: CUST_1,
      sale_order_id: ORD_1,
      reason: 'damaged',
      lines: [{ product_id: PROD_1, quantity: 1 }],
    })).rejects.toThrow(/does not belong to this customer/);

    // Verify returnable query excludes done return_in transfers
    const conn2 = {
      query: jest.fn(async (sql: string) => {
        if (/FROM user_company_access/i.test(sql)) return [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }];
        if (/FROM contacts/.test(sql)) return [{ id: CUST_1, name: 'Abebe', company_id: COMP_A, branch_id: BRANCH_A }];
        if (/FROM sales_orders/.test(sql)) return [{ id: ORD_1, customer_id: CUST_1, confirmed_at: '2026-12-10', company_id: COMP_A, branch_id: BRANCH_A }];
        if (/FROM sales_order_lines/.test(sql)) return [{ id: SOL_1, order_id: ORD_1, product_id: PROD_1, name: 'Item', qty_delivered: 5, unit_price: 250 }];
        if (/FROM sales_return_lines rl/.test(sql)) return [{ returned: 1 }];
        if (/FROM products/.test(sql)) return [{ id: PROD_1, name: 'Item', sales_price: 250, company_id: COMP_A, branch_id: BRANCH_A }];
        if (/INSERT INTO sales_return_sequences/.test(sql)) return [{ seq: 1 }];
        if (/INSERT INTO sales_returns/.test(sql)) return [{ id: RMA_1, company_id: COMP_A, branch_id: BRANCH_A }];
        if (/FROM sales_returns r/.test(sql)) return [{ id: RMA_1, name: 'RMA/2026/00001', state: 'draft', customer_id: CUST_1, company_id: COMP_A, branch_id: BRANCH_A }];
        if (/FROM sales_return_lines l/.test(sql)) return [{ id: RL_1, product_id: PROD_1, quantity: 2, unit_price: 250 }];
        return [];
      }),
      transaction: jest.fn(async (fn: any) => fn(conn2)),
    };
    const { service: svc2 } = buildService(conn2);
    await svc2.create(ctx, {
      customer_id: CUST_1,
      sale_order_id: ORD_1,
      reason: 'damaged',
      lines: [{ sale_order_line_id: SOL_1, product_id: PROD_1, quantity: 2, unit_price: 9999 }],
    });
    const retQuery = conn2.query.mock.calls.find((c: any[]) => /FROM sales_return_lines rl/.test(c[0]))!;
    // A done return transfer moves its RMA to received; Sales never reads Inventory tables (rule 30).
    expect(retQuery[0]).toContain("NOT (r.return_transfer_id IS NOT NULL AND r.state IN ('received', 'inspected', 'done'))");
    expect(conn2.query.mock.calls.some((c: any[]) => /inventory_/.test(c[0]))).toBe(false);
    const insLine = conn2.query.mock.calls.find((c: any[]) => /INSERT INTO sales_return_lines/.test(c[0]))!;
    expect(insLine[1][6]).toBe(250);
  });

  it('blocks manual receive when return_transfer_id is set and propagates inspect/cancel vetoes', async () => {
    const conn = {
      query: jest.fn(async (sql: string) => {
        if (/FROM user_company_access/i.test(sql)) return [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }];
        if (/FROM sales_returns r/.test(sql)) return [{ id: RMA_1, name: 'RMA/2026/00001', state: 'approved', return_transfer_id: '00000000-0000-4000-8000-000000000077', company_id: COMP_A, branch_id: BRANCH_A }];
        if (/FROM sales_return_lines l/.test(sql)) return [{ id: RL_1, product_id: PROD_1, quantity: 2 }];
        return [];
      }),
      transaction: jest.fn(async (fn: any) => fn(conn)),
    };
    const { service } = buildService(conn);
    await expect(service.receive(ctx, RMA_1)).rejects.toThrow(/return transfer for RMA\/2026\/00001: validate it in Inventory/);

    const connInsp = {
      query: jest.fn(async (sql: string) => {
        if (/FROM user_company_access/i.test(sql)) return [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }];
        if (/FROM sales_returns r/.test(sql)) return [{ id: RMA_1, name: 'RMA/2026/00001', state: 'received', company_id: COMP_A, branch_id: BRANCH_A }];
        if (/FROM sales_return_lines l/.test(sql)) return [{ id: RL_1, product_id: PROD_1, quantity: 2, received_qty: 2 }];
        if (/UPDATE sales_returns SET state = 'inspected'/.test(sql)) return [{ id: RMA_1 }];
        return [];
      }),
      transaction: jest.fn(async (fn: any) => fn(connInsp)),
    };
    const hooksFail = { notify: jest.fn(), veto: jest.fn(async () => 'Scrap failed: no location') };
    const { service: svcInsp } = buildService(connInsp, hooksFail);
    await expect(svcInsp.inspect(ctx, RMA_1, { lines: [{ id: RL_1, restock_qty: 0, scrap_qty: 2, replace_qty: 0 }] })).rejects.toThrow(/Scrap failed/);
  });

  it('exportCsv pages past 200 rows', async () => {
    let calls = 0;
    const conn = {
      query: jest.fn(async (sql: string) => {
        if (/FROM user_company_access/i.test(sql)) return [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }];
        if (/COUNT\(\*\)::int AS total/.test(sql)) return [{ total: 201 }];
        if (/FROM sales_returns r/.test(sql)) {
          calls++;
          if (calls === 1) {
            return Array.from({ length: 200 }, (_, i) => ({ name: `RMA/2026/${i + 1}`, customer_name: 'C', reason: 'damaged', state: 'draft', total_qty: 1, refund_amount: 0, created_at: '2026-12-11' }));
          }
          return [{ name: 'RMA/2026/201', customer_name: 'C', reason: 'damaged', state: 'draft', total_qty: 1, refund_amount: 0, created_at: '2026-12-11' }];
        }
        return [];
      }),
      transaction: jest.fn(async (fn: any) => fn(conn)),
    };
    const { service } = buildService(conn);
    const csv = await service.exportCsv(ctx, {});
    expect(csv.split('\n')).toHaveLength(202);
  });
});
