import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const post = vi.fn(async () => ({ channel: 'sms', sent_to: '*******000', expires_at: '2027-01-01T10:00:00Z' }));
vi.mock('@/lib/api', () => ({ api: { post: (...a: unknown[]) => (post as (...x: unknown[]) => unknown)(...a) } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { CredentialCodeDialog } from './CredentialCodeDialog';
import { errorCode } from '@/lib/errors';

const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe('Code before changing MoR credentials', () => {
  it('sends the code by SMS and confirms only a 6-digit code', async () => {
    const onConfirm = vi.fn();
    wrap(<CredentialCodeDialog open message="Changing client_secret needs a one-time code" onConfirm={onConfirm} onClose={() => undefined} />);
    expect(screen.getByText(/Changing client_secret needs a one-time code/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Send code by SMS/ }));
    await waitFor(() => expect(post).toHaveBeenCalledWith('/invoicing/e-invoicing/settings/credential-code', { channel: 'sms' }));
    expect(await screen.findByText('Sent to *******000.')).toBeTruthy();
    const confirm = screen.getByRole('button', { name: 'Confirm' });
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '12a34' } });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '123456' } });
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledWith('123456');
  });

  it('reads the server error code from an API error', () => {
    expect(errorCode(Object.assign(new Error('x'), { code: 'verification_required' }))).toBe('verification_required');
    expect(errorCode(new Error('x'))).toBeUndefined();
  });
});
