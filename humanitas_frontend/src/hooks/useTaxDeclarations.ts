import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { downloadCsv } from '@/hooks/useAccounting';
import { isoOf, monthLength, monthTitle, type CalendarKind } from '@/lib/dualCalendar';
import { fromEthiopian } from '@/lib/ethiopianDate';

/** VAT and withholding declarations (featureslist §6): /accounting/tax-declarations/*. */

export type DeclarationKind = 'vat' | 'withholding' | 'tot' | 'excise' | 'profit_tax';

export interface ReturnLine {
  key: string;
  label: string;
  base: number | null;
  tax: number | null;
  documents?: number;
  manual?: boolean;
}

export interface VatAdjustments {
  import_base?: number | null;
  import_vat?: number | null;
  other_output_vat?: number | null;
  other_input_vat?: number | null;
}

export interface Declaration {
  id: string;
  kind: DeclarationKind;
  period_from: string;
  period_to: string;
  period_label: string | null;
  state: 'draft' | 'filed';
  adjustments: VatAdjustments;
  credit_brought_forward: number;
  amount_payable: number;
  credit_carried_forward: number;
  reference: string | null;
  notes: string | null;
  settlement_entry_id: string | null;
  settlement_entry_name: string | null;
  filed_at: string | null;
}

export interface LedgerCheckRow { key: string; label: string; documents: number; ledger: number; difference: number }

export interface VatReturnView {
  from: string;
  to: string;
  company_name: string | null;
  filed: boolean;
  declaration: Declaration | null;
  output: ReturnLine[];
  input: ReturnLine[];
  turnover: ReturnLine[];
  credits: ReturnLine[];
  totals: { output_vat: number; input_vat: number; credits: number; net: number; payable: number; credit_carried_forward: number };
  credit_brought_forward_from: { id: string; label: string } | null;
  adjustments: VatAdjustments;
  ledger_check: LedgerCheckRow[] | null;
  warnings: string[];
}

export interface CertificateRow {
  id: string;
  certificate_number: string | null;
  certificate_date: string;
  vendor_name: string | null;
  vendor_tin: string | null;
  withhold_type: string | null;
  pre_tax_amount: number;
  withholding_amount: number;
  withhold_rate: number | string | null;
}

export interface WithholdingView {
  from: string;
  to: string;
  company_name: string | null;
  filed: boolean;
  declaration: Declaration | null;
  certificates: CertificateRow[];
  totals: { count: number; base: number; withheld: number; payable: number };
  bills_without_certificate: { id: string; name: string; bill_date: string; vendor_name: string | null; amount_withholding: number }[];
  bills_to_check: { id: string; name: string; bill_date: string; vendor_name: string | null; goods_base: number; services_base: number }[];
  warnings: string[];
}

export interface TaxDocument {
  id: string;
  model: 'invoice' | 'vendor_bill';
  name: string;
  date: string;
  document_type?: string;
  partner_name: string | null;
  partner_tin: string | null;
  vendor_invoice?: string | null;
  base: number;
  tax: number;
}

export interface TaxPeriod { from: string; to: string; label: string; other: string }

/**
 * The declaration period of a month in the calendar shown. In the Ethiopian calendar the five or
 * six days of Pagume are declared with Nehase (month 12), so there is no 13th period.
 */
export function taxPeriod(cal: CalendarKind, year: number, month: number): TaxPeriod {
  const t = monthTitle(cal, year, month);
  if (cal === 'gregorian') return { from: isoOf(year, month, 1), to: isoOf(year, month, monthLength(cal, year, month)), label: t.main, other: t.other };
  const last = month === 12 ? fromEthiopian(year, 13, monthLength(cal, year, 13)) : fromEthiopian(year, month, 30);
  return { from: fromEthiopian(year, month, 1), to: last, label: month === 12 ? `${t.main} + Pagume` : t.main, other: t.other };
}

/** The month before or after, skipping Pagume (declared with Nehase). */
export function shiftTaxMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const per = 12;
  const index = year * per + (month - 1) + delta;
  return { year: Math.floor(index / per), month: (((index % per) + per) % per) + 1 };
}

const KEY = ['accounting', 'tax-declarations'];

export function useVatReturn(p: { from: string; to: string }) {
  return useQuery({
    queryKey: [...KEY, 'vat', p, ...scopeKey()],
    queryFn: () => api.get<VatReturnView>(`/accounting/tax-declarations/vat${toQueryString(p)}`),
  });
}

