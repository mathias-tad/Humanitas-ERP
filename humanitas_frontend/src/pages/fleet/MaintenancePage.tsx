import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { LoadMore } from "@/components/platform/InfiniteList";
import { DateInput } from "@/components/ui/date-input";
import { toast } from "sonner";
import { Wrench, Plus, Search, Loader2 } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { money } from "@/lib/printFormat";
import {
  useMaintenancePlans,
  useServiceLogs,
  useCreateServiceLog,
} from "@/hooks/useFleet";

// Backend maintenance plan statuses
type MaintenancePlanStatus = "overdue" | "due_today" | "due_soon" | "on_track" | "never_serviced";

const STATUS_BADGE: Record<MaintenancePlanStatus, string> = {
  overdue: "bg-destructive-surface text-destructive dark:bg-destructive/40 dark:text-destructive/70",
  due_today: "bg-warning-surface text-warning-foreground",
  due_soon: "bg-warning-surface text-warning-foreground dark:bg-warning/40",
  on_track: "bg-success-surface text-success-foreground dark:bg-success/40 dark:text-success-foreground/70",
  never_serviced: "bg-muted text-foreground dark:bg-foreground/40 dark:text-muted-foreground",
};

const STATUS_LABEL: Record<MaintenancePlanStatus, string> = {
  overdue: "Overdue",
  due_today: "Due Today",
  due_soon: "Due Soon",
  on_track: "On Track",
  never_serviced: "Never Serviced",
};

interface ServiceLogForm {
  vehicle_id: string;
  plan_id?: string;
  service_date: string;
  odometer_km?: number;
  engine_hours?: number;
  cost?: number;
  workshop?: string;
  technician?: string;
  parts_description?: string;
  notes?: string;
}

