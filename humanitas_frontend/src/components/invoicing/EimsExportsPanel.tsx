import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { downloadEimsAuditExport, downloadTaxpayerDataExport } from '@/hooks/useInvoicing';

const today = () => new Date().toISOString().slice(0, 10);
const yearStart = () => `${new Date().getFullYear()}-01-01`;

/** E-invoicing exports: for MoR auditors (a period) and the company's whole data set. */
export function EimsExportsPanel({ retentionYears }: { retentionYears: number }) {
  const { hasPermission } = useAuth();
  const [from, setFrom] = useState(yearStart);
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState<'audit' | 'data' | null>(null);

  const run = (kind: 'audit' | 'data') => {
    setBusy(kind);
    (kind === 'audit' ? downloadEimsAuditExport(from, to) : downloadTaxpayerDataExport())
      .then(() => toast.success(kind === 'audit' ? 'Audit export downloaded' : 'Data export downloaded'))
      .catch((e) => toast.error(errorMessage(e)))
      .finally(() => setBusy(null));
  };

  return (
    <div className="space-y-4">
      {hasPermission('export_einvoice_audit') && (
        <div className="space-y-3 rounded-lg border p-4">
          <div>
            <h3 className="text-sm font-semibold">Export for MoR auditors</h3>
            <p className="text-xs text-muted-foreground">
              A ZIP with the registered invoices, credit and debit notes, receipts, POS orders and withholding certificates of the period,
              every exchange with MoR (what was sent and what came back), cancellations and the counter chains, and a manifest with each file's SHA-256.
              Registered documents and the exchange log are kept for {retentionYears} years and can't be deleted.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1"><Label htmlFor="eims-audit-from">From</Label><DateInput id="eims-audit-from" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="eims-audit-to">To</Label><DateInput id="eims-audit-to" value={to} onChange={(e) => setTo(e.target.value)} /></div>
            <Button onClick={() => run('audit')} disabled={!from || !to || busy !== null}>
              {busy === 'audit' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />} Download audit export
            </Button>
          </div>
        </div>
      )}
      {hasPermission('export_taxpayer_data') && (
        <div className="space-y-3 rounded-lg border p-4">
          <div>
            <h3 className="text-sm font-semibold">Export all company data</h3>
            <p className="text-xs text-muted-foreground">
              Every table of your account as CSV in one ZIP, so you can keep a copy or move to another system. Passwords, keys and other secrets are left out.
              Only someone who sees every company and branch can run it. It can take a while for a large account.
            </p>
          </div>
          <Button variant="outline" onClick={() => run('data')} disabled={busy !== null}>
            {busy === 'data' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />} Download all data
          </Button>
        </div>
      )}
    </div>
  );
}
