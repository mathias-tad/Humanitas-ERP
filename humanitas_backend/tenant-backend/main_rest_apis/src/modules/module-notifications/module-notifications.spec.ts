import * as fs from 'fs';
import * as path from 'path';
import { MODULE_MANIFEST } from '../../common/modules/module-manifest';
import {
  NOTIFICATION_CATEGORY_META,
  NOTIFICATION_CATEGORY_MODULE_MAP,
  NOTIFICATION_CATEGORY_PERMISSION_MAP,
  expandNotificationModules,
} from '../notifications/dto/notification-preferences.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { MODULE_NOTIFICATION_CATEGORIES, MODULE_NOTIFICATION_KEYS } from './module-notifications.categories';
import { DIGEST_DETECTORS, EVENT_DETECTORS } from './module-notifications.detectors';
import {
  RecipientUser,
  bundledTitle,
  digestDue,
  digestText,
  hasPermission,
  inScope,
  localDate,
  recipientsFor,
} from './module-notifications.rules';
import { registerModuleNotificationCategories } from './module-notifications.service';

const user = (over: Partial<RecipientUser> = {}): RecipientUser => ({
  id: 'u1',
  company_id: null,
  branch_id: null,
  role_name: 'staff',
  permissions: [],
  access: [],
  ...over,
});

function permissionLiterals(): Set<string> {
  const root = path.join(__dirname, '..');
  const out = new Set<string>();
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.permissions.ts')) {
        for (const m of fs.readFileSync(p, 'utf8').matchAll(/'([a-z][a-z0-9_]+)'/g)) out.add(m[1]);
      }
    }
  };
  walk(root);
  return out;
}

describe('Module notification categories', () => {
  it('have unique keys, a label, a description and a module group', () => {
    expect(MODULE_NOTIFICATION_KEYS.size).toBe(MODULE_NOTIFICATION_CATEGORIES.length);
    for (const c of MODULE_NOTIFICATION_CATEGORIES) {
      expect(c.label.length).toBeGreaterThan(3);
      expect(c.description.length).toBeGreaterThan(10);
      expect(c.group.length).toBeGreaterThan(1);
    }
  });

  it('cover every ERP module', () => {
    const modules = new Set(MODULE_NOTIFICATION_CATEGORIES.map((c) => c.module));
    for (const m of ['fleet', 'purchasing', 'sales', 'invoicing', 'inventory', 'crm']) expect(modules.has(m)).toBe(true);
  });

  it('use real module keys and real permissions', () => {
    const keys = new Set(MODULE_MANIFEST.map((m) => m.key));
    const perms = permissionLiterals();
    for (const c of MODULE_NOTIFICATION_CATEGORIES) {
      expect(keys.has(c.module)).toBe(true);
      if (c.permission) expect(perms.has(c.permission)).toBe(true);
    }
  });

  it('do not clash with the HR categories', () => {
    const before = Object.keys(NOTIFICATION_CATEGORY_PERMISSION_MAP).filter((k) => !MODULE_NOTIFICATION_KEYS.has(k));
    for (const k of MODULE_NOTIFICATION_KEYS) expect(before.includes(k)).toBe(false);
  });

  it('are registered into the preference maps with label and group', () => {
    registerModuleNotificationCategories();
    registerModuleNotificationCategories();
    for (const c of MODULE_NOTIFICATION_CATEGORIES) {
      expect(NOTIFICATION_CATEGORY_PERMISSION_MAP[c.key]).toBe(c.permission);
      expect(NOTIFICATION_CATEGORY_MODULE_MAP[c.key]).toBe(c.module);
      expect(NOTIFICATION_CATEGORY_META[c.key]).toEqual({ label: c.label, description: c.description, group: c.group });
    }
  });

  it('digests and detectors only use registered categories and active modules', () => {
    for (const d of DIGEST_DETECTORS) {
      expect(MODULE_NOTIFICATION_KEYS.has(d.category)).toBe(true);
      expect(MODULE_NOTIFICATION_CATEGORIES.find((c) => c.key === d.category)?.module).toBe(d.module);
      expect(d.deepLink.startsWith('/')).toBe(true);
    }
    const src = fs.readFileSync(path.join(__dirname, 'module-notifications.detectors.ts'), 'utf8');
    for (const m of src.matchAll(/category: (?:critical \? )?'([a-z_]+)'(?: : '([a-z_]+)')?/g)) {
      expect(MODULE_NOTIFICATION_KEYS.has(m[1])).toBe(true);
      if (m[2]) expect(MODULE_NOTIFICATION_KEYS.has(m[2])).toBe(true);
    }
    expect(new Set(EVENT_DETECTORS.map((d) => d.name)).size).toBe(EVENT_DETECTORS.length);
  });

  it('every category is sent by an event or a digest', () => {
    const src = fs.readFileSync(path.join(__dirname, 'module-notifications.detectors.ts'), 'utf8');
    for (const k of MODULE_NOTIFICATION_KEYS) expect(src.includes(`'${k}'`)).toBe(true);
  });
});

