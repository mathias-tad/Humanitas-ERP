import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const switchModule = vi.fn();
const navigate = vi.fn();
vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: () => navigate }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }) }));
vi.mock('@/context/ModuleContext', async (orig) => {
  const real = await orig<typeof import('@/context/ModuleContext')>();
  return {
    ...real,
    useERPModules: () => ({
      isAppLauncherOpen: true, setIsAppLauncherOpen: vi.fn(), activeModule: 'sales', switchModule,
      isModuleSubscribed: (k: string) => k !== 'fleet',
    }),
  };
});

import { AppLauncherModal } from './AppLauncherModal';

const show = () => render(<MemoryRouter><AppLauncherModal /></MemoryRouter>);

describe('module menu', () => {
  beforeEach(() => { switchModule.mockClear(); navigate.mockClear(); try { localStorage.clear(); } catch { /* none */ } });

  it('shows areas, the open module and quick links to pages', () => {
    show();
    expect(screen.getByRole('navigation', { name: 'Areas' })).toBeInTheDocument();
    const sales = screen.getByTestId('launcher-card-sales');
    expect(within(sales).getByText('Open now')).toBeInTheDocument();
    expect(within(sales).getAllByRole('button').length).toBeGreaterThan(2);
    // fleet is not subscribed: an admin sees it greyed
    expect(within(screen.getByTestId('launcher-card-fleet')).getByText('Not in your plan')).toBeInTheDocument();
  });

  it('an area shows only its modules', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /^Finance/ }));
    expect(screen.getByTestId('launcher-card-accounting')).toBeInTheDocument();
    expect(screen.queryByTestId('launcher-card-sales')).not.toBeInTheDocument();
  });

  it('search finds a page and Enter goes straight to it', () => {
    show();
    const input = screen.getByLabelText('Search modules and pages');
    fireEvent.change(input, { target: { value: 'trial balance' } });
    expect(screen.getByTestId('launcher-card-accounting')).toBeInTheDocument();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(switchModule).toHaveBeenCalledWith('accounting');
    expect(navigate).toHaveBeenCalled();
  });

  it('says so when nothing matches', () => {
    show();
    fireEvent.change(screen.getByLabelText('Search modules and pages'), { target: { value: 'zzzz' } });
    expect(screen.getByText(/Nothing matches/)).toBeInTheDocument();
  });
});
