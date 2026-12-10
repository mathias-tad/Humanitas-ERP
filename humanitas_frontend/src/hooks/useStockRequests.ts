import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString, type Paged } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

// ── Types (mirror /inventory/stock-requests, featureslist §2) ─────────────────────────

export type StockRequestState = 'draft' | 'submitted' | 'approved' | 'rejected' | 'cancelled';
export type Fulfilment = 'to_ship' | 'in_transit' | 'received' | 'cancelled' | null;

export const REQUEST_STATE_LABELS: Record<StockRequestState, string> = {
  draft: 'Draft', submitted: 'Waiting for approval', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled',
};

export const FULFILMENT_LABELS: Record<Exclude<Fulfilment, null>, string> = {
  to_ship: 'To ship', in_transit: 'On the road', received: 'Received', cancelled: 'Transfer cancelled',
};

export interface StockRequestRow {
  id: string;
  name: string;
  state: StockRequestState;
  requesting_warehouse_id: string;
  requesting_warehouse_name: string | null;
  supplying_warehouse_id: string | null;
  supplying_warehouse_name: string | null;
  needed_by: string | null;
  reason: string | null;
  requested_by_name: string | null;
  line_count?: number;
  transfer_id: string | null;
  fulfilment: Fulfilment;
  created_at: string;
}

export interface StockRequestLine {
  product_id: string;
  product_name: string | null;
  sku: string | null;
  uom_name: string | null;
  quantity: number;
  approved_quantity?: number | null;
  notes?: string | null;
  on_hand_requesting: number;
  on_hand_supplying: number | null;
}

export interface StockRequestDetail extends StockRequestRow {
  requested_by: string | null;
  decided_by_name: string | null;
  decided_at: string | null;
  decision_note: string | null;
  transfer_name: string | null;
  arrival_id: string | null;
  arrival_name: string | null;
  lines: StockRequestLine[];
}

export interface StockRequestInput {
  requesting_warehouse_id: string;
  supplying_warehouse_id?: string | null;
  needed_by?: string | null;
  reason?: string | null;
  lines: { product_id: string; quantity: number; notes?: string }[];
}

// ── Pure helpers (tested) ───────────────────────────────────────────────────────────────

/** The lines a form may send: a product and a quantity above zero on each. */
export function readyLines(lines: { product_id: string; quantity: string | number; notes?: string }[]): StockRequestInput['lines'] {
  return lines
    .filter((l) => l.product_id && Number(l.quantity) > 0)
    .map((l) => ({ product_id: l.product_id, quantity: Number(l.quantity), ...(l.notes?.trim() ? { notes: l.notes.trim() } : {}) }));
}

/** Whether the supplying warehouse lacks what a line asks (it can still be approved for less). */
export function shortAtSupplier(l: Pick<StockRequestLine, 'quantity' | 'on_hand_supplying'>): number {
  if (l.on_hand_supplying === null || l.on_hand_supplying === undefined) return 0;
  return Math.max(0, Math.round((Number(l.quantity) - Number(l.on_hand_supplying)) * 10_000) / 10_000);
}

// ── Queries and mutations ──────────────────────────────────────────────────────────────

const key = ['inventory', 'stock-requests'] as const;

export function useInfiniteStockRequests(filters: { state?: StockRequestState | 'open'; mine?: 'true'; search?: string; warehouse_id?: string }) {
  return useInfiniteList<StockRequestRow>([...key, ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<StockRequestRow>>(`/inventory/stock-requests${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useStockRequest(id: string | undefined) {
  return useQuery({
    queryKey: [...key, 'one', ...scopeKey(), id ?? ''],
    queryFn: () => api.get<StockRequestDetail>(`/inventory/stock-requests/${id}`),
    enabled: !!id && id !== 'new',
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['inventory'] });
}

export function useCreateStockRequest() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: StockRequestInput) => api.post<StockRequestDetail>('/inventory/stock-requests', input), onSuccess: invalidate });
}

export function useUpdateStockRequest() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<StockRequestInput> }) => api.patch<StockRequestDetail>(`/inventory/stock-requests/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useStockRequestAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'submit' | 'approve' | 'reject' | 'cancel'; body?: Record<string, unknown> }) =>
      api.post<StockRequestDetail>(`/inventory/stock-requests/${id}/${action}`, body ?? {}),
    onSuccess: invalidate,
  });
}
