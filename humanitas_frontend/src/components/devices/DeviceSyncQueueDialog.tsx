import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Clock, Loader2, RefreshCw, Send, XCircle, CalendarClock, ScanSearch } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { API_BASE_URL } from "@/config/api.config";
import { getAuthHeaders, useAuth } from "@/context/AuthContext";
import { QUEUE_STATE_LABEL, queueSummaryText, userCheckText, type QueueState, type SyncQueue } from "@/lib/deviceSyncQueue";
import { useDeviceSyncEvents } from "@/hooks/useDeviceSyncEvents";

/**
 * Sync queue of one biometric terminal: every employee "Sync Users" sent to it and whether the
 * terminal accepted them (Waiting -> Sent -> Done / Failed with the terminal's reason).
 * Live: updates when the server announces a change on the /devices websocket; a 30-second
 * refresh covers a dropped connection.
 */

const STATE_STYLE: Record<QueueState, string> = {
  waiting: "bg-warning/10 text-warning-foreground border-warning/20",
  sent: "bg-primary/10 text-primary border-primary/20",
  done: "bg-emerald-500/10 text-emerald-600 border-emerald-500/20",
  failed: "bg-destructive/10 text-destructive border-destructive/20",
  not_queued: "bg-surface-2 text-muted-foreground border-border",
};

const STATE_ICON: Record<QueueState, typeof Clock> = {
  waiting: Clock,
  sent: Send,
  done: CheckCircle2,
  failed: XCircle,
  not_queued: Clock,
};

async function call<T>(url: string, method = "GET"): Promise<T> {
  const res = await fetch(url, { method, credentials: "include", headers: getAuthHeaders() });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.message || `Request failed (${res.status})`);
  return (body?.data ?? body) as T;
}

export function DeviceSyncQueueDialog({ device, onClose }: { device: { id: string; name: string } | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canSync = hasPermission("sync_devices") || hasPermission("manage_devices");

  const queue = useQuery<SyncQueue>({
    queryKey: ["device-sync-queue", device?.id],
    queryFn: () => call<SyncQueue>(`${API_BASE_URL}/biometric-devices/${device!.id}/sync-queue`),
    enabled: !!device,
    refetchInterval: 30000,
  });

  useDeviceSyncEvents((e) => {
    if (e.deviceId === device?.id) queryClient.invalidateQueries({ queryKey: ["device-sync-queue", device.id] });
  }, !!device);

  const retry = useMutation({
    mutationFn: () => call<{ message: string }>(`${API_BASE_URL}/biometric-devices/${device!.id}/sync-queue/retry`, "POST"),
    onSuccess: (r) => {
      toast.success(r.message);
      queryClient.invalidateQueries({ queryKey: ["device-sync-queue", device?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const check = useMutation({
    mutationFn: () => call<{ message: string }>(`${API_BASE_URL}/biometric-devices/${device!.id}/sync-queue/check`, "POST"),
    onSuccess: (r) => {
      toast.success(r.message);
      queryClient.invalidateQueries({ queryKey: ["device-sync-queue", device?.id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const q = queue.data;
  const lastSeen = q?.device.lastHeartbeatAt ? new Date(q.device.lastHeartbeatAt).toLocaleString() : "never";

  return (
    <Dialog open={!!device} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-base">Sync queue · {device?.name}</DialogTitle>
          <DialogDescription className="text-xs">
            What Sync Users sent to this device and whether the device accepted it. The device collects waiting employees on its next
            check-in (last seen {lastSeen}).
          </DialogDescription>
        </DialogHeader>

        {queue.isLoading ? (
          <div className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : queue.isError || !q ? (
          <p className="text-sm text-destructive">{(queue.error as Error)?.message || "Could not load the queue"}</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">{queueSummaryText(q.summary)}</p>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => queue.refetch()} disabled={queue.isFetching}>
                  <RefreshCw className={`h-3.5 w-3.5 ${queue.isFetching ? "animate-spin" : ""}`} />
                  Refresh
                </Button>
                {canSync && q.summary.total > 0 && (
                  <Button variant="outline" size="sm" onClick={() => check.mutate()} disabled={check.isPending}>
                    {check.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanSearch className="h-3.5 w-3.5" />}
                    Check device
                  </Button>
                )}
                {canSync && q.summary.failed > 0 && (
                  <Button size="sm" onClick={() => retry.mutate()} disabled={retry.isPending}>
                    {retry.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Retry failed
                  </Button>
                )}
              </div>
            </div>

            {q.schedule && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <CalendarClock className="h-3.5 w-3.5" />
                Access schedule (all day):
                <Badge variant="outline" className={STATE_STYLE[q.schedule.state]}>{QUEUE_STATE_LABEL[q.schedule.state]}</Badge>
                {q.schedule.reason && <span className="text-destructive">{q.schedule.reason}</span>}
              </div>
            )}

            {q.check !== undefined && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <ScanSearch className="h-3.5 w-3.5" />
                <span>
                  Employees deleted on the device are found and sent again (on reconnect and every 6 hours):{" "}
                  <span className={q.check?.state === "failed" ? "text-destructive" : "text-foreground"}>{userCheckText(q.check)}</span>
                </span>
              </div>
            )}

            <div className="flex-1 overflow-y-auto border rounded-md divide-y">
              {q.items.length === 0 ? (
                <p className="p-6 text-sm text-center text-muted-foreground">No employees sent to this device yet. Use Sync Users.</p>
              ) : (
                q.items.map((i) => {
                  const Icon = STATE_ICON[i.state];
                  return (
                    <div key={i.userId} className="px-3 py-2 flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <p className="font-medium truncate">{i.fullName}</p>
                        <p className="text-xs text-muted-foreground font-mono">
                          ID {i.biometricId ?? "—"}
                          {i.updatedAt ? ` · ${new Date(i.updatedAt).toLocaleString()}` : ""}
                        </p>
                        {i.reason && <p className="text-xs text-destructive">{i.reason}</p>}
                      </div>
                      <Badge variant="outline" className={`gap-1 shrink-0 ${STATE_STYLE[i.state]}`}>
                        <Icon className="h-3 w-3" />
                        {QUEUE_STATE_LABEL[i.state]}
                      </Badge>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