export default function MaintenancePage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState("plans");
  const [vehicleFilter, setVehicleFilter] = useState("");
  const [showAdd, setShowAdd] = useState(false);

  const vehicleId = vehicleFilter || undefined;
  const plansQuery = useMaintenancePlans(vehicleId);
  const { rows: serviceLogs, total: serviceTotal, isLoading: serviceLoading, isError: serviceError, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useServiceLogs(vehicleId);
  const createMut = useCreateServiceLog();

  const [form, setForm] = useState<Partial<ServiceLogForm>>({
    cost: 0,
    odometer_km: 0,
  });

  const fmtDate = (iso: string | null) => {
    if (!iso) return "-";
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  const handleSubmit = async () => {
    if (!form.vehicle_id || !form.service_date) {
      toast.error("Vehicle and service date are required");
      return;
    }
    try {
      await createMut.mutateAsync({
        vehicle_id: form.vehicle_id,
        service_date: form.service_date,
        odometer_km: form.odometer_km,
        engine_hours: form.engine_hours,
        cost: form.cost,
        workshop: form.workshop,
        technician: form.technician,
        parts_description: form.parts_description,
        notes: form.notes,
        plan_id: form.plan_id,
      } as Parameters<typeof createMut.mutateAsync>[0]);
      toast.success("Service log created");
      setShowAdd(false);
      setForm({ cost: 0, odometer_km: 0 });
    } catch {
      toast.error("Failed to create service log");
    }
  };

  // Helper to read fields from plan rows (handles old/new type shape)
  const field = (row: unknown, key: string): unknown => (row as Record<string, unknown>)[key];
  // NUMERIC columns arrive as text: read them as numbers (null stays null).
  const num = (row: unknown, ...keys: string[]): number | null => {
    for (const k of keys) {
      const v = field(row, k);
      if (v != null && v !== '' && Number.isFinite(Number(v))) return Number(v);
    }
    return null;
  };

  const plans = plansQuery.rows;

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Wrench className="h-5 w-5 text-muted-foreground" />
          <h1 className="text-lg font-semibold">Maintenance</h1>
        </div>
        {tab === "service" && hasPermission("create_maintenance") && (
          <Button size="sm" onClick={() => setShowAdd(true)}>
            <Plus className="h-3.5 w-3.5 mr-1" />
            Log Service
          </Button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Filter by vehicle ID..."
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value)}
            className="pl-8 h-8 text-sm"
          />
        </div>
      </div>

      {/* Tabs */}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="plans">Plans</TabsTrigger>
          <TabsTrigger value="service">Service Log</TabsTrigger>
        </TabsList>

        {/* Plans Tab */}
        <TabsContent value="plans" className="mt-3">
          {plansQuery.isLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : plansQuery.isError ? (
            <div className="flex flex-col items-center justify-center py-16 text-sm text-muted-foreground">
              <p>Failed to load maintenance plans.</p>
            </div>
          ) : plans.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-sm text-muted-foreground">
              <Wrench className="h-8 w-8 mb-2 opacity-40" />
              <p>No maintenance plans found.</p>
            </div>
          ) : (
            <>
            <div className="rounded-lg border overflow-hidden">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Vehicle</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden md:table-cell">Last Service</TableHead>
                    <TableHead className="text-right hidden md:table-cell">Last Km</TableHead>
                    <TableHead className="text-right hidden lg:table-cell">Last Hours</TableHead>
                    <TableHead className="hidden lg:table-cell">Trigger</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {plans.map((p) => {
                    const name = (field(p, "name") as string) ?? (field(p, "title") as string) ?? "";
                    const plate = (field(p, "vehicle_plate") as string | null) ?? (field(p, "plate") as string | null) ?? "-";
                    const status = (field(p, "status") as MaintenancePlanStatus) ?? "on_track";
                    const lastServiceDate = field(p, "last_service_date") as string | null;
                    const lastServiceKm = num(p, "last_service_km");
                    const lastServiceHours = num(p, "last_service_hours");
                    const triggerDays = num(p, "trigger_days", "interval_days");
                    const triggerKm = num(p, "trigger_km", "interval_km");
                    const triggerHours = num(p, "trigger_hours", "interval_hours");

                    return (
                      <TableRow
                        key={p.id}
                        className={`erp-table-row ${
                          status === "overdue" ? "bg-destructive-surface/10" : ""
                        }`}
                      >
                        <TableCell className="font-medium">{name}</TableCell>
                        <TableCell>{plate}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`text-[10px] ${STATUS_BADGE[status] ?? STATUS_BADGE.on_track}`}>
                            {STATUS_LABEL[status] ?? status.replace(/_/g, " ")}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-muted-foreground">
                          {fmtDate(lastServiceDate)}
                        </TableCell>
                        <TableCell className="text-right hidden md:table-cell tabular-nums">
                          {lastServiceKm != null ? `${lastServiceKm.toLocaleString()} km` : "-"}
                        </TableCell>
                        <TableCell className="text-right hidden lg:table-cell tabular-nums">
                          {lastServiceHours != null ? `${lastServiceHours.toFixed(1)} hrs` : "-"}
                        </TableCell>
                        <TableCell className="hidden lg:table-cell text-muted-foreground">
                          {triggerDays ? `Every ${triggerDays}d` : ""}
                          {triggerKm ? `${triggerDays ? " / " : ""}${triggerKm.toLocaleString()} km` : ""}
                          {triggerHours ? `${triggerDays || triggerKm ? " / " : ""}${triggerHours} hrs` : ""}
                          {!triggerDays && !triggerKm && !triggerHours ? "-" : ""}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <LoadMore
              hasNextPage={plansQuery.hasNextPage}
              isFetchingNextPage={plansQuery.isFetchingNextPage}
              fetchNextPage={plansQuery.fetchNextPage}
              loaded={plans.length}
              total={plansQuery.total}
              noun="plans"
            />
            </>
          )}
        </TabsContent>

        {/* Service Log Tab */}
        <TabsContent value="service" className="mt-3">
          {serviceLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : serviceError ? (
            <div className="flex flex-col items-center justify-center py-16 text-sm text-muted-foreground">
              <p>Failed to load service logs.</p>
            </div>
          ) : serviceLogs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-sm text-muted-foreground">
              <Wrench className="h-8 w-8 mb-2 opacity-40" />
              <p>No service logs recorded yet.</p>
            </div>
          ) : (
            <>
              <div className="rounded-lg border overflow-hidden">
                <Table>
                  <TableHeader className="erp-table-header">
                    <TableRow>
                      <TableHead>Vehicle</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right hidden md:table-cell">Odometer</TableHead>
                      <TableHead className="text-right hidden md:table-cell">Engine Hrs</TableHead>
                      <TableHead className="text-right">Cost</TableHead>
                      <TableHead className="hidden lg:table-cell">Workshop</TableHead>
                      <TableHead className="hidden lg:table-cell">Technician</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {serviceLogs.map((s) => {
                      const serviceDate = (field(s, "service_date") as string) ?? (field(s, "date") as string) ?? "";
                      const odoKm = field(s, "odometer_km") as number | null;
                      const engHrs = field(s, "engine_hours") as number | null;
                      const cost = field(s, "cost") as number | null;
                      const workshop = (field(s, "workshop") as string) ?? (field(s, "vendor") as string) ?? null;
                      const technician = field(s, "technician") as string | null;
                      const plate = field(s, "vehicle_plate") as string;

                      return (
                        <TableRow key={s.id} className="erp-table-row">
                          <TableCell className="font-medium">{plate}</TableCell>
                          <TableCell className="text-muted-foreground">{fmtDate(serviceDate)}</TableCell>
                          <TableCell className="text-right hidden md:table-cell tabular-nums">
                            {odoKm != null ? `${odoKm.toLocaleString()} km` : "-"}
                          </TableCell>
                          <TableCell className="text-right hidden md:table-cell tabular-nums">
                            {engHrs != null ? `${engHrs.toFixed(1)}` : "-"}
                          </TableCell>
                          <TableCell className="text-right tabular-nums font-medium">
                            {cost != null ? money(cost, "ETB") : "-"}
                          </TableCell>
                          <TableCell className="hidden lg:table-cell text-muted-foreground">
                            {workshop ?? "-"}
                          </TableCell>
                          <TableCell className="hidden lg:table-cell text-muted-foreground">
                            {technician ?? "-"}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              <LoadMore
                hasNextPage={hasNextPage}
                isFetchingNextPage={isFetchingNextPage}
                fetchNextPage={fetchNextPage}
                loaded={serviceLogs.length}
                total={serviceTotal}
                noun="service logs"
              />
            </>
          )}
        </TabsContent>
      </Tabs>

      {/* Add Service Log Dialog */}
      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log Service</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="sl_vehicle" className="text-sm">Vehicle ID *</Label>
              <Input
                id="sl_vehicle"
                placeholder="Vehicle ID"
                value={form.vehicle_id ?? ""}
                onChange={(e) => setForm((p) => ({ ...p, vehicle_id: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="sl_date" className="text-sm">Service Date *</Label>
                <DateInput
                  id="sl_date"
                  value={form.service_date ?? ""}
                  onChange={(e) => setForm((p) => ({ ...p, service_date: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sl_odo" className="text-sm">Odometer (km)</Label>
                <Input
                  id="sl_odo"
                  type="number"
                  min={0}
                  value={form.odometer_km ?? ""}
                  onChange={(e) => setForm((p) => ({ ...p, odometer_km: e.target.value ? Number(e.target.value) : undefined }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="sl_eng_hrs" className="text-sm">Engine Hours</Label>
                <Input
                  id="sl_eng_hrs"
                  type="number"
                  min={0}
                  step={0.1}
                  value={form.engine_hours ?? ""}
                  onChange={(e) => setForm((p) => ({ ...p, engine_hours: e.target.value ? Number(e.target.value) : undefined }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sl_cost" className="text-sm">Cost (ETB)</Label>
                <Input
                  id="sl_cost"
                  type="number"
                  min={0}
                  step={0.01}
                  value={form.cost ?? ""}
                  onChange={(e) => setForm((p) => ({ ...p, cost: e.target.value ? Number(e.target.value) : undefined }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="sl_workshop" className="text-sm">Workshop</Label>
                <Input
                  id="sl_workshop"
                  placeholder="Workshop name"
                  value={form.workshop ?? ""}
                  onChange={(e) => setForm((p) => ({ ...p, workshop: e.target.value || undefined }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sl_tech" className="text-sm">Technician</Label>
                <Input
                  id="sl_tech"
                  placeholder="Technician name"
                  value={form.technician ?? ""}
                  onChange={(e) => setForm((p) => ({ ...p, technician: e.target.value || undefined }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sl_parts" className="text-sm">Parts Description</Label>
              <Input
                id="sl_parts"
                placeholder="Parts replaced..."
                value={form.parts_description ?? ""}
                onChange={(e) => setForm((p) => ({ ...p, parts_description: e.target.value || undefined }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sl_notes" className="text-sm">Notes</Label>
              <Input
                id="sl_notes"
                placeholder="Additional notes..."
                value={form.notes ?? ""}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value || undefined }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowAdd(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSubmit} disabled={createMut.isPending}>
              {createMut.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
