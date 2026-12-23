import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

/** Internal transfers and petty cash expenses (/accounting/cash; featureslist §5 Treasury). */
export type CashMoveKind = 'transfer' | 'expense';

export interface MoneyAccount {
  id: string;
  code: string;
  name: string;
  account_type: string;
  balance: number;
  journal_code: string | null;
}

export interface CashAccounts {
  as_of: string;
  money: MoneyAccount[];
  expense: Array<{ id: string; code: string; name: string; account_type: string }>;
  total: number;
}

export interface CashMove {
  id: string;
  kind: CashMoveKind;
  kind_label: string;
  name: string | null;
  state: 'posted' | 'cancelled';
  move_date: string;
  amount: number;
  tax_amount: number;
  payee: string | null;
  partner_id: string | null;
  partner_name: string | null;
  reference: string | null;
  memo: string | null;
  entry_id: string | null;
  reversal_entry_id: string | null;
  reversal_name: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  from_account_id: string;
  from_code: string;
  from_name: string;
  to_account_id: string;
  to_code: string;
  to_name: string;
  created_at: string;
  warning?: string;
}

export interface NewCashMove {
  kind: CashMoveKind;
  date: string;
  from_account_id: string;
  to_account_id: string;
  amount: number;
  tax_amount?: number;
  payee?: string;
  reference?: string;
  memo?: string;
}

const cents = (v: unknown) => Math.round((Number(v ?? 0) || 0) * 100);

/** VAT included in a price at 15%: 1150 -> 150. */
export function vatIncluded(amount: number | string, ratePercent = 15): number {
  return Math.round((cents(amount) * ratePercent) / (100 + ratePercent)) / 100;
}

/** Why the form cannot be sent yet, or null (the server checks it again). */
export function cashMoveFormProblem(f: { kind: CashMoveKind; from: string; to: string; amount: string; tax: string; date: string }): string | null {
  if (!f.from) return 'Choose the account the money leaves';
  if (!f.to) return f.kind === 'transfer' ? 'Choose the account the money goes to' : 'Choose the expense account';
  if (f.kind === 'transfer' && f.from === f.to) return 'The money must go to another account';
  const a = Number(f.amount);
  if (!f.amount || !(a > 0)) return 'Enter the amount';
  if (Math.abs(a * 100 - Math.round(a * 100)) > 1e-6) return 'The amount has at most 2 decimals';
  if (f.kind === 'expense' && f.tax) {
    const t = Number(f.tax);
    if (!(t >= 0)) return 'The VAT cannot be negative';
    if (cents(t) >= cents(a)) return 'The VAT is part of the amount paid, so it is less than the amount';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return 'Choose the date';
  return null;
}

export function useCashAccounts(asOf?: string) {
  return useQuery({
    queryKey: ['accounting', 'cash', 'accounts', ...scopeKey(), asOf ?? null],
    queryFn: () => api.get<CashAccounts>(`/accounting/cash/accounts${toQueryString({ as_of: asOf })}`),
  });
}

export function useInfiniteCashMoves(filters: { kind?: CashMoveKind; account_id?: string; from?: string; to?: string; search?: string }) {
  return useInfiniteList<CashMove>(['accounting', 'cash', 'moves', ...scopeKey(), filters], (page, limit) =>
    api.get(`/accounting/cash/moves${toQueryString({ ...filters, page, limit })}`));
}

export function useCashMoveMutations() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: ['accounting'] });
  return {
    create: useMutation({ mutationFn: (m: NewCashMove) => api.post<CashMove>('/accounting/cash/moves', m), onSuccess: done }),
    cancel: useMutation({
      mutationFn: ({ id, reason }: { id: string; reason?: string }) => api.post<CashMove>(`/accounting/cash/moves/${id}/cancel`, { reason }),
      onSuccess: done,
    }),
  };
}
