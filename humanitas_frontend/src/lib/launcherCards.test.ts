import { describe, expect, it } from 'vitest';
import { buildLauncherCards } from './launcherCards';

const mod = (key: string, label: string, description: string, defaultRoute: string) =>
  ({ key, label, shortLabel: label, description, defaultRoute, icon: () => null, color: '', bgLight: '' });
const modules = {
  sales: mod('sales', 'Sales', 'Quotations and orders', '/sales'),
  accounting: mod('accounting', 'Accounting', 'Ledger and reports', '/accounting'),
  fleet: mod('fleet', 'Fleet', 'Vehicles', '/fleet'),
} as never;
const nav = {
  sales: [{ title: 'Sales', items: [
    { title: 'Dashboard', url: '/sales' },
    { title: 'Quotations', url: '/sales/quotations' },
    { title: 'Orders', url: '/sales/orders' },
    { title: 'Commissions', url: '/sales/commissions', permissions: ['view_commissions'] },
    { title: 'Customers', url: '/contacts' },
  ] }],
  accounting: [{ title: 'Accounting', items: [
    { title: 'Journal Entries', url: '/accounting/entries' },
    { title: 'Trial Balance', url: '/accounting/reports' },
  ] }],
} as never;

const build = (o: Partial<Parameters<typeof buildLauncherCards>[0]> = {}) => buildLauncherCards({
  modules, nav, can: () => false, subscribed: (k) => k !== 'fleet', showLocked: false, recent: [], ...o,
});

describe('module menu cards', () => {
  it('shows subscribed modules with their first pages the user may open', () => {
    const cards = build();
    expect(cards.map((c) => c.key)).toEqual(['sales', 'accounting']);
    expect(cards[0].links.map((l) => l.title)).toEqual(['Quotations', 'Orders', 'Customers']);
    // preferred pages first: Sales quotations and orders before contacts
    expect(cards[0].area).toBe('Commercial');
  });

  it('puts recent modules first and shows the rest locked to admins', () => {
    const cards = build({ recent: ['accounting'], showLocked: true });
    expect(cards.map((c) => c.key)).toEqual(['accounting', 'sales', 'fleet']);
    expect(cards.find((c) => c.key === 'fleet')!.locked).toBe(true);
  });

  it('search finds a page and puts it first', () => {
    const acc = build().find((c) => c.key === 'accounting')!;
    const m = acc.match('trial');
    expect(m.score).toBeGreaterThan(0);
    expect(m.pageHit).toBe('/accounting/reports');
    expect(m.links[0].title).toBe('Trial Balance');
    expect(build()[0].match('payslip').score).toBe(0);
  });
});
