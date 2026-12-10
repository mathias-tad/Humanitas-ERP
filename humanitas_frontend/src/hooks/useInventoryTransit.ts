import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';

// ── Types (mirror GET /inventory/transit, featureslist §2) ──────────────────────────────

/** A Receive from transit step still to do: goods on the road between two warehouses. */
export interface TransitShipment {
  id: string;
  name: string;
  /** The Ship to warehouse transfer it came from. */
  origin: string | null;
  previous_transfer_id: string | null;
  state: string;
  from_warehouse_id: string | null;
  from_warehouse_name: string | null;
  to_warehouse_id: string | null;
  to_warehouse_name: string | null;
  shipped_at: string | null;
  days: number | null;
  overdue: boolean;
  lines: number;
  quantity: number;
  /** Shown only with view_stock_valuation. */
  stock_value?: number;
}

/** What a Transit location holds, and how much of it no open receipt will take in. */
export interface TransitStockRow {
  product_id: string;
  product_name: string;
  sku: string | null;
  lot_id: string | null;
  lot_name: string | null;
  location_id: string;
  location_code: string;
  warehouse_id: string | null;
  warehouse_name: string | null;
  quantity: number;
  unclaimed: number;
  unit_cost?: number;
  stock_value?: number;
}

export interface TransitList {
  alert_days: number;
  data: TransitShipment[];
  stock: TransitStockRow[];
  totals: { shipments: number; overdue: number; quantity: number; unclaimed: number; value?: number };
}

export interface TransitFilters {
  warehouse_id?: string;
  search?: string;
}

/** "Today", "1 day", "5 days" — how long the goods have been on the road. */
export function daysLabel(days: number | null | undefined): string {
  if (days === null || days === undefined) return '—';
  if (days <= 0) return 'Today';
  return days === 1 ? '1 day' : `${days} days`;
}

/** The shipments that need attention first: overdue ones, then the longest on the road. */
export function sortShipments(rows: TransitShipment[]): TransitShipment[] {
  return [...rows].sort((a, b) => Number(b.overdue) - Number(a.overdue) || (b.days ?? -1) - (a.days ?? -1) || a.name.localeCompare(b.name));
}

export interface TransferLookupResult {
  id: string;
  name: string;
  state: string;
  step: string | null;
  transfer_type: string;
  from_warehouse_id: string | null;
  to_warehouse_id: string | null;
}

export function normalizeTransferLookupCode(raw: string): string {
  return raw.trim();
}

export function lookupTransferByCode(code: string): Promise<TransferLookupResult> {
  const clean = normalizeTransferLookupCode(code);
  return api.get<TransferLookupResult>(`/inventory/transfers/lookup?code=${encodeURIComponent(clean)}`);
}

export function useInventoryTransit(filters: TransitFilters) {
  return useQuery({
    queryKey: ['inventory', 'transit', ...scopeKey(), filters],
    queryFn: () => api.get<TransitList>(`/inventory/transit${toQueryString({ ...filters })}`),
  });
}
