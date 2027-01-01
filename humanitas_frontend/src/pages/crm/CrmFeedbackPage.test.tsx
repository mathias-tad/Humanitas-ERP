import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';

const mutate = vi.fn();
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }) }));
vi.mock('@/components/platform/EntityPicker', () => ({
  EntityPicker: ({ id, onChange }: { id?: string; onChange: (v: string | null) => void }) => (
    <button id={id} type="button" onClick={() => onChange('c1')}>pick customer</button>
  ),
}));
vi.mock('@/hooks/useCrm', async (orig) => ({
  ...(await orig<typeof import('@/hooks/useCrm')>()),
  useInfiniteFeedback: () => ({
    rows: [{ id: 'f1', feedback_type: 'nps', score: 9, comment: 'Great service', contact_name: 'Acme', created_at: '2026-12-01T00:00:00Z' }],
    total: 1, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), isLoading: false,
  }),
  useFeedbackSummary: () => ({ data: { byType: [], overall: { total: 4, avg_score: 7.5, scored: 4, promoters: 2, passives: 1, detractors: 1, nps: 25 } } }),
  useDeleteFeedback: () => ({ mutate: vi.fn(), isPending: false }),
  useSubmitFeedback: () => ({ mutate, isPending: false }),
}));

import CrmFeedbackPage from './CrmFeedbackPage';

const wrap = (ui: ReactNode) => render(<QueryClientProvider client={new QueryClient()}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>);

describe('CRM feedback page', () => {
  it('shows the NPS summary and the feedback list', () => {
    wrap(<CrmFeedbackPage />);
    expect(screen.getByText('25')).toBeTruthy();
    expect(screen.getByText('2 / 1')).toBeTruthy();
    expect(screen.getByText('Great service')).toBeTruthy();
  });

  it('submits a 0 to 10 score linked to the chosen customer', () => {
    wrap(<CrmFeedbackPage />);
    fireEvent.click(screen.getByRole('button', { name: /Submit Feedback/ }));
    fireEvent.change(screen.getByLabelText('Score (0–10)'), { target: { value: '0' } });
    fireEvent.click(screen.getByText('pick customer'));
    fireEvent.click(screen.getByRole('button', { name: /^\s*Submit$/ }));
    expect(mutate).toHaveBeenCalledWith(expect.objectContaining({ score: 0, contact_id: 'c1' }), expect.anything());
  });
});
