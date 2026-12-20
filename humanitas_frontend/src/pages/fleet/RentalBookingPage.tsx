import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { DateInput } from '@/components/ui/date-input';
import { toast } from 'sonner';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import {
  useRentalBooking,
  useCreateBooking,
  useRentalInspections,
  useRentalCharges,
  type RentalInspection,
  type RentalCharge,
} from '@/hooks/useFleet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { money } from '@/lib/printFormat';
import { ArrowLeft, Loader2, FileText, ClipboardList, DollarSign, Clock, Receipt } from 'lucide-react';

type NewBookingStatus = 'draft' | 'confirmed' | 'checked_out' | 'checked_in' | 'completed' | 'cancelled';

const STATUS_BADGE: Record<NewBookingStatus, string> = {
  draft: 'bg-muted text-foreground dark:bg-foreground dark:text-muted-foreground',
  confirmed: 'bg-primary/10 text-primary dark:bg-primary dark:text-primary/70',
  checked_out: 'bg-success-surface text-success-foreground dark:bg-success dark:text-success-foreground/70',
  checked_in: 'bg-warning-surface text-warning-foreground dark:text-warning-foreground/70',
  completed: 'bg-muted text-foreground dark:text-muted-foreground',
  cancelled: 'bg-destructive-surface text-destructive dark:bg-destructive dark:text-destructive/70',
};

