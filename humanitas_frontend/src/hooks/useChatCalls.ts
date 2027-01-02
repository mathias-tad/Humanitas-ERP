import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api';

function scopeKey(): [string, string] {
  if (typeof window === 'undefined') return ['all', 'all'];
  return [
    localStorage.getItem('active_company_id') || 'all',
    localStorage.getItem('active_branch_id') || 'all',
  ];
}

export interface CallHistoryRow {
  id: string;
  conversation_id: string;
  conversation_title: string | null;
  conversation_type: string | null;
  started_by: string;
  started_by_name: string | null;
  kind: 'audio' | 'video';
  state: 'ringing' | 'active' | 'ended';
  end_reason: string | null;
  duration_seconds: number | null;
  source_model: string | null;
  source_id: string | null;
  e2ee_enabled?: boolean;
  created_at: string;
  answered_at: string | null;
  ended_at: string | null;
}

export interface CallHistoryResponse {
  data: CallHistoryRow[];
  meta: { total: number; page: number; limit: number };
}

export interface CallMeetingRow {
  id: string;
  title: string;
  conversation_id: string | null;
  source_model: string | null;
  source_id: string | null;
  scheduled_for: string;
  duration_minutes: number;
  join_token: string;
  join_url?: string;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
}

export interface CreateMeetingInput {
  title: string;
  conversation_id?: string | null;
  source_model?: string | null;
  source_id?: string | null;
  scheduled_for: string;
  duration_minutes?: number;
}

export interface CreateGuestLinkInput {
  conversation_id?: string | null;
  call_id?: string | null;
  expires_in_hours?: number;
  pin?: string | null;
}

export interface CreateGuestLinkResult {
  id: string;
  conversation_id: string | null;
  call_id: string | null;
  token: string;
  requires_pin: boolean;
  expires_at: string;
  url: string;
}

export function useCallHistory(filters: { kind?: string; end_reason?: string; limit?: number } = {}) {
  const limit = filters.limit ?? 25;
  return useInfiniteQuery<CallHistoryResponse>({
    queryKey: ['messaging', 'calls', 'history', filters.kind ?? 'all', filters.end_reason ?? 'all', ...scopeKey()],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const qs = new URLSearchParams({
        page: String(pageParam),
        limit: String(limit),
      });
      if (filters.kind && filters.kind !== 'all') qs.set('kind', filters.kind);
      if (filters.end_reason && filters.end_reason !== 'all') qs.set('end_reason', filters.end_reason);
      return apiRequest<CallHistoryResponse>(`/messaging/calls/history?${qs.toString()}`);
    },
    getNextPageParam: (last) => {
      const loaded = last.meta.page * last.meta.limit;
      return loaded < last.meta.total ? last.meta.page + 1 : undefined;
    },
  });
}

export function useCallMeetings() {
  return useQuery<CallMeetingRow[]>({
    queryKey: ['messaging', 'calls', 'meetings', ...scopeKey()],
    queryFn: () => apiRequest<CallMeetingRow[]>('/messaging/calls/meetings'),
  });
}

export function useCreateMeeting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateMeetingInput) =>
      apiRequest<CallMeetingRow & { join_url: string }>('/messaging/calls/meetings', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['messaging', 'calls', 'meetings'] });
    },
  });
}

export function useCreateGuestLink() {
  return useMutation({
    mutationFn: (body: CreateGuestLinkInput) =>
      apiRequest<CreateGuestLinkResult>('/messaging/calls/guest-links', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
  });
}