describe('Subscribed modules for notifications', () => {
  it('HR packages open the HR family', () => {
    expect(expandNotificationModules(['hr'])).toEqual(expect.arrayContaining(['hrms', 'attendance', 'leave']));
    expect(expandNotificationModules(['payroll'])).toContain('hrms');
  });

  it('module dependencies come along once the expander is registered', () => {
    registerModuleNotificationCategories();
    expect(expandNotificationModules(['Sales'])).toEqual(expect.arrayContaining(['sales', 'invoicing', 'products', 'contacts']));
    expect(expandNotificationModules(['fleet'])).not.toContain('inventory');
  });
});

describe('Recipients', () => {
  it('admins and holders of the permission qualify', () => {
    expect(hasPermission(user({ role_name: 'Owner' }), 'view_stock')).toBe(true);
    expect(hasPermission(user({ permissions: ['*'] }), 'view_stock')).toBe(true);
    expect(hasPermission(user({ permissions: ['view_stock'] }), 'view_stock')).toBe(true);
    expect(hasPermission(user({ permissions: ['view_transfers'] }), 'view_stock')).toBe(false);
    expect(hasPermission(user(), null)).toBe(true);
  });

  it('company and branch scope limit who is told', () => {
    const a = user({ company_id: 'c1', branch_id: 'b1' });
    expect(inScope(a, 'c1', 'b1')).toBe(true);
    expect(inScope(a, 'c1', 'b2')).toBe(false);
    expect(inScope(a, 'c2', null)).toBe(false);
    expect(inScope(a, null, null)).toBe(true);
    expect(inScope(user({ company_id: 'c1', branch_id: 'b1', permissions: ['view_all_branches'] }), 'c1', 'b2')).toBe(true);
    expect(inScope(user({ company_id: 'c1', permissions: ['view_all_companies'] }), 'c2', null)).toBe(true);
    const granted = user({ company_id: 'c1', access: [{ company_id: 'c2', branch_ids: ['b5'] }] });
    expect(inScope(granted, 'c2', 'b5')).toBe(true);
    expect(inScope(granted, 'c2', 'b6')).toBe(false);
    expect(inScope(user({ company_id: 'c1', access: [{ company_id: 'c2', branch_ids: null }] }), 'c2', 'b9')).toBe(true);
    expect(inScope(user(), 'c1', 'b1')).toBe(true);
  });

  it('named users need the category permission; the person who acted is left out', () => {
    const users = [
      user({ id: 'sales', permissions: ['view_sales_orders'] }),
      user({ id: 'nosales', permissions: [] }),
      user({ id: 'acc', permissions: ['post_invoices', 'view_invoices'], company_id: 'c1' }),
      user({ id: 'acc2', permissions: ['post_invoices', 'view_invoices'], company_id: 'c2' }),
      user({ id: 'boss', role_name: 'admin' }),
    ];
    expect(
      recipientsFor(users, { users: ['sales', 'nosales', null, 'ghost'], permission: null, companyId: null, branchId: null }, 'view_sales_orders'),
    ).toEqual(['sales']);
    expect(
      recipientsFor(users, { users: [], permission: 'post_invoices', companyId: 'c1', branchId: null, exclude: ['boss'] }, 'view_invoices').sort(),
    ).toEqual(['acc']);
  });
});

