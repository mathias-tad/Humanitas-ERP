import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Printer, RefreshCw, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { money } from '@/lib/printFormat';
import { useCompanySettings } from '@/hooks/useSettings';
import {
  fetchPosOrder, useMarkReceiptPrinted, useMorPendingOrders, useRetryPosBridges, type PosConfig, type PosOrder,
} from '@/hooks/usePOS';
import PosReceipt, { type ReceiptData } from './PosReceipt';
import { printReceiptNode, receiptDataFromOrder } from './posReceiptData';

const time = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/**
 * Sales of this session whose final receipt waits for MoR (featureslist §39, Offline Resilience):
 * the POS keeps selling while MoR does not answer; here the cashier sees what is still waiting and
 * why, and prints the final receipt once MoR gave the IRN (accreditation 5.1.1.3).
 */
export function MorPendingDialog({ open, onOpenChange, sessionId, config }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: string | undefined;
  config: PosConfig | null | undefined;
}) {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const pending = useMorPendingOrders(sessionId, true);
  const markPrinted = useMarkReceiptPrinted();
  const retry = useRetryPosBridges();
  const company = useCompanySettings().settingsQuery.data;
  const [printData, setPrintData] = useState<ReceiptData | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const printRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (printData && printRef.current) {
      printReceiptNode(printRef.current);
      setPrintData(null);
    }
  }, [printData]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['pos', 'orders'] });

  async function print(o: PosOrder) {
    setBusyId(o.id);
    try {
      const mark = await markPrinted.mutateAsync(o.id);
      const full = await fetchPosOrder(o.id);
      setPrintData(receiptDataFromOrder(full, company, config, mark.copy));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  }

  async function sendToMor(o: PosOrder) {
    if (!o.invoice_id) return;
    setBusyId(o.id);
    try {
      await api.post(`/invoicing/invoices/${o.invoice_id}/einvoice/send`, {});
      toast.success(`${o.name} sent to MoR`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
      refresh();
    }
  }

  async function retryInvoice(o: PosOrder) {
    setBusyId(o.id);
    try {
      await retry.mutateAsync(o.id);
      toast.success(`Trying ${o.name} again`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusyId(null);
      refresh();
    }
  }

  const waiting = pending.data?.waiting ?? [];
  const ready = pending.data?.ready ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Receipts waiting for MoR</DialogTitle>
          <DialogDescription>
            Sales go on while MoR does not answer. A final receipt is printed only once MoR has registered the sale and given it an IRN.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] space-y-4 overflow-y-auto">
          <section>
            <h3 className="mb-2 text-sm font-semibold">Registered, receipt not printed yet ({ready.length})</h3>
            {ready.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing to print.</p>
            ) : (
              <ul className="divide-y rounded-md border">
                {ready.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3 p-2 text-sm">
                    <div className="min-w-0">
                      <div className="font-medium">{o.name} <span className="text-muted-foreground">· {time(o.date_order)}</span></div>
                      <div className="truncate font-mono text-xs text-muted-foreground">IRN {o.irn}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="tabular-nums">{money(Number(o.amount_total))} ETB</span>
                      <Button size="sm" onClick={() => print(o)} disabled={busyId === o.id}>
                        <Printer className="mr-1 h-4 w-4" /> Print receipt
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="mb-2 text-sm font-semibold">Waiting for MoR ({waiting.length})</h3>
            {waiting.length === 0 ? (
              <p className="text-sm text-muted-foreground">Every sale of this session is registered with MoR.</p>
            ) : (
              <ul className="divide-y rounded-md border">
                {waiting.map((o) => {
                  const refused = o.mor_status === 'refused' || o.mor_status === 'failed' || o.invoice_status === 'failed';
                  return (
                    <li key={o.id} className="flex items-center justify-between gap-3 p-2 text-sm">
                      <div className="min-w-0">
                        <div className="font-medium">
                          {o.name} <span className="text-muted-foreground">· {time(o.date_order)}</span>
                          {o.invoice_name && <span className="text-muted-foreground"> · {o.invoice_name}</span>}
                        </div>
                        <div className={refused ? 'text-xs text-destructive' : 'text-xs text-warning-foreground'}>{o.mor_label}</div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="tabular-nums">{money(Number(o.amount_total))} ETB</span>
                        {o.mor_status === 'ready' && o.invoice_id && hasPermission('send_einvoices') && (
                          <Button size="sm" variant="outline" onClick={() => sendToMor(o)} disabled={busyId === o.id}>
                            <Send className="mr-1 h-4 w-4" /> Send to MoR
                          </Button>
                        )}
                        {o.invoice_status === 'failed' && hasPermission('edit_pos_orders') && (
                          <Button size="sm" variant="outline" onClick={() => retryInvoice(o)} disabled={busyId === o.id}>
                            <RefreshCw className="mr-1 h-4 w-4" /> Retry invoice
                          </Button>
                        )}
                        {!refused && o.mor_status !== 'ready' && <Badge variant="outline">Automatic</Badge>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        {printData && (
          <div className="hidden">
            <PosReceipt ref={printRef} data={printData} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
