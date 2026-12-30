import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TaxDeclarationsPage from './TaxDeclarationsPage';
import { shiftTaxMonth, taxPeriod } from '@/hooks/useTaxDeclarations';

const line = (key: string, label: string, base: number | null, tax: number | null, documents?: number, manual?: boolean) => ({ key, label, base, tax, documents, manual });
const vat = {
  from: '2026-11-01', to: '2026-11-30', company_name: 'Abebe Trading PLC', filed: false,
  declaration: { id: 'd1', kind: 'vat', period_from: '2026-11-01', period_to: '2026-11-30', period_label: 'November 2026', state: 'draft', adjustments: {}, credit_brought_forward: 0, amount_payable: 1350, credit_carried_forward: 0, reference: null, notes: null, settlement_entry_id: null, settlement_entry_name: null, filed_at: null },
  output: [line('taxable_sales', 'Taxable sales at 15%', 10000, 1500, 3), line('credit_notes', 'Less: credit notes on taxable sales', -1000, -150, 1), line('other_output_vat', 'Other output VAT adjustments', null, 0, undefined, true)],
  input: [line('local_purchases', 'Local purchases with VAT (claimable)', 0, 0, 0), line('imported_inputs', 'Imported inputs (customs declarations)', 0, 0, undefined, true)],
  turnover: [],
  credits: [line('vat_withheld_by_customers', 'VAT withheld by customers', null, 0), line('credit_brought_forward', 'Credit brought forward from the last return', null, 0)],
  totals: { output_vat: 1350, input_vat: 0, credits: 0, net: 1350, payable: 1350, credit_carried_forward: 0 },
  credit_brought_forward_from: null, adjustments: {},
  ledger_check: [{ key: 'output_vat', label: 'Output VAT (VAT payable account)', documents: 1350, ledger: 1200, difference: -150 }],
  warnings: ['The ledger does not agree with the documents: post pending documents.'],
};
const mutation = () => ({ mutateAsync: vi.fn(), isPending: false });
const docs = vi.fn();

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }) }));
vi.mock('@/lib/calendarPreference', () => ({ useCalendarPreference: () => 'gregorian' }));
vi.mock('@/hooks/useAccounting', () => ({
  formatEtb: (v: string | number | null, withCurrency = true) => `${Number(v ?? 0).toFixed(2)}${withCurrency ? ' ETB' : ''}`,
  downloadCsv: vi.fn(),
}));
vi.mock('@/hooks/useTaxDeclarations', async (orig) => ({
  ...(await orig<typeof import('@/hooks/useTaxDeclarations')>()),
  useVatReturn: () => ({ data: vat, isLoading: false }),
  useWithholdingReturn: () => ({ data: undefined, isLoading: false }),
  useTotReturn: () => ({ data: undefined, isLoading: false }),
  useExciseReturn: () => ({ data: undefined, isLoading: false }),
  useProfitTaxReturn: () => ({ data: undefined, isLoading: false }),
  useTaxDeclarations: () => ({ data: [], isLoading: false }),
  useTaxDocuments: (p: unknown) => { docs(p); return { data: [{ id: 'i1', model: 'invoice', name: 'INV/2026/00007', date: '2026-11-05', partner_name: 'Kebede', partner_tin: '0012345678', base: 10000, tax: 1500 }], isLoading: false }; },
  useTaxDeclarationMutations: () => ({ save: mutation(), file: mutation(), reopen: mutation(), remove: mutation() }),
}));

describe('TaxDeclarationsPage', () => {
  it('shows the return, its result, the ledger check and opens the documents of a line', () => {
    render(<MemoryRouter><TaxDeclarationsPage /></MemoryRouter>);
    expect(screen.getByText('Abebe Trading PLC')).toBeInTheDocument();
    expect(screen.getByText('Draft saved')).toBeInTheDocument();
    expect(screen.getByText('VAT payable')).toBeInTheDocument();
    expect(screen.getAllByText('1350.00 ETB').length).toBeGreaterThan(0);
    expect(screen.getByText(/does not agree/)).toBeInTheDocument();
    expect(screen.getByText(/Differences: post pending documents/)).toBeInTheDocument();
    expect(screen.getByLabelText('Imports, VAT paid')).toBeInTheDocument();
    expect(screen.getByLabelText('Credit from the last return filed elsewhere')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^File$/ })).toBeEnabled();
    fireEvent.click(screen.getByText('Taxable sales at 15%'));
    expect(docs).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'taxable_sales' }));
    expect(screen.getByText('INV/2026/00007')).toBeInTheDocument();
  });

  it('asks to save typed changes before filing', () => {
    render(<MemoryRouter><TaxDeclarationsPage /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Imports, VAT paid'), { target: { value: '150' } });
    expect(screen.getByRole('button', { name: /^File$/ })).toBeDisabled();
    expect(screen.getByText(/Save the draft to see the result/)).toBeInTheDocument();
  });
});

describe('tax periods', () => {
  it('uses calendar months; Pagume is declared with Nehase', () => {
    expect(taxPeriod('gregorian', 2026, 2)).toMatchObject({ from: '2026-02-01', to: '2026-02-28', label: 'February 2026' });
    const tahsas = taxPeriod('ethiopian', 2019, 4);
    expect(tahsas.from).toBe('2026-12-10');
    expect(tahsas.to).toBe('2027-01-08');
    const nehase = taxPeriod('ethiopian', 2018, 12);
    expect(nehase.from).toBe('2026-08-07');
    expect(nehase.to).toBe('2026-09-10');
    expect(nehase.label).toMatch(/Pagume/);
    expect(shiftTaxMonth(2018, 12, 1)).toEqual({ year: 2019, month: 1 });
    expect(shiftTaxMonth(2019, 1, -1)).toEqual({ year: 2018, month: 12 });
  });
});
