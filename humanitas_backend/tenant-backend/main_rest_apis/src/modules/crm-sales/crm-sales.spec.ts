import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { CrmSalesService } from './crm-sales.service';

let queryResponses: { pattern: string; result: unknown[] }[] = [];
let visible = true;

const conn = {
  query: jest.fn((sql: string, _params?: unknown[]) => {
    for (const r of queryResponses) {
      if (sql.includes(r.pattern)) return r.result;
    }
    return [];
  }),
};

const databaseService = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) };
const timeline = { record: jest.fn().mockResolvedValue(undefined) };
const sales = { create: jest.fn(async () => ({ id: 'so-1', name: 'S00042', state: 'draft', amount_total: 0, currency: 'ETB', created_at: '2026-12-31T00:00:00Z' })) };
const deals = { markWon: jest.fn(async () => ({})) };

jest.mock('../../common/records/record-scope', () => ({
  resolveCompanyScope: jest.fn().mockResolvedValue({ companies: [], branches: [] }),
  isVisible: jest.fn(() => visible),
  companyFilter: jest.fn(() => null),
}));

const ctx = {
  tenantId: 't1',
  companyHeader: null,
  branchHeader: null,
  user: { sub: 'u1', email: 'test@example.com', tenantId: 't1', tenantSlug: 'test', role: 'admin', permissions: ['*'] },
  client: 'web',
} as any;

const openDeal = {
  id: 'opp-1', code: 'O000001', name: 'Big deal', contact_id: 'c-1', contact_name: 'Acme Corp', owner_id: 'u7',
  status: 'open', expected_revenue: '50000', currency: 'ETB', company_id: 'co-1', branch_id: 'br-1', sale_order_id: null,
};

function makeService() {
  return new CrmSalesService(databaseService as any, timeline as any, sales as any, deals as any);
}

