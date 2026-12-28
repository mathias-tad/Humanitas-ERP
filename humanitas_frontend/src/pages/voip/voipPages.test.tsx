import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { VoipCallsPage } from './VoipCallsPage';
import { VoipContactCenterPage } from './VoipContactCenterPage';
import { VoipReportsPage } from './VoipReportsPage';
import { VoipSettingsPage } from './VoipSettingsPage';

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    hasPermission: () => true,
  }),
  getAuthHeaders: () => ({ Authorization: 'Bearer test' }),
  scopeKey: () => ['all', 'all'],
}));

const MOCK_SETTINGS = {
  id: 's1',
  enabled: true,
  provider: 'sip_webrtc',
  wss_url: 'wss://pbx.example.com/ws',
  sip_domain: 'pbx.example.com',
  outbound_proxy: null,
  ice_servers: [],
  account_sid: null,
  has_api_key: false,
  has_api_secret: false,
  has_webhook_secret: false,
  default_caller_id: '+251115000000',
  caller_id_rules: [],
  recording_policy: 'off',
  consent_announcement: true,
  consent_audio_url: null,
  recording_retention_days: 90,
  business_hours: {},
  encryption_available: true,
};

const EMPTY_ARRAY: Array<Record<string, unknown>> = [];

vi.mock('@/hooks/useVoip', () => ({
  useVoipCalls: () => ({
    data: {
      data: [
        {
          id: 'c1',
          direction: 'outbound',
          from_number: '+251115000000',
          to_number: '+251911000000',
          contact_id: null,
          contact_name: 'Abebe',
          user_id: null,
          user_name: 'Agent 1',
          queue_id: null,
          queue_name: null,
          source_model: null,
          source_id: null,
          channel: 'voip',
          status: 'answered',
          outcome: 'completed',
          started_at: '2026-12-27T10:00:00Z',
          answered_at: null,
          ended_at: null,
          wait_seconds: 2,
          duration_seconds: 45,
          notes: null,
          recording_id: null,
        },
      ],
      meta: { total: 1, page: 1, limit: 40 },
    },
    isLoading: false,
  }),
  useCreateCall: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateCall: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteCall: () => ({ mutate: vi.fn() }),
  useContactCenterBoard: () => ({
    data: {
      agents: [],
      waiting_calls: [],
      today: { answered_today: 3, missed_today: 1, abandoned_today: 0, avg_wait_seconds: 4, avg_handle_seconds: 50 },
    },
  }),
  useVoipCallbacks: () => ({ data: [] }),
  useSetAgentState: () => ({ mutateAsync: vi.fn() }),
  useCreateCallback: () => ({ mutateAsync: vi.fn() }),
  useUpdateCallback: () => ({ mutate: vi.fn() }),
  useVoipReports: () => ({
    data: {
      summary: { total_calls: 4, answered_calls: 3, missed_calls: 1, inbound_calls: 2, outbound_calls: 2, avg_handle_seconds: 50, avg_wait_seconds: 4 },
      by_day: [],
      by_user: [],
      by_contact: [],
    },
    isLoading: false,
  }),
  useVoipSettings: () => ({ data: MOCK_SETTINGS }),
  useVoipNumbers: () => ({ data: EMPTY_ARRAY }),
  useVoipExtensions: () => ({ data: EMPTY_ARRAY }),
  useVoipQueues: () => ({ data: EMPTY_ARRAY }),
  useUpdateVoipSettings: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useTestVoipConnection: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCreateVoipNumber: () => ({ mutateAsync: vi.fn() }),
  useDeleteVoipNumber: () => ({ mutate: vi.fn() }),
  useCreateVoipQueue: () => ({ mutateAsync: vi.fn() }),
  dispatchSoftphoneDial: vi.fn(),
}));

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient();
  return <QueryClientProvider client={qc}>{ui}</QueryClientProvider>;
}

describe('VoIP Pages', () => {
  it('renders VoipCallsPage with call row', () => {
    render(wrap(<VoipCallsPage />));
    expect(screen.getByText('Call Log')).toBeInTheDocument();
    expect(screen.getByText('Abebe')).toBeInTheDocument();
  });

  it('renders VoipContactCenterPage with KPIs', () => {
    render(wrap(<VoipContactCenterPage />));
    expect(screen.getByText('Contact Center')).toBeInTheDocument();
    expect(screen.getByText('Scheduled Callbacks')).toBeInTheDocument();
  });

  it('renders VoipReportsPage with summary', () => {
    render(wrap(<VoipReportsPage />));
    expect(screen.getByText('VoIP & Contact Center Reports')).toBeInTheDocument();
    expect(screen.getByText('Total Calls')).toBeInTheDocument();
  });

  it('renders VoipSettingsPage with provider settings', () => {
    render(wrap(<VoipSettingsPage />));
    expect(screen.getByText('VoIP & PBX Settings')).toBeInTheDocument();
    expect(screen.getByText('Company Numbers (DIDs)')).toBeInTheDocument();
  });
});
