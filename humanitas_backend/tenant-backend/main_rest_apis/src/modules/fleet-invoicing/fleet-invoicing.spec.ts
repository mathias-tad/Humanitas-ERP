import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { InvoicesService } from '../invoicing/invoices.service';
import type { CatalogContext } from '../../common/records/record-context';
import { FleetInvoicingBridgeService } from './fleet-invoicing.service';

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

const ctx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

const BOOKING = {
  id: 'b1', vehicle_id: 'v1', customer_id: 'cust1', class_id: 'cls1',
  start_date: '2026-12-10', end_date: '2026-12-13', status: 'checked_in',
  company_id: 'c1', branch_id: null, deposit_amount: 1000,
};
const CUSTOMER = {
  id: 'cust1', name: 'Test Corp', payment_terms_days: 30,
};
const CONTRACT = {
  id: 'ct1', booking_id: 'b1', contract_number: 'RC-2026-0001',
  customer_id: 'cust1', company_id: 'c1', branch_id: null, deposit_invoice_id: 'inv-dep',
};

function buildBridge(conn: ReturnType<typeof fakeConn>, opts: { invoicing?: boolean } = {}) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
  const invoicesService = opts.invoicing !== false
    ? {
        createFromSource: jest.fn().mockResolvedValue({ id: 'inv1', name: 'INV-001' }),
        creditNote: jest.fn().mockResolvedValue({ id: 'cre1', name: 'CRE-001' }),
      } as unknown as InvoicesService
    : undefined;

  return {
    bridge: new FleetInvoicingBridgeService(db, timeline, invoicesService),
    invoicesService,
    timeline,
    db,
  };
}

