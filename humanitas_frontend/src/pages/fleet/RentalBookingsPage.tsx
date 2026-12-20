import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LoadMore } from '@/components/platform/InfiniteList';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useRentalBookings, type BookingStatus, type BookingFilters } from '@/hooks/useFleet';
import { Plus, Search, Loader2, CalendarDays, X } from 'lucide-react';

const STATUS_BADGE: Record<BookingStatus, string> = {
  draft: 'bg-muted text-foreground dark:bg-foreground dark:text-muted-foreground',
  confirmed: 'bg-primary/10 text-primary dark:bg-primary dark:text-primary/70',
  checked_out: 'bg-success-surface text-success-foreground dark:bg-success dark:text-success-foreground/70',
  checked_in: 'bg-warning-surface text-warning-foreground dark:text-warning-foreground/70',
  completed: 'bg-muted text-foreground dark:text-muted-foreground',
  cancelled: 'bg-destructive-surface text-destructive dark:bg-destructive dark:text-destructive/70',
};

const STATUS_LABEL: Record<BookingStatus, string> = {
  draft: 'Draft',
  confirmed: 'Confirmed',
  checked_out: 'Checked Out',
  checked_in: 'Checked In',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export default function RentalBookingsPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const filters: BookingFilters = {
    search: debouncedSearch || undefined,
    status: tab !== 'all' ? (tab as BookingStatus) : undefined,
  };

  const { rows, total, isLoading, isError, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useRentalBookings(filters);

  const onSearch = (v: string) => {
    setSearch(v);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setDebouncedSearch(v), 300);
  };

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-[1400px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold">Rental Bookings</h1>
          <p className="text-xs text-muted-foreground">Manage vehicle rental reservations and returns</p>
        </div>
        <div className="flex items-center gap-2">
          {hasPermission('create_rentals') && (
            <Button size="sm" onClick={() => navigate('/fleet/rental/bookings/new')}>
              <Plus className="h-3.5 w-3.5 mr-1" /> New Booking
            </Button>
          )}
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="all" className="text-xs">All</TabsTrigger>
          <TabsTrigger value="draft" className="text-xs">Draft</TabsTrigger>
          <TabsTrigger value="confirmed" className="text-xs">Confirmed</TabsTrigger>
          <TabsTrigger value="checked_out" className="text-xs">Checked Out</TabsTrigger>
          <TabsTrigger value="checked_in" className="text-xs">Checked In</TabsTrigger>
          <TabsTrigger value="completed" className="text-xs">Completed</TabsTrigger>
          <TabsTrigger value="cancelled" className="text-xs">Cancelled</TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
        <input
          type="text"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search by customer or plate..."
          className="w-full pl-8 pr-8 py-1.5 text-sm border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
        />
        {search && (
          <button
            onClick={() => { setSearch(''); setDebouncedSearch(''); }}
            className="absolute right-2 top-1/2 -translate-y-1/2"
            title="Clear search"
            aria-label="Clear search"
          >
            <X className="h-3.5 w-3.5 text-muted-foreground" />
          </button>
        )}
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {/* Error */}
      {isError && (
        <div className="text-center py-12 text-sm text-destructive">
          Failed to load bookings. Please try again.
        </div>
      )}

      {/* Empty */}
      {!isLoading && !isError && rows.length === 0 && (
        <div className="text-center py-16">
          <CalendarDays className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">No bookings found</p>
        </div>
      )}

      {/* Table */}
      {!isLoading && !isError && rows.length > 0 && (
        <div className="border rounded-lg overflow-x-auto">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Vehicle</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Pickup</TableHead>
                <TableHead>Return</TableHead>
                <TableHead className="hidden lg:table-cell">Notes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((b) => (
                <TableRow
                  key={b.id}
                  className="erp-table-row cursor-pointer"
                  onClick={() => navigate(`/fleet/rental/bookings/${b.id}`)}
                >
                  <TableCell>{b.vehicle_plate ?? '-'}</TableCell>
                  <TableCell>{b.customer_name ?? '-'}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_BADGE[b.status as BookingStatus] ?? ''}`}>
                      {STATUS_LABEL[b.status as BookingStatus] ?? b.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">{b.start_date?.slice(0, 10) ?? '-'}</TableCell>
                  <TableCell className="text-xs">{b.end_date?.slice(0, 10) ?? '-'}</TableCell>
                  <TableCell className="text-xs text-muted-foreground hidden lg:table-cell max-w-[200px] truncate">
                    {b.notes ?? '-'}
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
        noun="bookings"
      />
    </div>
  );
}
