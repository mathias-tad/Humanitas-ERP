import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ShareTemplatesDialog } from "./ShareTemplatesDialog";

vi.mock("@/context/AuthContext", () => ({ getAuthHeaders: () => ({}) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const terminals = [
  { id: "t-1", name: "Main entrance", serial_number: "SN1", branch_id: "b-1", is_authorized: true },
  { id: "t-2", name: "Warehouse gate", serial_number: "SN2", branch_id: "b-2", is_authorized: true },
  { id: "t-3", name: "Not yet allowed", serial_number: "SN3", branch_id: "b-1", is_authorized: false },
];

describe("ShareTemplatesDialog", () => {
  const posted: unknown[] = [];
  beforeEach(() => {
    posted.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        posted.push({ url, body: JSON.parse(String(init.body)) });
        return { ok: true, json: async () => ({ message: "2 template(s) queued to 2 terminal(s)" }) };
      }
      return { ok: true, json: async () => terminals };
    }));
  });

  it("ticks the employee's branch, lets other branches be added and sends to the ones ticked", async () => {
    const onDone = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ShareTemplatesDialog open onClose={() => {}} userId="u-1" employeeName="Abebe" employeeBranchId="b-1" onDone={onDone} />
      </QueryClientProvider>,
    );
    await screen.findByText("Main entrance");
    expect(screen.queryByText("Not yet allowed")).toBeNull();
    expect(screen.getByText(/other branch/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Main entrance" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Warehouse gate" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "Warehouse gate" }));
    fireEvent.click(screen.getByRole("button", { name: /Send to 2 terminals/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(posted).toEqual([{ url: expect.stringContaining("/biometric-devices/users/u-1/templates/share"), body: { deviceIds: ["t-1", "t-2"] } }]);
  });
});
