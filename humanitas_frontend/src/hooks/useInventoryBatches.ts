import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString, type Paged } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';
import type { TransferState, TransferType } from '@/hooks/useInventory';

// ── Types (mirror /inventory/batch-transfers, featureslist §2) ────────────────────────

export type BatchKind = 'batch' | 'wave';
export type BatchState = 'draft' | 'in_progress' | 'done' | 'cancelled';

export const BATCH_STATE_LABELS: Record<BatchState, string> = {
  draft: 'Draft', in_progress: 'In progress', done: 'Done', cancelled: 'Cancelled',
};

export interface BatchRow {
  id: string;
  name: string;
  kind: BatchKind;
  state: BatchState;
  warehouse_id: string | null;
  warehouse_name: string | null;
  transfer_type: TransferType | null;
  step: string | null;
  responsible_user_id: string | null;
  responsible_name: string | null;
  scheduled_date: string | null;
  notes: string | null;
  transfer_count: number;
  done_count: number;
  line_count?: number;
  created_at: string;
}

export interface BatchTransfer {
  id: string;
  name: string;
  state: TransferState;
  transfer_type: TransferType;
  step: string | null;
  partner_name: string | null;
  origin: string | null;
  scheduled_date: string | null;
  move_count: number;
}

/** One row of the batch's pick list: a product (and lot) to take from a location, for which transfers. */
export interface PickRow {
  from_location_code: string | null;
  product_id: string;
  product_name: string;
  sku: string | null;
  lot_name: string | null;
  quantity: number;
  transfers: string[];
}

export interface BatchDetail extends BatchRow {
  transfers: BatchTransfer[];
  pick_list: PickRow[];
}

/** Mark done / Start: what was done and what could not be, with the reason. */
export interface BatchOutcome extends BatchDetail {
  done?: string[];
  failed?: { name: string; message: string }[];
}

export interface BatchCandidate {
  id: string;
  name: string;
  state: TransferState;
  transfer_type: TransferType;
  step: string | null;
  partner_name: string | null;
  origin: string | null;
  scheduled_date: string | null;
  from_warehouse_id: string | null;
  to_warehouse_id: string | null;
  from_warehouse_name: string | null;
  to_warehouse_name: string | null;
  move_count: number;
}

export interface BatchFilters {
  state?: BatchState | 'open';
  kind?: BatchKind;
  warehouse_id?: string;
  search?: string;
}

// ── Pure helpers (tested) ───────────────────────────────────────────────────────────────

/** "3 done", or "2 done; WH/OUT/00004 not done: Not enough stock of Teff". */
export function outcomeMessage(o: Pick<BatchOutcome, 'done' | 'failed'>): string {
  const done = o.done ?? [];
  const failed = o.failed ?? [];
  const head = `${done.length} done`;
  if (!failed.length) return head;
  return `${head}; ${failed.map((f) => `${f.name} not done: ${f.message}`).join('; ')}`;
}

/** How far the batch is: "2 / 5 done". */
export function progressText(b: Pick<BatchRow, 'done_count' | 'transfer_count'>): string {
  return `${b.done_count} / ${b.transfer_count} done`;
}

/** Whether the picked candidates can go together (the same check the server makes, for the dialog). */
export function candidatesProblem(rows: Pick<BatchCandidate, 'name' | 'transfer_type' | 'step' | 'from_warehouse_id' | 'to_warehouse_id'>[]): string | null {
  if (!rows.length) return 'Choose at least one transfer';
  const wh = (r: (typeof rows)[number]) => (r.transfer_type === 'receipt' || r.transfer_type === 'return_in' ? r.to_warehouse_id : r.from_warehouse_id ?? r.to_warehouse_id);
  const [first] = rows;
  for (const r of rows.slice(1)) {
    if (r.transfer_type !== first.transfer_type) return `${r.name} is a different kind of transfer`;
    if ((r.step ?? null) !== (first.step ?? null)) return `${r.name} is a different step`;
    if (wh(r) !== wh(first)) return `${r.name} is picked in another warehouse`;
  }
  return null;
}

// ── Queries and mutations ──────────────────────────────────────────────────────────────

const key = ['inventory', 'batches'] as const;

export function useInfiniteBatches(filters: BatchFilters) {
  return useInfiniteList<BatchRow>([...key, ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<BatchRow>>(`/inventory/batch-transfers${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useBatch(id: string | undefined) {
  return useQuery({
    queryKey: [...key, 'one', ...scopeKey(), id ?? ''],
    queryFn: () => api.get<BatchDetail>(`/inventory/batch-transfers/${id}`),
    enabled: !!id,
  });
}

export function useBatchCandidates(filters: { warehouse_id?: string; transfer_type?: string; search?: string }, enabled: boolean) {
  return useQuery({
    queryKey: [...key, 'candidates', ...scopeKey(), filters],
    queryFn: () => api.get<{ data: BatchCandidate[] }>(`/inventory/batch-transfers/candidates${toQueryString({ ...filters })}`),
    enabled,
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['inventory'] });
}

export function useCreateBatch() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { transfer_ids: string[]; responsible_user_id?: string; scheduled_date?: string; notes?: string }) =>
      api.post<BatchDetail>('/inventory/batch-transfers', input),
    onSuccess: invalidate,
  });
}

export function useCreateWave() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { warehouse_id: string; transfer_type?: string; step?: string; max_transfers?: number }) =>
      api.post<BatchDetail>('/inventory/batch-transfers/wave', input),
    onSuccess: invalidate,
  });
}

export function useBatchAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'start' | 'validate' | 'cancel' }) =>
      api.post<BatchOutcome>(`/inventory/batch-transfers/${id}/${action}`),
    onSuccess: invalidate,
  });
}

export function useRemoveFromBatch() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, transferId }: { id: string; transferId: string }) =>
      api.delete<BatchDetail>(`/inventory/batch-transfers/${id}/transfers/${transferId}`),
    onSuccess: invalidate,
  });
}
