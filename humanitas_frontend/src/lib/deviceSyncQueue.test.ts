import { describe, expect, it } from "vitest";
import { deviceSyncLabel, queueSummaryText } from "./deviceSyncQueue";

describe("device sync queue labels", () => {
  it("summarises a device in one line", () => {
    expect(queueSummaryText({ total: 15, done: 12, failed: 2, waiting: 1, sent: 0, notQueued: 0 })).toBe("12 on device · 2 failed · 1 waiting");
    expect(queueSummaryText({ total: 0, done: 0, failed: 0, waiting: 0, sent: 0, notQueued: 0 })).toBe("No employees sent to this device yet");
  });

  it("names an employee's state on a device", () => {
    expect(deviceSyncLabel("synced")).toEqual({ label: "On device", tone: "ok" });
    expect(deviceSyncLabel("failed").tone).toBe("bad");
    expect(deviceSyncLabel("pending").label).toBe("Waiting for the device");
  });
});
