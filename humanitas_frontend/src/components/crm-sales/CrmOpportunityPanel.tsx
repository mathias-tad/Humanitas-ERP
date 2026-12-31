import { Briefcase, Loader2 } from 'lucide-react';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import { Badge } from '@/components/ui/badge';
import { formatMoney, useLinkedOpportunity } from '@/hooks/useCrm';

const STATUS_LABEL: Record<string, string> = { open: 'Open', won: 'Won', lost: 'Lost' };

export function CrmOpportunityPanel({ orderId }: { orderId: string; state: string }) {
  const q = useLinkedOpportunity(orderId);
  const drawer = useRecordDrawer();
  if (q.isLoading) return <div className="flex items-center gap-2 py-4 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> Loading CRM link…</div>;
  if (!q.data) return null;
  const opp = q.data;
  return (
    <div className="space-y-2 rounded-lg border p-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Briefcase className="h-4 w-4" /> CRM Opportunity</h2>
        <Badge variant={opp.status === 'won' ? 'default' : opp.status === 'lost' ? 'destructive' : 'secondary'}>{STATUS_LABEL[opp.status] ?? opp.status}</Badge>
      </div>
      <button type="button" className="text-sm font-medium text-primary hover:underline"
        onClick={() => drawer.open({ type: 'crm_opportunity', mode: 'edit', id: opp.opportunity_id, title: 'Deal' })}>
        {opp.opportunity_code} · {opp.opportunity_name}
      </button>
      <p className="text-xs text-muted-foreground">Expected {formatMoney(opp.expected_revenue)} {opp.currency}</p>
    </div>
  );
}
