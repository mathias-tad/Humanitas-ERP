import type { ERPModuleInfo, ERPModuleKey } from '@/context/ModuleContext';

/** Areas of the module menu, as in the subscription catalog. */
export const LAUNCHER_AREAS = ['People', 'Operations', 'Commercial', 'Finance', 'Logistics', 'Platform'] as const;
export type LauncherArea = (typeof LAUNCHER_AREAS)[number];

export const MODULE_AREA: Record<ERPModuleKey, LauncherArea> = {
  hrms: 'People', pms: 'People',
  products: 'Operations', inventory: 'Operations', purchasing: 'Operations',
  sales: 'Commercial', crm: 'Commercial', pos: 'Commercial',
  accounting: 'Finance',
  fleet: 'Logistics',
  voip: 'Platform',
  ai: 'Platform', system: 'Platform',
} as Record<ERPModuleKey, LauncherArea>;

/** Catalog modules not released yet (admin catalog status coming_soon). */
export const COMING_SOON_MODULES = ['Manufacturing', 'Online Store', 'Delivery'];

/** Words people type for a page whose title does not say them (search only). */
export const PAGE_KEYWORDS: Record<string, string> = {
  '/accounting/reports': 'trial balance general ledger profit and loss balance sheet income statement',
  '/accounting/entries': 'journal voucher',
  '/accounting/assets': 'depreciation asset register',
  '/accounting/tax-declarations': 'vat return withholding mor declaration tax payable',
  '/accounting/receivables': 'aged receivables payables overdue customers vendors statement follow-up dunning reminder',
  '/accounting/bank': 'bank statement reconcile',
  '/accounting/cash': 'petty cash transfer deposit withdrawal cash box top-up expense receipt',
  '/settings/sms': 'sms text message gateway afromessage geezsms twilio sender token test phone',
  '/settings/customer-messages': 'customer email sms notify invoice receipt link share public print send automatically template',
  '/accounting/e-invoicing-log': 'mor eims audit log payload request response irn rrn registration cancellation credit debit note receipt insa',
  '/invoicing/bills-to-pay': 'pay vendors payables due cash outflow forecast payment run',
  '/invoicing/payment-batches': 'batch payment bank file vendor payments',
  '/invoicing/payments': 'customer payments receipts received money cash telebirr cheque',
  '/payroll/dashboard': 'payslip salary payroll run pension tax',
  '/leave': 'annual leave vacation time off',
  '/invoicing/invoices': 'mor e-invoice receipt',
  '/inventory': 'stock on hand quantity',
  '/inventory/stocktakes': 'count inventory count',
  '/pos/z-reports': 'cash float close session',
  '/voip/calls': 'phone call log missed outbound inbound recording softphone',
  '/voip/contact-center': 'queue wallboard agent callback contact center',
  '/voip/settings': 'sip trunk webrtc twilio africas talking pbx did extension',
};

/** The pages each module's card links to first (when the user may open them); others fill in. */
export const QUICK_LINKS: Partial<Record<ERPModuleKey, string[]>> = {
  hrms: ['/employees', '/attendance', '/leave', '/payroll/dashboard'],
  pms: ['/pms/my-tasks', '/pms/projects', '/pms/backlog'],
  products: ['/products', '/products/pricelists', '/products/labels'],
  inventory: ['/inventory', '/inventory/transfers', '/inventory/stocktakes'],
  purchasing: ['/purchasing/orders', '/purchasing/rfqs', '/invoicing/bills'],
  sales: ['/sales/quotations', '/sales/orders', '/invoicing/invoices'],
  crm: ['/crm/opportunities', '/crm/leads', '/crm/activities'],
  pos: ['/pos', '/pos/sessions', '/pos/z-reports'],
  accounting: ['/accounting/entries', '/accounting/bank', '/accounting/reports'],
  fleet: ['/fleet/map', '/fleet/vehicles', '/fleet/trips'],
  voip: ['/voip/calls', '/voip/contact-center', '/voip/settings'],
  ai: ['/ai', '/ai/documents'],
  system: ['/accounts', '/accesscontrol', '/settings'],
};

interface NavLink { title: string; url: string; permissions?: string[] }

export interface LauncherCard {
  key: ERPModuleKey;
  area: LauncherArea;
  locked: boolean;
  /** Up to 3 pages to go straight to (the ones the user may open). */
  links: { title: string; url: string }[];
  /** Search: how well it matches (0 = not at all) and the page it matched, if any. */
  score: number;
  pageHit: string | null;
  match: (q: string) => { score: number; pageHit: string | null; links: { title: string; url: string }[] };
}

const allowed = (l: NavLink, can: (p: string) => boolean) => !l.permissions?.length || l.permissions.some(can);

/**
 * The cards of the module menu: subscribed modules (and, for admins, the others marked locked),
 * recent ones first, each with its first pages the user may open; search matches module names,
 * descriptions, areas and page titles, a page title counting most.
 */
export function buildLauncherCards(o: {
  modules: Record<ERPModuleKey, ERPModuleInfo>;
  nav: Partial<Record<ERPModuleKey, { title: string; items: NavLink[] }[]>>;
  can: (permission: string) => boolean;
  subscribed: (key: ERPModuleKey) => boolean;
  showLocked: boolean;
  recent: string[];
  active?: ERPModuleKey | null;
}): LauncherCard[] {
  const keys = Object.keys(o.modules) as ERPModuleKey[];
  const rank = (k: ERPModuleKey) => {
    const r = o.recent.indexOf(k);
    return r === -1 ? 100 + keys.indexOf(k) : r;
  };
  return keys
    .filter((k) => o.subscribed(k) || o.showLocked)
    .sort((a, b) => rank(a) - rank(b))
    .map((key) => {
      const mod = o.modules[key];
      const pages = (o.nav[key] ?? []).flatMap((s) => s.items).filter((l) => allowed(l, o.can));
      const seen = new Set<string>();
      const unique = pages.filter((p) => (seen.has(p.url) ? false : (seen.add(p.url), true)));
      const preferred = (QUICK_LINKS[key] ?? []).map((u) => unique.find((p) => p.url === u)).filter((p): p is NavLink => !!p);
      const rest = unique.filter((p) => !preferred.includes(p) && p.url !== mod.defaultRoute && !/dashboard/i.test(p.title));
      const top = [...preferred, ...rest].slice(0, 3).map(({ title, url }) => ({ title, url }));
      const area = MODULE_AREA[key] ?? 'Platform';
      const match = (q: string) => {
        const hit = unique.find((p) => p.title.toLowerCase().includes(q) || (PAGE_KEYWORDS[p.url] ?? '').includes(q));
        let score = 0;
        if (mod.label.toLowerCase().includes(q) || mod.shortLabel.toLowerCase().includes(q)) score += 5;
        if (hit) score += 3;
        if (mod.description.toLowerCase().includes(q)) score += 2;
        if (area.toLowerCase().includes(q)) score += 1;
        const links = hit ? [{ title: hit.title, url: hit.url }, ...top.filter((t) => t.url !== hit.url)].slice(0, 3) : top;
        return { score, pageHit: hit?.url ?? null, links };
      };
      return { key, area, locked: !o.subscribed(key), links: top, score: 0, pageHit: null, match };
    });
}