describe('FleetInvoicingBridgeService', () => {
  describe('isInvoicingAvailable', () => {
    it('returns true when invoicing module is active', async () => {
      const conn = fakeConn([
        [/FROM tenant_modules WHERE module_key = 'invoicing'/, () => [{ is_active: true }]],
      ]);
      const { bridge } = buildBridge(conn);
      const available = await bridge.isInvoicingAvailable('t1');
      expect(available).toBe(true);
    });

    it('returns false when invoicing module is not active', async () => {
      const conn = fakeConn([
        [/FROM tenant_modules WHERE module_key = 'invoicing'/, () => []],
      ]);
      const { bridge } = buildBridge(conn);
      const available = await bridge.isInvoicingAvailable('t1');
      expect(available).toBe(false);
    });
  });

  describe('createRentalInvoice', () => {
    it('creates a draft invoice from rental charges when invoicing is subscribed', async () => {
      const conn = fakeConn([
        [/FROM tenant_modules WHERE module_key = 'invoicing'/, () => [{ is_active: true }]],
        [/FROM fleet_rental_bookings WHERE id/, () => [BOOKING]],
        [/FROM contacts WHERE id/, () => [CUSTOMER]],
        [/UPDATE fleet_rental_bookings SET invoice_id/, () => []],
      ]);
      const { bridge, invoicesService } = buildBridge(conn);

      const charges = [
        { charge_type: 'base_rental', amount: 1500, description: 'Base rental: 3 days' },
        { charge_type: 'extra_km', amount: 500, description: 'Extra km: 50 km' },
        { charge_type: 'deposit_credit', amount: -1000, description: 'Deposit credit' },
      ];

      const result = await bridge.createRentalInvoice(ctx, 'b1', charges);
      expect(result).not.toBeNull();
      expect(result!.id).toBe('inv1');
      // Deposit credit should be excluded from invoice lines
      expect((invoicesService!.createFromSource as jest.Mock).mock.calls[0][1].lines).toHaveLength(2);
      expect((invoicesService!.createFromSource as jest.Mock).mock.calls[0][1].source_model).toBe('fleet_rental');
      expect((invoicesService!.createFromSource as jest.Mock).mock.calls[0][1].source_id).toBe('b1');
    });

    it('returns null when invoicing module is not subscribed', async () => {
      const conn = fakeConn([
        [/FROM tenant_modules WHERE module_key = 'invoicing'/, () => []],
      ]);
      const { bridge } = buildBridge(conn);
      const result = await bridge.createRentalInvoice(ctx, 'b1', [
        { charge_type: 'base_rental', amount: 1500, description: 'Base rental' },
      ]);
      expect(result).toBeNull();
    });

    it('returns null when InvoicesService is not injected', async () => {
      const conn = fakeConn([]);
      const { bridge } = buildBridge(conn, { invoicing: false });
      const result = await bridge.createRentalInvoice(ctx, 'b1', [
        { charge_type: 'base_rental', amount: 1500, description: 'Base rental' },
      ]);
      expect(result).toBeNull();
    });
  });

  describe('createDepositInvoice', () => {
    it('creates a deposit invoice for a contract', async () => {
      const conn = fakeConn([
        [/FROM tenant_modules WHERE module_key = 'invoicing'/, () => [{ is_active: true }]],
        [/fleet_rental_contracts c/, () => [CONTRACT]],
        [/FROM contacts WHERE id/, () => [CUSTOMER]],
        [/UPDATE fleet_rental_contracts SET deposit_invoice_id/, () => []],
      ]);
      const { bridge, invoicesService } = buildBridge(conn);

      const result = await bridge.createDepositInvoice(ctx, 'ct1', 1000);
      expect(result).not.toBeNull();
      expect((invoicesService!.createFromSource as jest.Mock).mock.calls[0][1].source_model).toBe('fleet_rental_deposit');
    });
  });

  describe('processDepositRefund', () => {
    it('creates a credit note for the deposit invoice', async () => {
      const conn = fakeConn([
        [/FROM tenant_modules WHERE module_key = 'invoicing'/, () => [{ is_active: true }]],
        [/fleet_rental_contracts c/, () => [CONTRACT]],
      ]);
      const { bridge, invoicesService } = buildBridge(conn);

      const result = await bridge.processDepositRefund(ctx, 'ct1', 1000);
      expect(result).not.toBeNull();
      expect((invoicesService!.creditNote as jest.Mock)).toHaveBeenCalledWith(
        ctx,
        'inv-dep',
        expect.objectContaining({ reason: expect.stringContaining('Deposit refund') }),
      );
    });

    it('returns null when no deposit invoice exists', async () => {
      const contractWithoutDeposit = { ...CONTRACT, deposit_invoice_id: null };
      const conn = fakeConn([
        [/FROM tenant_modules WHERE module_key = 'invoicing'/, () => [{ is_active: true }]],
        [/fleet_rental_contracts c/, () => [contractWithoutDeposit]],
      ]);
      const { bridge } = buildBridge(conn);

      const result = await bridge.processDepositRefund(ctx, 'ct1', 1000);
      expect(result).toBeNull();
    });
  });

  describe('onInvoiceChanged', () => {
    it('updates booking payment status when invoice is paid', async () => {
      const conn = fakeConn([
        [/FROM invoices WHERE id/, () => [{ id: 'inv1', state: 'posted' }]],
        [/UPDATE fleet_rental_bookings SET payment_status/, () => []],
      ]);
      const { bridge } = buildBridge(conn);

      await bridge.onInvoiceChanged(ctx, conn, 'inv1', 'paid', 'fleet_rental', 'b1');
      const updateCall = conn.calls.find((c) => /UPDATE fleet_rental_bookings SET payment_status/.test(c.sql));
      expect(updateCall).toBeDefined();
      expect(updateCall!.params[0]).toBe('paid');
    });

    it('ignores invoice changes from non-fleet sources', async () => {
      const conn = fakeConn([]);
      const { bridge } = buildBridge(conn);

      await bridge.onInvoiceChanged(ctx, conn, 'inv1', 'paid', 'sale_order', 'so1');
      // No queries should have been made
      expect(conn.calls.length).toBe(0);
    });

    it('updates deposit_paid when deposit invoice is paid', async () => {
      const conn = fakeConn([
        [/FROM invoices WHERE id/, () => [{ id: 'inv-dep', state: 'posted' }]],
        [/UPDATE fleet_rental_bookings SET payment_status/, () => []],
        [/UPDATE fleet_rental_bookings SET deposit_paid/, () => []],
      ]);
      const { bridge } = buildBridge(conn);

      await bridge.onInvoiceChanged(ctx, conn, 'inv-dep', 'paid', 'fleet_rental_deposit', 'b1');
      const depositUpdate = conn.calls.find((c) => /SET deposit_paid/.test(c.sql));
      expect(depositUpdate).toBeDefined();
    });
  });
});
