import { AuthService } from './auth.service';

/** /auth/me returns the company's current modules, so the web app's saved copy follows the admin. */
describe('current tenant for the session check', () => {
  const service = (row: Record<string, unknown> | null) => {
    const s = Object.create(AuthService.prototype) as AuthService;
    (s as unknown as { tenantRepository: unknown }).tenantRepository = { findOne: jest.fn(async () => row) };
    return s;
  };

  it('gives the same fields as login, with the modules as they are now', async () => {
    const t = await service({ id: 't1', slug: 'math', company_name: 'Math PLC', subscription_plan: 'pro', enabled_features: ['sales', 'einvoicing'], database_name: 'tenant_math', is_active: true })
      .currentTenant('t1');
    expect(t).toEqual({ id: 't1', slug: 'math', company_name: 'Math PLC', subscription_plan: 'pro', enabled_features: ['sales', 'einvoicing'] });
  });

  it('gives nothing without a tenant', async () => {
    expect(await service(null).currentTenant('t1')).toBeNull();
    expect(await service({ id: 't1' }).currentTenant(undefined)).toBeNull();
  });
});
