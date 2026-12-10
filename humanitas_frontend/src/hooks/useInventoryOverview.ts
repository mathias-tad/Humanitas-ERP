import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import type { TransferType } from '@/hooks/useInventory';

// ── Types (mirror /inventory/overview and /inventory/settings, featureslist §2) ─────────
export interface OperationCard {
  transfer_type: TransferType;
  to_process: number;
  late: number;
  waiting: number;
  in_progress: number;
  done_today: number;
}

export interface ActivityDay { day: string; in: number; out: number; internal: number }

export interface InventoryOverview {
  warehouse_id: string | null;
  operations: OperationCard[];
  late: { id: string; name: string; transfer_type: TransferType; state: string; partner_name: string | null; scheduled_date: string }[];
  stock: { products: number; quantity: number; value?: number; negative: number };
  lots: { expired: number; expiring: number; quarantined: number; recalled: number };
  reorder: { below_min: number };
  stocktakes: { counting: number; review: number };
  scrap: { count: number; value?: number };
  activity: ActivityDay[];
  alerts: boolean;
}

export type CostingMethod = 'fifo' | 'avco' | 'standard';
export type RemovalStrategy = 'fefo' | 'fifo' | 'lifo';

export interface InventorySettings {
  company_id: string | null;
  own: boolean;
  default_costing_method: CostingMethod;
  default_removal_strategy: RemovalStrategy | 'closest';
  allow_negative_stock: boolean;
  expiry_warn_days: number;
  low_stock_alert: boolean;
  /** Transfers between two warehouses ship into transit, then are received at the other warehouse. */
  transit_between_warehouses: boolean;
  /** Goods on the road longer than this are flagged on the In transit page (0 = never). */
  transit_alert_days: number;
  /** Stocktakes whose differences are worth at least this need a second approver (null = one approval). */
  count_approval_value: string | number | null;
  /** Deliveries leave only after every line was scanned in full (featureslist §4). */
  dispatch_scan_required?: boolean;
  warehouses: number;
}

export interface NumberingRow {
  kind: string;
  label: string;
  prefix: string;
  next_number: number;
  sample: string;
  own: boolean;
  open: number | null;
}

// ── Pure helpers (tested) ─────────────────────────────────────────────────────────────
/** The second-approval value to save: a positive number, or null for one approval (pure). */
export function approvalValue(v: string | number | null | undefined): number | null {
  const n = Number(v ?? '');
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

/** How the next number will look: "WH/IN/00042" (the server's rule). */
export function sampleNumber(prefix: string, next: number): string {
  const p = (prefix ?? '').trim();
  return `${p}${String(Math.max(1, Math.floor(next || 1))).padStart(p ? 5 : 1, '0')}`;
}

/** The tallest day of the chart (at least 1, so empty charts still draw). */
export function activityMax(days: ActivityDay[]): number {
  return Math.max(1, ...days.map((d) => d.in + d.out + d.internal));
}

/** A day's label on the chart: "Mon 24". */
export function dayLabel(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return `${d.toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' })} ${d.getUTCDate()}`;
}

// ── Queries ───────────────────────────────────────────────────────────────────────────
export function useInventoryOverview(warehouseId?: string) {
  return useQuery({
    queryKey: ['inventory', 'overview', ...scopeKey(), warehouseId ?? ''],
    queryFn: () => api.get<InventoryOverview>(`/inventory/overview${toQueryString({ warehouse_id: warehouseId })}`),
    refetchInterval: 60_000,
  });
}

export function useInventorySettings() {
  return useQuery({ queryKey: ['inventory', 'settings', ...scopeKey()], queryFn: () => api.get<InventorySettings>('/inventory/settings') });
}

export function useNumbering() {
  return useQuery({ queryKey: ['inventory', 'settings', 'numbering', ...scopeKey()], queryFn: () => api.get<{ data: NumberingRow[] }>('/inventory/settings/numbering') });
}

export function useUpdateInventorySettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<Omit<InventorySettings, 'company_id' | 'own' | 'warehouses'>>) => api.patch<InventorySettings>('/inventory/settings', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory'] }),
  });
}

export function useUpdateNumbering() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, prefix, next_number }: { kind: string; prefix?: string; next_number?: number }) =>
      api.patch<{ data: NumberingRow[] }>(`/inventory/settings/numbering/${kind}`, { ...(prefix !== undefined ? { prefix } : {}), ...(next_number !== undefined ? { next_number } : {}) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory', 'settings'] }),
  });
}

export interface StagingLocationRow {
  warehouse_id: string;
  warehouse_code: string;
  warehouse_name: string;
  location_id: string;
  code: string;
  name: string;
}

export function useStagingLocations() {
  return useQuery({
    queryKey: ['inventory', 'settings', 'staging-locations', ...scopeKey()],
    queryFn: () => api.get<{ data: StagingLocationRow[] }>('/inventory/settings/staging-locations'),
  });
}

export function useRenameStagingLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ warehouseId, name }: { warehouseId: string; name: string }) =>
      api.patch<StagingLocationRow>(`/inventory/settings/staging-locations/${warehouseId}`, { name }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory'] }),
  });
}
