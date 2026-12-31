import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api';

function scopeKey(): [string, string] {
  if (typeof window === 'undefined') return ['all', 'all'];
  return [
    localStorage.getItem('active_company_id') || 'all',
    localStorage.getItem('active_branch_id') || 'all',
  ];
}


/** Through the shared API client: sends the sign-in cookie, the tenant/company headers, and refreshes an expired session. */
function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  return apiRequest<T>(path, init);
}

export interface VoipSettings {
  id: string | null;
  enabled: boolean;
  provider:
    | 'sip_webrtc'
    | 'twilio'
    | 'africas_talking'
    | 'telnyx'
    | 'vonage'
    | 'gsm_gateway'
    | 'ethio_telecom_sip'
    | 'safaricom_sip'
    | 'pbx_connector';
  wss_url: string | null;
  sip_domain: string | null;
  outbound_proxy: string | null;
  ice_servers: unknown[];
  account_sid: string | null;
  has_api_key: boolean;
  has_api_secret: boolean;
  has_webhook_secret: boolean;
  telnyx_public_key?: string | null;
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

export interface CompanionPairing {
  id: string;
  device_name: string;
  platform: 'android' | 'ios';
  wifi_only_upload: boolean;
  battery_saver_upload: boolean;
  default_phone_app: boolean;
  auto_import_recordings: boolean;
  paired_at: string | null;
  last_seen_at: string | null;
  is_active: boolean;
}

export function useCompanionPairings(enabled = true) {
  return useQuery({
    queryKey: ['voip', 'companion', 'pairings', ...scopeKey()],
    queryFn: () => apiFetch<CompanionPairing[]>('/voip/companion/pairing'),
    enabled,
  });
}

export function useStartCompanionPairing() {
  return useMutation({
    mutationFn: () =>
      apiFetch<{ id: string; pairing_code: string; expires_at: string; qr_payload: string }>(
        '/voip/companion/pairing/start',
        { method: 'POST', body: JSON.stringify({}) },
      ),
  });
}

export function useRemoveCompanionPairing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/voip/companion/pairing/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'companion'] }),
  });
}

export function useDialOnPairedPhone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      phone_number: string;
      contact_id?: string | null;
      source_model?: string | null;
      source_id?: string | null;
      device_id?: string | null;
    }) =>
      apiFetch<{ ok: boolean; call_id: string; phone_number: string; device_name: string }>(
        '/voip/companion/dial-on-phone',
        { method: 'POST', body: JSON.stringify(payload) },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'calls'] }),
  });
}

// ── PBX: IVRs, Voicemails & GSM Setup (Stage 2) ───────────────────────────────

export interface VoipIvr {
  id: string;
  name: string;
  default_language: string;
  prompts: Record<string, string>;
  nodes: Array<{ dtmf: string; label: string; action: string; target?: string }>;
  respect_ethiopian_holidays: boolean;
  is_active: boolean;
}

export function useVoipIvrs() {
  return useQuery({
    queryKey: ['voip', 'ivrs', ...scopeKey()],
    queryFn: () => apiFetch<VoipIvr[]>('/voip/ivrs'),
  });
}

export function useCreateVoipIvr() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<VoipIvr>('/voip/ivrs', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'ivrs'] }),
  });
}

export function useDeleteVoipIvr() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/voip/ivrs/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'ivrs'] }),
  });
}

export function useVoipVoicemails() {
  return useQuery({
    queryKey: ['voip', 'voicemails', ...scopeKey()],
    queryFn: () => apiFetch<Array<Record<string, any>>>('/voip/voicemails'),
  });
}

export function useMarkVoicemailRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/voip/voicemails/${id}/read`, { method: 'PATCH', body: '{}' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'voicemails'] }),
  });
}

export function useGsmSetupSteps(enabled = true) {
  return useQuery({
    queryKey: ['voip', 'gsm-setup'],
    queryFn: () => apiFetch<{ supported_gateways: string[]; steps: string[] }>('/voip/gsm/setup-steps'),
    enabled,
  });
}

// ── LCR Routes & SMS/WhatsApp (Stage 3) ──────────────────────────────────────

export function useVoipLcrRoutes() {
  return useQuery({
    queryKey: ['voip', 'lcr-routes', ...scopeKey()],
    queryFn: () => apiFetch<Array<Record<string, any>>>('/voip/lcr-routes'),
  });
}

export function useCreateVoipLcrRoute() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/voip/lcr-routes', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'lcr-routes'] }),
  });
}

export function useDeleteVoipLcrRoute() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch(`/voip/lcr-routes/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'lcr-routes'] }),
  });
}

