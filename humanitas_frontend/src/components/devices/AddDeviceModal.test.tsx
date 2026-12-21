import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AddDeviceModal, type DeviceData } from "./AddDeviceModal";

// Radix checkboxes measure themselves; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const device: DeviceData = {
  id: "d1", name: "Gate", brand: "ZKTeco", model: "SpeedFace", protocol: "adms", location: "Main",
  ipAddress: "10.0.0.2", port: "4370", serialNumber: "SN1", bioKinds: null, reportedKinds: ["fingerprint", "face"],
};

describe("what a terminal takes, on its edit form", () => {
  it("shows what the terminal reports and saves an administrator's choice", () => {
    const onSave = vi.fn();
    render(<AddDeviceModal isOpen onClose={() => undefined} onSave={onSave} device={device} />);
    expect(screen.getByText("Fingerprint and face")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "As the terminal reports" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Face" }));
    fireEvent.click(screen.getByRole("button", { name: "Update Device" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ bioKinds: ["fingerprint"] }));
  });

  it("is not on the add form (a new terminal reports it when it connects)", () => {
    render(<AddDeviceModal isOpen onClose={() => undefined} onSave={() => undefined} />);
    expect(screen.queryByText("Fingerprint, face and palm it takes")).toBeNull();
  });
});
