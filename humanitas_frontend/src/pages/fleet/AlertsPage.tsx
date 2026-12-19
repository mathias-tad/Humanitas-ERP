import { useState, useCallback } from "react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LoadMore } from "@/components/platform/InfiniteList";
import { toast } from "sonner";
import {
  AlertTriangle,
  Loader2,
  CheckCircle,
  Eye,
} from "lucide-react";
import {
  useAlerts,
  useAcknowledgeAlert,
  useResolveAlert,
  ALERT_TYPE_LABELS,
  type AlertStatus,
  type FleetAlert,
} from "@/hooks/useFleet";
import { HistoryRangeBar } from "./HistoryRangeBar";
import { type HistoryRange } from "@/lib/fleetHistoryRange";

// Backend alert severities: critical|high|medium|low|info (NOT 'warning')
type AlertSeverity = "critical" | "high" | "medium" | "low" | "info";

const SEVERITY_BADGE: Record<AlertSeverity, string> = {
  critical: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  high: "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300",
  medium: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300",
  low: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  info: "bg-slate-100 text-slate-600 dark:bg-slate-800/40 dark:text-slate-300",
};

const SEVERITY_LABEL: Record<AlertSeverity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  info: "Info",
};

const STATUS_BADGE: Record<AlertStatus, string> = {
  active: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  acknowledged: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300",
  resolved: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300",
};

