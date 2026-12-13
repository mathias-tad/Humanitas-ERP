import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const handlers: Record<string, (e: unknown) => void> = {};
const disconnect = vi.fn();
const io = vi.fn((_url: string, _opts: unknown) => ({
  on: (event: string, fn: (e: unknown) => void) => {
    handlers[event] = fn;
  },
  disconnect,
}));
vi.mock("socket.io-client", () => ({ io: (url: string, opts: unknown) => io(url, opts) }));
vi.mock("@/config/api.config", () => ({ SOCKET_URL: "https://api.example" }));

import { useDeviceSyncEvents } from "./useDeviceSyncEvents";

describe("useDeviceSyncEvents", () => {
  it("listens to the live sync queue on the /devices websocket and stops when unmounted", () => {
    const seen: unknown[] = [];
    const { unmount } = renderHook(() => useDeviceSyncEvents((e) => seen.push(e)));

    expect(io).toHaveBeenCalledWith("https://api.example/devices", expect.objectContaining({ withCredentials: true }));
    handlers["device_sync_queue"]({ deviceId: "d1", userIds: ["u1"] });
    expect(seen).toEqual([{ deviceId: "d1", userIds: ["u1"] }]);

    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it("does not connect while disabled", () => {
    io.mockClear();
    renderHook(() => useDeviceSyncEvents(() => undefined, false));
    expect(io).not.toHaveBeenCalled();
  });
});
