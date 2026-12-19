/**
 * Pure rules of module notifications: who receives an event, daily digest text and timing.
 */

/** Role names that see everything, as elsewhere in the app. */
export const ADMIN_ROLE_NAMES = ['owner', 'admin', 'administrator', 'super_admin', 'superadmin'];

/** Permissions that widen a user's company or branch scope. */
const ALL_COMPANIES = ['*', 'view_all_companies'];
const ALL_BRANCHES = ['*', 'view_all_branches', 'manage_branches'];

export interface RecipientUser {
  id: string;
  company_id: string | null;
  branch_id: string | null;
  role_name: string | null;
  permissions: string[];
  /** Companies from user_company_access, with the branches allowed there (null: all branches). */
  access: Array<{ company_id: string; branch_ids: string[] | null }>;
}

/** A notification about one record, before recipients are worked out. */
export interface ModuleEvent {
  category: string;
  /** Dedupe key: the same key is never sent twice. */
  key: string;
  referenceId: string | null;
  title: string;
  message: string;
  deepLink: string;
  /** Users named on the record (salesperson, owner, assignee...). */
  users: Array<string | null | undefined>;
  /** Users holding this permission (in the record's company and branch) also receive it. */
  permission: string | null;
  companyId: string | null;
  branchId: string | null;
  /** Users who caused the change: they don't need to be told. */
  exclude?: Array<string | null | undefined>;
  /** Bundled events update today's unread notification of the same reference instead of adding one. */
  bundle?: boolean;
}

/** One line of a daily digest. */
export interface DigestItem {
  category: string;
  label: string;
  users: Array<string | null | undefined>;
  permission: string | null;
  companyId: string | null;
  branchId: string | null;
}

export function normalizePermissions(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((p) => String(p));
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map((p) => String(p)) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function isAdminUser(u: Pick<RecipientUser, 'role_name' | 'permissions'>): boolean {
  return u.permissions.includes('*') || ADMIN_ROLE_NAMES.includes(String(u.role_name ?? '').toLowerCase().trim());
}

export function hasPermission(u: Pick<RecipientUser, 'role_name' | 'permissions'>, permission: string | null): boolean {
  if (!permission) return true;
  return isAdminUser(u) || u.permissions.includes(permission);
}

/** Whether the user may see a record of this company and branch (null on the record: no limit). */
export function inScope(u: RecipientUser, companyId: string | null, branchId: string | null): boolean {
  if (isAdminUser(u)) return true;
  const grant = companyId ? u.access.find((a) => a.company_id === companyId) : undefined;
  if (companyId && !u.permissions.some((p) => ALL_COMPANIES.includes(p))) {
    const limited = !!u.company_id || u.access.length > 0;
    if (limited && u.company_id !== companyId && !grant) return false;
  }
  if (branchId && !u.permissions.some((p) => ALL_BRANCHES.includes(p))) {
    if (grant && grant.branch_ids !== null) return grant.branch_ids.includes(branchId);
    if (grant) return true;
    if (u.branch_id && u.branch_id !== branchId) return false;
  }
  return true;
}

/**
 * Recipients of an event or digest line: the named users (when active) plus the users holding the
 * permission in scope, less the users who caused it. Named users still need the category permission.
 */
export function recipientsFor(
  users: RecipientUser[],
  target: { users: Array<string | null | undefined>; permission: string | null; companyId: string | null; branchId: string | null; exclude?: Array<string | null | undefined> },
  categoryPermission: string | null,
): string[] {
  const byId = new Map(users.map((u) => [u.id, u]));
  const out = new Set<string>();
  for (const id of target.users) {
    const u = id ? byId.get(id) : undefined;
    if (u && hasPermission(u, categoryPermission)) out.add(u.id);
  }
  if (target.permission) {
    for (const u of users) {
      if (hasPermission(u, target.permission) && hasPermission(u, categoryPermission) && inScope(u, target.companyId, target.branchId)) out.add(u.id);
    }
  }
  for (const id of target.exclude ?? []) if (id) out.delete(id);
  return [...out];
}

/** Date (YYYY-MM-DD) in a fixed UTC offset in hours (East Africa: +3). */
export function localDate(now: Date, offsetHours: number): string {
  return new Date(now.getTime() + offsetHours * 3_600_000).toISOString().slice(0, 10);
}

/** Daily digests go out once a day, from the digest hour (local time) on. */
export function digestDue(now: Date, offsetHours: number, digestHour: number): boolean {
  const localHour = new Date(now.getTime() + offsetHours * 3_600_000).getUTCHours();
  return localHour >= digestHour;
}

export interface DigestText {
  title: string;
  message: string;
}

const DIGEST_NOUNS: Record<string, [string, string]> = {
  fleet_maintenance_due: ['vehicle service is due', 'vehicle services are due'],
  fleet_document_expiry: ['vehicle document expires soon or expired', 'vehicle documents expire soon or expired'],
  fleet_rental_return: ['rental is due back or late', 'rentals are due back or late'],
  purchase_bill_due: ['vendor bill is due', 'vendor bills are due'],
  invoice_overdue: ['customer invoice is overdue', 'customer invoices are overdue'],
  inventory_low_stock: ['product is low on stock', 'products are low on stock'],
  inventory_transfer_late: ['transfer is late', 'transfers are late'],
  sales_quotation_expiring: ['quotation expires tomorrow', 'quotations expire tomorrow'],
  crm_activity_due: ['activity is due', 'activities are due'],
  crm_deal_rotting: ['deal is stuck in its stage', 'deals are stuck in their stage'],
};

/** Title "3 customer invoices are overdue" and the first few names. */
export function digestText(category: string, labels: string[], shown = 5): DigestText {
  const [one, many] = DIGEST_NOUNS[category] ?? ['item needs attention', 'items need attention'];
  const n = labels.length;
  const title = `${n} ${n === 1 ? one : many}`;
  const first = labels.slice(0, shown).join(', ');
  const message = n > shown ? `${first} and ${n - shown} more` : first;
  return { title, message };
}

/** "Speeding on AA-12345" becomes "Speeding on AA-12345 (3 today)". */
export function bundledTitle(base: string, count: number): string {
  return count > 1 ? `${base} (${count} today)` : base;
}

const ACRONYMS = new Set(['sos', 'gps', 'ecu', 'can', 'obd']);

export function humanize(type: string): string {
  const words = String(type ?? '').replace(/_/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'Alert';
  const out = words.map((w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : w.toLowerCase()));
  out[0] = out[0].charAt(0).toUpperCase() + out[0].slice(1);
  return out.join(' ');
}
