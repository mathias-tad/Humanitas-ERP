import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mutateAsync = vi.fn(async () => ({}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, hasPermission: () => true }) }));
vi.mock('./CrmCommon', () => ({ UserSelect: () => <span>me</span> }));
vi.mock('@/hooks/useCrm', async (orig) => ({
  ...(await orig<typeof import('@/hooks/useCrm')>()),
  useSaveActivity: () => ({ mutateAsync, isPending: false }),
}));

import { ActivityDialog } from './ActivitiesPanel';

describe('Activity dialog', () => {
  it('logs an email activity with from, recipients and subject, and no reminder by default', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ActivityDialog open onClose={() => undefined} related={{ type: 'contact', id: 'c1', name: 'Acme' }}
          initial={{ activity_type: 'email' } as never} />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText('Subject *'), { target: { value: 'Sent the price list' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: 'sales@example.com' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: 'a@example.com, b@example.com' } });
    fireEvent.change(screen.getByLabelText('Email subject'), { target: { value: 'Price list 2027' } });
    fireEvent.click(screen.getByRole('button', { name: /Plan/ }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    const input = (mutateAsync.mock.calls[0] as unknown as [{ input: Record<string, unknown> }])[0].input;
    expect(input).toMatchObject({
      activity_type: 'email', email_from: 'sales@example.com', email_to: 'a@example.com, b@example.com',
      email_subject: 'Price list 2027', reminder_minutes: null, related_type: 'contact', related_id: 'c1',
    });
  });

  it('hides the email fields for other activity types', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ActivityDialog open onClose={() => undefined} initial={{ activity_type: 'call' } as never} />
      </QueryClientProvider>,
    );
    expect(screen.queryByLabelText('Email subject')).toBeNull();
  });
});
