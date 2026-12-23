import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { downloadCsv } from '@/hooks/useAccounting';
import { useInfiniteList } from '@/components/platform/InfiniteList';

/** Bills to pay and payment batches (/invoicing/bills-to-pay, /invoicing/payment-batches; featureslist §5). */
export type DueGroup = 'overdue' | 'this_week' | 'next_week' | 'later' | 'no_due_date';
export const DUE_GROUPS: DueGroup[] = ['overdue', 'this_week', 'next_week', 'later', 'no_due_date'];
export const DUE_GROUP_LABELS: Record<DueGroup, string> = {
  overdue: 'Overdue',
  this_week: 'Due this week',
  next_week: 'Due next week',
  later: 'Due later',
  no_due_date: 'No due date',
};

export interface BillToPay {
  id: string;
  name: string;
  vendor_id: string;
  vendor_name: string;
  vendor_reference: string | null;
  bill_date: string;
  due_date: string | null;
  currency: string;
  amount_total: number | string;
  amount_withholding: number | string;
  amount_due: number | string;
  amount_paid: number | string;
  amount_residual: number | string;
  payment_state: 'not_paid' | 'partial';
  group: DueGroup;
  group_label: string;
  days_to_due: number | null;
  last_bank_name: string | null;
  last_account_number: string | null;
  last_payment_mode: string | null;
}

export interface ForecastWeek {
  week_start: string | null;
  label: string;
  amount: number;
  bills: number;
}

export interface BillsToPay {
  today: string;
  due_by: string | null;
  data: BillToPay[];
  totals: Record<DueGroup, { amount: number; bills: number }>;
  total: number;
  forecast: ForecastWeek[];
  vendors: Array<{ vendor_id: string; vendor_name: string; amount: number; bills: number; overdue: number }>;
}

export type BatchState = 'paid' | 'partly_cancelled' | 'cancelled';

export interface BatchPayment {
  id: string;
  name: string;
  state: 'posted' | 'cancel';
  payment_date: string;
  amount: number | string;
  payment_mode: string;
  reference: string | null;
  bank_name: string | null;
  account_number: string | null;
  cancel_reason: string | null;
  bill_id: string;
  bill_name: string | null;
  vendor_id: string;
  vendor_name: string;
  vendor_reference: string | null;
  vendor_tin: string | null;
  due_date: string | null;
  bill_residual: number | string;
}

export interface PaymentBatchRow {
  id: string;
  name: string;
  payment_date: string;
  payment_mode: string;
  reference: string | null;
  memo: string | null;
  currency: string;
  amount_total: number | string;
  bill_count: number;
  vendors: number;
  state: BatchState;
  state_label: string;
  created_at: string;
}

export interface PaymentBatch extends PaymentBatchRow {
  cancelled_at: string | null;
  cancel_reason: string | null;
  amount_paid: number;
  payments: BatchPayment[];
  warnings?: string[];
}

export interface BatchLine {
  bill_id: string;
  amount: number;
  bank_name?: string;
  account_number?: string;
}

export interface NewBatch {
  payment_date: string;
  payment_mode: string;
  reference?: string;
  memo?: string;
  lines: BatchLine[];
}

const cents = (v: unknown) => Math.round((Number(v ?? 0) || 0) * 100);

/**
 * Spreads an amount over bills, oldest due first (no due date last): each bill gets what it still
 * owes until the amount runs out; the last one may be paid in part. Same rule as the server.
 */
export function allocateOldestFirst(bills: Pick<BillToPay, 'id' | 'due_date' | 'bill_date' | 'amount_residual'>[], amount: number | string): Record<string, number> {
  let left = cents(amount);
  const sorted = [...bills].sort((a, b) =>
    (a.due_date ?? '9999-12-31').localeCompare(b.due_date ?? '9999-12-31') || String(a.bill_date ?? '').localeCompare(String(b.bill_date ?? '')));
  const out: Record<string, number> = {};
  for (const b of sorted) {
    if (left <= 0) break;
    const take = Math.min(left, cents(b.amount_residual));
    if (take <= 0) continue;
    out[b.id] = take / 100;
    left -= take;
  }
  return out;
}

/** Why the batch cannot be sent yet, or null (the server checks it again). */
export function batchFormProblem(lines: Array<{ amount: number | string; open: number | string; name: string }>): string | null {
  if (!lines.length) return 'Choose at least one bill to pay';
  for (const l of lines) {
    const a = Number(l.amount);
    if (!(a > 0)) return `${l.name}: the amount to pay is more than zero`;
    if (Math.abs(a * 100 - Math.round(a * 100)) > 1e-6) return `${l.name}: at most 2 decimals`;
    if (cents(a) > cents(l.open)) return `${l.name}: more than the ${(cents(l.open) / 100).toFixed(2)} still due`;
  }
  return null;
}

export const sumAmounts = (values: Array<number | string>) => values.reduce<number>((s, v) => s + cents(v), 0) / 100;

const isDay = (d: string | undefined) => !d || /^\d{4}-\d{2}-\d{2}$/.test(d);

export function useBillsToPay(params: { due_by?: string; vendor_id?: string; search?: string }) {
  return useQuery({
    queryKey: ['vendor-payments', 'to-pay', ...scopeKey(), params],
    queryFn: () => api.get<BillsToPay>(`/invoicing/bills-to-pay${toQueryString(params)}`),
    enabled: isDay(params.due_by),
  });
}

export function useInfiniteBatches(filters: { from?: string; to?: string; search?: string }) {
  return useInfiniteList<PaymentBatchRow>(['vendor-payments', 'batches', ...scopeKey(), filters], (page, limit) =>
    api.get(`/invoicing/payment-batches${toQueryString({ ...filters, page, limit })}`));
}

export function useBatch(id: string | undefined) {
  return useQuery({
    queryKey: ['vendor-payments', 'batch', ...scopeKey(), id],
    queryFn: () => api.get<PaymentBatch>(`/invoicing/payment-batches/${id}`),
    enabled: !!id,
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['vendor-payments'] });
    qc.invalidateQueries({ queryKey: ['vendor-bills'] });
    qc.invalidateQueries({ queryKey: ['accounting'] });
  };
}

export function useCreateBatch() {
  const done = useInvalidate();
  return useMutation({ mutationFn: (b: NewBatch) => api.post<PaymentBatch>('/invoicing/payment-batches', b), onSuccess: done });
}

export function useCancelBatch() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => api.post<PaymentBatch>(`/invoicing/payment-batches/${id}/cancel`, { reason }),
    onSuccess: done,
  });
}

export function downloadBankFile(batch: Pick<PaymentBatch, 'id' | 'name'>) {
  return downloadCsv(`/invoicing/payment-batches/${batch.id}/bank-file.csv`, `${batch.name.replace(/[^A-Za-z0-9_-]+/g, '_')}.csv`);
}
