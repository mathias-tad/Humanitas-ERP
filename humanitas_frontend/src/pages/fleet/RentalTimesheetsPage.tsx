import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LoadMore } from '@/components/platform/InfiniteList';
import { toast } from 'sonner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useRentalTimesheets, useApproveTimesheet } from '@/hooks/useFleet';
import { Loader2, Clock, Check } from 'lucide-react';

export default function RentalTimesheetsPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<string>('all');

  const { rows, total, isLoading, isError, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useRentalTimesheets();

  const approveMut = useApproveTimesheet();

  const filteredRows = tab === 'all'
    ? rows
    : rows.filter((r) => r.status === tab);

  const handleApprove = (id: string) => {
    approveMut.mutate(id, {
      onSuccess: () => toast.success('Timesheet approved'),
      onError: () => toast.error('Failed to approve timesheet'),
    });
  };

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-[1200px] mx-auto">
      <div>
        <h1 className="text-lg font-bold">Rental Timesheets</h1>
        <p className="text-xs text-muted-foreground">Review and approve operator rental timesheets</p>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="all" className="text-xs">All</TabsTrigger>
          <TabsTrigger value="pending" className="text-xs">Pending</TabsTrigger>
          <TabsTrigger value="approved" className="text-xs">Approved</TabsTrigger>
        </TabsList>
      </Tabs>

      {isLoading && (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {isError && (
        <div className="text-center py-12 text-sm text-destructive">
          Failed to load timesheets. Please try again.
        </div>
      )}

      {!isLoading && !isError && filteredRows.length === 0 && (
        <div className="text-center py-16">
          <Clock className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">No timesheets found</p>
        </div>
      )}

      {!isLoading && !isError && filteredRows.length > 0 && (
        <div className="border rounded-lg overflow-x-auto">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Booking</TableHead>
                <TableHead className="hidden md:table-cell">Vehicle</TableHead>
                <TableHead className="hidden md:table-cell">Operator</TableHead>
                <TableHead className="text-right">Hours</TableHead>
                <TableHead className="hidden lg:table-cell">Notes</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map((ts) => (
                  <TableRow key={ts.id} className="erp-table-row">
                    <TableCell className="text-xs">{ts.date?.slice(0, 10)}</TableCell>
                    <TableCell className="font-mono text-xs">{ts.booking_id.slice(0, 8)}...</TableCell>
                    <TableCell className="font-mono text-xs hidden md:table-cell">
                      {ts.vehicle_id ? `${ts.vehicle_id.slice(0, 8)}...` : '-'}
                    </TableCell>
                    <TableCell className="font-mono text-xs hidden md:table-cell">
                      {ts.operator_id ? `${ts.operator_id.slice(0, 8)}...` : '-'}
                    </TableCell>
                    <TableCell className="text-right font-mono">{ts.hours.toFixed(1)}</TableCell>
                    <TableCell className="text-xs text-muted-foreground hidden lg:table-cell max-w-[200px] truncate">
                      {ts.notes ?? '-'}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          ts.status === 'approved'
                            ? 'bg-success-surface text-success-foreground dark:bg-success dark:text-success-foreground/70'
                            : ts.status === 'rejected'
                              ? 'bg-destructive-surface text-destructive dark:bg-destructive dark:text-destructive/70'
                              : 'bg-primary/10 text-primary dark:bg-primary dark:text-primary/70'
                        }`}
                      >
                        {ts.status === 'approved' ? 'Approved' : ts.status === 'rejected' ? 'Rejected' : 'Pending'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {ts.status === 'pending' && hasPermission('approve_rental_timesheets') && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-success-foreground hover:text-success-foreground hover:bg-success-surface"
                          onClick={() => handleApprove(ts.id)}
                          disabled={approveMut.isPending}
                          aria-label="Approve timesheet"
                          title="Approve"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {ts.status !== 'pending' && ts.approved_by && (
                        <span className="text-xs text-muted-foreground">by {ts.approved_by}</span>
                      )}
                    </TableCell>
                  </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <LoadMore
        hasNextPage={!!hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        loaded={rows.length}
        total={total}
        noun="timesheets"
      />
    </div>
  );
}
