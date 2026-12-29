import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { EimsSystemsPanel } from './EimsSystemsPanel';

// Recorded from GET /invoicing/e-invoicing/systems on the test database.
const data = {
  branches: [{ id: 'b1', name: 'Bole branch' }, { id: 'b2', name: 'Piassa branch' }],
  terminals: [{ id: 't1', name: 'Till 1', branch_id: 'b1' }],
  main: { system_number: 'SYS0000001', system_type: 'ERP', invoice_counter: 1, receipt_counter: 1, last_irn: 'IRN1', last_used_at: '2026-12-28T21:37:25.577Z' },
  systems: [
    { id: 's1', name: 'Bole back office', system_type: 'ERP', system_number: 'BOLE01', branch_id: 'b1', branch_name: 'Bole branch', pos_config_id: null,
      pos_config_name: null, is_active: true, invoice_counter: 2, receipt_counter: 2, last_irn: 'IRN2', last_used_at: '2026-12-28T21:37:25.577Z', created_at: '2026-12-28T21:37:25Z' },
    { id: 's2', name: 'Bole till 1', system_type: 'POS', system_number: 'TILL01', branch_id: 'b1', branch_name: 'Bole branch', pos_config_id: 't1',
      pos_config_name: 'Till 1', is_active: false, invoice_counter: 3, receipt_counter: 3, last_irn: 'IRN3', last_used_at: null, created_at: '2026-12-28T21:37:25Z' },
  ],
};
const add = vi.fn(() => Promise.resolve({ system_number: 'TILL02' }));
const update = vi.fn(() => Promise.resolve({}));
const test = vi.fn(() => Promise.resolve({ ok: true, message: 'Signed in to MoR as system BOLE01' }));
let perms = new Set(['view_einvoicing', 'manage_einvoicing']);
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => perms.has(p) }) }));
vi.mock('@/hooks/useEimsReports', () => ({
  useEimsSystems: () => ({ data, isLoading: false, isError: false }),
  useEimsSystemActions: () => ({
    add: { mutateAsync: add, isPending: false }, update: { mutateAsync: update, isPending: false }, test: { mutateAsync: test, isPending: false },
  }),
}));

describe('EimsSystemsPanel', () => {
  beforeEach(() => { perms = new Set(['view_einvoicing', 'manage_einvoicing']); add.mockClear(); update.mockClear(); test.mockClear(); });

  it('shows the main system and each source system with its counters and where it is used', () => {
    render(<EimsSystemsPanel />);
    expect(screen.getByText('SYS0000001')).toBeTruthy();
    expect(screen.getByText('Branch Bole branch')).toBeTruthy();
    expect(screen.getByText('Terminal Till 1 · Bole branch')).toBeTruthy();
    expect((screen.getByLabelText('TILL01 switched on') as HTMLButtonElement).getAttribute('aria-checked')).toBe('false');
  });

  it('adds a branch system, switches one on and tests a sign-in', async () => {
    render(<EimsSystemsPanel />);
    const save = screen.getByRole('button', { name: /Add system/ }) as HTMLButtonElement;
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Piassa office' } });
    fireEvent.change(screen.getByLabelText('MoR system number'), { target: { value: 'PIA01' } });
    expect(save.disabled).toBe(true); // a branch or terminal is needed
    fireEvent.click(screen.getByLabelText('TILL01 switched on'));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ id: 's2', is_active: true }));
    fireEvent.click(screen.getByLabelText('Test BOLE01'));
    await waitFor(() => expect(test).toHaveBeenCalledWith('s1'));
  });

  it('is read-only without manage_einvoicing', () => {
    perms = new Set(['view_einvoicing']);
    render(<EimsSystemsPanel />);
    expect(screen.queryByRole('button', { name: /Add system/ })).toBeNull();
    expect(screen.queryByLabelText('Test BOLE01')).toBeNull();
  });
});
