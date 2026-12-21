import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { downloadCsv } from '@/hooks/useAccounting';

/** Receivables and payables: aged balances, partner statements, payment follow-up (/accounting/receivables). */
export type PartnerKind = 'receivable' | 'payable';
export const AGE_KEYS = ['current', 'd1_30', 'd31_60', 'd61_90', 'd90_plus'] as const;
export type AgeKey = (typeof AGE_KEYS)[number];

export interface AgedRow {
  partner_id: string | null;
  partner_name: string;
  current: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d90_plus: number;
  credits: number;
  total: number;
  overdue: number;
  documents: number;
  oldest_days: number;
  ledger_balance?: number | null;
  difference?: number | null;
}

export interface AgedReport {
  kind: PartnerKind;
  as_of: string;
  buckets: Array<{ key: AgeKey; label: string }>;
  rows: AgedRow[];
  totals: AgedRow;
  ledger_total: number | null;
  ledger_difference: number | null;
  ledger_only: Array<{ partner_id: string | null; partner_name: string; balance: number }>;
}

export interface StatementLine {
  date: string;
  type: 'invoice' | 'credit_note' | 'payment' | 'bill' | 'bill_payment' | 'refund';
  doc_id: string;
  reference: string;
  due_date: string | null;
  increase: number;
  decrease: number;
  balance: number;
  memo?: string | null;
}

export interface PartnerStatement {
  kind: PartnerKind;
  from: string;
  to: string;
  partner: { id: string; name: string; legal_name?: string | null; tin?: string | null; vat_number?: string | null; email?: string | null; phone?: string | null; mobile?: string | null; city?: string | null; subcity?: string | null; woreda?: string | null; street?: string | null };
  company: { name: string; tin?: string | null; phone?: string | null; email?: string | null } | null;
  opening: number;
  lines: StatementLine[];
  increases: number;
  decreases: number;
  closing: number;
  ageing: AgedRow;
  overdue: Array<{ id: string; name: string; date: string; due_date: string | null; open: number; days_overdue: number }>;
}

export type FollowupAction = 'email' | 'letter' | 'call' | 'note';
export const FOLLOWUP_ACTIONS: Array<{ value: FollowupAction; label: string }> = [
  { value: 'email', label: 'Email reminder' },
  { value: 'letter', label: 'Letter' },
  { value: 'call', label: 'Call' },
  { value: 'note', label: 'Note' },
];

export interface FollowupLevel {
  id?: string | null;
  name: string;
  days_overdue: number;
  action: FollowupAction;
  message: string;
}

export interface FollowupRow {
  partner_id: string;
  partner_name: string;
  overdue: number;
  total: number;
  oldest_days: number;
  oldest_due_date: string | null;
  overdue_documents: number;
  email: string | null;
  phone: string | null;
  level: (FollowupLevel & { id: string | null }) | null;
  last: { date: string | null; action: FollowupAction; status: 'done' | 'sent' | 'failed'; level_name: string | null } | null;
  due: boolean;
  reminder_text: string;
}

export interface FollowupList {
  as_of: string;
  data: FollowupRow[];
  levels: FollowupLevel[];
  totals: { customers: number; due: number; overdue: number };
}

export interface FollowupHistoryItem {
  id: string;
  action: FollowupAction;
  status: 'done' | 'sent' | 'failed';
  level_name: string | null;
  sent_to: string | null;
  subject: string | null;
  note: string | null;
  overdue_amount: number;
  oldest_days: number;
  error: string | null;
  created_at: string;
  created_by_name: string | null;
}

const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

export function useAgedBalances(params: { kind: PartnerKind; as_of: string }, enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'aged', ...scopeKey(), params],
    queryFn: () => api.get<AgedReport>(`/accounting/reports/aged${toQueryString(params)}`),
    enabled: enabled && isDay(params.as_of),
  });
}

export function downloadAgedCsv(params: { kind: PartnerKind; as_of: string }) {
  return downloadCsv(`/accounting/reports/aged/export.csv${toQueryString(params)}`, `aged-${params.kind === 'payable' ? 'payables' : 'receivables'}-${params.as_of}.csv`);
}

export function usePartnerStatement(partnerId: string | undefined, params: { kind: PartnerKind; from: string; to: string }) {
  return useQuery({
    queryKey: ['accounting', 'statement', partnerId, ...scopeKey(), params],
    queryFn: () => api.get<PartnerStatement>(`/accounting/statements/${partnerId}${toQueryString(params)}`),
    enabled: !!partnerId && isDay(params.from) && isDay(params.to),
  });
}

export function useFollowups(params: { only_due: boolean }, enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'follow-ups', ...scopeKey(), params],
    queryFn: () => api.get<FollowupList>(`/accounting/follow-ups${toQueryString({ only_due: params.only_due ? 'true' : undefined })}`),
    enabled,
  });
}

export function useFollowupLevels(enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'follow-up-levels', ...scopeKey()],
    queryFn: () => api.get<{ saved: boolean; levels: FollowupLevel[] }>(`/accounting/follow-ups/levels`),
    enabled,
  });
}

export function useFollowupHistory(partnerId: string | null) {
  return useQuery({
    queryKey: ['accounting', 'follow-up-history', partnerId, ...scopeKey()],
    queryFn: () => api.get<FollowupHistoryItem[]>(`/accounting/follow-ups/${partnerId}/history`),
    enabled: !!partnerId,
  });
}

export function useFollowupMutations() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['accounting', 'follow-ups'] });
    qc.invalidateQueries({ queryKey: ['accounting', 'follow-up-history'] });
    qc.invalidateQueries({ queryKey: ['accounting', 'follow-up-levels'] });
  };
  return {
    act: useMutation({
      mutationFn: (p: { partnerId: string; action: FollowupAction; level_id?: string | null; note?: string; send_to?: string; message?: string }) =>
        api.post<FollowupHistoryItem>(`/accounting/follow-ups/${p.partnerId}/actions`, {
          action: p.action, level_id: p.level_id || undefined, note: p.note || undefined, send_to: p.send_to || undefined, message: p.message || undefined,
        }),
      onSuccess: refresh,
    }),
    saveLevels: useMutation({
      mutationFn: (levels: FollowupLevel[]) => api.put<{ saved: boolean; levels: FollowupLevel[] }>(`/accounting/follow-ups/levels`, {
        levels: levels.map((l) => ({ name: l.name, days_overdue: Number(l.days_overdue), action: l.action, message: l.message })),
      }),
      onSuccess: refresh,
    }),
  };
}

/** Line type words on a statement. */
export const STATEMENT_LINE_LABELS: Record<StatementLine['type'], string> = {
  invoice: 'Invoice',
  credit_note: 'Credit note',
  payment: 'Payment',
  refund: 'Refund',
  bill: 'Bill',
  bill_payment: 'Payment',
};

/** Where a statement line's document opens. */
export function statementDocLink(kind: PartnerKind, line: Pick<StatementLine, 'doc_id'>): string {
  return kind === 'payable' ? `/invoicing/bills/${line.doc_id}` : `/invoicing/invoices/${line.doc_id}`;
}
