import { MtoPurchaseService } from './mto-purchase.service';

const mockConn = {
  query: jest.fn(),
  transaction: jest.fn((fn: (m: any) => Promise<void>) => fn(mockConn)),
};
const mockDb = { getTenantConnectionById: jest.fn().mockResolvedValue(mockConn) } as any;
const mockTimeline = { record: jest.fn().mockResolvedValue(undefined) } as any;
const mockHooks = { handlers: jest.fn().mockReturnValue([]) } as any;

function makePayload(overrides: Record<string, unknown> = {}) {
  return {
    tenantId: 'tenant-1',
    ctx: { tenantId: 'tenant-1', user: { sub: 'user-1' }, client: 'web' } as any,
    conn: mockConn as any,
    order: { id: 'so-1', name: 'S00001', customer_id: 'cust-1', customer_name: 'Abebe', company_id: 'comp-1', branch_id: 'branch-1' },
    line: { id: 'sol-1', product_id: 'prod-1', product_name: 'Widget', quantity: 10 },
    route: { vendor_contact_id: 'vendor-1', vendor_name: 'Test Vendor', mto_receipt_id: 'receipt-1' },
    ...overrides,
  } as any;
}

beforeEach(() => jest.clearAllMocks());

function build() {
  return new MtoPurchaseService(mockDb, mockTimeline, mockHooks);
}

