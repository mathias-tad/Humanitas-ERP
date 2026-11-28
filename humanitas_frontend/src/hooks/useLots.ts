import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { scopeKey, toQueryString, type Paged } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

// ── Types (mirror /inventory/lots and /inventory/tracking, featureslist §2) ────────────
export type Tracking = 'none' | 'lot' | 'serial';
export type QualityState = 'available' | 'quarantined' | 'expired' | 'recalled' | 'rejected';
/** Where a lot stands today: its quality state, or what its dates say. */
export type LotStatus = QualityState | 'remove' | 'alert';
export type LotFilter = 'all' | 'in_stock' | 'expiring' | 'remove' | 'expired' | 'quarantined' | 'recalled' | 'rejected';

export const LOT_STATUS_LABELS: Record<LotStatus, string> = {
  available: 'Available', alert: 'Expiring', remove: 'To remove', expired: 'Expired',
  quarantined: 'Quarantined', recalled: 'Recalled', rejected: 'Rejected',
};
export const LOT_STATUS_TONE: Record<LotStatus, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  available: 'outline', alert: 'secondary', remove: 'secondary', expired: 'destructive',
  quarantined: 'secondary', recalled: 'destructive', rejected: 'destructive',
};
export const TRACKING_LABELS: Record<Tracking, string> = { none: 'Not tracked', lot: 'By lot', serial: 'By serial number' };

export interface Lot {
  id: string;
  product_id: string;
  product_name: string | null;
  sku: string | null;
  kind: 'lot' | 'serial';
  name: string;
  ref: string | null;
  manufacture_date: string | null;
  expiry_date: string | null;
  best_before_date: string | null;
  removal_date: string | null;
  alert_date: string | null;
  supplier_name: string | null;
  notes: string | null;
  quality_state: QualityState;
  quality_note: string | null;
  quality_changed_at: string | null;
  status: LotStatus;
  days_to_expiry: number | null;
  on_hand: number;
  reserved?: string | number;
  /** Absent without view_stock_valuation. */
  stock_value?: string | number;
  location_count?: number;
  created_at: string;
}

export interface LotStockRow {
  location_id: string;
  location_code: string;
  usage: string;
  warehouse_id: string | null;
  warehouse_name: string | null;
  quantity: string;
  reserved_quantity: string;
  free_quantity: string;
  stock_value?: string;
}

export interface TrackingSettings {
  product_id: string;
  tracking: Tracking;
  shelf_life_days: number | null;
  best_before_days: number | null;
  removal_days: number | null;
  expiry_warn_days: number;
  lot_prefix: string | null;
  lot_next_number?: number;
  untracked_on_hand?: number;
  tracked_on_hand?: number;
  lot_count?: number;
}

export interface LotDetail extends Lot {
  stock: LotStockRow[];
  tracking: TrackingSettings;
}

export interface TraceMove {
  id: string;
  move_type: string;
  reference: string | null;
  quantity: string;
  done_at: string | null;
  transfer_id: string | null;
  transfer_name: string | null;
  transfer_type: string | null;
  partner_name: string | null;
  from_location_code: string | null;
  to_location_code: string | null;
  from_usage: string | null;
  to_usage: string | null;
}

export interface TracePartner {
  partner_name: string;
  quantity: number;
  transfers: string[];
  last_date: string | null;
}

export interface LotTrace extends LotDetail {
  moves: TraceMove[];
  upstream: TraceMove[];
  downstream: TraceMove[];
  suppliers: TracePartner[];
  customers: TracePartner[];
}

export interface LotInput {
  product_id: string;
  name?: string;
  ref?: string;
  manufacture_date?: string;
  expiry_date?: string;
  best_before_date?: string;
  removal_date?: string;
  alert_date?: string;
  supplier_name?: string;
  notes?: string;
}

export interface LotPart {
  lot_id?: string;
  lot_name?: string;
  quantity: number;
  expiry_date?: string;
}

// ── Pure helpers (tested) ─────────────────────────────────────────────────────────────
/** "in 12 days", "today", "3 days ago", or "" without an expiry date. */
export function expiryLabel(days: number | null | undefined): string {
  if (days === null || days === undefined) return '';
  if (days === 0) return 'expires today';
  if (days === 1) return 'expires tomorrow';
  if (days > 0) return `in ${days} days`;
  return days === -1 ? 'expired yesterday' : `expired ${-days} days ago`;
}

/**
 * Lots typed or pasted for a transfer line: one per line, "NUMBER" or "NUMBER, quantity" (or a tab
 * between them, from a spreadsheet). A serial is always one item; a lot without a quantity takes
 * what is left of the line.
 */
export function parseLotLines(text: string, tracking: Tracking, lineQuantity: number): { parts: LotPart[]; error: string | null } {
  const parts: LotPart[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const row = raw.trim();
    if (!row) continue;
    const [name, qtyText] = row.split(/\s*[,;\t]\s*/);
    if (!name) continue;
    if (seen.has(name.toLowerCase())) return { parts, error: `${name} is listed twice` };
    seen.add(name.toLowerCase());
    let quantity = tracking === 'serial' ? 1 : qtyText ? Number(qtyText) : NaN;
    if (tracking === 'serial' && qtyText && Number(qtyText) !== 1) return { parts, error: `${name}: a serial number is one item` };
    if (qtyText && (!Number.isFinite(Number(qtyText)) || Number(qtyText) <= 0)) return { parts, error: `${name}: the quantity must be a number above zero` };
    if (Number.isNaN(quantity)) quantity = -1; // filled with the rest below
    parts.push({ lot_name: name, quantity });
  }
  const given = parts.filter((p) => p.quantity > 0).reduce((s, p) => s + p.quantity, 0);
  const open = parts.filter((p) => p.quantity < 0);
  if (open.length > 1) return { parts, error: 'Give a quantity for each lot (only one may take the rest)' };
  if (open.length === 1) open[0].quantity = Math.round((lineQuantity - given) * 10_000) / 10_000;
  const total = Math.round(parts.reduce((s, p) => s + p.quantity, 0) * 10_000) / 10_000;
  if (parts.some((p) => p.quantity <= 0)) return { parts, error: `The lots already make up the line's ${lineQuantity}` };
  if (total > lineQuantity) return { parts, error: `The lots add up to ${total}, more than the line's ${lineQuantity}` };
  return { parts, error: null };
}

