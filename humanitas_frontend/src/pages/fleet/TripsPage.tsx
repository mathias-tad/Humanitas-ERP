import { useState } from "react";
import { useParams } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/design-system/PageHeader";
import { LoadMore } from "@/components/platform/InfiniteList";
import { DateInput } from "@/components/ui/date-input";
import { useTrips } from "@/hooks/useFleet";
import { toast } from "sonner";
import {
  Route,
  Loader2,
  Play,
  Download,
} from "lucide-react";

function formatDurationSeconds(seconds: number | null | undefined): string {
  if (seconds == null || seconds <= 0) return "-";
  const mins = Math.floor(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return `${hrs}h ${rem}m`;
}

export default function TripsPage() {
  const { hasPermission } = useAuth();
  const { vehicleId } = useParams<{ vehicleId?: string }>();
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const trips = useTrips(vehicleId ?? undefined, {
    from: fromDate || undefined,
    to: toDate || undefined,
  });

  const handleRouteReplay = () => {
    toast.info("Route replay coming soon");
  };

  return (
    <div className="p-4 md:p-6 space-y-4">
      <PageHeader
        title={vehicleId ? "Vehicle Trips" : "All Trips"}
        description="Trip history and route tracking"
        actions={
          hasPermission("export_trips") ? (
            <Button size="sm" variant="outline" title="Export trips to CSV">
              <Download className="mr-1.5 h-4 w-4" /> Export
            </Button>
          ) : undefined
        }
      />

      {/* Date range filters */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="trip-from" className="text-xs">From</Label>
          <DateInput
            id="trip-from"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-8 text-sm w-[160px]"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="trip-to" className="text-xs">To</Label>
          <DateInput
            id="trip-to"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-8 text-sm w-[160px]"
          />
        </div>
        {(fromDate || toDate) && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => { setFromDate(""); setToDate(""); }}
            className="text-xs"
          >
            Clear
          </Button>
        )}
      </div>

      {/* Table */}
      {trips.isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : trips.isError ? (
        <p className="text-sm text-destructive py-8 text-center">Failed to load trips.</p>
      ) : !trips.rows.length ? (
        <div className="text-center py-12 text-muted-foreground">
          <Route className="h-8 w-8 mx-auto mb-2 opacity-40" />
          <p className="text-sm">No trips found</p>
        </div>
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                {!vehicleId && <TableHead className="text-xs">Vehicle</TableHead>}
                <TableHead className="text-xs">Driver</TableHead>
                <TableHead className="text-xs">Start</TableHead>
                <TableHead className="text-xs">End</TableHead>
                <TableHead className="text-xs">From</TableHead>
                <TableHead className="text-xs">To</TableHead>
                <TableHead className="text-xs">Duration</TableHead>
                <TableHead className="text-xs text-right">Distance (km)</TableHead>
                <TableHead className="text-xs text-right">Max Speed</TableHead>
                <TableHead className="text-xs text-right">Avg Speed</TableHead>
                <TableHead className="text-xs w-[80px]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {trips.rows.map((trip) => (
                <TableRow key={trip.id}>
                  {!vehicleId && (
                    <TableCell className="text-sm font-medium">{trip.vehicle_plate || "-"}</TableCell>
                  )}
                  <TableCell className="text-sm">{trip.driver_name || "-"}</TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {trip.start_time ? new Date(trip.start_time).toLocaleString() : "-"}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {trip.end_time ? new Date(trip.end_time).toLocaleString() : "-"}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground max-w-[180px] truncate">
                    {trip.start_address || "-"}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground max-w-[180px] truncate">
                    {trip.end_address || "-"}
                  </TableCell>
                  <TableCell className="text-sm">
                    {formatDurationSeconds((trip as any).duration_seconds ?? trip.duration_min * 60)}
                  </TableCell>
                  <TableCell className="text-sm text-right font-mono">
                    {trip.distance_km != null ? trip.distance_km.toFixed(1) : "-"}
                  </TableCell>
                  <TableCell className="text-sm text-right font-mono">
                    {trip.max_speed != null ? `${trip.max_speed}` : "-"}
                  </TableCell>
                  <TableCell className="text-sm text-right font-mono">
                    {trip.avg_speed != null ? `${trip.avg_speed}` : "-"}
                  </TableCell>
                  <TableCell>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={handleRouteReplay}
                      aria-label="Replay trip route"
                      title="Replay trip route"
                    >
                      <Play className="h-3 w-3" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <LoadMore
            hasNextPage={trips.hasNextPage}
            isFetchingNextPage={trips.isFetchingNextPage}
            fetchNextPage={trips.fetchNextPage}
            loaded={trips.rows.length}
            total={trips.total}
            noun="trips"
          />
        </>
      )}
    </div>
  );
}
