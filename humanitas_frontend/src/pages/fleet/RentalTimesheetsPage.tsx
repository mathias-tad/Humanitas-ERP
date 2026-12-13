import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LoadMore } from '@/components/platform/InfiniteList';
import { toast } from 'sonner';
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
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/50">
                <th className="text-left p-2.5 font-medium">Date</th>
                <th className="text-left p-2.5 font-medium">Booking</th>
                <th className="text-left p-2.5 font-medium hidden md:table-cell">Vehicle</th>
                <th className="text-left p-2.5 font-medium hidden md:table-cell">Operator</th>
                <th className="text-right p-2.5 font-medium">Hours</th>
                <th className="text-left p-2.5 font-medium hidden lg:table-cell">Notes</th>
                <th className="text-left p-2.5 font-medium">Status</th>
                <th className="text-right p-2.5 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((ts) => (
                  <tr key={ts.id} className="border-b hover:bg-muted/30 transition-colors">
                    <td className="p-2.5 text-xs">{ts.date?.slice(0, 10)}</td>
                    <td className="p-2.5 font-mono text-xs">{ts.booking_id.slice(0, 8)}...</td>
                    <td className="p-2.5 font-mono text-xs hidden md:table-cell">
                      {ts.vehicle_id ? `${ts.vehicle_id.slice(0, 8)}...` : '-'}
                    </td>
                    <td className="p-2.5 font-mono text-xs hidden md:table-cell">
                      {ts.operator_id ? `${ts.operator_id.slice(0, 8)}...` : '-'}
                    </td>
                    <td className="p-2.5 text-right font-mono">{ts.hours.toFixed(1)}</td>
                    <td className="p-2.5 text-xs text-muted-foreground hidden lg:table-cell max-w-[200px] truncate">
                      {ts.notes ?? '-'}
                    </td>
                    <td className="p-2.5">
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          ts.status === 'approved'
                            ? 'bg-green-100 text-green-700 dark:bg-green-900 dark:text-green-300'
                            : ts.status === 'rejected'
                              ? 'bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-300'
                              : 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300'
                        }`}
                      >
                        {ts.status === 'approved' ? 'Approved' : ts.status === 'rejected' ? 'Rejected' : 'Pending'}
                      </Badge>
                    </td>
                    <td className="p-2.5 text-right">
                      {ts.status === 'pending' && hasPermission('approve_rental_timesheets') && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-green-600 hover:text-green-700 hover:bg-green-50"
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
                    </td>
                  </tr>
              ))}
            </tbody>
          </table>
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
