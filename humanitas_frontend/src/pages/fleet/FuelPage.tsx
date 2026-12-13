import { useState, useMemo } from "react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Fuel, Plus, Search, Loader2, Download } from "lucide-react";
import { money } from "@/lib/printFormat";
import { useFuelLogs, useCreateFuelLog } from "@/hooks/useFleet";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

interface FuelLogForm {
  vehicle_id: string;
  driver_id?: string;
  litres: number;
  price_per_litre?: number;
  total_cost?: number;
  station?: string;
  odometer_km?: number;
  engine_hours?: number;
  notes?: string;
  logged_at?: string;
}

export default function FuelPage() {
  const { hasPermission } = useAuth();
  const [vehicleFilter, setVehicleFilter] = useState("");
  const [showAdd, setShowAdd] = useState(false);

  const { rows, total, isLoading, isError, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useFuelLogs(vehicleFilter || undefined);
  const createMut = useCreateFuelLog();

  const [form, setForm] = useState<Partial<FuelLogForm>>({
    litres: 0,
    total_cost: 0,
    odometer_km: 0,
  });

  // Chart data: aggregate fuel cost by date from the loaded logs
  const chartData = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const log of rows) {
      const d = (log.logged_at ?? log.created_at)?.slice(0, 10) ?? "unknown";
      const cost = log.total_cost ?? 0;
      byDate.set(d, (byDate.get(d) ?? 0) + cost);
    }
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([date, amount]) => ({ date: date.slice(5), amount }));
  }, [rows]);

  const fmtDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  const handleSubmit = async () => {
    if (!form.vehicle_id || !form.litres || form.litres <= 0) {
      toast.error("Vehicle and litres are required");
      return;
    }
    try {
      await createMut.mutateAsync({
        vehicle_id: form.vehicle_id,
        litres: form.litres,
        price_per_litre: form.price_per_litre,
        total_cost: form.total_cost,
        station: form.station,
        odometer_km: form.odometer_km,
        engine_hours: form.engine_hours,
        notes: form.notes,
        logged_at: form.logged_at,
      } as Parameters<typeof createMut.mutateAsync>[0]);
      toast.success("Fuel log created");
      setShowAdd(false);
      setForm({ litres: 0, total_cost: 0, odometer_km: 0 });
    } catch {
      toast.error("Failed to create fuel log");
    }
  };

  const handleExport = () => {
    if (rows.length === 0) return;
    const header = "Date,Vehicle,Litres,Price/L,Total Cost,Odometer,Engine Hours,Station,Notes\n";
    const csv = rows
      .map((r) => {
        const dateStr = r.logged_at ?? r.created_at ?? "";
        return `${dateStr},${r.vehicle_plate ?? ""},${r.litres ?? ""},${r.price_per_litre ?? ""},${r.total_cost ?? ""},${r.odometer_km ?? ""},${r.engine_hours ?? ""},${r.station ?? ""},${(r.notes ?? "").replace(/,/g, " ")}`;
      })
      .join("\n");
    const blob = new Blob([header + csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fuel-logs.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  // Helper to read fields that may differ between old and new useFleet types
  const field = (row: unknown, key: string): unknown => (row as Record<string, unknown>)[key];

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Fuel className="h-5 w-5 text-muted-foreground" />
          <h1 className="text-lg font-semibold">Fuel &amp; Energy</h1>
        </div>
        <div className="flex items-center gap-2">
          {rows.length > 0 && (
            <Button size="sm" variant="outline" onClick={handleExport} title="Export fuel logs as CSV">
              <Download className="h-3.5 w-3.5 mr-1" />
              CSV
            </Button>
          )}
          {hasPermission("create_fuel_logs") && (
            <Button size="sm" onClick={() => setShowAdd(true)}>
              <Plus className="h-3.5 w-3.5 mr-1" />
              Add Fuel Log
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Filter by vehicle plate..."
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value)}
            className="pl-8 h-8 text-sm"
          />
        </div>
      </div>

      {/* Chart */}
      {chartData.length > 0 && (
        <div className="rounded-lg border bg-card p-4">
          <h2 className="text-sm font-medium mb-3">Fuel Cost Over Time (ETB)</h2>
          <div className="h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: unknown) => money(v as number, "ETB")} />
                <Bar dataKey="amount" fill="hsl(var(--primary))" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Table */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center justify-center py-16 text-sm text-muted-foreground">
          <p>Failed to load fuel logs.</p>
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-sm text-muted-foreground">
          <Fuel className="h-8 w-8 mb-2 opacity-40" />
          <p>No fuel logs recorded yet.</p>
        </div>
      ) : (
        <>
          <div className="rounded-lg border overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="text-left px-3 py-2 font-medium">Date</th>
                  <th className="text-left px-3 py-2 font-medium">Vehicle</th>
                  <th className="text-right px-3 py-2 font-medium">Litres</th>
                  <th className="text-right px-3 py-2 font-medium hidden sm:table-cell">Price/L</th>
                  <th className="text-right px-3 py-2 font-medium">Total Cost</th>
                  <th className="text-right px-3 py-2 font-medium hidden md:table-cell">Odometer</th>
                  <th className="text-right px-3 py-2 font-medium hidden md:table-cell">Engine Hrs</th>
                  <th className="text-left px-3 py-2 font-medium hidden lg:table-cell">Station</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((log) => {
                  const litres = (field(log, "litres") as number) ?? 0;
                  const pricePerLitre = field(log, "price_per_litre") as number | null;
                  const totalCost = (field(log, "total_cost") as number) ?? 0;
                  const odoKm = field(log, "odometer_km") as number | null;
                  const engHrs = field(log, "engine_hours") as number | null;
                  const station = field(log, "station") as string | null;
                  const loggedAt = (field(log, "logged_at") as string) ?? (field(log, "created_at") as string) ?? "";
                  const plate = field(log, "vehicle_plate") as string;

                  return (
                    <tr key={log.id} className="border-b hover:bg-muted/30 transition-colors">
                      <td className="px-3 py-2 whitespace-nowrap text-xs text-muted-foreground">
                        {fmtDate(loggedAt)}
                      </td>
                      <td className="px-3 py-2 font-medium">{plate}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{litres.toFixed(1)} L</td>
                      <td className="px-3 py-2 text-right tabular-nums hidden sm:table-cell">
                        {pricePerLitre != null ? money(pricePerLitre) : "-"}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums font-medium">
                        {money(totalCost, "ETB")}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums hidden md:table-cell">
                        {odoKm != null ? `${odoKm.toLocaleString()} km` : "-"}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums hidden md:table-cell">
                        {engHrs != null ? engHrs.toFixed(1) : "-"}
                      </td>
                      <td className="px-3 py-2 hidden lg:table-cell text-muted-foreground">
                        {station ?? "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <LoadMore
            hasNextPage={hasNextPage}
            isFetchingNextPage={isFetchingNextPage}
            fetchNextPage={fetchNextPage}
            loaded={rows.length}
            total={total}
            noun="fuel logs"
          />
        </>
      )}

      {/* Add Fuel Log Dialog */}
      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Fuel Log</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="fl_vehicle" className="text-sm">Vehicle ID</Label>
              <Input
                id="fl_vehicle"
                placeholder="Vehicle ID"
                value={form.vehicle_id ?? ""}
                onChange={(e) => setForm((p) => ({ ...p, vehicle_id: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="fl_litres" className="text-sm">Litres *</Label>
                <Input
                  id="fl_litres"
                  type="number"
                  min={0}
                  step={0.1}
                  value={form.litres ?? ""}
                  onChange={(e) => setForm((p) => ({ ...p, litres: Number(e.target.value) }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fl_ppl" className="text-sm">Price per Litre</Label>
                <Input
                  id="fl_ppl"
                  type="number"
                  min={0}
                  step={0.01}
                  value={form.price_per_litre ?? ""}
                  onChange={(e) => setForm((p) => ({ ...p, price_per_litre: e.target.value ? Number(e.target.value) : undefined }))}
                />
              </div>
            </div>
            {(form.litres ?? 0) > 0 && (form.price_per_litre ?? 0) > 0 && (
              <p className="text-xs text-muted-foreground">
                Estimated total: {money((form.litres ?? 0) * (form.price_per_litre ?? 0), "ETB")}
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="fl_total" className="text-sm">Total Cost (ETB)</Label>
                <Input
                  id="fl_total"
                  type="number"
                  min={0}
                  step={0.01}
                  value={form.total_cost ?? ""}
                  onChange={(e) => setForm((p) => ({ ...p, total_cost: e.target.value ? Number(e.target.value) : undefined }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fl_logged_at" className="text-sm">Date</Label>
                <DateInput
                  id="fl_logged_at"
                  value={form.logged_at ?? ""}
                  onChange={(e) => setForm((p) => ({ ...p, logged_at: e.target.value || undefined }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="fl_odo" className="text-sm">Odometer (km)</Label>
                <Input
                  id="fl_odo"
                  type="number"
                  min={0}
                  value={form.odometer_km ?? ""}
                  onChange={(e) => setForm((p) => ({ ...p, odometer_km: e.target.value ? Number(e.target.value) : undefined }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fl_eng_hrs" className="text-sm">Engine Hours</Label>
                <Input
                  id="fl_eng_hrs"
                  type="number"
                  min={0}
                  step={0.1}
                  value={form.engine_hours ?? ""}
                  onChange={(e) => setForm((p) => ({ ...p, engine_hours: e.target.value ? Number(e.target.value) : undefined }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fl_station" className="text-sm">Station</Label>
              <Input
                id="fl_station"
                placeholder="Station name"
                value={form.station ?? ""}
                onChange={(e) => setForm((p) => ({ ...p, station: e.target.value || undefined }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fl_notes" className="text-sm">Notes</Label>
              <Input
                id="fl_notes"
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