describe('CrmSalesService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    queryResponses = [];
    visible = true;
  });

  describe('createQuotation', () => {
    it('creates the quotation through Sales (customer, salesperson, company, a note with the deal) and links both ways', async () => {
      queryResponses = [{ pattern: 'FROM crm_opportunities', result: [openDeal] }];
      const r = await makeService().createQuotation(ctx, 'opp-1');
      expect(sales.create).toHaveBeenCalledWith(ctx, expect.objectContaining({
        customer_id: 'c-1', salesperson_id: 'u7', company_id: 'co-1', branch_id: 'br-1', origin: 'CRM: O000001',
        lines: [{ display_type: 'note', name: 'O000001 · Big deal — expected revenue 50000.00 ETB' }],
      }));
      const sqls = conn.query.mock.calls.map((c) => String(c[0]));
      expect(sqls.some((q) => q.includes('UPDATE sales_orders SET crm_opportunity_id'))).toBe(true);
      expect(sqls.some((q) => q.includes('UPDATE crm_opportunities SET sale_order_id'))).toBe(true);
      expect(r).toMatchObject({ order_id: 'so-1', order_code: 'S00042', customer_name: 'Acme Corp', state: 'draft' });
      expect(timeline.record).toHaveBeenCalledTimes(2);
    });

    it('needs both the CRM and the Sales permission', async () => {
      const crmOnly = { ...ctx, user: { ...ctx.user, role: 'user', permissions: ['edit_crm_opportunities'] } };
      await expect(makeService().createQuotation(crmOnly, 'opp-1')).rejects.toThrow(ForbiddenException);
      expect(sales.create).not.toHaveBeenCalled();
    });

    it('refuses when the opportunity is not open', async () => {
      queryResponses = [{ pattern: 'FROM crm_opportunities', result: [{ ...openDeal, status: 'won' }] }];
      await expect(makeService().createQuotation(ctx, 'opp-1')).rejects.toThrow(BadRequestException);
    });

    it('refuses when no customer is set', async () => {
      queryResponses = [{ pattern: 'FROM crm_opportunities', result: [{ ...openDeal, contact_id: null }] }];
      await expect(makeService().createQuotation(ctx, 'opp-1')).rejects.toThrow(/Set a customer/);
    });

    it('refuses when a quotation already exists, but allows a new one after it was cancelled', async () => {
      queryResponses = [
        { pattern: 'FROM crm_opportunities', result: [{ ...openDeal, sale_order_id: 'so-old' }] },
        { pattern: 'FROM sales_orders WHERE id', result: [{ id: 'so-old', name: 'S00001', state: 'sale' }] },
      ];
      await expect(makeService().createQuotation(ctx, 'opp-1')).rejects.toThrow(/already has quotation S00001/);
      queryResponses[1] = { pattern: 'FROM sales_orders WHERE id', result: [{ id: 'so-old', name: 'S00001', state: 'cancel' }] };
      await expect(makeService().createQuotation(ctx, 'opp-1')).resolves.toMatchObject({ order_id: 'so-1' });
    });

    it('throws 404 when the opportunity is not found or not visible', async () => {
      await expect(makeService().createQuotation(ctx, 'missing')).rejects.toThrow(NotFoundException);
      queryResponses = [{ pattern: 'FROM crm_opportunities', result: [openDeal] }];
      visible = false;
      await expect(makeService().createQuotation(ctx, 'opp-1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('linkedOrder', () => {
    it('returns the linked sales order', async () => {
      queryResponses = [
        { pattern: 'FROM crm_opportunities', result: [{ sale_order_id: 'so-1' }] },
        { pattern: 'FROM sales_orders', result: [{ id: 'so-1', name: 'S00042', state: 'draft', customer_name: 'Acme', amount_total: '50000', currency: 'ETB', created_at: '2026-01-01' }] },
      ];
      expect(await makeService().linkedOrder(ctx, 'opp-1')).toMatchObject({ order_id: 'so-1', order_code: 'S00042', total: 50000 });
    });

    it('returns null when no order is linked', async () => {
      queryResponses = [{ pattern: 'FROM crm_opportunities', result: [{ sale_order_id: null }] }];
      expect(await makeService().linkedOrder(ctx, 'opp-1')).toBeNull();
    });

    it('does not show a deal of another company', async () => {
      queryResponses = [{ pattern: 'FROM crm_opportunities', result: [{ sale_order_id: 'so-1' }] }];
      visible = false;
      await expect(makeService().linkedOrder(ctx, 'opp-1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('linkedOpportunity', () => {
    it('returns the linked opportunity for a sales order', async () => {
      queryResponses = [
        { pattern: 'FROM sales_orders', result: [{ crm_opportunity_id: 'opp-1' }] },
        { pattern: 'FROM crm_opportunities', result: [{ id: 'opp-1', code: 'O000001', name: 'Big deal', status: 'open', expected_revenue: '50000', currency: 'ETB' }] },
      ];
      expect(await makeService().linkedOpportunity(ctx, 'so-1')).toMatchObject({ opportunity_id: 'opp-1', expected_revenue: 50000 });
    });

    it('returns null when no opportunity is linked', async () => {
      queryResponses = [{ pattern: 'FROM sales_orders', result: [{ crm_opportunity_id: null }] }];
      expect(await makeService().linkedOpportunity(ctx, 'so-1')).toBeNull();
    });
  });

  describe('the deal follows its quotation', () => {
    it('confirmed: takes the order total as revenue and moves to Won', async () => {
      queryResponses = [
        { pattern: 'FROM sales_orders WHERE id', result: [{ crm_opportunity_id: 'opp-1', name: 'S00042', amount_total: '57500', currency: 'ETB' }] },
        { pattern: 'FROM crm_opportunities WHERE id', result: [{ id: 'opp-1', status: 'open', currency: 'ETB' }] },
      ];
      await makeService().onSaleConfirmed(ctx, conn as any, 'so-1');
      expect(conn.query.mock.calls.find((c) => String(c[0]).includes('SET expected_revenue'))?.[1]).toEqual([57500, 'opp-1']);
      expect(deals.markWon).toHaveBeenCalledWith(ctx, 'opp-1');
    });

    it('confirmed in another currency: the revenue is left as it is', async () => {
      queryResponses = [
        { pattern: 'FROM sales_orders WHERE id', result: [{ crm_opportunity_id: 'opp-1', name: 'S00042', amount_total: '1000', currency: 'USD' }] },
        { pattern: 'FROM crm_opportunities WHERE id', result: [{ id: 'opp-1', status: 'open', currency: 'ETB' }] },
      ];
      await makeService().onSaleConfirmed(ctx, conn as any, 'so-1');
      expect(conn.query.mock.calls.some((c) => String(c[0]).includes('SET expected_revenue'))).toBe(false);
      expect(deals.markWon).toHaveBeenCalled();
    });

    it('an order without a deal changes nothing, and a failing Won never blocks the confirmation', async () => {
      queryResponses = [{ pattern: 'FROM sales_orders WHERE id', result: [{ crm_opportunity_id: null }] }];
      await makeService().onSaleConfirmed(ctx, conn as any, 'so-2');
      expect(deals.markWon).not.toHaveBeenCalled();
      queryResponses = [
        { pattern: 'FROM sales_orders WHERE id', result: [{ crm_opportunity_id: 'opp-1', name: 'S1', amount_total: '1', currency: 'ETB' }] },
        { pattern: 'FROM crm_opportunities WHERE id', result: [{ id: 'opp-1', status: 'open', currency: 'ETB' }] },
      ];
      deals.markWon.mockRejectedValueOnce(new Error('This pipeline has no won stage'));
      await expect(makeService().onSaleConfirmed(ctx, conn as any, 'so-1')).resolves.toBeUndefined();
    });
  });

  describe('opportunityQuotations', () => {
    it('returns quotations linked to a deal', async () => {
      queryResponses = [
        { pattern: 'FROM crm_opportunities WHERE id', result: [{ id: 'opp-1' }] },
        { pattern: 'crm_opportunity_id', result: [
          { id: 'so-1', name: 'S00042', state: 'draft', customer_name: 'Acme', amount_total: '5000', currency: 'ETB', created_at: '2027-01-01', confirmed_at: null, expiry_date: null },
        ] },
      ];

      const service = makeService();
      const result = await service.opportunityQuotations(ctx as any, 'opp-1');
      expect(result).toHaveLength(1);
      expect(result[0].order_code).toBe('S00042');
    });

    it('returns empty array when no quotations exist', async () => {
      queryResponses = [
        { pattern: 'FROM crm_opportunities WHERE id', result: [{ id: 'opp-1' }] },
        { pattern: 'crm_opportunity_id', result: [] },
      ];

      const service = makeService();
      const result = await service.opportunityQuotations(ctx as any, 'opp-1');
      expect(result).toHaveLength(0);
    });

    it('throws 404 when opportunity not found', async () => {
      queryResponses = [
        { pattern: 'FROM crm_opportunities WHERE id', result: [] },
      ];

      const service = makeService();
      await expect(service.opportunityQuotations(ctx as any, 'opp-nope')).rejects.toThrow(NotFoundException);
    });
  });

  describe('syncDealValue', () => {
    it('syncs the deal expected revenue from the linked order', async () => {
      queryResponses = [
        { pattern: 'o.sale_order_id, o.status, o.company_id', result: [{ id: 'opp-1', sale_order_id: 'so-1', status: 'open', company_id: null, branch_id: null }] },
        { pattern: 'amount_total, currency FROM sales_orders', result: [{ amount_total: '75000', currency: 'ETB' }] },
        { pattern: 'UPDATE crm_opportunities SET expected_revenue', result: [] },
      ];

      const service = makeService();
      const result = await service.syncDealValue(ctx as any, 'opp-1');
      expect(result).toBeDefined();
      expect(result.expected_revenue).toBe(75000);
    });

    it('throws when no linked order exists', async () => {
      queryResponses = [
        { pattern: 'o.sale_order_id, o.status, o.company_id', result: [{ id: 'opp-1', sale_order_id: null, status: 'open', company_id: null, branch_id: null }] },
      ];

      const service = makeService();
      await expect(service.syncDealValue(ctx as any, 'opp-1')).rejects.toThrow(BadRequestException);
    });
  });

  describe('customerPurchaseHistory', () => {
    it('returns orders, invoices and totals for a customer', async () => {
      queryResponses = [
        { pattern: 'FROM contacts WHERE id', result: [{ id: 'c-1' }] },
        { pattern: 'o.order_date, o.confirmed_at', result: [
          { id: 'so-1', name: 'S00042', state: 'sale', amount_total: '10000', currency: 'ETB', order_date: '2027-01-01', confirmed_at: null },
        ] },
        { pattern: 'FROM invoices', result: [] },
        { pattern: 'order_count', result: [{ order_count: 1, total_revenue: '10000', last_order_date: '2027-01-01' }] },
      ];

      const service = makeService();
      const result = await service.customerPurchaseHistory(ctx as any, 'c-1', { page: 1, limit: 20 });
      expect(result.orders).toHaveLength(1);
      expect(result.totals.order_count).toBe(1);
    });

    it('throws 404 when customer not found', async () => {
      queryResponses = [
        { pattern: 'FROM contacts WHERE id', result: [] },
      ];

      const service = makeService();
      await expect(service.customerPurchaseHistory(ctx as any, 'c-nope', {})).rejects.toThrow(NotFoundException);
    });
  });
});

describe('CRM-Sales bridge hooks', () => {
  beforeEach(() => { jest.clearAllMocks(); queryResponses = []; visible = true; });

  it('registers sale.confirmed and sale.cancelled through the module', async () => {
    // The module class itself pulls in Nest modules; its hook wiring is checked here as data.
    const src = require('fs').readFileSync(require('path').join(__dirname, 'crm-sales.module.ts'), 'utf8') as string;
    const on = { mock: { calls: [...src.matchAll(/hooks\.on\('([a-z.]+)'/g)].map((m) => [m[1]]) } };
    expect(on.mock.calls.map((c) => c[0])).toEqual(['sale.confirmed', 'sale.cancelled']);
  });

  it('reopens a deal won by the cancelled order, through CRM', async () => {
    const deals2 = { markWon: jest.fn(), reopen: jest.fn(async () => ({})) };
    queryResponses = [
      { pattern: 'FROM sales_orders WHERE id', result: [{ crm_opportunity_id: 'opp-1', name: 'S00042' }] },
      { pattern: 'FROM crm_opportunities WHERE id', result: [{ id: 'opp-1', status: 'won', sale_order_id: 'so-1' }] },
    ];
    await new CrmSalesService(databaseService as any, timeline as any, sales as any, deals2 as any).onSaleCancelled(ctx, conn as any, 'so-1');
    expect(deals2.reopen).toHaveBeenCalledWith(ctx, 'opp-1');
    expect(timeline.record).toHaveBeenCalledWith('t1', expect.objectContaining({ summary: 'Reopened: quotation S00042 was cancelled' }));
  });

  it('does not reopen an open deal, or a deal won by another order', async () => {
    const deals2 = { markWon: jest.fn(), reopen: jest.fn(async () => ({})) };
    const svc = new CrmSalesService(databaseService as any, timeline as any, sales as any, deals2 as any);
    queryResponses = [
      { pattern: 'FROM sales_orders WHERE id', result: [{ crm_opportunity_id: 'opp-1', name: 'S00042' }] },
      { pattern: 'FROM crm_opportunities WHERE id', result: [{ id: 'opp-1', status: 'open', sale_order_id: 'so-1' }] },
    ];
    await svc.onSaleCancelled(ctx, conn as any, 'so-1');
    queryResponses[1] = { pattern: 'FROM crm_opportunities WHERE id', result: [{ id: 'opp-1', status: 'won', sale_order_id: 'so-9' }] };
    await svc.onSaleCancelled(ctx, conn as any, 'so-1');
    expect(deals2.reopen).not.toHaveBeenCalled();
  });
});