export default function AlertsPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<"all" | AlertStatus>("all");
  const [severity, setSeverity] = useState<AlertSeverity | "">("");
  const [vehicleId, setVehicleId] = useState("");
  const [resolveTarget, setResolveTarget] = useState<FleetAlert | null>(null);
  const [resolveNotes, setResolveNotes] = useState("");
  const handleRange = useCallback((_r: HistoryRange) => {
    // Range bar keeps the chosen range in the URL for user context;
    // the alerts list itself uses its own backend filters.
  }, []);

  // Backend ListAlertsQueryDto only supports: vehicle_id, severity, status, page, limit
  // We pass from/to if supported, otherwise the range bar still helps the user pick dates
  const filters = {
    status: tab === "all" ? undefined : tab,
    severity: severity || undefined,
    vehicle_id: vehicleId || undefined,
  };

  const { rows, total, isLoading, isError, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useAlerts(filters as Parameters<typeof useAlerts>[0]);
  const ackMut = useAcknowledgeAlert();
  const resolveMut = useResolveAlert();

  const handleAck = async (id: string) => {
    try {
      await ackMut.mutateAsync(id);
      toast.success("Alert acknowledged");
    } catch {
      toast.error("Failed to acknowledge alert");
    }
  };

  const handleResolve = async () => {
    if (!resolveTarget) return;
    try {
      await resolveMut.mutateAsync(resolveTarget.id);
      toast.success("Alert resolved");
      setResolveTarget(null);
      setResolveNotes("");
    } catch {
      toast.error("Failed to resolve alert");
    }
  };

  const fmtTime = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Helper to read fields from row (handles old/new type shape)
  const field = (row: unknown, key: string): unknown => (row as Record<string, unknown>)[key];

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-muted-foreground" />
          <h1 className="text-lg font-semibold">Fleet Alerts</h1>
        </div>
      </div>

      {/* Range bar */}
      <HistoryRangeBar onRange={handleRange} />

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder="Filter by vehicle ID..."
          value={vehicleId}
          onChange={(e) => setVehicleId(e.target.value)}
          className="h-8 text-sm max-w-[220px]"
        />
        <Select value={severity} onValueChange={(v) => setSeverity(v as AlertSeverity | "")}>
          <SelectTrigger className="w-[140px] h-8 text-sm">
            <SelectValue placeholder="Severity" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All Severities</SelectItem>
            <SelectItem value="critical">Critical</SelectItem>
            <SelectItem value="high">High</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="low">Low</SelectItem>
            <SelectItem value="info">Info</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Tabs */}
      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="active">Active</TabsTrigger>
          <TabsTrigger value="acknowledged">Acknowledged</TabsTrigger>
          <TabsTrigger value="resolved">Resolved</TabsTrigger>
        </TabsList>

        <TabsContent value={tab} className="mt-3">
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : isError ? (
            <div className="flex flex-col items-center justify-center py-16 text-sm text-muted-foreground">
              <p>Failed to load alerts.</p>
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-sm text-muted-foreground">
              <AlertTriangle className="h-8 w-8 mb-2 opacity-40" />
              <p>No alerts found.</p>
            </div>
          ) : (
            <>
              <div className="rounded-lg border overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/40">
                      <th className="text-left px-3 py-2 font-medium">Time</th>
                      <th className="text-left px-3 py-2 font-medium">Vehicle</th>
                      <th className="text-left px-3 py-2 font-medium">Type</th>
                      <th className="text-left px-3 py-2 font-medium hidden md:table-cell">Message</th>
                      <th className="text-left px-3 py-2 font-medium">Severity</th>
                      <th className="text-left px-3 py-2 font-medium">Status</th>
                      <th className="text-right px-3 py-2 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((a) => {
                      const sev = (field(a, "severity") as AlertSeverity) ?? "info";
                      const alertType = field(a, "alert_type") as string;
                      const message = field(a, "message") as string;
                      const plate = field(a, "vehicle_plate") as string;

                      return (
                        <tr
                          key={a.id}
                          className={`border-b hover:bg-muted/30 transition-colors ${
                            sev === "critical" && a.status === "active" ? "bg-red-50/50 dark:bg-red-950/20" : ""
                          }`}
                        >
                          <td className="px-3 py-2 whitespace-nowrap text-xs text-muted-foreground">
                            {fmtTime(a.created_at)}
                          </td>
                          <td className="px-3 py-2 font-medium">{plate}</td>
                          <td className="px-3 py-2">
                            {ALERT_TYPE_LABELS[alertType as keyof typeof ALERT_TYPE_LABELS] ?? alertType}
                          </td>
                          <td className="px-3 py-2 max-w-[300px] truncate hidden md:table-cell text-muted-foreground">
                            {message}
                          </td>
                          <td className="px-3 py-2">
                            <Badge variant="outline" className={`text-[10px] ${SEVERITY_BADGE[sev] ?? SEVERITY_BADGE.info}`}>
                              {sev === "critical" && a.status === "active" && (
                                <span className="inline-block w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse mr-1" />
                              )}
                              {SEVERITY_LABEL[sev] ?? sev}
                            </Badge>
                          </td>
                          <td className="px-3 py-2">
                            <Badge variant="outline" className={`text-[10px] ${STATUS_BADGE[a.status]}`}>
                              {a.status}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {a.status === "active" && hasPermission("acknowledge_fleet_alerts") && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleAck(a.id)}
                                  disabled={ackMut.isPending}
                                  title="Acknowledge alert"
                                >
                                  <Eye className="h-3.5 w-3.5 mr-1" />
                                  Ack
                                </Button>
                              )}
                              {a.status === "acknowledged" && hasPermission("resolve_fleet_alerts") && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setResolveTarget(a);
                                    setResolveNotes("");
                                  }}
                                  title="Resolve alert"
                                >
                                  <CheckCircle className="h-3.5 w-3.5 mr-1" />
                                  Resolve
                                </Button>
                              )}
                            </div>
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
                noun="alerts"
              />
            </>
          )}
        </TabsContent>
      </Tabs>

      {/* Resolve Dialog */}
      <Dialog open={!!resolveTarget} onOpenChange={(o) => !o && setResolveTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resolve Alert</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            {resolveTarget && (
              <div className="text-sm text-muted-foreground">
                {ALERT_TYPE_LABELS[(resolveTarget as unknown as Record<string, string>).alert_type as keyof typeof ALERT_TYPE_LABELS] ??
                  (resolveTarget as unknown as Record<string, string>).alert_type}{" "}
                on {(resolveTarget as unknown as Record<string, string>).vehicle_plate}
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="resolve_notes" className="text-sm">
                Notes (optional)
              </Label>
              <Input
                id="resolve_notes"
                value={resolveNotes}
                onChange={(e) => setResolveNotes(e.target.value)}
                placeholder="Resolution notes..."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setResolveTarget(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleResolve}
              disabled={resolveMut.isPending}
            >
              {resolveMut.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
              Resolve
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
