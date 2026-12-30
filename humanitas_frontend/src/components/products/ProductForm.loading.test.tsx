import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

/**
 * Regression for minified React error 310 ("rendered more hooks than during the previous render"):
 * opening a product shows "Loading…" first, then the form. Every hook of the form must run on both
 * renders, so no hook may sit after the loading or error return.
 */
const state: { product: { isLoading: boolean; isError: boolean; data?: Record<string, unknown> } } = {
  product: { isLoading: true, isError: false },
};
const mutation = { mutateAsync: vi.fn(), isPending: false };

vi.mock('@/hooks/useProducts', () => ({
  EIMS_ISSUE_TEXT: {}, EIMS_TAX_CODE_LABELS: { VAT15: 'VAT 15%' }, EIMS_TAX_CODES: ['VAT15'],
  useProduct: () => state.product,
  useUoms: () => ({ data: [] }),
  useCreateProduct: () => mutation, useUpdateProduct: () => mutation,
  useArchiveProduct: () => mutation, useRestoreProduct: () => mutation,
  useGenerateBarcode: () => mutation, useGenerateSignedQr: () => mutation,
  useGenerateDescription: () => mutation, useSuggestCategory: () => mutation,
}));
vi.mock('./SpecificationsPanel', () => ({ SpecificationsPanel: () => null }));
vi.mock('./VendorPricesPanel', () => ({ VendorPricesPanel: () => null }));
vi.mock('@/hooks/useProductExtras', () => ({ useProductSettings: () => ({ data: undefined }) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }) }));
vi.mock('@/context/ModuleContext', () => ({ useERPModules: () => ({ isModuleSubscribed: () => true }) }));
// Like the real useSlot, the mock uses a React hook, so a hook-order change is caught.
vi.mock('@/lib/moduleSlots', async () => {
  const { useState } = await import('react');
  return { useSlot: () => useState<never[]>([])[0] };
});
vi.mock('@/components/platform/EntityPicker', () => ({ EntityPicker: () => null }));
vi.mock('@/components/platform/CompanyBranchSelect', () => ({ CompanyBranchSelect: () => null }));
vi.mock('@/components/platform/TimelinePanel', () => ({ TimelinePanel: () => null }));
vi.mock('@/components/platform/BarcodeScanDialog', () => ({ BarcodeScanDialog: () => null }));
vi.mock('./VariantsPanel', () => ({ VariantsPanel: () => null }));
vi.mock('./ProductPricesPanel', () => ({ ProductPricesPanel: () => null }));
vi.mock('./ProductMediaPanel', () => ({ ProductMediaPanel: () => null }));
vi.mock('./PackagingPanel', () => ({ PackagingPanel: () => null }));
vi.mock('./CompositionPanel', () => ({ CompositionPanel: () => null }));

import { ProductForm } from './ProductForm';

// jsdom has no ResizeObserver; the switches measure themselves with it.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const tea = {
  id: 'p1', name: 'Tea', sku: 'TEA', product_type: 'consumable', category_id: null, category_name: null,
  uom_id: 'u1', purchase_uom_id: 'u1', sales_uom_id: 'u1', min_sale_qty: '0', sale_qty_step: null,
  sales_price: '10', cost_price: '5', tax_code: 'VAT15', item_code: 'I1', harmonization_code: null, excise_rate: null,
  invoice_description: null, can_be_sold: true, can_be_purchased: true, available_in_pos: false, description: null,
  barcodes: [], is_active: true, parent_id: null, has_variants: false, variant_count: 0, media_count: 0,
  composition: 'single', company_id: null, branch_id: null, eims_ready: true, eims_issues: [],
};

describe('ProductForm opened for editing', () => {
  it('goes from Loading… to the form without React stopping the page', () => {
    state.product = { isLoading: true, isError: false };
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(<ProductForm mode="edit" id="p1" onSaved={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByText(/Loading/)).toBeInTheDocument();
    state.product = { isLoading: false, isError: false, data: tea };
    expect(() => rerender(<ProductForm mode="edit" id="p1" onSaved={vi.fn()} onCancel={vi.fn()} />)).not.toThrow();
    expect(screen.getByRole('tab', { name: 'Details' })).toBeInTheDocument();
    // The Point of Sale toggle shows the product's value.
    expect(screen.getByText('Available in Point of Sale')).toBeInTheDocument();
    expect(errors.mock.calls.some((c) => /more hooks|error 310/.test(String(c[0])))).toBe(false);
    errors.mockRestore();
  });
});
