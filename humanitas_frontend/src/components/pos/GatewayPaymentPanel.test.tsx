import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PinPadDialog } from './PinPadDialog';

const confirm = vi.fn(async (v: { transactionId: string; gateway_ref?: string }) => ({ id: v.transactionId, status: 'confirmed', gateway_ref: v.gateway_ref }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/hooks/usePOS', () => ({
  useInitiateTelebirrPayment: () => ({ mutateAsync: vi.fn(async () => ({ id: 't1', status: 'pending', amount: 50, out_trade_no: 'POS-1' })), isPending: false }),
  useInitiateCardTerminalPayment: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useConfirmGatewayPayment: () => ({ mutateAsync: confirm, isPending: false }),
  useCancelGatewayPayment: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { GatewayPaymentPanel } from './GatewayPaymentPanel';

describe('Telebirr and card payments at the register', () => {
  it('records a Telebirr payment only with its transaction ID', async () => {
    const onTx = vi.fn();
    render(<GatewayPaymentPanel kind="telebirr" paymentMethodId="pm1" amount={50} shortCode="123456"
      tx={{ id: 't1', status: 'pending', amount: 50, out_trade_no: 'POS-1' } as never} onTx={onTx} />);
    const record = screen.getByRole('button', { name: /Record payment/ }) as HTMLButtonElement;
    expect(record.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Telebirr transaction ID'), { target: { value: 'TB12345678' } });
    fireEvent.click(record);
    await waitFor(() => expect(confirm).toHaveBeenCalledWith({ transactionId: 't1', gateway_ref: 'TB12345678' }));
  });

  it('tells the cashier where the customer pays before it starts', () => {
    render(<GatewayPaymentPanel kind="telebirr" paymentMethodId="pm1" amount={50} shortCode="123456" tx={null} onTx={vi.fn()} />);
    expect(screen.getByText(/to merchant short code 123456 in the Telebirr app/)).toBeTruthy();
  });
});

describe('Switching cashier', () => {
  it('needs the cashier picked as well as the PIN', () => {
    const onSubmit = vi.fn();
    render(<PinPadDialog open onOpenChange={() => undefined} onSubmit={onSubmit} cashiers={[{ id: 'u2', full_name: 'Abebe' }]} />);
    for (const d of ['4', '7', '1', '2']) fireEvent.click(screen.getByRole('button', { name: d }));
    expect((screen.getByRole('button', { name: /Switch User/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
