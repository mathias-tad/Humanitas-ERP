import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getAuthHeaders } from '@/context/AuthContext';
import API_BASE_URL, { api } from '@/lib/api';

export const RETURN_STATES = ['draft', 'approved', 'received', 'inspected', 'done', 'cancelled'] as const;
export type ReturnState = (typeof RETURN_STATES)[number];
export const RETURN_REASONS = ['damaged', 'wrong_item', 'not_as_described', 'other'] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];
export type ReturnResolution = 'credit_note' | 'replacement' | 'refund' | 'store_credit';

export const RETURN_STATE_LABELS: Record<ReturnState, string> = {
  draft: 'Draft',
  approved: 'Approved',
  received: 'Received',
  inspected: 'Inspected',
  done: 'Done',
  cancelled: 'Cancelled',
};

export const RETURN_REASON_LABELS: Record<ReturnReason, string> = {
  damaged: 'Damaged',
  wrong_item: 'Wrong item',
  not_as_described: 'Not as described',
  other: 'Other',
};

export interface SalesReturnLine {
  id: string;
  return_id: string;
  sale_order_line_id?: string | null;
  invoice_line_id?: string | null;
  product_id: string;
  product_name: string;
  sku?: string | null;
  quantity: number;
  received_qty: number;
  restock_qty: number;
  scrap_qty: number;
  replace_qty: number;
  unit_price: number;
}

export interface SalesReturnRow {
  id: string;
  name: string;
  state: ReturnState;
  customer_id: string;
  customer_name: string;
  sale_order_id?: string | null;
  order_name?: string | null;
  invoice_id?: string | null;
  invoice_name?: string | null;
  return_transfer_id?: string | null;
  replacement_transfer_id?: string | null;
  credit_note_id?: string | null;
  credit_note_name?: string | null;
  credit_note_residual?: number | null;
  reason: ReturnReason;
  reason_note?: string | null;
  resolution_type?: ReturnResolution | null;
  refund_payment_mode?: string | null;
  refund_reference?: string | null;
  refund_date?: string | null;
  refund_amount?: number;
  total_qty?: number;
  created_at: string;
  lines?: SalesReturnLine[];
}

export interface ReturnFilters {
  state?: string;
  customer_id?: string;
  reason?: string;
  sale_order_id?: string;
  invoice_id?: string;
  search?: string;
}

export function buildReturnsQuery(f: ReturnFilters): string {
  const qs = new URLSearchParams();
  if (f.state) qs.set('state', f.state);
  if (f.customer_id) qs.set('customer_id', f.customer_id);
  if (f.reason) qs.set('reason', f.reason);
  if (f.sale_order_id) qs.set('sale_order_id', f.sale_order_id);
  if (f.invoice_id) qs.set('invoice_id', f.invoice_id);
  if (f.search?.trim()) qs.set('search', f.search.trim());
  return qs.toString();
}

export function returnsCsvUrl(f: ReturnFilters): string {
  const qs = buildReturnsQuery(f);
  return `${API_BASE_URL}/sales/returns/export.csv${qs ? `?${qs}` : ''}`;
}

export function useSalesReturns(filters: ReturnFilters) {
  const qs = buildReturnsQuery(filters);
  return useQuery<{ data: SalesReturnRow[]; meta: { page: number; limit: number; total: number } }>({
    queryKey: ['sales-returns', 'list', qs],
    queryFn: () => api.get(`/sales/returns${qs ? `?${qs}` : ''}`),
  });
}

export function useSalesReturn(id?: string) {
  return useQuery<SalesReturnRow>({
    queryKey: ['sales-returns', 'detail', id],
    queryFn: () => api.get(`/sales/returns/${id}`),
    enabled: Boolean(id),
  });
}

export function useSalesReturnMutations() {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['sales-returns'] });
    qc.invalidateQueries({ queryKey: ['store-credit'] });
  };

  const create = useMutation({
    mutationFn: (body: {
      customer_id: string;
      sale_order_id?: string | null;
      invoice_id?: string | null;
      reason: ReturnReason;
      reason_note?: string | null;
      lines: Array<{ sale_order_line_id?: string | null; invoice_line_id?: string | null; product_id: string; quantity: number; unit_price?: number }>;
    }) => api.post<SalesReturnRow>('/sales/returns', body),
    onSuccess: invalidate,
  });

  const approve = useMutation({
    mutationFn: (id: string) => api.post<SalesReturnRow>(`/sales/returns/${id}/approve`, {}),
    onSuccess: invalidate,
  });

  const receive = useMutation({
    mutationFn: ({ id, received }: { id: string; received?: Record<string, number> }) =>
      api.post<SalesReturnRow>(`/sales/returns/${id}/receive`, { received }),
    onSuccess: invalidate,
  });

  const inspect = useMutation({
    mutationFn: ({ id, lines }: { id: string; lines: Array<{ id: string; received_qty: number; restock_qty: number; scrap_qty: number; replace_qty: number }> }) =>
      api.post<SalesReturnRow>(`/sales/returns/${id}/inspect`, { lines }),
    onSuccess: invalidate,
  });

  const resolve = useMutation({
    mutationFn: ({ id, ...body }: { id: string; resolution_type: ReturnResolution; payment_mode?: string; reference?: string; refund_date?: string; amount?: number; reason?: string }) =>
      api.post<SalesReturnRow>(`/sales/returns/${id}/resolve`, body),
    onSuccess: invalidate,
  });

  const cancel = useMutation({
    mutationFn: (id: string) => api.post<SalesReturnRow>(`/sales/returns/${id}/cancel`, {}),
    onSuccess: invalidate,
  });

  return { create, approve, receive, inspect, resolve, cancel };
}

export async function downloadSalesReturnsCsv(f: ReturnFilters) {
  const res = await fetch(returnsCsvUrl(f), { headers: { ...getAuthHeaders() } });
  if (!res.ok) throw new Error('Failed to export returns CSV');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'sales-returns.csv';
  a.click();
  URL.revokeObjectURL(url);
}
