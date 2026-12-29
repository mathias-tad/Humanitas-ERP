import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EimsCodesPanel } from './EimsCodesPanel';

// Recorded from GET /invoicing/e-invoicing/codes.
const lists = [
  { list_name: 'region', label: 'Regions', editable: true, hint: '1 to 3 digits, as MoR publishes it (e.g. 15)',
    codes: [{ code: '13', name: 'Addis Ababa', rate: null, sort_order: 1, is_active: true, used_by: 1 }] },
  { list_name: 'tax_code', label: 'Line tax codes', editable: false, hint: null,
    codes: [{ code: 'VAT15', name: 'VAT 15%', rate: 15, sort_order: 1, is_active: true, used_by: 0 }] },
  { list_name: 'unit', label: 'Units of measure', editable: true, hint: '2 to 10 capital letters or digits, as MoR publishes it (e.g. HUR)',
    codes: [
      { code: 'PCS', name: 'Pieces', rate: null, sort_order: 1, is_active: true, used_by: 1 },
      { code: 'HUR', name: 'Hour', rate: null, sort_order: 6, is_active: true, used_by: 0 },
    ] },
];
const add = vi.fn(() => Promise.resolve({ code: 'DZN' }));
const update = vi.fn(() => Promise.resolve({}));
let perms = new Set(['view_einvoicing', 'manage_einvoicing']);
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => perms.has(p) }) }));
vi.mock('@/hooks/useEimsReports', () => ({
  useEimsCodes: () => ({ data: lists, isLoading: false, isError: false }),
  useEimsCodeActions: () => ({ add: { mutateAsync: add, isPending: false }, update: { mutateAsync: update, isPending: false } }),
}));

describe('EimsCodesPanel', () => {
  beforeEach(() => { perms = new Set(['view_einvoicing', 'manage_einvoicing']); add.mockClear(); update.mockClear(); });

  it('lets an admin add a unit and switch off one nothing uses; tax codes are read-only', async () => {
    render(<EimsCodesPanel />);
    expect(screen.getByText('(read-only)')).toBeTruthy();
    expect(screen.getByText('VAT15')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('New code', { selector: '#code-unit' }), { target: { value: 'dzn' } });
    fireEvent.change(screen.getByLabelText('Name, as MoR publishes it', { selector: '#name-unit' }), { target: { value: 'Dozen' } });
    fireEvent.click(screen.getAllByText('Add')[1]);
    await waitFor(() => expect(add).toHaveBeenCalledWith({ list_name: 'unit', code: 'dzn', name: 'Dozen' }));
    // PCS is used by a unit: its switch is disabled; HUR is not.
    expect((screen.getByLabelText('PCS switched on') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('HUR switched on'));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ list: 'unit', code: 'HUR', is_active: false }));
    expect(screen.getByText('1 unit')).toBeTruthy();
  });

  it('shows the lists without editing to users who may not manage e-invoicing', () => {
    perms = new Set(['view_einvoicing']);
    render(<EimsCodesPanel />);
    expect(screen.queryByText('Add')).toBeNull();
    expect(screen.getAllByText('On').length).toBeGreaterThan(0);
  });
});
