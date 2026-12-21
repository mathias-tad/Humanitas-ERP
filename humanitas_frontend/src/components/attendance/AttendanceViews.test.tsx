import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AttendanceMonthGrid, AttendanceSummary, AttendanceViewSwitch } from "./AttendanceViews";

vi.mock("@/context/AuthContext", () => ({ getAuthHeaders: () => ({}) }));
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const month = new Date().toISOString().slice(0, 7);
const records = [
  { id: "1", user_id: "u1", full_name: "Abebe", department: "Ops", date: `${month}-02`, status: "Late", late_minutes: 15, early_leave_minutes: 30, actual_in: `${month}-02T05:45:00Z`, actual_out: `${month}-02T14:00:00Z` },
  { id: "2", user_id: "u1", full_name: "Abebe", department: "Ops", date: `${month}-03`, status: "Absent" },
];
const users = [{ id: "u1", full_name: "Abebe", department: "Ops" }, { id: "u2", full_name: "Kebede", department: "IT" }];
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

describe("attendance views", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => records })));
  });

  it("switches views", () => {
    const onChange = vi.fn();
    render(<AttendanceViewSwitch value="list" onChange={onChange} />);
    fireEvent.click(screen.getByRole("tab", { name: "Month grid" }));
    expect(onChange).toHaveBeenCalledWith("grid");
  });

  it("month grid: an icon per day with its times, a legend, totals", async () => {
    wrap(<AttendanceMonthGrid users={users} departments={["IT", "Ops"]} timezone="Africa/Addis_Ababa" />);
    await waitFor(() => expect(screen.getAllByRole("img", { name: /late/i }).length).toBeGreaterThan(0));
    expect(screen.getByLabelText("Legend").textContent).toContain("Late in and early out");
    expect(screen.getAllByRole("img", { name: /15 min late · left 30 min early · in \d{2}:\d{2} · out \d{2}:\d{2}/ }).length).toBeGreaterThan(0);
    expect(screen.getByText("Kebede")).toBeTruthy();
    expect(screen.getByText("2 employee(s) · hover a day for the times and minutes")).toBeTruthy();
  });

  it("summary: totals per employee, sorted, the sort kept", async () => {
    wrap(<AttendanceSummary users={users} departments={["IT", "Ops"]} timezone="UTC" />);
    await waitFor(() => expect(screen.getAllByRole("row").length).toBe(3));
    const first = screen.getAllByRole("row")[1];
    expect(first.textContent).toContain("Abebe");
    expect(first.textContent).toContain("15");
    fireEvent.click(screen.getByRole("button", { name: "Employee" }));
    expect(JSON.parse(window.localStorage.getItem("attendance:summary-sort:v1")!)).toEqual({ key: "name", dir: "desc" });
    expect(screen.getAllByRole("row")[1].textContent).toContain("Kebede");
  });
});