export function useSendVoipMessage() {
  return useMutation({
    mutationFn: (payload: {
      channel: 'sms' | 'whatsapp';
      to_number: string;
      from_number?: string;
      message: string;
      contact_id?: string | null;
    }) => apiFetch('/voip/messages/send', { method: 'POST', body: JSON.stringify(payload) }),
  });
}

// ── Contact Center: Wallboard, Monitor, Campaigns, DNC, Wrap-up (Stage 5) ────

export function useVoipWallboard() {
  return useQuery({
    queryKey: ['voip', 'wallboard', ...scopeKey()],
    queryFn: () =>
      apiFetch<{
        sla_percent: number;
        longest_waiting_seconds: number;
        agent_counts: Record<string, number>;
        agents: Array<Record<string, any>>;
        waiting_calls: VoipCallRow[];
        today: Record<string, number>;
      }>('/voip/contact-center/wallboard'),
  });
}

export function useMonitorCall() {
  return useMutation({
    mutationFn: ({ id, mode }: { id: string; mode: 'listen' | 'whisper' | 'barge' }) =>
      apiFetch(`/voip/calls/${id}/monitor`, { method: 'POST', body: JSON.stringify({ mode }) }),
  });
}

export function useVoipCampaigns() {
  return useQuery({
    queryKey: ['voip', 'campaigns', ...scopeKey()],
    queryFn: () => apiFetch<Array<Record<string, any>>>('/voip/campaigns'),
  });
}

export function useCreateVoipCampaign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch('/voip/campaigns', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'campaigns'] }),
  });
}

export function useDialNextCampaignLead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ done: boolean; dnc_skipped?: boolean; call?: VoipCallRow | null }>(
        `/voip/campaigns/${id}/dial-next`,
        { method: 'POST', body: '{}' },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip'] }),
  });
}

export function useVoipDnc() {
  return useQuery({
    queryKey: ['voip', 'dnc', ...scopeKey()],
    queryFn: () => apiFetch<Array<Record<string, any>>>('/voip/dnc'),
  });
}

export function useAddVoipDnc() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { phone_number: string; reason?: string }) =>
      apiFetch('/voip/dnc', { method: 'POST', body: JSON.stringify(payload) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['voip', 'dnc'] }),
  });
}

export function useVoipWrapUpCodes() {
  return useQuery({
    queryKey: ['voip', 'wrap-up-codes', ...scopeKey()],
    queryFn: () => apiFetch<Array<Record<string, any>>>('/voip/wrap-up-codes'),
  });
}

// ── Analytics & Metering (Stage 7) ────────────────────────────────────────────

export function useVoipMetering(from?: string, to?: string) {
  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  const str = qs.toString();
  return useQuery({
    queryKey: ['voip', 'metering', str, ...scopeKey()],
    queryFn: () =>
      apiFetch<{
        by_provider: Array<{ provider: string; calls: number; minutes: number; total_cost: number; ai_minutes: number }>;
        total_minutes: number;
        total_ai_minutes: number;
        total_cost: number;
        recording_count: number;
        recording_bytes: number;
      }>(`/voip/reports/metering${str ? `?${str}` : ''}`),
  });
}

export function useVoipExtendedKpis(from?: string, to?: string) {
  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  const str = qs.toString();
  return useQuery({
    queryKey: ['voip', 'kpis', str, ...scopeKey()],
    queryFn: () =>
      apiFetch<{ fcr_percent: number; abandonment_percent: number; answered: number; abandoned: number; total: number }>(
        `/voip/reports/kpis${str ? `?${str}` : ''}`,
      ),
  });
}
