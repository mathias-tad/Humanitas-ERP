import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ProductMorFieldsDialog } from './ProductMorFieldsDialog';

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const products = [
  { id: P1, name: 'Soap', sku: 'SOAP-250', tax_code: 'VAT15' },
  { id: P2, name: 'Oil', sku: 'OIL-1L', tax_code: 'VAT15' },
];
// Recorded from POST /products/mor-fields/import on the test database.
const checkWithError = {
  rows: 2, to_change: 1, unchanged: 0, errors: 1, ignored_columns: ['Colour'], saved: false,
  results: [
    { row: 2, key: 'SOAP-250', product: 'Soap', changes: ['MoR tax code: VAT15 → VATEX'], problems: [] },
    { row: 3, key: 'Salt', product: null, changes: [], problems: ['no product with sku Salt'] },
  ],
};
const checkOk = { ...checkWithError, rows: 1, errors: 0, results: [checkWithError.results[0]] };
const bulk = vi.fn();
const importCsv = vi.fn();
let perms = new Set(['edit_products', 'import_product_mor_fields']);
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => perms.has(p) }) }));
vi.mock('@/hooks/useProducts', () => ({ useProducts: () => ({ data: { data: products }, isLoading: false }) }));
vi.mock('@/hooks/useEimsReports', async (orig) => ({
  ...(await orig<typeof import('@/hooks/useEimsReports')>()),
  useProductMorFields: () => ({ bulk: { mutate: bulk, isPending: false }, importCsv: { mutate: importCsv, isPending: false } }),
}));

describe('ProductMorFieldsDialog', () => {
  beforeEach(() => { perms = new Set(['edit_products', 'import_product_mor_fields']); bulk.mockReset(); importCsv.mockReset(); });

  it('sends one change for the picked products, with the excise rate back to the category', async () => {
    render(<ProductMorFieldsDialog open onOpenChange={() => {}} />);
    const save = screen.getByRole('button', { name: /Change 0 products/ }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('Pick all shown'));
    fireEvent.change(screen.getByLabelText('HS code'), { target: { value: '3401.11' } });
    fireEvent.click(screen.getByText("Use the category's rate"));
    fireEvent.click(screen.getByRole('button', { name: /Change 2 products/ }));
    await waitFor(() => expect(bulk).toHaveBeenCalled());
    expect(bulk.mock.calls[0][0]).toEqual({ ids: [P1, P2], harmonization_code: '3401.11', excise_rate: null });
  });

  it('checks a CSV first and only saves once every row is right', async () => {
    importCsv.mockImplementation((_b, o) => o.onSuccess(checkWithError));
    render(<ProductMorFieldsDialog open onOpenChange={() => {}} />);
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Import CSV' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Import CSV' }));
    fireEvent.change(await screen.findByLabelText('CSV text'), { target: { value: 'sku,tax_code,Colour\nSOAP-250,VATEX,red\nSalt,VAT15,' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(importCsv.mock.calls[0][0]).toMatchObject({ dry_run: true });
    expect(await screen.findByText('no product with sku Salt')).toBeTruthy();
    expect(screen.getByText(/1 row to fix/)).toBeTruthy();
    expect(screen.getByText(/Ignored columns: Colour/)).toBeTruthy();
    expect((screen.getByRole('button', { name: /Save 1 change/ }) as HTMLButtonElement).disabled).toBe(true);
    importCsv.mockImplementation((_b, o) => o.onSuccess(checkOk));
    fireEvent.change(screen.getByLabelText('CSV text'), { target: { value: 'sku,tax_code\nSOAP-250,VATEX' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check' }));
    expect(await screen.findByText('Ready to save.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Save 1 change/ }));
    expect(importCsv.mock.calls[2][0]).toEqual({ csv: 'sku,tax_code\nSOAP-250,VATEX', dry_run: false });
  });

  it('shows only the import to someone who may import but not edit', () => {
    perms = new Set(['import_product_mor_fields']);
    render(<ProductMorFieldsDialog open onOpenChange={() => {}} />);
    expect(screen.queryByRole('tab', { name: 'Set for products' })).toBeNull();
    expect(screen.getByLabelText('CSV text')).toBeTruthy();
  });
});
