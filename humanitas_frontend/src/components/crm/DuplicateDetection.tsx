import { useState } from 'react';
import { Loader2, GitMerge } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useFindDuplicates, useCustomerMerge, type CustomerDuplicateMatch } from '@/hooks/useCrm';

export function DuplicateDetection({ contactId }: { contactId: string }) {
  const { hasPermission } = useAuth();
  const { data: duplicates, isLoading } = useFindDuplicates(contactId);
  const merge = useCustomerMerge();
  const [mergeTarget, setMergeTarget] = useState<CustomerDuplicateMatch | null>(null);

  if (isLoading) return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking for duplicates…</div>;
  if (!duplicates || duplicates.length === 0) return null;

  const handleMerge = () => {
    if (!mergeTarget) return;
    merge.mutate({ keep_id: contactId, merge_id: mergeTarget.id }, {
      onSuccess: () => { toast.success('Records merged'); setMergeTarget(null); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <GitMerge className="h-4 w-4" /> Possible Duplicates
          <Badge variant="warning-surface">{duplicates.length}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Match Reason</TableHead>
                <TableHead>Confidence</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {duplicates.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="text-xs text-muted-foreground">{d.code}</TableCell>
                  <TableCell className="font-medium">{d.name}</TableCell>
                  <TableCell className="text-sm">{d.reason}</TableCell>
                  <TableCell><Badge variant={d.confidence >= 80 ? 'destructive-surface' : d.confidence >= 50 ? 'warning-surface' : 'secondary'}>{d.confidence}%</Badge></TableCell>
                  <TableCell className="text-right">
                    {hasPermission('merge_crm_customers') && (
                      <Button size="sm" variant="outline" onClick={() => setMergeTarget(d)}>
                        <GitMerge className="mr-1 h-3 w-3" /> Merge
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>

      <Dialog open={!!mergeTarget} onOpenChange={(o) => !o && setMergeTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Merge Duplicate</DialogTitle></DialogHeader>
          <p className="text-sm">
            Keep <strong>this record</strong> and merge <strong>{mergeTarget?.name}</strong> ({mergeTarget?.code}) into it?
            All related data (deals, activities, orders) will be moved. Records with different TINs cannot be merged.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMergeTarget(null)}>Cancel</Button>
            <Button variant="destructive" disabled={merge.isPending} onClick={handleMerge}>
              {merge.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Merge
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
