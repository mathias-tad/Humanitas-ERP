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
  /** Last check of the employees on the device (access-control devices). */
  check?: UserCheck | null;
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

/** Last check of the device's users (deleted employees are sent again), as one line. */
export interface UserCheck {
  state: QueueState;
  at: string | null;
  missing: number | null;
  reason: string | null;
}

export function userCheckText(check: UserCheck | null | undefined): string {
  if (!check) return "Not checked yet";
  const when = check.at ? ` · ${new Date(check.at).toLocaleString()}` : "";
  if (check.state === "waiting" || check.state === "sent") return `Checking the employees on the device${when}`;
  if (check.state === "failed") return `Check failed: ${check.reason ?? "no answer"}${when}`;
  if (check.missing === null) return `${check.reason ?? "Checked"}${when}`;
  if (check.missing === 0) return `All synced employees are on the device${when}`;
  return `${check.missing} deleted on the device, sent again${when}`;
}
