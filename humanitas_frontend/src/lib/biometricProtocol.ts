/**
 * How a biometric device talks to us, as the Devices list shows it.
 * - ADMS: the device calls our server over HTTP (Push). Attendance firmware speaks PUSH 2.x;
 *   access-control firmware (DeviceType=acc) speaks Security PUSH 3.x.
 * - zkteco: our server calls the device on TCP port 4370 (works only on the same network).
 */
export function biometricProtocolLabel(device: { protocol?: string | null; push_version?: string | null; push_device_type?: string | null }): string {
  const protocol = String(device.protocol ?? "").toLowerCase();
  if (protocol === "adms") {
    const version = device.push_version ? ` ${device.push_version}` : "";
    return device.push_device_type === "acc" ? `ADMS · Security PUSH${version}` : `ADMS · PUSH${version}`;
  }
  if (protocol === "zkteco") return "ZK TCP 4370";
  if (protocol === "anviz") return "Anviz TCP";
  return device.protocol || "—";
}
