import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getAuthHeaders } from '@/context/AuthContext';

function scopeKey(): [string, string] {
  if (typeof window === 'undefined') return ['all', 'all'];
  return [
    localStorage.getItem('active_company_id') || 'all',
    localStorage.getItem('active_branch_id') || 'all',
  ];
}

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3002/api/v1';

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.message || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export interface VoipSettings {
  id: string | null;
  enabled: boolean;
  provider: 'sip_webrtc' | 'twilio' | 'africas_talking';
  wss_url: string | null;
  sip_domain: string | null;
  outbound_proxy: string | null;
  ice_servers: unknown[];
  account_sid: string | null;
  has_api_key: boolean;
  has_api_secret: boolean;
  has_webhook_secret: boolean;
  default_caller_id: string | null;
  caller_id_rules: Array<{ branch_id?: string | null; queue_id?: string | null; prefix?: string | null; caller_id: string }>;
  recording_policy: 'off' | 'all' | 'on_demand';
  consent_announcement: boolean;
  consent_audio_url: string | null;
  recording_retention_days: number;
  business_hours: Record<string, { start?: string; end?: string; enabled?: boolean }>;
  encryption_available: boolean;
}

export interface VoipCallRow {
  id: string;
  direction: 'inbound' | 'outbound';
  from_number: string;
  to_number: string;
  contact_id: string | null;
  contact_name: string | null;
  user_id: string | null;
  user_name: string | null;
  queue_id: string | null;
  queue_name: string | null;
  source_model: string | null;
  source_id: string | null;
  channel: 'voip' | 'cellular_call' | 'manual';
  status: 'ringing' | 'in_progress' | 'answered' | 'missed' | 'abandoned' | 'voicemail' | 'failed';
  outcome: string | null;
  started_at: string;
  answered_at: string | null;
  ended_at: string | null;
  wait_seconds: number;
  duration_seconds: number;
  notes: string | null;
  recording_id: string | null;
}

export interface SoftphoneCredentials {
  enabled: boolean;
  registered: boolean;
  provider?: string;
  wss_url?: string | null;
  sip_domain?: string | null;
  ice_servers?: unknown[];
  extension?: string | null;
  display_name?: string | null;
  sip_username?: string | null;
  sip_password?: string | null;
  dnd?: boolean;
  phone_companion_enabled?: boolean;
}

export function useVoipSettings() {
  return useQuery({
    queryKey: ['voip', 'settings', ...scopeKey()],
    queryFn: () => apiFetch<VoipSettings>('/voip/settings'),
  });
}

export function useUpdateVoipSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<VoipSettings>('/voip/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip'] }),
  });
}

export function useTestVoipConnection() {
  return useMutation({
    mutationFn: () =>
      apiFetch<{ ok: boolean; detail: string }>('/voip/settings/test', {
        method: 'POST',
      }),
  });
}

export function useVoipNumbers() {
  return useQuery({
    queryKey: ['voip', 'numbers', ...scopeKey()],
    queryFn: () => apiFetch<Array<Record<string, any>>>('/voip/numbers'),
  });
}

export function useCreateVoipNumber() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/voip/numbers', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'numbers'] }),
  });
}

export function useDeleteVoipNumber() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/voip/numbers/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'numbers'] }),
  });
}

export function useVoipExtensions() {
  return useQuery({
    queryKey: ['voip', 'extensions', ...scopeKey()],
    queryFn: () => apiFetch<Array<Record<string, any>>>('/voip/extensions'),
  });
}

export function useUpsertVoipExtension() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/voip/extensions', { method: 'PUT', body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip'] }),
  });
}

export function useSoftphoneCredentials(enabled = true) {
  return useQuery({
    queryKey: ['voip', 'softphone-credentials', ...scopeKey()],
    queryFn: () => apiFetch<SoftphoneCredentials>('/voip/softphone/credentials'),
    enabled,
  });
}

export function useVoipQueues() {
  return useQuery({
    queryKey: ['voip', 'queues', ...scopeKey()],
    queryFn: () => apiFetch<Array<Record<string, any>>>('/voip/queues'),
  });
}

export function useCreateVoipQueue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/voip/queues', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'queues'] }),
  });
}

export function useVoipRingGroups() {
  return useQuery({
    queryKey: ['voip', 'ring-groups', ...scopeKey()],
    queryFn: () => apiFetch<Array<Record<string, any>>>('/voip/ring-groups'),
  });
}

export function useCreateVoipRingGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/voip/ring-groups', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'ring-groups'] }),
  });
}

export function useVoipCalls(params: Record<string, string | number | undefined>) {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  }
  const queryStr = qs.toString();
  return useQuery({
    queryKey: ['voip', 'calls', queryStr, ...scopeKey()],
    queryFn: () =>
      apiFetch<{ data: VoipCallRow[]; meta: { total: number; page: number; limit: number } }>(
        `/voip/calls${queryStr ? `?${queryStr}` : ''}`,
      ),
  });
}

export function useCreateCall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<VoipCallRow>('/voip/calls', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip'] }),
  });
}

export function useUpdateCall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: string } & Record<string, unknown>) =>
      apiFetch<VoipCallRow>(`/voip/calls/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip'] }),
  });
}

export function useDeleteCall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/voip/calls/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip'] }),
  });
}

export function useSetAgentState() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (state: 'available' | 'busy' | 'wrap_up' | 'offline') =>
      apiFetch('/voip/agent-state', { method: 'POST', body: JSON.stringify({ state }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'board'] }),
  });
}

export function useContactCenterBoard() {
  return useQuery({
    queryKey: ['voip', 'board', ...scopeKey()],
    queryFn: () =>
      apiFetch<{
        agents: Array<Record<string, any>>;
        waiting_calls: VoipCallRow[];
        today: {
          answered_today: number;
          missed_today: number;
          abandoned_today: number;
          avg_wait_seconds: number;
          avg_handle_seconds: number;
        };
      }>('/voip/contact-center/board'),
  });
}

export function useVoipCallbacks(status?: string) {
  return useQuery({
    queryKey: ['voip', 'callbacks', status ?? '', ...scopeKey()],
    queryFn: () =>
      apiFetch<Array<Record<string, any>>>(`/voip/callbacks${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  });
}

export function useCreateCallback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/voip/callbacks', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'callbacks'] }),
  });
}

export function useUpdateCallback() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: { id: string } & Record<string, unknown>) =>
      apiFetch(`/voip/callbacks/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'callbacks'] }),
  });
}

export function useVoipReports(from?: string, to?: string) {
  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  const str = qs.toString();
  return useQuery({
    queryKey: ['voip', 'reports', str, ...scopeKey()],
    queryFn: () =>
      apiFetch<{
        summary: Record<string, number>;
        by_day: Array<Record<string, any>>;
        by_user: Array<Record<string, any>>;
        by_contact: Array<Record<string, any>>;
      }>(`/voip/reports${str ? `?${str}` : ''}`),
  });
}

export function dispatchSoftphoneDial(input: {
  phone: string;
  contactId?: string | null;
  sourceModel?: string;
  sourceId?: string;
}) {
  window.dispatchEvent(new CustomEvent('voip:dial', { detail: input }));
}