export function useWithholdingReturn(p: { from: string; to: string }, enabled = true) {
  return useQuery({
    queryKey: [...KEY, 'withholding', p, ...scopeKey()],
    queryFn: () => api.get<WithholdingView>(`/accounting/tax-declarations/withholding${toQueryString(p)}`),
    enabled,
  });
}

export function useTaxDocuments(p: { key: string; from: string; to: string } | null) {
  return useQuery({
    queryKey: [...KEY, 'documents', p, ...scopeKey()],
    queryFn: () => api.get<TaxDocument[]>(`/accounting/tax-declarations/documents${toQueryString(p ?? {})}`),
    enabled: !!p,
  });
}

export function useTaxDeclarations(kind?: DeclarationKind) {
  return useQuery({
    queryKey: [...KEY, 'list', kind, ...scopeKey()],
    queryFn: () => api.get<Declaration[]>(`/accounting/tax-declarations${toQueryString({ kind })}`),
  });
}

export function useTaxDeclarationMutations() {
  const qc = useQueryClient();
  // Filing posts to the ledger: every accounting view may change.
  const onSuccess = () => qc.invalidateQueries({ queryKey: ['accounting'] });
  const save = useMutation({
    onSuccess,
    mutationFn: (b: { kind: DeclarationKind; period_from: string; period_to: string; period_label?: string; adjustments?: VatAdjustments; credit_brought_forward?: number | null; reference?: string | null; notes?: string | null }) =>
      api.post<Declaration>('/accounting/tax-declarations', b),
  });
  const file = useMutation({ onSuccess, mutationFn: (b: { id: string; reference?: string; settle?: boolean }) => api.post<Declaration>(`/accounting/tax-declarations/${b.id}/file`, { reference: b.reference, settle: b.settle }) });
  const reopen = useMutation({ onSuccess, mutationFn: (id: string) => api.post<Declaration>(`/accounting/tax-declarations/${id}/reopen`, {}) });
  const remove = useMutation({ onSuccess, mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/accounting/tax-declarations/${id}`) });
  return { save, file, reopen, remove };
}

export interface TotView {
  from: string; to: string; company_id: string | null; company_name: string | null;
  filed: boolean; declaration: Declaration | null;
  totals: { gross_revenue: number; rate: number; tax_due: number; payable: number };
  warnings: string[];
}

export interface ExciseView {
  from: string; to: string; company_id: string | null; company_name: string | null;
  filed: boolean; declaration: Declaration | null;
  lines: { excise_rate: number; base: number; excise_amount: number; documents: number }[];
  totals: { excise_base: number; excise_amount: number; payable: number };
  warnings: string[];
}

export interface ProfitTaxView {
  from: string; to: string; company_id: string | null; company_name: string | null;
  filed: boolean; declaration: Declaration | null;
  totals: { revenue: number; expenses: number; taxable_profit: number; rate: number; tax_due: number; payable: number };
  warnings: string[];
}

export function useTotReturn(p: { from: string; to: string }, enabled = true) {
  return useQuery({
    queryKey: [...KEY, 'tot', p, ...scopeKey()],
    queryFn: () => api.get<TotView>(`/accounting/tax-declarations/tot${toQueryString(p)}`),
    enabled,
  });
}

export function useExciseReturn(p: { from: string; to: string }, enabled = true) {
  return useQuery({
    queryKey: [...KEY, 'excise', p, ...scopeKey()],
    queryFn: () => api.get<ExciseView>(`/accounting/tax-declarations/excise${toQueryString(p)}`),
    enabled,
  });
}

export function useProfitTaxReturn(p: { from: string; to: string }, enabled = true) {
  return useQuery({
    queryKey: [...KEY, 'profit-tax', p, ...scopeKey()],
    queryFn: () => api.get<ProfitTaxView>(`/accounting/tax-declarations/profit-tax${toQueryString(p)}`),
    enabled,
  });
}

const TAX_CSV_NAMES: Record<DeclarationKind, string> = {
  vat: 'vat-return', withholding: 'withholding-declaration', tot: 'tot-return', excise: 'excise-return', profit_tax: 'profit-tax-return',
};

export function downloadTaxCsv(p: { kind: DeclarationKind; from: string; to: string; annex?: 'return' | 'purchases' }) {
  const name = p.annex === 'purchases' ? 'vat-purchase-list' : TAX_CSV_NAMES[p.kind];
  return downloadCsv(`/accounting/tax-declarations/export.csv${toQueryString(p)}`, `${name}-${p.from.slice(0, 7)}.csv`);
}
