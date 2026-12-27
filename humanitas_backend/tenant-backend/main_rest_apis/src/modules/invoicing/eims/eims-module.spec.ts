import { DatabaseService } from '../../database/database.service';
import { EimsService } from './eims.service';

/**
 * E-invoicing (MoR EIMS) is its own module (key "einvoicing", on top of Invoicing). Without it
 * nothing goes to MoR; tenants that had set it up before keep it once (_it/einv.ts runs the same
 * against PostgreSQL).
 */
function world(features: string, settings: { enabled: boolean; onboarding_state: string; seller_tin: string | null }[] = [], modules: string[] = []) {
  const state = {
    features,
    modules: modules.map((k) => ({ module_key: k, is_active: true })),
    settings: settings.map((s) => ({ ...s, module_granted_at: null as Date | null })),
  };
  const master = {
    query: jest.fn(async (sql: string, p: unknown[] = []) => {
      if (/^SELECT( id,)? enabled_features FROM tenants/.test(sql)) return [{ id: 't1', enabled_features: state.features }];
      if (/^UPDATE tenants SET enabled_features/.test(sql)) { state.features = String(p[0]); return []; }
      throw new Error(`unexpected master SQL ${sql}`);
    }),
  };
  const tenant = {
    options: { database: 'acme_db' },
    query: jest.fn(async (sql: string, p: unknown[] = []) => {
      if (/^SELECT module_key, is_active FROM tenant_modules/.test(sql)) return state.modules;
      if (/count\(\*\)::int AS n FROM tenant_modules/.test(sql)) return [{ n: state.modules.length }];
      if (/^INSERT INTO tenant_modules/.test(sql)) { if (!state.modules.some((m) => m.module_key === p[0])) state.modules.push({ module_key: String(p[0]), is_active: true }); return []; }
      if (/^UPDATE tenant_modules SET is_active = true/.test(sql)) return [];
      if (/bool_or\(enabled OR onboarding_state = 'locked' OR seller_tin IS NOT NULL\)/.test(sql)) {
        const open = state.settings.filter((s) => !s.module_granted_at);
        return open.length ? [{ used: open.some((s) => s.enabled || s.onboarding_state === 'locked' || !!s.seller_tin) }] : [];
      }
      if (/^UPDATE eims_settings SET module_granted_at/.test(sql)) { for (const s of state.settings) s.module_granted_at ??= new Date(); return []; }
      if (/^SELECT \* FROM eims_settings/.test(sql)) return state.settings.slice(0, 1);
      throw new Error(`unexpected tenant SQL ${sql}`);
    }),
  };
  const db = new DatabaseService({} as never, {} as never, master as never);
  (db as unknown as { getTenantConnection: () => Promise<unknown> }).getTenantConnection = async () => tenant;
  const eims = new EimsService(db, {} as never, {} as never);
  return { state, db, eims, tenant };
}

const LOCKED = { enabled: true, onboarding_state: 'locked', seller_tin: '1234567890' };

describe('E-invoicing as its own module', () => {
  it('is not part of Sales or POS; without it nothing goes to MoR', async () => {
    const { db, eims, tenant } = world('sales,pos', [LOCKED]);
    expect(await db.tenantHasModule('acme_db', 'einvoicing')).toBe(false);
    expect(await db.tenantHasModule('acme_db', 'invoicing')).toBe(true);
    expect(await eims.active(tenant as never, null)).toBeNull();
  });

  it('brings Invoicing with it and switches MoR on when subscribed', async () => {
    const { db, eims, tenant } = world('einvoicing', [LOCKED]);
    expect(await db.tenantHasModule('acme_db', 'invoicing')).toBe(true);
    expect(await eims.active(tenant as never, null)).toMatchObject({ onboarding_state: 'locked' });
  });

  it('keeps it once for a tenant that had already set it up, and never re-adds it after removal', async () => {
    const w = world('sales,pos', [LOCKED]);
    expect(await w.eims.keepModuleForEarlyUsers('acme_db')).toBe('master');
    expect(w.state.features).toBe('sales,pos,einvoicing');
    expect(await w.eims.active(w.tenant as never, null)).not.toBeNull();
    expect(await w.eims.keepModuleForEarlyUsers('acme_db')).toBe('done');
    w.state.features = 'sales,pos';
    expect(await w.eims.keepModuleForEarlyUsers('acme_db')).toBe('done');
    expect(w.state.features).toBe('sales,pos');
  });

  it('uses tenant_modules when the master has no features, and leaves default-module tenants alone', async () => {
    const t = world('', [LOCKED], ['sales']);
    expect(await t.eims.keepModuleForEarlyUsers('acme_db')).toBe('tenant');
    expect(t.state.modules.map((m) => m.module_key)).toEqual(['sales', 'einvoicing']);
    const d = world('', [LOCKED]);
    expect(await d.eims.keepModuleForEarlyUsers('acme_db')).toBe('skipped');
    expect(d.state.modules).toEqual([]);
  });

  it('does not grant settings that were never used, and leaves "*" alone', async () => {
    const u = world('sales', [{ enabled: false, onboarding_state: 'draft', seller_tin: null }]);
    expect(await u.eims.keepModuleForEarlyUsers('acme_db')).toBe('unused');
    expect(u.state.features).toBe('sales');
    const all = world('*', [LOCKED]);
    expect(await all.eims.keepModuleForEarlyUsers('acme_db')).toBe('already');
    expect(all.state.features).toBe('*');
  });
});

describe('a note whose invoice MoR does not know yet', () => {
  it('names the invoice and says to send it to MoR first (7021)', async () => {
    const db = new DatabaseService({} as never, {} as never, { query: jest.fn() } as never);
    const eims = new EimsService(db, {} as never, {} as never);
    (eims as unknown as { active: () => Promise<unknown> }).active = async () => ({ enabled: true, onboarding_state: 'locked' });
    const conn = {
      query: jest.fn(async (sql: string) => {
        if (/^SELECT irn, name FROM invoices/.test(sql)) return [{ irn: null, name: 'INV/2026/00003' }];
        if (/FROM invoice_lines/.test(sql)) return [];
        return [];
      }),
    };
    const problems = await eims.beforePost(conn as never, { id: 'd1', document_type: 'DEB', reversed_invoice_id: 'i3', reason: 'Price corrected' });
    expect(problems).toContain('INV/2026/00003 is not registered with MoR yet: send it to MoR first, then post this note (7021)');
  });
});
