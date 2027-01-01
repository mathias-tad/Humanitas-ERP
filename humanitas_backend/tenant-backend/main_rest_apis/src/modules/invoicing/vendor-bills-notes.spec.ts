import { BadRequestException } from '@nestjs/common';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { WithholdingCertificatesService } from './withholding-certificates.service';
import type { CatalogContext } from '../../common/records/record-context';
import { VendorBillsService } from './vendor-bills.service';
import { billCreditNoteProblem, billDebitNoteProblem } from './vendor-bills.rules';

/**
 * Vendor credit and debit notes (featureslist §5): creating draft notes from posted bills,
 * copying lines and headers, and the pure validation rules.
 */

type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  const conn = { query, calls, transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(conn)) };
  return conn;
}

const scope: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }, { id: 'c2' }]],
];

const admin: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: 'tester@example.test', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

const postedBill = (over: Record<string, unknown> = {}) => ({
  id: 'b1', name: 'BILL/2027/00001', state: 'posted', document_type: 'BILL',
  vendor_id: 'v1', vendor_name: 'Fakemills PLC', vendor_tin: '0000000000', vendor_vat_number: '99999',
  vendor_reference: 'FM-001', bill_date: '2027-01-01', due_date: '2027-01-31',
  payment_terms_days: 30, currency: 'ETB', source_model: null, source_id: null,
  origin: null, reversed_bill_id: null, match_state: 'no_order',
  withholding_rate_id: null, amount_untaxed: 10000, amount_tax: 1500,
  amount_total: 11500, amount_withholding: 0, amount_due: 11500,
  amount_residual: 11500, amount_paid: 0, payment_state: 'not_paid',
  company_id: 'c1', branch_id: null, ...over,
});

const billLine = (over: Record<string, unknown> = {}) => ({
  id: 'l1', bill_id: 'b1', sequence: 10, display_type: null,
  product_id: 'p1', name: 'Fake Widget', uom_id: 'u1',
  quantity: 100, unit_price: 100, discount_percent: 0,
  tax_code: 'VAT15', pre_tax_value: 10000, tax_amount: 1500, total: 11500,
  source_line_id: null, company_id: 'c1', branch_id: null, ...over,
});

function noteRoutes(bill = postedBill(), lines = [billLine()]): Route[] {
  return [
    ...scope,
    [/SELECT \* FROM vendor_bills WHERE id = \$1/, (p) => [p[0] === 'n1' ? { ...bill, id: 'n1', state: 'draft', document_type: 'CRE', name: null, reversed_bill_id: 'b1' } : bill]],
    [/INSERT INTO vendor_bills\b/, () => [{ id: 'n1', company_id: 'c1', branch_id: null }]],
    [/INSERT INTO vendor_bill_lines\b/, () => []],
    [/UPDATE vendor_bills SET amount_untaxed/, () => []],
    [/FROM vendor_bill_lines WHERE bill_id = \$1 ORDER BY/, () => lines],
    [/FROM vendor_bill_payments WHERE bill_id/, () => []],
    [/FROM vendor_bills WHERE reversed_bill_id/, () => []],
    [/SELECT name FROM vendor_bills WHERE id = \$1/, () => [{ name: 'BILL/2027/00001' }]],
    [/withholding_tax_rates/, () => []],
  ];
}

function buildService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
  const hooks = new ModuleHooksService();
  const certs = { create: jest.fn() } as unknown as WithholdingCertificatesService;
  return new VendorBillsService(db, timeline, hooks, certs);
}

const inserts = (conn: ReturnType<typeof fakeConn>, table: string) =>
  conn.calls.filter((c) => new RegExp(`INSERT INTO ${table}\\b`).test(c.sql));

describe('vendor credit notes', () => {
  it('creates a draft credit note from a posted bill and returns the new bill id', async () => {
    const conn = fakeConn(noteRoutes());
    const service = buildService(conn);
    const result = await service.creditNote(admin, 'b1', { reason: 'Price correction' });
    expect(result).toBeDefined();
    expect(result.id).toBe('n1');
    const noteInsert = inserts(conn, 'vendor_bills')[0];
    expect(noteInsert).toBeDefined();
    // The INSERT...SELECT copies from the original bill with document_type='CRE'
    expect(noteInsert.sql).toContain("'CRE'");
  });

  it('copies lines from the original bill', async () => {
    const conn = fakeConn(noteRoutes());
    const service = buildService(conn);
    await service.creditNote(admin, 'b1', { reason: 'Return goods' });
    const lineInsert = inserts(conn, 'vendor_bill_lines')[0];
    expect(lineInsert).toBeDefined();
    // The line copy SELECT references the original bill id and the new note id
    expect(lineInsert.params).toContain('b1');
    expect(lineInsert.params).toContain('n1');
  });

  it('rejects a credit note on a non-posted bill', async () => {
    const conn = fakeConn(noteRoutes(postedBill({ state: 'draft' })));
    const service = buildService(conn);
    await expect(service.creditNote(admin, 'b1', { reason: 'Return' }))
      .rejects.toThrow(BadRequestException);
  });

  it('rejects a credit note on another note (only bills get notes)', async () => {
    const conn = fakeConn(noteRoutes(postedBill({ document_type: 'CRE' })));
    const service = buildService(conn);
    await expect(service.creditNote(admin, 'b1', { reason: 'Return' }))
      .rejects.toThrow(/only created from a bill/i);
  });

  it('rejects a credit note without a reason', async () => {
    const conn = fakeConn(noteRoutes());
    const service = buildService(conn);
    await expect(service.creditNote(admin, 'b1', { reason: '  ' }))
      .rejects.toThrow(/reason/i);
  });
});