describe('MtoPurchaseService', () => {
  describe('onMtoLine', () => {
    it('creates an RFQ when the product has a preferred vendor and no existing draft', async () => {
      const svc = build();
      mockConn.query
        .mockResolvedValueOnce([]) // no existing PO line (idempotency)
        .mockResolvedValueOnce([{ id: 'vp-1', vendor_id: 'vendor-1', product_id: 'prod-1', sequence: 1, price: '50', lead_days: 7, min_quantity: 1, date_start: null, date_end: null }]) // vendor prices
        .mockResolvedValueOnce([]) // no draft RFQ for this vendor
        // createRfq internals:
        .mockResolvedValueOnce([{ id: 'vendor-1', name: 'Test Vendor', legal_name: 'Test Vendor LLC', tin: '0000000000', vat_number: '0000000000000', payment_terms_days: 30 }]) // vendor
        .mockResolvedValueOnce([{ purchase_uom_id: 'uom-1', uom_id: 'uom-1', product_type: 'goods' }]) // product
        .mockResolvedValueOnce([{ prefix: 'P', n: 1 }]) // nextNumber
        .mockResolvedValueOnce([{ id: 'po-1', name: 'P00001' }]) // INSERT purchase_orders
        .mockResolvedValueOnce([]) // INSERT purchase_order_lines
        ;

      await svc.onMtoLine(makePayload());

      const insertOrder = mockConn.query.mock.calls.find(
        (c: [string]) => typeof c[0] === 'string' && c[0].includes('INSERT INTO purchase_orders'),
      );
      expect(insertOrder).toBeTruthy();
      const insertLine = mockConn.query.mock.calls.find(
        (c: [string]) => typeof c[0] === 'string' && c[0].includes('INSERT INTO purchase_order_lines'),
      );
      expect(insertLine).toBeTruthy();
      expect(insertLine![1]).toEqual(
        expect.arrayContaining(['sol-1', 'receipt-1']),
      );
    });

    it('adds a line to an existing draft RFQ for the same vendor', async () => {
      const svc = build();
      mockConn.query
        .mockResolvedValueOnce([]) // no existing PO line
        .mockResolvedValueOnce([{ id: 'vp-1', vendor_id: 'vendor-1', product_id: 'prod-1', sequence: 1, price: '50', lead_days: 7, min_quantity: 1, date_start: null, date_end: null }]) // vendor prices
        .mockResolvedValueOnce([{ id: 'po-exist', name: 'P00010' }]) // existing draft RFQ
        .mockResolvedValueOnce([{ maxSeq: 20 }]) // max sequence
        .mockResolvedValueOnce([{ name: 'Widget', purchase_uom_id: 'uom-1', uom_id: 'uom-1', product_type: 'goods', vat_number: null }]) // product
        .mockResolvedValueOnce([{ vat_number: '0000000000000' }]) // vendor
        .mockResolvedValueOnce([]) // INSERT line
        .mockResolvedValueOnce([{ display_type: null, pre_tax_value: 500, tax_amount: 75 }]) // lines for totals
        .mockResolvedValueOnce([]) // UPDATE totals
        .mockResolvedValueOnce([{ origin: 'from S00002' }]) // existing origin
        .mockResolvedValueOnce([]) // UPDATE origin
        ;

      await svc.onMtoLine(makePayload());

      const insertLine = mockConn.query.mock.calls.find(
        (c: [string]) => typeof c[0] === 'string' && c[0].includes('INSERT INTO purchase_order_lines'),
      );
      expect(insertLine).toBeTruthy();
      expect(insertLine![1]).toContain('po-exist');
    });

    it('is idempotent — skips when PO line already exists for this sale line', async () => {
      const svc = build();
      mockConn.query.mockResolvedValueOnce([{ id: 'pol-1' }]); // existing PO line

      await svc.onMtoLine(makePayload());

      expect(mockConn.query).toHaveBeenCalledTimes(1);
    });

    it('skips when manufacturing handler is registered', async () => {
      mockHooks.handlers.mockReturnValueOnce(['manufacturing']);
      const svc = build();

      await svc.onMtoLine(makePayload());

      expect(mockConn.query).not.toHaveBeenCalled();
    });

    it('orders nothing when the product has no vendor (the detector tells the buyers)', async () => {
      const svc = build();
      mockConn.query
        .mockResolvedValueOnce([]) // no existing PO line
        .mockResolvedValueOnce([]); // no vendor prices
      await svc.onMtoLine(makePayload());
      expect(mockConn.query.mock.calls.some((c: unknown[]) => /INSERT INTO purchase_order/.test(String(c[0])))).toBe(false);
    });
  });

  describe('onSaleCancelled', () => {
    it('deletes draft RFQ lines linked to the cancelled sale', async () => {
      const svc = build();
      mockConn.query
        .mockResolvedValueOnce([{ pol_id: 'pol-1', order_id: 'po-1', state: 'draft', name: 'P00001' }]) // linked PO lines
        .mockResolvedValueOnce([]) // DELETE line
        .mockResolvedValueOnce([{ display_type: null, pre_tax_value: 0, tax_amount: 0 }]) // refresh totals (lines)
        .mockResolvedValueOnce([]) // UPDATE totals
        .mockResolvedValueOnce([]) // no remaining lines
        .mockResolvedValueOnce([]) // UPDATE order to cancel
        ;

      await svc.onSaleCancelled({
        tenantId: 'tenant-1', ctx: { tenantId: 'tenant-1', user: { sub: 'user-1' }, client: 'web' } as any,
        conn: mockConn as any, orderId: 'so-1',
      } as any);

      const deleteLine = mockConn.query.mock.calls.find(
        (c: [string]) => typeof c[0] === 'string' && c[0].includes('DELETE FROM purchase_order_lines'),
      );
      expect(deleteLine).toBeTruthy();
    });

    it('skips non-draft RFQ lines', async () => {
      const svc = build();
      mockConn.query.mockResolvedValueOnce([
        { pol_id: 'pol-1', order_id: 'po-1', state: 'confirmed', name: 'P00001' },
      ]);

      await svc.onSaleCancelled({
        tenantId: 'tenant-1', ctx: { tenantId: 'tenant-1' } as any,
        conn: mockConn as any, orderId: 'so-1',
      } as any);

      const deleteLine = mockConn.query.mock.calls.find(
        (c: [string]) => typeof c[0] === 'string' && c[0].includes('DELETE FROM purchase_order_lines'),
      );
      expect(deleteLine).toBeFalsy();
    });
  });
});
