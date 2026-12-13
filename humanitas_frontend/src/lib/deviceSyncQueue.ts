/**
 * Device sync queue (GET /biometric-devices/:id/sync-queue): types and labels shared by the
 * Devices page and the employee page.
 */
export type QueueState = "waiting" | "sent" | "done" | "failed" | "not_queued";

export interface QueueItem {
  userId: string;
  fullName: string;
  biometricId: string | null;
  state: QueueState;
  reason: string | null;
  updatedAt: string | null;
}

export interface SyncQueue {
  device: { id: string; name: string; serialNumber: string; status: string; lastHeartbeatAt: string | null };
  summary: { total: number; done: number; failed: number; waiting: number; sent: number; notQueued: number };
  schedule: { state: QueueState; reason: string | null; updatedAt: string | null } | null;
  items: QueueItem[];
}

export const QUEUE_STATE_LABEL: Record<QueueState, string> = {
  waiting: "Waiting",
  sent: "Sent",
  done: "On device",
  failed: "Failed",
  not_queued: "Not sent",
};


/** One line for the summary: "12 on device · 2 failed · 1 waiting". */
export function queueSummaryText(s: SyncQueue["summary"]): string {
  const parts = [
    s.done ? `${s.done} on device` : "",
    s.failed ? `${s.failed} failed` : "",
    s.sent ? `${s.sent} sent` : "",
    s.waiting ? `${s.waiting} waiting` : "",
    s.notQueued ? `${s.notQueued} not sent` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "No employees sent to this device yet";
}


/** An employee's state on one device (device_users.sync_status) as the employee page shows it. */
export function deviceSyncLabel(status: string | null | undefined): { label: string; tone: "ok" | "bad" | "wait" } {
  switch (status) {
    case "synced":
      return { label: "On device", tone: "ok" };
    case "failed":
      return { label: "Failed", tone: "bad" };
    default:
      return { label: "Waiting for the device", tone: "wait" };
  }
}