/** Lots must be given on tracked lines: whether a transfer line still needs its numbers. */
export function lineNeedsLots(line: { tracking?: string | null; lot_id?: string | null }): boolean {
  return !!line.tracking && line.tracking !== 'none' && !line.lot_id;
}

// ── Queries ───────────────────────────────────────────────────────────────────────────
const keys = {
  all: ['inventory', 'lots'] as const,
  one: (id: string) => ['inventory', 'lots', 'one', ...scopeKey(), id] as const,
  trace: (id: string) => ['inventory', 'lots', 'trace', ...scopeKey(), id] as const,
  tracking: (productId: string) => ['inventory', 'lots', 'tracking', ...scopeKey(), productId] as const,
};

export interface LotFilters { status?: LotFilter; search?: string; product_id?: string; warehouse_id?: string; kind?: 'lot' | 'serial' }

const filterQuery = (f: LotFilters) => ({ ...f, status: f.status === 'all' ? undefined : f.status });

export function useInfiniteLots(filters: LotFilters) {
  return useInfiniteList<Lot>(['inventory', 'lots', 'list', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<Lot> & { counts?: Record<string, number> }>(`/inventory/lots${toQueryString({ ...filterQuery(filters), page, limit })}`),
  );
}

/** The filter chip counters (expired, expiring, to remove, quarantined, recalled). */
export function useLotCounts() {
  return useQuery({
    queryKey: ['inventory', 'lots', 'counts', ...scopeKey()],
    queryFn: async () => (await api.get<{ counts?: Record<string, number> }>('/inventory/lots?limit=1')).counts ?? {},
  });
}

export function useLot(id: string | undefined) {
  return useQuery({ queryKey: keys.one(id ?? ''), queryFn: () => api.get<LotDetail>(`/inventory/lots/${id}`), enabled: !!id });
}

export function useLotTrace(id: string | undefined, enabled = true) {
  return useQuery({ queryKey: keys.trace(id ?? ''), queryFn: () => api.get<LotTrace>(`/inventory/lots/${id}/trace`), enabled: !!id && enabled });
}

export function useTracking(productId: string | undefined) {
  return useQuery({ queryKey: keys.tracking(productId ?? ''), queryFn: () => api.get<TrackingSettings>(`/inventory/tracking/${productId}`), enabled: !!productId });
}

function useInvalidateLots() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: keys.all });
    qc.invalidateQueries({ queryKey: ['inventory'] });
  };
}

export function useCreateLot() {
  const invalidate = useInvalidateLots();
  return useMutation({ mutationFn: (input: LotInput) => api.post<LotDetail>('/inventory/lots', input), onSuccess: invalidate });
}

export function useUpdateLot() {
  const invalidate = useInvalidateLots();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<Omit<LotInput, 'product_id'>> }) => api.patch<LotDetail>(`/inventory/lots/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useLotQuality() {
  const invalidate = useInvalidateLots();
  return useMutation({
    mutationFn: ({ id, action, note }: { id: string; action: 'quarantine' | 'release' | 'reject' | 'recall' | 'end-recall'; note?: string }) => {
      if (action === 'recall' || action === 'end-recall') return api.post<LotDetail>(`/inventory/lots/${id}/${action}`, { note: note ?? '' });
      const quality_state = action === 'quarantine' ? 'quarantined' : action === 'reject' ? 'rejected' : 'available';
      return api.post<LotDetail>(`/inventory/lots/${id}/quality`, { quality_state, ...(note ? { note } : {}) });
    },
    onSuccess: invalidate,
  });
}

export function useGenerateSerials() {
  const invalidate = useInvalidateLots();
  return useMutation({
    mutationFn: (input: { product_id: string; first?: string; count?: number; names?: string; expiry_date?: string }) =>
      api.post<{ created: Lot[]; skipped: string[] }>('/inventory/lots/generate', input),
    onSuccess: invalidate,
  });
}

export function useUpdateTracking() {
  const invalidate = useInvalidateLots();
  return useMutation({
    mutationFn: ({ productId, input }: { productId: string; input: Partial<Omit<TrackingSettings, 'product_id'>> }) =>
      api.patch<TrackingSettings>(`/inventory/tracking/${productId}`, input),
    onSuccess: invalidate,
  });
}

export function useSplitMoveLots() {
  const invalidate = useInvalidateLots();
  return useMutation({
    mutationFn: ({ transferId, moveId, lots }: { transferId: string; moveId: string; lots: LotPart[] }) =>
      api.post<{ transfer_id: string }>(`/inventory/transfers/${transferId}/moves/${moveId}/lots`, { lots }),
    onSuccess: invalidate,
  });
}

export function useAssignLots() {
  const invalidate = useInvalidateLots();
  return useMutation({
    mutationFn: (transferId: string) =>
      api.post<{ strategy: string; lines: number; assigned: number; missing: number }>(`/inventory/transfers/${transferId}/assign-lots`, {}),
    onSuccess: invalidate,
  });
}

export async function downloadLotsCsv(filters: LotFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/inventory/lots/export.csv${toQueryString(filterQuery(filters))}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'lots.csv';
  a.click();
  URL.revokeObjectURL(url);
}
