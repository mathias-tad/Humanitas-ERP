import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { scopeKey, toQueryString, type Paged } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

// ── Types (mirror /inventory/scrap, featureslist §2) ──────────────────────────────────
export const SCRAP_REASONS = ['damaged', 'expired', 'defective', 'contaminated', 'obsolete', 'lost', 'sample', 'other'] as const;
export type ScrapReason = (typeof SCRAP_REASONS)[number];
export const SCRAP_REASON_LABELS: Record<ScrapReason, string> = {
  damaged: 'Damaged', expired: 'Expired', defective: 'Defective', contaminated: 'Contaminated',
  obsolete: 'Obsolete', lost: 'Lost / missing', sample: 'Sample / giveaway', other: 'Other',
};

export interface ScrapRow {
  id: string;
  reference: string;
  product_id: string;
  product_name: string;
  sku: string | null;
  lot_id: string | null;
  lot_name: string | null;
  from_location_id: string;
  location_code: string | null;
  warehouse_id: string | null;
  warehouse_name: string | null;
  quantity: number;
  /** Absent without view_stock_valuation. */
  unit_cost?: number;
  value?: number;
  reason: ScrapReason;
  reason_label: string;
  notes: string | null;
  done_at: string | null;
  scrapped_by: string | null;
  reversed: boolean;
}

export interface ScrapReport {
  count: number;
  value?: number;
  by_reason: { reason: ScrapReason; label: string; count: number; quantity: number; value?: number }[];
  by_product: { product_id: string; product_name: string; sku: string | null; count: number; quantity: number; value?: number }[];
  by_month: { month: string; count: number; quantity: number; value?: number }[];
}

export interface ScrapInput {
  product_id: string;
  location_id: string;
  lot_id?: string;
  quantity: number;
  reason: ScrapReason;
  notes?: string;
}

export interface ScrapFilters { warehouse_id?: string; product_id?: string; reason?: ScrapReason; from?: string; to?: string; search?: string }

// ── Pure helpers (tested) ─────────────────────────────────────────────────────────────
/** Why the scrap form cannot be sent yet, or null. */
export function scrapFormProblem(f: { product_id?: string; location_id?: string; quantity: string; reason?: string; notes?: string; tracked: boolean; lot_id?: string; available?: number }): string | null {
  if (!f.product_id) return 'Choose the product';
  if (!f.location_id) return 'Choose the location it is taken from';
  if (f.tracked && !f.lot_id) return 'Choose the lot or serial number';
  const q = Number(f.quantity);
  if (!f.quantity.trim() || !Number.isFinite(q) || q <= 0) return 'Enter how many to scrap';
  if (f.available !== undefined && q > f.available) return `Only ${f.available} is there`;
  if (!f.reason) return 'Choose why';
  if (f.reason === 'other' && !f.notes?.trim()) return 'Say why in the note';
  return null;
}

/** A reason's share of the scrap value, as a whole percentage. */
export function share(part: number | undefined, total: number | undefined): number {
  if (!total || !part) return 0;
  return Math.round((part / total) * 100);
}

// ── Queries ───────────────────────────────────────────────────────────────────────────
export function useInfiniteScrap(filters: ScrapFilters) {
  return useInfiniteList<ScrapRow>(['inventory', 'scrap', 'list', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<ScrapRow>>(`/inventory/scrap${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useScrapReport(filters: ScrapFilters, enabled = true) {
  return useQuery({
    queryKey: ['inventory', 'scrap', 'report', ...scopeKey(), filters],
    queryFn: () => api.get<ScrapReport>(`/inventory/scrap/report${toQueryString({ ...filters })}`),
    enabled,
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['inventory'] });
}

export function useCreateScrap() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: ScrapInput) => api.post<ScrapRow>('/inventory/scrap', input), onSuccess: invalidate });
}

export function useScrapExpired() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { warehouse_id: string; notes?: string }) =>
      api.post<{ scrapped: number; value?: number; moves: { id: string; reference: string }[] }>('/inventory/scrap/expired', input),
    onSuccess: invalidate,
  });
}

export function useReverseScrap() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, note }: { id: string; note: string }) => api.post<ScrapRow>(`/inventory/scrap/${id}/reverse`, { note }), onSuccess: invalidate });
}

export async function downloadScrapCsv(filters: ScrapFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/inventory/scrap/export.csv${toQueryString({ ...filters })}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'scrap.csv';
  a.click();
  URL.revokeObjectURL(url);
}