describe('vendor debit notes', () => {
  it('creates a draft debit note with copy_lines=true and copies lines at price 0', async () => {
    const conn = fakeConn(noteRoutes());
    const service = buildService(conn);
    const result = await service.debitNote(admin, 'b1', { reason: 'Additional freight charge', copy_lines: true });
    expect(result).toBeDefined();
    expect(result.id).toBe('n1');
    const noteInsert = inserts(conn, 'vendor_bills')[0];
    expect(noteInsert.sql).toContain("'DEB'");
    // Lines are copied when copy_lines=true
    const lineInsert = inserts(conn, 'vendor_bill_lines')[0];
    expect(lineInsert).toBeDefined();
  });

  it('creates a debit note without lines when copy_lines=false', async () => {
    const conn = fakeConn(noteRoutes());
    const service = buildService(conn);
    const result = await service.debitNote(admin, 'b1', { reason: 'Extra customs duty' });
    expect(result).toBeDefined();
    expect(result.id).toBe('n1');
    // No line copy INSERT should occur
    const lineInserts = inserts(conn, 'vendor_bill_lines');
    expect(lineInserts).toHaveLength(0);
  });

  it('rejects a debit note on a non-posted bill', async () => {
    const conn = fakeConn(noteRoutes(postedBill({ state: 'cancel' })));
    const service = buildService(conn);
    await expect(service.debitNote(admin, 'b1', { reason: 'Extra' }))
      .rejects.toThrow(BadRequestException);
  });

  it('rejects a debit note on another note', async () => {
    const conn = fakeConn(noteRoutes(postedBill({ document_type: 'DEB' })));
    const service = buildService(conn);
    await expect(service.debitNote(admin, 'b1', { reason: 'Extra' }))
      .rejects.toThrow(/only created from a bill/i);
  });
});

describe('billCreditNoteProblem', () => {
  it('returns null for a valid posted bill with a reason', () => {
    expect(billCreditNoteProblem({ state: 'posted' }, 'Price correction')).toBeNull();
    expect(billCreditNoteProblem({ state: 'posted', document_type: 'BILL' }, 'Return')).toBeNull();
  });

  it('rejects a non-posted bill', () => {
    expect(billCreditNoteProblem({ state: 'draft' }, 'Return')).toMatch(/posted/i);
    expect(billCreditNoteProblem({ state: 'cancel' }, 'Return')).toMatch(/posted/i);
  });

  it('rejects a note that is not a BILL', () => {
    expect(billCreditNoteProblem({ state: 'posted', document_type: 'CRE' }, 'Return')).toMatch(/only created from a bill/i);
    expect(billCreditNoteProblem({ state: 'posted', document_type: 'DEB' }, 'Return')).toMatch(/only created from a bill/i);
  });

  it('rejects an empty reason', () => {
    expect(billCreditNoteProblem({ state: 'posted' }, '')).toMatch(/reason/i);
    expect(billCreditNoteProblem({ state: 'posted' }, '   ')).toMatch(/reason/i);
    expect(billCreditNoteProblem({ state: 'posted' }, undefined)).toMatch(/reason/i);
  });
});

describe('billDebitNoteProblem', () => {
  it('returns null for a valid posted bill with a reason', () => {
    expect(billDebitNoteProblem({ state: 'posted' }, 'Additional charge')).toBeNull();
    expect(billDebitNoteProblem({ state: 'posted', document_type: 'BILL' }, 'Freight')).toBeNull();
  });

  it('rejects a non-posted bill', () => {
    expect(billDebitNoteProblem({ state: 'draft' }, 'Freight')).toMatch(/posted/i);
  });

  it('rejects a note that is not a BILL', () => {
    expect(billDebitNoteProblem({ state: 'posted', document_type: 'CRE' }, 'Freight')).toMatch(/only created from a bill/i);
  });

  it('rejects an empty reason', () => {
    expect(billDebitNoteProblem({ state: 'posted' }, '')).toMatch(/reason/i);
    expect(billDebitNoteProblem({ state: 'posted' }, undefined)).toMatch(/reason/i);
  });
});
