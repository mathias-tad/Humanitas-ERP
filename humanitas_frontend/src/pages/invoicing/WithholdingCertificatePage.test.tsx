import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import WithholdingCertificatePage from './WithholdingCertificatePage';

const IRN = 'f'.repeat(64);
const lookup = vi.fn(async (_irn: string) => ({
  invoice: {
    registered: true, message: 'Registered with MoR', irn: IRN, document_type: 'INV', document_number: 'S-1', document_date: '29-12-2026T10:00:00', transaction_type: 'B2B',
    seller: { tin: '0000000002', vat_number: null, legal_name: 'Test Supplier PLC', sub_tin: null, region: null, city: null, phone: null, email: null },
    buyer_tin: '0000000001', buyer_name: null,
    lines: [{ line: 1, description: 'Cement', quantity: 10, unit_price: 600, pre_tax: 6000, tax: 900, total: 6900, tax_code: 'VAT15' }],
    total: 6900, tax: 900, excise: 0, pre_tax: 6000, currency: 'ETB', exchange_rate: 1,
  },
  vendor: { id: 'v1', name: 'Test Supplier', tin: '0000000002' },
  bill: null,
  existing: null,
  suggested: { withhold_type: 'TWHT', withhold_rate: 3, pre_tax_amount: 6000, withholding_amount: 180, currency: 'ETB', exchange_rate: 1 },
}));
const create = vi.fn(async (_input: unknown) => ({ id: 'w1', certificate_number: 'WHC/2026/00001' }));
const confirm = vi.fn(async (_a: unknown) => ({}));
const send = vi.fn(async (_id: string) => ({ status: 'registered', rrn: 'rrn-1', message: null }));
const m = (fn: unknown) => ({ mutateAsync: fn, isPending: false });

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }), getAuthHeaders: () => ({}) }));
vi.mock('@/hooks/useVendorBills', () => ({ useBill: () => ({ data: undefined }) }));
vi.mock('@/hooks/useWithholdingCertificates', async (orig) => ({
  ...(await orig<typeof import('@/hooks/useWithholdingCertificates')>()),
  useCert: () => ({ data: undefined, isLoading: false }),
  useLookupIrn: () => m(lookup),
  useCreateCert: () => m(create),
  useConfirmCert: () => m(confirm),
  useSendCert: () => m(send),
  useUpdateCert: () => m(vi.fn()),
  useDeleteCert: () => m(vi.fn()),
  useRetryCert: () => m(vi.fn()),
  useCancelCert: () => m(vi.fn()),
}));

const at = () => render(
  <MemoryRouter initialEntries={['/invoicing/withholding-certificates/new']}>
    <TooltipProvider>
      <Routes>
        <Route path="/invoicing/withholding-certificates/new" element={<WithholdingCertificatePage />} />
        <Route path="/invoicing/withholding-certificates/:id" element={<p>opened</p>} />
      </Routes>
    </TooltipProvider>
  </MemoryRouter>,
);

describe('New withholding certificate from the supplier\'s IRN', () => {
  beforeEach(() => { lookup.mockClear(); create.mockClear(); send.mockClear(); });

  it('opens the form on /new (not "Certificate not found")', () => {
    at();
    expect(screen.queryByText(/Certificate not found/)).toBeNull();
    expect(screen.getByRole('button', { name: /Get from MoR/ })).toBeTruthy();
  });

  it('gets the invoice from MoR, shows it, and creates and sends the withholding receipt', async () => {
    at();
    fireEvent.change(screen.getByLabelText(/Seller's Invoice IRN/), { target: { value: IRN } });
    fireEvent.click(screen.getByRole('button', { name: /Get from MoR/ }));
    await waitFor(() => expect(lookup).toHaveBeenCalledWith(IRN));
    expect(await screen.findByText('Test Supplier PLC')).toBeTruthy();
    expect(screen.getByText(/No posted bill in the ERP matches/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Create and send to MoR/ }));
    await waitFor(() => expect(send).toHaveBeenCalledWith('w1'));
    expect(create.mock.calls[0][0]).toMatchObject({ invoice_irn: IRN, withhold_type: 'TWHT', withhold_rate: 3, pre_tax_amount: 6000, withholding_amount: 180 });
    expect((create.mock.calls[0][0] as any).vendor_bill_id).toBeUndefined();
    expect(await screen.findByText('opened')).toBeTruthy();
  });
});