describe('Digest text and timing', () => {
  it('counts and lists the first items', () => {
    expect(digestText('invoice_overdue', ['INV/1'])).toEqual({ title: '1 customer invoice is overdue', message: 'INV/1' });
    const t = digestText('inventory_low_stock', ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    expect(t.title).toBe('7 products are low on stock');
    expect(t.message).toBe('a, b, c, d, e and 2 more');
  });

  it('bundles count alerts of the day', () => {
    expect(bundledTitle('Speeding on AA-1', 1)).toBe('Speeding on AA-1');
    expect(bundledTitle('Speeding on AA-1', 4)).toBe('Speeding on AA-1 (4 today)');
  });

  it('uses the local day and the digest hour', () => {
    const lateUtc = new Date('2026-12-15T22:30:00Z');
    expect(localDate(lateUtc, 3)).toBe('2026-12-16');
    expect(digestDue(new Date('2026-12-15T04:59:00Z'), 3, 8)).toBe(false);
    expect(digestDue(new Date('2026-12-15T05:00:00Z'), 3, 8)).toBe(true);
  });
});

describe('Notification preferences with module categories', () => {
  const conn = {
    query: jest.fn(async (sql: string) => {
      if (sql.includes('tenant_modules')) return [];
      if (sql.includes('user_notification_preferences')) return [{ category: 'fleet_device_offline', channel: 'push' }];
      return [];
    }),
  };
  const db = { getTenantConnectionById: jest.fn(async () => conn) };
  const tenants = { findOne: jest.fn(async () => ({ id: 't1', enabled_features: ['fleet', 'hrms'] })) };
  const service = new NotificationsService(db as any, { pushToUser: jest.fn() } as any, undefined, tenants as any);

  beforeAll(() => registerModuleNotificationCategories());

  it('lists the categories of subscribed modules with label and group', async () => {
    const prefs = await service.getNotificationPreferences('t1', 'u1', ['view_gps_devices', 'view_fleet_alerts']);
    const offline = prefs.find((p) => p.category === 'fleet_device_offline');
    expect(offline).toMatchObject({ channel: 'push', module: 'fleet', group: 'Fleet', label: 'GPS tracker offline' });
    expect(prefs.find((p) => p.category === 'fleet_critical_alarm')).toBeTruthy();
    expect(prefs.find((p) => p.category === 'fleet_maintenance_due')).toBeUndefined();
    expect(prefs.find((p) => p.category === 'inventory_low_stock')).toBeUndefined();
    expect(prefs.find((p) => p.category === 'leave_status_updates')).toBeTruthy();
  });

  it('hides categories of modules the tenant does not have', async () => {
    const prefs = await service.getNotificationPreferences('t1', 'u1', ['*']);
    expect(prefs.some((p) => p.module === 'fleet')).toBe(true);
    expect(prefs.some((p) => p.module === 'purchasing')).toBe(false);
    expect(prefs.some((p) => p.module === 'pms')).toBe(false);
  });

  it('falls back to tenant_modules without package features', async () => {
    tenants.findOne.mockResolvedValueOnce({ id: 't1', enabled_features: [] } as any);
    const modules = await service.getActiveModulesForTenant(conn as any, 't1');
    expect(modules).toEqual(expect.arrayContaining(['core', 'hrms']));
  });

  it('sends nothing for categories of modules the tenant does not have', async () => {
    await expect(service.getEffectiveChannel('t1', 'u1', 'purchase_bill_due')).resolves.toBe('none');
    await expect(service.getEffectiveChannel('t1', 'u1', 'fleet_device_offline')).resolves.toBe('push');
  });
});

describe('Alert names', () => {
  it('read naturally', () => {
    const { humanize } = jest.requireActual('./module-notifications.rules');
    expect(humanize('sos')).toBe('SOS');
    expect(humanize('harsh_braking')).toBe('Harsh braking');
    expect(humanize('')).toBe('Alert');
  });
});
