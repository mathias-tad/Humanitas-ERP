import { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, Loader2, Smartphone, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  useCancelGatewayPayment, useConfirmGatewayPayment, useInitiateCardTerminalPayment, useInitiateTelebirrPayment,
  type GatewayTransaction,
} from '@/hooks/usePOS';
import { errorMessage } from '@/lib/errors';

const money = (n: number) => Number(n ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Telebirr and card payments at the register. The customer pays the merchant short code in the
 * Telebirr app, or the card is charged on the card terminal; the cashier then types the Telebirr
 * transaction ID or the terminal's approval code, so every such payment has a reference to check.
 */
export function GatewayPaymentPanel({ kind, paymentMethodId, amount, shortCode, tx, onTx }: {
  kind: 'telebirr' | 'card';
  paymentMethodId: string;
  amount: number;
  shortCode?: string | null;
  tx: GatewayTransaction | null;
  onTx: (tx: GatewayTransaction | null) => void;
}) {
  const initTelebirr = useInitiateTelebirrPayment();
  const initCard = useInitiateCardTerminalPayment();
  const confirm = useConfirmGatewayPayment();
  const cancel = useCancelGatewayPayment();
  const [ref, setRef] = useState('');
  useEffect(() => { setRef(''); }, [tx?.id]);

  const open = !tx || ['cancelled', 'expired', 'failed'].includes(tx.status);
  const start = async () => {
    if (amount <= 0) { toast.error('Enter a payment amount first'); return; }
    try {
      const init = kind === 'telebirr' ? initTelebirr : initCard;
      onTx(await init.mutateAsync({ payment_method_id: paymentMethodId, amount }));
    } catch (e) { toast.error(errorMessage(e)); }
  };
  const starting = initTelebirr.isPending || initCard.isPending;
  const Icon = kind === 'telebirr' ? Smartphone : CreditCard;
  const refLabel = kind === 'telebirr' ? 'Telebirr transaction ID' : 'Approval code';

  return (
    <div className="space-y-3 rounded-xl border-2 border-primary/20 bg-card p-4">
      {open ? (
        <div className="space-y-2 text-center">
          <Icon className="mx-auto h-10 w-10 text-primary" />
          <p className="text-sm text-muted-foreground">
            {kind === 'telebirr'
              ? `The customer pays ${money(amount)} ETB${shortCode ? ` to merchant short code ${shortCode}` : ''} in the Telebirr app.`
              : `Charge ${money(amount)} ETB on the card terminal.`}
          </p>
          <Button className="w-full" onClick={start} disabled={starting || amount <= 0}>
            {starting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {kind === 'telebirr' ? 'Start Telebirr payment' : 'Start card payment'}
          </Button>
          {tx?.status === 'expired' && <p className="text-xs text-muted-foreground">The last one expired; start again.</p>}
        </div>
      ) : tx.status === 'confirmed' ? (
        <div className="space-y-1 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
          <p className="font-semibold">{kind === 'telebirr' ? 'Telebirr payment recorded' : 'Card payment recorded'}</p>
          {tx.gateway_ref && <p className="font-mono text-xs text-muted-foreground">Ref: {tx.gateway_ref}</p>}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">{money(tx.amount)} ETB</p>
            <Badge variant="outline">Waiting for the payment</Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {kind === 'telebirr'
              ? `When the customer's Telebirr confirmation shows the payment${shortCode ? ` to ${shortCode}` : ''}, type its transaction ID.`
              : 'When the terminal approves the card, type the approval code from its slip.'}
            {' '}Our reference: <span className="font-mono">{tx.out_trade_no}</span>
          </p>
          <div className="space-y-1.5">
            <Label htmlFor={`gw-ref-${tx.id}`}>{refLabel}</Label>
            <Input id={`gw-ref-${tx.id}`} value={ref} onChange={(e) => setRef(e.target.value)} autoComplete="off" />
          </div>
          <div className="flex gap-2">
            <Button className="flex-1" disabled={ref.trim().length < 4 || confirm.isPending}
              onClick={async () => {
                try { onTx(await confirm.mutateAsync({ transactionId: tx.id, gateway_ref: ref.trim() })); toast.success('Payment recorded'); }
                catch (e) { toast.error(errorMessage(e)); }
              }}>
              {confirm.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Record payment
            </Button>
            <Button variant="outline" size="icon" aria-label="Cancel this payment" title="Cancel this payment" disabled={cancel.isPending}
              onClick={async () => { try { onTx(await cancel.mutateAsync(tx.id)); } catch (e) { toast.error(errorMessage(e)); } }}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
