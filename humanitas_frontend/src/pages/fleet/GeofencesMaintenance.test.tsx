import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import GeofencesPage from './GeofencesPage';
import MaintenancePage from './MaintenancePage';

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

// Paged hooks return { rows, total, ... } plus the raw infinite query data ({ pages }), which is not a list.
const paged = <T,>(rows: T[]) => ({
  rows,
  total: rows.length,
  data: { pages: [{ data: rows, meta: { page: 1, limit: 40, total: rows.length } }], pageParams: [1] },
  isLoading: false,
  isError: false,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: vi.fn(),
  dataUpdatedAt: 1,
});

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }) }));
vi.mock('leaflet', () => new Promise(() => {})); // the map never loads in the test; the list must still show
vi.mock('@/hooks/useFleet', () => ({
  useGeofences: () =>
    paged([
      { id: 'g1', name: 'Bole depot', type: 'circle', geometry: { type: 'Point', coordinates: [38.79, 8.99] }, radius_meters: '500.00', is_active: true, assigned_vehicles: ['v1', 'v2'] },
      { id: 'g2', name: 'Merkato zone', type: 'polygon', geometry: { type: 'Polygon', coordinates: [[[38.7, 9], [38.71, 9], [38.71, 9.01]]] }, is_active: false, assigned_vehicles: null },
    ]),
  useCreateGeofence: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateGeofence: () => ({ mutate: vi.fn(), isPending: false }),
  useMaintenancePlans: () =>
    paged([
      { id: 'p1', name: 'Oil change', vehicle_plate: 'AA-3-12345', status: 'overdue', last_service_date: '2026-10-01', last_service_km: '12000.00', last_service_hours: '350.50', trigger_days: 90, trigger_km: '5000.00', trigger_hours: null },
    ]),
  useServiceLogs: () => paged([]),
  useCreateServiceLog: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

describe('fleet paged lists', () => {
  it('geofences list the loaded fences instead of crashing on the paged data', () => {
    render(<MemoryRouter><GeofencesPage /></MemoryRouter>);
    expect(screen.getByText('Bole depot')).toBeTruthy();
    expect(screen.getByText('Merkato zone')).toBeTruthy();
    expect(screen.getByText('2 vehicles')).toBeTruthy();
    expect(screen.queryByText('No geofences defined')).toBeNull();
  });

  it('maintenance plans show the plans, with figures that arrive as text', () => {
    render(<MemoryRouter><MaintenancePage /></MemoryRouter>);
    expect(screen.getByText('Oil change')).toBeTruthy();
    expect(screen.getByText('AA-3-12345')).toBeTruthy();
    expect(screen.getByText('350.5 hrs')).toBeTruthy();
    expect(screen.getByText(/Every 90d/).textContent).toContain('5,000 km');
    expect(screen.queryByText('No maintenance plans found.')).toBeNull();
  });

  it('maps stay below dialogs: the add-geofence dialog opens on top of the map', () => {
    const css = readFileSync(resolve(__dirname, '../../index.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = css.match(/\.leaflet-container\s*\{([^}]*)\}/);
    expect(rule?.[1]).toMatch(/isolation:\s*isolate/);
    expect(rule?.[1]).toMatch(/z-index:\s*0/);
  });
});
