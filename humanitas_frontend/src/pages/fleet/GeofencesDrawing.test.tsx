import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import GeofencesPage from './GeofencesPage';

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const create = vi.fn();
const update = vi.fn();
const fences = [
  { id: 'g1', name: 'Bole depot', type: 'circle', geometry: { type: 'Point', coordinates: [38.79, 8.99] }, radius_meters: '500.00', is_active: true, assigned_vehicles: [] },
];

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }) }));
vi.mock('@/hooks/useFleet', () => ({
  useGeofences: () => ({
    rows: fences, total: 1, isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), dataUpdatedAt: 1,
  }),
  useCreateGeofence: () => ({ mutate: create, isPending: false }),
  useUpdateGeofence: () => ({ mutate: update, isPending: false }),
}));

/** Clicks the map at a pixel; Leaflet turns it into a place. */
const mapEl = () => document.querySelector('.leaflet-container') as HTMLElement;
const clickMap = (x: number, y: number) => {
  fireEvent.mouseDown(mapEl(), { clientX: x, clientY: y });
  fireEvent.mouseUp(mapEl(), { clientX: x, clientY: y });
  fireEvent.click(mapEl(), { clientX: x, clientY: y });
};

describe('drawing a geofence on the map', () => {
  beforeEach(() => {
    create.mockReset();
    update.mockReset();
  });

  it('draws a polygon by clicking corners and creates it with its shape', async () => {
    render(<MemoryRouter><GeofencesPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('button', { name: /Polygon/ })).toBeTruthy(), { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: /Polygon/ }));
    const panel = screen.getByRole('region', { name: 'Geofence drawing' });
    expect(within(panel).getByText(/0 of at least 3/)).toBeTruthy();
    clickMap(100, 100);
    clickMap(300, 100);
    clickMap(300, 300);
    expect(within(panel).getByText(/Click the first corner/)).toBeTruthy();
    clickMap(100, 300);
    fireEvent.click(within(panel).getByRole('button', { name: /Finish/ }));
    expect(within(panel).getByText(/^Polygon, 4 corners, area/)).toBeTruthy();

    fireEvent.click(within(panel).getByRole('button', { name: /Save geofence/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Yard' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(create).toHaveBeenCalledTimes(1);
    const payload = create.mock.calls[0][0];
    expect(payload).toMatchObject({ name: 'Yard', type: 'polygon', radius_meters: null, is_active: true });
    const ring = payload.geometry.coordinates[0];
    expect(payload.geometry.type).toBe('Polygon');
    expect(ring).toHaveLength(5);
    expect(ring[0]).toEqual(ring[4]);
  });

  it('draws a circle, and the typed radius changes it', async () => {
    render(<MemoryRouter><GeofencesPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('button', { name: /^Circle$/ })).toBeTruthy(), { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: /^Circle$/ }));
    clickMap(200, 200);
    clickMap(260, 200);
    const panel = screen.getByRole('region', { name: 'Geofence drawing' });
    expect(within(panel).getByText(/^Circle, radius/)).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: /Save geofence/ }));
    fireEvent.change(screen.getByLabelText('Radius (m)'), { target: { value: '750' } });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Gate' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(create.mock.calls[0][0]).toMatchObject({ name: 'Gate', type: 'circle', radius_meters: 750, geometry: { type: 'Point' } });
  });

  it('Escape stops drawing, and a saved geofence can be reshaped', async () => {
    render(<MemoryRouter><GeofencesPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('button', { name: /Polygon/ })).toBeTruthy(), { timeout: 5000 });
    fireEvent.click(screen.getByRole('button', { name: /Polygon/ }));
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(screen.queryByRole('region', { name: 'Geofence drawing' })).toBeNull();

    fireEvent.click(screen.getByText('Bole depot'));
    fireEvent.click(screen.getByRole('button', { name: /Edit shape/ }));
    const panel = screen.getByRole('region', { name: 'Geofence drawing' });
    expect(within(panel).getByText('Reshaping Bole depot')).toBeTruthy();
    expect(within(panel).getByText(/radius 500 m/)).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: /Save shape/ }));
    expect(update).toHaveBeenCalledWith(
      { id: 'g1', data: { type: 'circle', geometry: { type: 'Point', coordinates: [38.79, 8.99] }, radius_meters: 500 } },
      expect.anything(),
    );
  });
});
