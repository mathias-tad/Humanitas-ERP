import { ConsignmentBillingService } from './consignment-billing.service';

const mockConn = {
  query: jest.fn(),
  transaction: jest.fn((fn: (m: any) => Promise<void>) => fn(mockConn)),
};
const mockDb = { getTenantConnectionById: jest.fn().mockResolvedValue(mockConn) } as any;
const mockTimeline = { record: jest.fn().mockResolvedValue(undefined) } as any;
const mockBills = {
  createFromSource: jest.fn().mockResolvedValue({ id: 'bill-1', name: 'BILL-00001' }),
} as any;

function consumedPayload(overrides: Record<string, unknown> = {}) {
  return {
    tenantId: 'tenant-1',
    ctx: { tenantId: 'tenant-1', user: { sub: 'user-1' }, client: 'web' } as any,
    conn: mockConn as any,
    consumption: {
      id: 'cons-1', product_id: 'prod-1', product_name: 'Widget', lot_id: null,
      owner_id: 'vendor-1', owner_name: 'Test Vendor', quantity: 5, unit_cost: 100,
      warehouse_id: 'wh-1', reason: 'sold', source_document: 'S00001',
      company_id: 'comp-1', branch_id: 'branch-1',
      ...overrides,
    },
  } as any;
}

function reversedPayload(overrides: Record<string, unknown> = {}) {
  return {
    tenantId: 'tenant-1',
    ctx: { tenantId: 'tenant-1', user: { sub: 'user-1' }, client: 'web' } as any,
    conn: mockConn as any,
    consumption_id: 'cons-1',
    bill_line_id: 'bl-1',
    company_id: 'comp-1',
    branch_id: 'branch-1',
    ...overrides,
  } as any;
}

beforeEach(() => jest.clearAllMocks());

function build() {
  return new ConsignmentBillingService(mockDb, mockTimeline, mockBills);
}

describe('ConsignmentBillingService', () => {
  describe('onConsumed', () => {
    it('creates a new vendor bill when no existing draft', async () => {
      const svc = build();
      mockConn.query
        .mockResolvedValueOnce([]) // no bill_line_id yet (not already billed)
        .mockResolvedValueOnce([]) // no existing draft bill
        ;
      // createFromSource returns a bill, then we look up the line
      mockConn.query.mockResolvedValueOnce([{ id: 'bl-new' }]); // bill line lookup
      mockConn.query.mockResolvedValueOnce([]); // UPDATE consumption with bill_line_id

      await svc.onConsumed(consumedPayload());

      expect(mockBills.createFromSource).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          vendor_id: 'vendor-1',
          source_model: 'consignment',
          company_id: 'comp-1',
          branch_id: 'branch-1',
        }),
      );
    });

    it('adds a line to an existing draft bill', async () => {
      const svc = build();
      mockConn.query
        .mockResolvedValueOnce([]) // not already billed
        .mockResolvedValueOnce([{ id: 'bill-exist', vendor_id: 'vendor-1' }]) // existing draft bill
        .mockResolvedValueOnce([{ maxSeq: 10 }]) // max sequence
        .mockResolvedValueOnce([{ id: 'bl-new' }]) // INSERT line
        .mockResolvedValueOnce([{ display_type: null, pre_tax_value: 500, tax_amount: 0 }]) // refresh totals
        .mockResolvedValueOnce([]) // UPDATE bill totals
        .mockResolvedValueOnce([]) // UPDATE consumption
        ;

      await svc.onConsumed(consumedPayload());

      const insertLine = mockConn.query.mock.calls.find(
        (c: [string]) => typeof c[0] === 'string' && c[0].includes('INSERT INTO vendor_bill_lines'),
      );
      expect(insertLine).toBeTruthy();
      expect(mockBills.createFromSource).not.toHaveBeenCalled();
    });

    it('is idempotent — skips when consumption already billed', async () => {
      const svc = build();
      mockConn.query.mockResolvedValueOnce([{ bill_line_id: 'bl-1' }]); // already has a bill_line_id

      await svc.onConsumed(consumedPayload());

      expect(mockConn.query).toHaveBeenCalledTimes(1);
      expect(mockBills.createFromSource).not.toHaveBeenCalled();
    });
  });

  describe('onReversed', () => {
    it('removes the bill line when the bill is a draft', async () => {
      const svc = build();
      mockConn.query
        .mockResolvedValueOnce([{ id: 'bl-1', bill_id: 'bill-1', state: 'draft', name: 'BILL-00001' }]) // bill line + bill state
        .mockResolvedValueOnce([]) // DELETE line
        .mockResolvedValueOnce([{ display_type: null, pre_tax_value: 0, tax_amount: 0 }]) // refresh totals
        .mockResolvedValueOnce([]) // UPDATE bill totals
        .mockResolvedValueOnce([{ id: 'bl-2' }]) // remaining lines
        ;

      await svc.onReversed(reversedPayload());

      const deleteLine = mockConn.query.mock.calls.find(
        (c: [string]) => typeof c[0] === 'string' && c[0].includes('DELETE FROM vendor_bill_lines'),
      );
      expect(deleteLine).toBeTruthy();
    });

    it('notes a credit note is needed when the bill is posted', async () => {
      const svc = build();
      mockConn.query.mockResolvedValueOnce([
        { id: 'bl-1', bill_id: 'bill-1', state: 'posted', name: 'BILL-00001' },
      ]);

      await svc.onReversed(reversedPayload());

      expect(mockTimeline.record).toHaveBeenCalledWith(
        'tenant-1',
        expect.objectContaining({
          entityType: 'vendor_bill',
          summary: expect.stringContaining('credit note'),
        }),
      );
    });

    it('deletes the draft bill when no lines remain', async () => {
      const svc = build();
      mockConn.query
        .mockResolvedValueOnce([{ id: 'bl-1', bill_id: 'bill-1', state: 'draft', name: 'BILL-00001' }])
        .mockResolvedValueOnce([]) // DELETE line
        .mockResolvedValueOnce([]) // refresh totals (no lines)
        .mockResolvedValueOnce([]) // UPDATE bill totals
        .mockResolvedValueOnce([]) // no remaining lines
        .mockResolvedValueOnce([]) // DELETE bill
        ;

      await svc.onReversed(reversedPayload());

      const deleteBill = mockConn.query.mock.calls.find(
        (c: [string]) => typeof c[0] === 'string' && c[0].includes('DELETE FROM vendor_bills'),
      );
      expect(deleteBill).toBeTruthy();
    });

    it('does nothing when bill_line_id is null', async () => {
      const svc = build();

      await svc.onReversed(reversedPayload({ bill_line_id: null }));

      expect(mockConn.query).not.toHaveBeenCalled();
    });
  });
});
