import { useEffect, useRef } from "react";
import { io } from "socket.io-client";
import { SOCKET_URL } from "@/config/api.config";

export interface DeviceSyncEvent {
  deviceId: string;
  userIds: string[];
}

/**
 * Live sync queue: the server announces "device_sync_queue" on the /devices websocket when Sync
 * Users or Retry failed queues employees, when the terminal collects them, and when it accepts
 * or refuses them. Calls onChange for each announcement while enabled.
 */
export function useDeviceSyncEvents(onChange: (e: DeviceSyncEvent) => void, enabled = true) {
  const handler = useRef(onChange);
  useEffect(() => {
    handler.current = onChange;
  });

  useEffect(() => {
    if (!enabled) return;
    const socket = io(`${SOCKET_URL}/devices`, {
      withCredentials: true,
      transports: ["websocket", "polling"],
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });
    socket.on("device_sync_queue", (e: DeviceSyncEvent) => handler.current(e));
    return () => {
      socket.disconnect();
    };
  }, [enabled]);
}
