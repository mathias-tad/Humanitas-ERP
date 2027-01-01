import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { scopeKey, toQueryString, type Paged } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

// ── Types ───────────────────────────────────────────────────────────────────────
export type StockRouteType = 'buy' | 'make_to_order' | 'dropship' | 'consignment';

export interface StockRoute {
  id: string;
  product_id: string;
  product_name?: string;
  sku?: string | null;
  warehouse_id: string | null;
  warehouse_name?: string | null;
  route_type: StockRouteType;
  vendor_contact_id: string | null;
  vendor_name: string | null;
  source_warehouse_id: string | null;
  source_warehouse_name: string | null;
  lead_days: number | null;
  notes: string | null;
  is_active: boolean;
}

export interface ConsignmentRow {
  product_id: string;
  product_name: string;
  sku: string | null;
  lot_id: string | null;
  lot_name: string | null;
  warehouse_id: string;
  warehouse_name: string;
  location_name: string;
  owner_id: string;
  owner_name: string | null;
  quantity: number;
  unit_cost: number;
}

export interface StockRouteInput {
  product_id?: string;
  warehouse_id?: string | null;
  route_type?: StockRouteType;
  vendor_contact_id?: string | null;
  vendor_name?: string;
  source_warehouse_id?: string | null;
  lead_days?: number | null;
  notes?: string;
  is_active?: boolean;
}

export interface ConsumeInput {
  product_id: string;
  lot_id?: string;
  warehouse_id: string;
  owner_id: string;
  quantity: number;
  reason?: 'sold' | 'used' | 'manual';
  source_document?: string;
  notes?: string;
}

// ── Pure helpers ─────────────────────────────────────────────────────────────────
export function routeTypeLabel(type: StockRouteType): string {
  switch (type) {
    case 'make_to_order': return 'Make to Order';
    case 'dropship': return 'Dropship';
    case 'consignment': return 'Consignment';
    default: return 'Buy';
  }
}

// ── Queries ─────────────────────────────────────────────────────────────────────
const keys = {
  all: ['inventory', 'stock-routes'] as const,
  consignment: ['inventory', 'consignment'] as const,
};

export interface StockRouteFilters { product_id?: string; warehouse_id?: string; route_type?: string; search?: string }

export function useStockRoutes(filters: StockRouteFilters) {
  return useInfiniteList<StockRoute>(['inventory', 'stock-routes', 'list', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<StockRoute>>(`/inventory/stock-routes${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useProductRoutes(productId: string | undefined) {
  return useQuery({
    queryKey: ['inventory', 'stock-routes', 'product', ...scopeKey(), productId ?? ''],
    queryFn: () => api.get<{ data: StockRoute[] }>(`/inventory/stock-routes/product/${productId}`),
    enabled: !!productId,
  });
}

export interface ConsignmentFilters { warehouse_id?: string; search?: string }

export function useConsignmentStock(filters: ConsignmentFilters) {
  return useInfiniteList<ConsignmentRow>(['inventory', 'consignment', 'list', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<ConsignmentRow>>(`/inventory/consignment${toQueryString({ ...filters, page, limit })}`),
  );
}

export interface ConsignmentToBillRow {
  id: string; product_id: string; product_name: string; sku: string | null;
  owner_id: string; owner_name: string | null; quantity: number; unit_cost: number;
  reason: string; source_document: string | null; created_at: string;
  company_id: string | null; branch_id: string | null;
}

export function useConsignmentToBill(filters: { search?: string }) {
  return useInfiniteList<ConsignmentToBillRow>(['inventory', 'consignment', 'to-bill', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<ConsignmentToBillRow>>(`/inventory/consignment/to-bill${toQueryString({ ...filters, page, limit })}`),
  );
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: keys.all });
    qc.invalidateQueries({ queryKey: keys.consignment });
    qc.invalidateQueries({ queryKey: ['inventory'] });
  };
}

export function useCreateStockRoute() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: StockRouteInput) => api.post<StockRoute>('/inventory/stock-routes', input), onSuccess: invalidate });
}

export function useUpdateStockRoute() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: StockRouteInput }) => api.patch<StockRoute>(`/inventory/stock-routes/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteStockRoute() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete<{ id: string }>(`/inventory/stock-routes/${id}`), onSuccess: invalidate });
}

export function useConsumeConsignment() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: ConsumeInput) => api.post<{ consumed: number; product_name: string }>('/inventory/consignment/consume', input), onSuccess: invalidate });
}

export async function downloadConsignmentCsv(filters: ConsignmentFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/inventory/consignment/export.csv${toQueryString({ ...filters })}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'consignment-stock.csv';
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadReorderListCsv(warehouseId?: string): Promise<void> {
  const qs = warehouseId ? `?warehouse_id=${warehouseId}` : '';
  const res = await fetch(`${API_BASE_URL}/inventory/replenishment/reorder-list.csv${qs}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'reorder-list.csv';
  a.click();
  URL.revokeObjectURL(url);
}

/** Puts consumed consignment stock that is not on a bill yet on the vendors' draft bills. */
export function useBillPendingConsignment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ billed: number; left: number }>('/inventory/consignment/to-bill/bill', {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['inventory', 'consignment'] }),
  });
}
