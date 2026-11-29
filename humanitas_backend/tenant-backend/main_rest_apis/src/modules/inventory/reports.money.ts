import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { STOCK_PERMISSIONS } from './inventory.permissions';

/** Whether the person may see costs and values (view_stock_valuation; owners and admins always). */
export const canSeeMoney = (req: AuthenticatedRequest) => {
  const u = req.user;
  if (!u) return false;
  if (u.role === 'owner' || u.role === 'admin') return true;
  const perms = u.permissions ?? [];
  return perms.includes('*') || perms.includes(STOCK_PERMISSIONS.viewValuation);
};

/** Money fields of the reports; dropped for people without view_stock_valuation (quantities stay). */
const MONEY = new Set([
  'value', 'unit_cost', 'book_value', 'layer_value', 'value_off', 'gain_value', 'loss_value', 'net_value', 'cost_price',
]);

/** Drops every money field, at any depth, for people without view_stock_valuation. */
export function hideReportMoney<T>(req: AuthenticatedRequest, result: T): T {
  if (canSeeMoney(req)) return result;
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(strip);
    if (!v || typeof v !== 'object') return v;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (!MONEY.has(k)) out[k] = strip(x);
    return out;
  };
  return strip(result) as T;
}
