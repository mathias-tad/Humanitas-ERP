import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';

const apiRequest = vi.fn(async () => ({ data: [], meta: { total: 0 } }));
vi.mock('@/lib/api', () => ({ apiRequest: (...a: unknown[]) => apiRequest(...(a as [])) }));

import { useSoftphoneCredentials, useVoipCalls } from './useVoip';

/** VoIP requests go through the shared API client, which sends the sign-in cookie (403 "User not authenticated" before). */
describe('useVoip', () => {
  const wrap = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
  );

  it('loads the call list and the softphone login through the shared API client', async () => {
    renderHook(() => useVoipCalls({ page: 1, limit: 8 }), { wrapper: wrap });
    renderHook(() => useSoftphoneCredentials(true), { wrapper: wrap });
    await waitFor(() => expect(apiRequest).toHaveBeenCalledTimes(2));
    const paths = apiRequest.mock.calls.map((c) => (c as unknown[])[0]);
    expect(paths).toContain('/voip/calls?page=1&limit=8');
    expect(paths).toContain('/voip/softphone/credentials');
  });
});
