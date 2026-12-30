import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EimsBranchesPanel } from './EimsBranchesPanel';

const empty = { seller_sub_tin: null, seller_trade_name: null, seller_region: null, seller_city: null, seller_zone: null, seller_subcity: null,
  seller_wereda: null, seller_kebele: null, seller_house_number: null, seller_locality: null, seller_phone: null, seller_email: null, tax_center: null, auto_send_pos: null };
// Recorded from GET /invoicing/e-invoicing/branches on the test database.
const company = { ...empty, seller_region: '13', seller_city: 'Addis Ababa', auto_send_pos: true, seller_tin: '0000000001', seller_legal_name: 'Acme Trading PLC' };
const data = {
  company,
  branches: [
    { branch_id: 'b2', branch_name: 'Bole branch', own: null, effective: { ...company }, updated_at: null },
    { branch_id: 'b1', branch_name: 'Hawassa branch', own: { ...empty, seller_region: '14', seller_city: 'Hawassa', seller_sub_tin: '0000000001001', auto_send_pos: false },
      effective: { ...company, seller_region: '14', seller_city: 'Hawassa', seller_sub_tin: '0000000001001', auto_send_pos: false }, updated_at: '2026-12-30T08:00:00Z' },
  ],
};
const save = vi.fn((_b: unknown) => Promise.resolve(data));
const clear = vi.fn((_id: string) => Promise.resolve(data));
let perms = new Set(['view_einvoicing', 'manage_einvoicing']);
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => perms.has(p) }) }));
vi.mock('@/hooks/useEimsReports', async (orig) => ({
  ...(await orig<typeof import('@/hooks/useEimsReports')>()),
  useEimsBranches: () => ({ data, isLoading: false, isError: false }),
  useEimsBranchActions: () => ({ save: { mutateAsync: save, isPending: false }, clear: { mutateAsync: clear, isPending: false } }),
  useEimsCodes: () => ({ data: [{ list_name: 'region', codes: [{ code: '13', name: 'Addis Ababa', is_active: true }, { code: '14', name: 'Sidama', is_active: true }] }] }),
}));

describe('EimsBranchesPanel', () => {
  beforeEach(() => { perms = new Set(['view_einvoicing', 'manage_einvoicing']); save.mockClear(); clear.mockClear(); });

  it('names the company the settings belong to and what each branch sends', () => {
    render(<EimsBranchesPanel />);
    expect(screen.getByText(/These settings are for Acme Trading PLC \(TIN 0000000001\)/)).toBeTruthy();
    expect(screen.getByText(/sub-TIN 0000000001001 · Hawassa/)).toBeTruthy();
    expect(screen.getByText("company's")).toBeTruthy();
    expect(screen.getByText('Off (branch)')).toBeTruthy();
  });

  it('edits a branch, sending empty fields as the company value, and resets one', async () => {
    render(<EimsBranchesPanel />);
    fireEvent.click(screen.getByLabelText('Edit Bole branch'));
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Addis Ababa (Bole)' } });
    fireEvent.change(screen.getByLabelText('Phone'), { target: { value: '+251 11 555 0000' } });
    fireEvent.click(screen.getByRole('button', { name: /Save/ }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0]).toMatchObject({ branchId: 'b2', seller_city: 'Addis Ababa (Bole)', seller_phone: '+251 11 555 0000', seller_sub_tin: '', auto_send_pos: null });
    fireEvent.click(screen.getByLabelText('Reset Hawassa branch'));
    await waitFor(() => expect(clear).toHaveBeenCalledWith('b1'));
  });

  it('is read-only without manage_einvoicing', () => {
    perms = new Set(['view_einvoicing']);
    render(<EimsBranchesPanel />);
    expect(screen.queryByLabelText('Edit Bole branch')).toBeNull();
  });
});
