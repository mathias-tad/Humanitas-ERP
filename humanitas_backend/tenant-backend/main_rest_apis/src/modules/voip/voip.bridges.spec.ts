import { VoipBridgesService } from './voip.bridges.service';

describe('VoipBridgesService (Stage 6)', () => {
  const tenantId = '11111111-1111-1111-1111-111111111111';
  const ctx = {
    tenantId,
    user: { sub: '22222222-2222-2222-2222-222222222222', role: 'admin', permissions: ['create_calls', 'view_all_companies', 'view_all_branches'] },
    companyHeader: undefined,
    branchHeader: undefined,
  } as any;

  it('registers crm_voip, invoicing_voip, recruitment_voip, and sales_voip hooks', async () => {
    const handlers = new Map<string, (c: any) => Promise<void>>();
    const hooks = {
      on: jest.fn((_evt: string, name: string, fn: (c: any) => Promise<void>) => {
        handlers.set(name, fn);
      }),
    };
    const record = jest.fn(async () => {});
    const svc = new VoipBridgesService(
      { getTenantConnectionById: async () => ({ query: jest.fn(async () => []) }) } as any,
      { createCall: jest.fn() } as any,
      hooks as any,
      { record } as any,
    );
    svc.onModuleInit();
    expect(handlers.has('crm_voip')).toBe(true);
    expect(handlers.has('invoicing_voip')).toBe(true);
    expect(handlers.has('recruitment_voip')).toBe(true);
    expect(handlers.has('sales_voip')).toBe(true);

    await handlers.get('invoicing_voip')!({
      tenantId,
      sourceModel: 'invoice',
      sourceId: 'inv-1',
      call: { status: 'answered', direction: 'outbound', user_id: 'u-1' },
    });
    expect(record).toHaveBeenCalledWith(tenantId, expect.objectContaining({ entityType: 'invoice', entityId: 'inv-1' }));
  });

  it('creates a masked delivery call without returning the customer raw phone number', async () => {
    const createCall = jest.fn(async (_c, dto) => ({ id: 'call-del-1', ...dto }));
    const svc = new VoipBridgesService(
      { getTenantConnectionById: async () => ({ query: jest.fn(async () => []) }) } as any,
      { createCall } as any,
    );
    const out = await svc.startMaskedDeliveryCall(ctx, {
      delivery_id: '33333333-3333-3333-3333-333333333333',
      driver_phone: '0911000001',
      customer_phone: '0911000002',
    });
    expect(out.ok).toBe(true);
    expect(out.masked_label).toContain('mask-33333333');
    expect(JSON.stringify(out)).not.toContain('911000002');
  });
});