const STATUS_LABEL: Record<NewBookingStatus, string> = {
  draft: 'Draft',
  confirmed: 'Confirmed',
  checked_out: 'Checked Out',
  checked_in: 'Checked In',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

interface CreateBookingInput {
  customer_id: string;
  vehicle_id?: string;
  class_id?: string;
  start_date: string;
  end_date: string;
  buffer_hours?: number;
  notes?: string;
}

function CreateBookingForm() {
  const navigate = useNavigate();
  const createBooking = useCreateBooking();
  const [form, setForm] = useState<CreateBookingInput>({
    customer_id: '',
    vehicle_id: '',
    class_id: '',
    start_date: '',
    end_date: '',
    buffer_hours: undefined,
    notes: '',
  });

  const setField = <K extends keyof CreateBookingInput>(k: K, v: CreateBookingInput[K]) =>
    setForm((prev) => ({ ...prev, [k]: v }));

  const submit = () => {
    if (!form.customer_id || !form.start_date || !form.end_date) {
      toast.error('Customer, start date, and end date are required');
      return;
    }
    const payload: Record<string, unknown> = {
      customer_id: form.customer_id,
      start_date: form.start_date,
      end_date: form.end_date,
    };
    if (form.vehicle_id) payload.vehicle_id = form.vehicle_id;
    if (form.class_id) payload.class_id = form.class_id;
    if (form.buffer_hours != null) payload.buffer_hours = form.buffer_hours;
    if (form.notes) payload.notes = form.notes;

    createBooking.mutate(payload as never, {
      onSuccess: (data: { id: string }) => {
        toast.success('Booking created');
        navigate(`/fleet/rental/bookings/${data.id}`);
      },
      onError: () => toast.error('Failed to create booking'),
    });
  };

  return (
    <div className="p-4 md:p-6 max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => navigate('/fleet/rental/bookings')} aria-label="Back to bookings">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="text-lg font-bold">New Rental Booking</h1>
      </div>

      <div className="border rounded-lg p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Customer ID *</label>
            <input
              type="text"
              value={form.customer_id}
              onChange={(e) => setField('customer_id', e.target.value)}
              placeholder="Customer UUID"
              className="w-full mt-1 px-3 py-1.5 text-sm border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Vehicle ID</label>
            <input
              type="text"
              value={form.vehicle_id ?? ''}
              onChange={(e) => setField('vehicle_id', e.target.value || undefined)}
              placeholder="Vehicle UUID (optional)"
              className="w-full mt-1 px-3 py-1.5 text-sm border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Class ID</label>
            <input
              type="text"
              value={form.class_id ?? ''}
              onChange={(e) => setField('class_id', e.target.value || undefined)}
              placeholder="Rental class UUID (optional)"
              className="w-full mt-1 px-3 py-1.5 text-sm border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Buffer Hours</label>
            <input
              type="number"
              min={0}
              max={48}
              value={form.buffer_hours ?? ''}
              onChange={(e) => setField('buffer_hours', e.target.value ? Number(e.target.value) : undefined)}
              placeholder="0-48"
              className="w-full mt-1 px-3 py-1.5 text-sm border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Pickup Date *</label>
            <DateInput
              value={form.start_date}
              onChange={(e) => setField('start_date', e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Return Date *</label>
            <DateInput
              value={form.end_date}
              onChange={(e) => setField('end_date', e.target.value)}
              className="mt-1"
            />
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-muted-foreground">Notes</label>
          <textarea
            value={form.notes ?? ''}
            onChange={(e) => setField('notes', e.target.value || undefined)}
            rows={3}
            className="w-full mt-1 px-3 py-1.5 text-sm border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring resize-none"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={() => navigate('/fleet/rental/bookings')}>
            Cancel
          </Button>
          <Button size="sm" onClick={submit} disabled={createBooking.isPending}>
            {createBooking.isPending && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
            Create Booking
          </Button>
        </div>
      </div>
    </div>
  );
}

function InspectionsList({ inspections }: { inspections: RentalInspection[] }) {
  if (inspections.length === 0) {
    return <p className="text-sm text-muted-foreground py-6 text-center">No inspections recorded</p>;
  }
  return (
    <div className="space-y-2">
      {inspections.map((ins) => (
        <div key={ins.id} className="border rounded-md p-3 text-sm space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-[10px]">
              {ins.inspection_type === 'check_out' ? 'Check-Out' : ins.inspection_type === 'check_in' ? 'Check-In' : ins.inspection_type}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {ins.created_at?.slice(0, 10) ?? '-'}
            </span>
          </div>
          {ins.odometer_km != null && (
            <p>Odometer: {Number(ins.odometer_km).toLocaleString()} km</p>
          )}
          {ins.engine_hours != null && (
            <p>Engine Hours: {Number(ins.engine_hours).toLocaleString()}</p>
          )}
          {ins.fuel_level != null && <p>Fuel: {ins.fuel_level}%</p>}
          {ins.charge_level != null && (
            <p>Charge: {Number(ins.charge_level)}%</p>
          )}
          {ins.damage_notes && <p className="text-xs text-muted-foreground">Damage: {ins.damage_notes}</p>}
        </div>
      ))}
    </div>
  );
}

function ChargesList({ charges }: { charges: RentalCharge[] }) {
  if (charges.length === 0) {
    return <p className="text-sm text-muted-foreground py-6 text-center">No charges recorded</p>;
  }
  return (
    <Table>
      <TableHeader className="erp-table-header">
        <TableRow>
          <TableHead>Type</TableHead>
          <TableHead>Description</TableHead>
          <TableHead className="text-right">Qty</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead>Date</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {charges.map((c) => (
          <TableRow key={c.id} className="erp-table-row">
            <TableCell>
              <Badge variant="outline" className="text-[10px]">
                {c.charge_type
                  ? c.charge_type.replace(/_/g, ' ')
                  : '-'}
              </Badge>
            </TableCell>
            <TableCell>{c.description ?? '-'}</TableCell>
            <TableCell className="text-right font-mono">
              {c.quantity != null ? c.quantity : 1}
            </TableCell>
            <TableCell className="text-right font-mono">{money(c.amount, 'ETB')}</TableCell>
            <TableCell className="text-xs text-muted-foreground">{c.created_at?.slice(0, 10)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function BookingDetail({ id }: { id: string }) {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const { data: booking, isLoading, isError } = useRentalBooking(id);
  const { data: inspections } = useRentalInspections(id);
  const { data: charges } = useRentalCharges(id);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['fleet'] });

  const confirmMut = useMutation({
    mutationFn: () => api.post(`/fleet/rental/bookings/${id}/confirm`),
    onSuccess: () => { toast.success('Booking confirmed'); invalidate(); },
    onError: () => toast.error('Failed to confirm booking'),
  });

  const cancelMut = useMutation({
    mutationFn: () => api.post(`/fleet/rental/bookings/${id}/cancel`),
    onSuccess: () => { toast.success('Booking cancelled'); invalidate(); },
    onError: () => toast.error('Failed to cancel booking'),
  });

  const checkOutMut = useMutation({
    mutationFn: () => api.post(`/fleet/rental/bookings/${id}/check-out`),
    onSuccess: () => { toast.success('Vehicle checked out'); invalidate(); },
    onError: () => toast.error('Failed to check out'),
  });

  const checkInMut = useMutation({
    mutationFn: () => api.post(`/fleet/rental/bookings/${id}/check-in`),
    onSuccess: () => { toast.success('Vehicle checked in'); invalidate(); },
    onError: () => toast.error('Failed to check in'),
  });

  const completeMut = useMutation({
    mutationFn: () => api.post(`/fleet/rental/bookings/${id}/complete`),
    onSuccess: () => { toast.success('Booking completed'); invalidate(); },
    onError: () => toast.error('Failed to complete booking'),
  });

  const billTimesheetsMut = useMutation({
    mutationFn: () => api.post(`/fleet/rental/bookings/${id}/bill-timesheets`),
    onSuccess: () => { toast.success('Timesheets billed'); invalidate(); },
    onError: () => toast.error('Failed to bill timesheets'),
  });

  const { data: returnCharges } = useQuery({
    queryKey: ['fleet', 'return-charges', id],
    queryFn: () => api.get(`/fleet/rental/bookings/${id}/return-charges`),
    enabled: booking?.status === 'checked_in',
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (isError || !booking) {
    return (
      <div className="p-4 md:p-6 max-w-3xl mx-auto">
        <Button variant="ghost" size="sm" onClick={() => navigate('/fleet/rental/bookings')} aria-label="Back to bookings">
          <ArrowLeft className="h-4 w-4 mr-1" /> Back
        </Button>
        <div className="text-center py-12 text-sm text-destructive">
          Booking not found or failed to load.
        </div>
      </div>
    );
  }

  const status = booking.status as NewBookingStatus;
  const anyActionPending =
    confirmMut.isPending || cancelMut.isPending || checkOutMut.isPending ||
    checkInMut.isPending || completeMut.isPending || billTimesheetsMut.isPending;

  return (
    <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => navigate('/fleet/rental/bookings')} aria-label="Back to bookings">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold">Booking</h1>
            <Badge variant="outline" className={`text-[10px] ${STATUS_BADGE[status] ?? ''}`}>
              {STATUS_LABEL[status] ?? status}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {booking.vehicle_plate ?? 'No vehicle'} &middot; {booking.customer_name ?? 'No customer'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {hasPermission('edit_rentals') && status === 'draft' && (
            <>
              <Button size="sm" onClick={() => confirmMut.mutate()} disabled={anyActionPending} title="Confirm booking">
                {confirmMut.isPending && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                Confirm
              </Button>
              <Button size="sm" variant="outline" onClick={() => cancelMut.mutate()} disabled={anyActionPending} title="Cancel booking">
                Cancel
              </Button>
            </>
          )}
          {hasPermission('edit_rentals') && status === 'confirmed' && (
            <>
              <Button size="sm" onClick={() => checkOutMut.mutate()} disabled={anyActionPending} title="Check out vehicle">
                {checkOutMut.isPending && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
                Check-Out
              </Button>
              <Button size="sm" variant="outline" onClick={() => cancelMut.mutate()} disabled={anyActionPending} title="Cancel booking">
                Cancel
              </Button>
            </>
          )}
          {hasPermission('edit_rentals') && status === 'checked_out' && (
            <Button size="sm" onClick={() => checkInMut.mutate()} disabled={anyActionPending} title="Check in vehicle">
              {checkInMut.isPending && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
              Check-In
            </Button>
          )}
          {hasPermission('edit_rentals') && status === 'checked_in' && (
            <Button size="sm" onClick={() => completeMut.mutate()} disabled={anyActionPending} title="Complete booking">
              {completeMut.isPending && <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />}
              Complete
            </Button>
          )}
          {hasPermission('edit_rentals') && (status === 'checked_in' || status === 'completed') && (
            <Button size="sm" variant="outline" onClick={() => billTimesheetsMut.mutate()} disabled={anyActionPending} title="Bill timesheets">
              <Receipt className="h-3.5 w-3.5 mr-1" />
              Bill Timesheets
            </Button>
          )}
        </div>
      </div>

      {/* Summary card */}
      <div className="border rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        <div>
          <p className="text-xs text-muted-foreground">Pickup</p>
          <p className="font-medium">{booking.start_date?.slice(0, 10) ?? '-'}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Return</p>
          <p className="font-medium">{booking.end_date?.slice(0, 10) ?? '-'}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Buffer Hours</p>
          <p className="font-medium">
            {booking.buffer_hours != null ? `${booking.buffer_hours}h` : '-'}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Total Charges</p>
          <p className="font-medium font-mono">{money(booking.total_charges, 'ETB')}</p>
        </div>
      </div>

      {/* Return charges preview */}
      {status === 'checked_in' && returnCharges != null ? (
        <div className="border rounded-lg p-4 bg-warning-surface/50 dark:bg-warning/20">
          <h3 className="text-sm font-medium mb-2">Return Charges Preview</h3>
          <pre className="text-xs text-muted-foreground whitespace-pre-wrap">
            {JSON.stringify(returnCharges, null, 2)}
          </pre>
        </div>
      ) : null}

      {/* Tabs */}
      <Tabs defaultValue="contract">
        <TabsList>
          <TabsTrigger value="contract" className="text-xs gap-1">
            <FileText className="h-3 w-3" /> Contract
          </TabsTrigger>
          <TabsTrigger value="inspections" className="text-xs gap-1">
            <ClipboardList className="h-3 w-3" /> Inspections
          </TabsTrigger>
          <TabsTrigger value="charges" className="text-xs gap-1">
            <DollarSign className="h-3 w-3" /> Charges
          </TabsTrigger>
          <TabsTrigger value="timesheets" className="text-xs gap-1">
            <Clock className="h-3 w-3" /> Timesheets
          </TabsTrigger>
        </TabsList>

        <TabsContent value="contract" className="mt-3">
          <div className="border rounded-lg p-4 text-sm text-muted-foreground text-center py-8">
            Contract details will appear here when linked.
          </div>
        </TabsContent>

        <TabsContent value="inspections" className="mt-3">
          <InspectionsList inspections={inspections ?? []} />
        </TabsContent>

        <TabsContent value="charges" className="mt-3">
          <div className="border rounded-lg overflow-hidden">
            <ChargesList charges={charges ?? []} />
          </div>
        </TabsContent>

        <TabsContent value="timesheets" className="mt-3">
          <div className="border rounded-lg p-4 text-sm text-muted-foreground text-center py-8">
            Timesheet records for this booking will appear here.
          </div>
        </TabsContent>
      </Tabs>

      {booking.notes && (
        <div className="border rounded-lg p-3 text-sm">
          <p className="text-xs font-medium text-muted-foreground mb-1">Notes</p>
          <p>{booking.notes}</p>
        </div>
      )}
    </div>
  );
}

export default function RentalBookingPage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';

  if (isNew) return <CreateBookingForm />;
  return <BookingDetail id={id} />;
}
