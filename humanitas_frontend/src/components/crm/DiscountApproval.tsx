import { useState } from 'react';
import { CirclePercent, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useRequestDiscountApproval, useDiscountApprovalStatus } from '@/hooks/useCrm';

export function DiscountApproval({ opportunityId }: { opportunityId: string }) {
  const { hasPermission } = useAuth();
  const request = useRequestDiscountApproval();
  const { data: status } = useDiscountApprovalStatus(opportunityId);
  const [open, setOpen] = useState(false);
  const [discount, setDiscount] = useState('');
  const [reason, setReason] = useState('');

  if (!hasPermission('request_crm_discount_approval')) return null;

  const handleSubmit = () => {
    const pct = Number(discount);
    if (!pct || pct <= 0 || pct > 100) { toast.error('Enter a valid discount (1–100%)'); return; }
    request.mutate({ opportunityId, input: { discount_percent: pct, reason: reason.trim() || undefined } }, {
      onSuccess: () => { toast.success('Discount approval requested'); setOpen(false); setDiscount(''); setReason(''); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <CirclePercent className="h-4 w-4" /> Discount Approval
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {status ? (
          <div className="flex items-center gap-3">
            <span className="text-sm">Discount: <strong>{status.discount_percent}%</strong></span>
            <Badge variant={status.status === 'approved' ? 'success-surface' : status.status === 'rejected' ? 'destructive-surface' : 'warning-surface'}>
              {status.status}
            </Badge>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No pending discount request.</p>
        )}
        <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
          <CirclePercent className="mr-1 h-3 w-3" /> Request Discount Approval
        </Button>
      </CardContent>

      <Dialog open={open} onOpenChange={(o) => !o && setOpen(false)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Request Discount Approval</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Discount %</Label>
              <Input type="number" min={1} max={100} value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="e.g. 15" />
            </div>
            <div className="space-y-1.5">
              <Label>Reason</Label>
              <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is this discount needed?" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={request.isPending} onClick={handleSubmit}>
              {request.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
