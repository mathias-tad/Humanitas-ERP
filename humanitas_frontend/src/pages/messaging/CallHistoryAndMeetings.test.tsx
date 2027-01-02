import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const apiRequestMock = vi.fn();

vi.mock('@/lib/api', () => ({
  apiRequest: (...args: unknown[]) => apiRequestMock(...args),
}));

vi.mock('@/context/AuthContext', () => ({
  scopeKey: () => ['co1', 'br1'],
  useAuth: () => ({
    user: { id: 'u1' },
    hasPermission: () => true,
  }),
}));

vi.mock('@/context/ModuleContext', () => ({
  useERPModules: () => ({
    isModuleSubscribed: () => true,
  }),
}));

vi.mock('@/context/MessagingContext', () => ({
  useOptionalMessaging: () => ({
    conversations: [{ id: 'c1', name: 'Sales Team', type: 'group' }],
  }),
}));

const startCallMock = vi.fn();
vi.mock('@/context/CallContext', () => ({
  useOptionalCalls: () => ({
    startCall: startCallMock,
    call: null,
  }),
}));

import CallHistoryPage from './CallHistoryPage';
import MeetingsPage from './MeetingsPage';
import GuestCallPage from '../public/GuestCallPage';
import '@/components/messaging/registerMessagingSlots';
import { RecordActionSlot } from '@/components/platform/RecordActionSlot';

function wrap(ui: React.ReactElement, initialEntries = ['/']) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Chat Calls UI (§31)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders CallHistoryPage with call history rows', async () => {
    apiRequestMock.mockResolvedValueOnce({
      data: [
        {
          id: 'cs-1',
          conversation_id: 'c1',
          conversation_title: 'Sales Team',
          conversation_type: 'group',
          started_by: 'u1',
          started_by_name: 'Abebe',
          kind: 'video',
          state: 'ended',
          end_reason: 'completed',
          duration_seconds: 125,
          source_model: 'crm_opportunity',
          source_id: 'opp-1',
          created_at: '2027-01-01T10:00:00.000Z',
          answered_at: '2027-01-01T10:00:05.000Z',
          ended_at: '2027-01-01T10:02:10.000Z',
        },
      ],
      meta: { total: 1, page: 1, limit: 25 },
    });

    wrap(<CallHistoryPage />);
    expect(await screen.findByText('Sales Team')).toBeInTheDocument();
    expect(screen.getByText('2:05')).toBeInTheDocument();
    expect(screen.getByText('completed')).toBeInTheDocument();
    expect(screen.getByText('crm opportunity')).toBeInTheDocument();
  });

  it('renders MeetingsPage and schedules a new meeting', async () => {
    apiRequestMock.mockResolvedValueOnce([
      {
        id: 'm1',
        title: 'Weekly Review',
        conversation_id: null,
        source_model: 'pms_project',
        source_id: 'proj-1',
        scheduled_for: '2027-01-02T09:00:00.000Z',
        duration_minutes: 30,
        join_token: 'tok-abc',
        created_by: 'u1',
        created_by_name: 'Abebe',
        created_at: '2027-01-01T08:00:00.000Z',
      },
    ]);

    wrap(<MeetingsPage />);
    expect(await screen.findByText('Weekly Review')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Schedule Meeting/i }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Client Demo' } });

    apiRequestMock.mockResolvedValueOnce({
      id: 'm2',
      title: 'Client Demo',
      join_token: 'tok-xyz',
      join_url: '/call/guest/t1/tok-xyz',
    });
    apiRequestMock.mockResolvedValueOnce([]);

    fireEvent.click(screen.getByRole('button', { name: 'Schedule Meeting', hidden: false }));
    await waitFor(() => {
      expect(apiRequestMock).toHaveBeenCalledWith(
        '/messaging/calls/meetings',
        expect.objectContaining({ method: 'POST' }),
      );
    });
    expect(await screen.findByLabelText('Meeting join link')).toHaveValue(
      `${window.location.origin}/call/guest/t1/tok-xyz`,
    );
  });

  it('renders GuestCallPage, checks link, and enters lobby after submitting name and PIN', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          valid: true,
          requires_pin: true,
          title: 'Board Sync',
          expires_at: '2027-01-02T00:00:00.000Z',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          ok: true,
          lobby: true,
          guest_id: 'guest-1',
          guest_token: 'jwt-guest-1',
          call_id: 'call-1',
          iceServers: [],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    wrap(
      <Routes>
        <Route path="/call/guest/:tenantId/:token" element={<GuestCallPage />} />
      </Routes>,
      ['/call/guest/t1/tok-1'],
    );

    expect(await screen.findByText('Board Sync')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Dawit' } });
    fireEvent.change(screen.getByLabelText(/Meeting PIN/i), { target: { value: '1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask to join' }));

    expect(await screen.findByText(/Waiting in the lobby/i)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('renders Call and Schedule meeting buttons on records via RecordActionSlot', () => {
    wrap(<RecordActionSlot sourceModel="crm_lead" sourceId="lead-1" label="Acme Lead" />);
    fireEvent.click(screen.getByRole('button', { name: 'Call about Acme Lead' }));
    expect(screen.getByText('Start a call: Acme Lead')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Video call Sales Team' }));
    expect(startCallMock).toHaveBeenCalledWith('c1', 'video', {
      sourceModel: 'crm_lead',
      sourceId: 'lead-1',
    });
  });
});
