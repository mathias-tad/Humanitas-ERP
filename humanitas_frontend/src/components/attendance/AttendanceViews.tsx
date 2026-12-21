import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarOff,
  CheckCircle2,
  CircleDashed,
  Clock,
  LogIn,
  LogOut,
  Plane,
  Search,
  ShieldCheck,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { API_BASE_URL } from "@/config/api.config";
import { getAuthHeaders } from "@/context/AuthContext";
import type { AttendanceRecord } from "@/hooks/useAttendance";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatInTimeZone } from "@/lib/utils";
import {
  ATTENDANCE_VIEWS,
  DAY_KINDS,
  dayKind,
  dayTooltip,
  employeesOf,
  monthDays,
  monthRange,
  recordsByEmployeeDay,
  summarize,
  type AttendanceView,
  type DayKind,
  type EmployeeSummary,
} from "@/lib/attendanceViews";

/** Icon and colour (theme tokens only) of each kind of day. */
export const DAY_ICONS: Record<DayKind, { icon: LucideIcon; className: string }> = {
  present: { icon: CheckCircle2, className: "text-success" },
  late: { icon: Clock, className: "text-warning-foreground" },
  early: { icon: LogOut, className: "text-warning-foreground" },
  late_early: { icon: AlertTriangle, className: "text-destructive" },
  missed_in: { icon: LogIn, className: "text-info" },
  missed_out: { icon: CircleDashed, className: "text-info" },
  absent: { icon: XCircle, className: "text-destructive" },
  excused: { icon: ShieldCheck, className: "text-primary" },
  leave: { icon: Plane, className: "text-primary" },
  off: { icon: CalendarOff, className: "text-muted-foreground" },
  scheduled: { icon: CircleDashed, className: "text-muted-foreground/60" },
};

export function DayIcon({ kind, title, className = "h-4 w-4" }: { kind: DayKind; title?: string; className?: string }) {
  const { icon: Icon, className: tone } = DAY_ICONS[kind];
  return <Icon className={`${className} ${tone}`} aria-label={title} role="img" />;
}

export function AttendanceLegend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground" aria-label="Legend">
      {DAY_KINDS.map(({ kind, label }) => (
        <span key={kind} className="inline-flex items-center gap-1.5">
          <DayIcon kind={kind} className="h-3.5 w-3.5" />
          {label}
        </span>
      ))}
    </div>
  );
}

/** List / Month grid / Summary; the choice is kept in the browser. */
export function AttendanceViewSwitch({ value, onChange }: { value: AttendanceView; onChange: (v: AttendanceView) => void }) {
  return (
    <div role="tablist" aria-label="Attendance view" className="inline-flex max-w-full overflow-x-auto rounded-lg border bg-muted/40 p-1">
      {ATTENDANCE_VIEWS.map((v) => (
        <button
          key={v.value}
          type="button"
          role="tab"
          aria-selected={value === v.value}
          title={v.hint}
          onClick={() => onChange(v.value)}
          className={`shrink-0 rounded px-3 py-1 text-xs font-medium transition-all ${value === v.value ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}
        >
          {v.label}
        </button>
      ))}
    </div>
  );
}

interface ViewProps {
  users: Array<{ id: string; full_name?: string; department?: string; email?: string; position?: string }>;
  departments: string[];
  timezone: string;
  /** The department the viewer is limited to, if any. */
  lockedDepartment?: string | null;
}

const thisMonth = () => new Date().toISOString().slice(0, 7);

/** A month of records for everyone (or one department). */
function useMonthRecords(month: string, department: string) {
  const { startDate, endDate } = monthRange(month);
  return useQuery<AttendanceRecord[]>({
    queryKey: ["attendance-records", { startDate, endDate, department }],
    queryFn: async () => {
      const params = new URLSearchParams({ startDate, endDate });
      if (department && department !== "all") params.append("department", department);
      const res = await fetch(`${API_BASE_URL}/attendance/records?${params}`, { headers: getAuthHeaders(), credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch attendance records");
      return res.json();
    },
  });
}

function Toolbar({ month, setMonth, search, setSearch, department, setDepartment, departments, locked }: {
  month: string; setMonth: (v: string) => void; search: string; setSearch: (v: string) => void;
  department: string; setDepartment: (v: string) => void; departments: string[]; locked: boolean;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <div className="relative w-full sm:w-64">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search employees…" className="h-9 pl-8 text-sm" aria-label="Search employees" />
      </div>
      <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} className="h-9 w-full text-sm sm:w-40" aria-label="Month" />
      {!locked && (
        <Select value={department} onValueChange={setDepartment}>
          <SelectTrigger className="h-9 w-full text-sm sm:w-48" aria-label="Department"><SelectValue placeholder="All departments" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All departments</SelectItem>
            {departments.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
    </div>
  );
}

/** Employees as rows, the days of the month as columns, an icon per day; totals at the end. */
export function AttendanceMonthGrid({ users, departments, timezone, lockedDepartment }: ViewProps) {
  const [month, setMonth] = useState(thisMonth);
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState(lockedDepartment || "all");
  const query = useMonthRecords(month, lockedDepartment || department);
  const records = useMemo(() => query.data ?? [], [query.data]);
  const days = useMemo(() => monthDays(month), [month]);
  const byDay = useMemo(() => recordsByEmployeeDay(records), [records]);
  const employees = useMemo(() => employeesOf(users, records, { search, department: lockedDepartment || department }), [users, records, search, department, lockedDepartment]);
  const today = new Date().toISOString().slice(0, 10);
  const timeOf = (iso: string) => formatInTimeZone(iso, timezone);

  return (
    <Card className="gap-0 py-0">
      <CardContent className="space-y-3 p-3 sm:p-4">
        <Toolbar month={month} setMonth={setMonth} search={search} setSearch={setSearch} department={department} setDepartment={setDepartment} departments={departments} locked={!!lockedDepartment} />
        <AttendanceLegend />
        {query.isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading the month…</p>
        ) : query.isError ? (
          <p className="py-8 text-center text-sm text-destructive">Could not load the attendance of this month.</p>
        ) : (
          <div className="max-h-[70vh] overflow-auto rounded-md border">
            <table className="w-full border-separate border-spacing-0 text-xs" aria-label="Attendance by day of the month">
              <thead className="sticky top-0 z-20 bg-card">
                <tr>
                  <th className="sticky left-0 z-30 min-w-[160px] border-b bg-card px-2 py-1.5 text-left font-medium">Employee</th>
                  {days.map((d) => (
                    <th
                      key={d.date}
                      className={`min-w-[28px] border-b px-0.5 py-1 text-center font-medium ${d.weekend ? "bg-muted/60" : ""} ${d.date === today ? "text-primary" : ""}`}
                      title={d.date}
                    >
                      <div className="text-[10px] text-muted-foreground">{d.weekday}</div>
                      <div>{d.day}</div>
                    </th>
                  ))}
                  <th className="border-b px-2 py-1.5 text-center font-medium" title="Days worked / late / early out / absent">W · L · E · A</th>
                </tr>
              </thead>
              <tbody>
                {employees.length === 0 ? (
                  <tr><td colSpan={days.length + 2} className="py-8 text-center text-muted-foreground">No employees match.</td></tr>
                ) : employees.map((e) => {
                  const mine = byDay.get(e.userId);
                  const [s] = summarize([e], byDay);
                  return (
                    <tr key={e.userId} className="hover:bg-muted/40">
                      <td className="sticky left-0 z-10 border-b bg-card px-2 py-1">
                        <div className="max-w-[200px] truncate font-medium text-foreground" title={e.name}>{e.name}</div>
                        {e.department && <div className="max-w-[200px] truncate text-[10px] text-muted-foreground">{e.department}</div>}
                      </td>
                      {days.map((d) => {
                        const r = mine?.get(d.date);
                        const tip = dayTooltip(d.date, r, timeOf);
                        return (
                          <td key={d.date} className={`border-b px-0.5 py-1 text-center ${d.weekend ? "bg-muted/40" : ""} ${d.date === today ? "bg-primary/5" : ""}`} title={tip}>
                            {r ? <span className="inline-flex"><DayIcon kind={dayKind(r)} title={tip} /></span> : <span className="text-muted-foreground/40" aria-label={tip}>·</span>}
                          </td>
                        );
                      })}
                      <td className="whitespace-nowrap border-b px-2 py-1 text-center tabular-nums text-muted-foreground">
                        {s.worked} · <span className={s.late ? "text-warning-foreground" : ""}>{s.late}</span> · <span className={s.early ? "text-warning-foreground" : ""}>{s.early}</span> · <span className={s.absent ? "text-destructive" : ""}>{s.absent}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{employees.length} employee(s) · hover a day for the times and minutes</p>
      </CardContent>
    </Card>
  );
}

type SortKey = keyof Pick<EmployeeSummary, "name" | "department" | "worked" | "onTime" | "late" | "lateMinutes" | "early" | "earlyMinutes" | "absent" | "excused" | "missed" | "hours" | "overtime" | "rate" | "email" | "position">;
const SORT_KEY = "attendance:summary-sort:v1";

const SUMMARY_COLUMNS: Array<{ key: SortKey; label: string; numeric?: boolean; extra?: boolean }> = [
  { key: "name", label: "Employee" },
  { key: "department", label: "Department" },
  { key: "worked", label: "Days worked", numeric: true },
  { key: "onTime", label: "On time", numeric: true },
  { key: "late", label: "Late in", numeric: true },
  { key: "lateMinutes", label: "Late min", numeric: true },
  { key: "early", label: "Early out", numeric: true },
  { key: "earlyMinutes", label: "Early min", numeric: true },
  { key: "absent", label: "Absent", numeric: true },
  { key: "excused", label: "Excused / leave", numeric: true },
  { key: "missed", label: "Missed punches", numeric: true },
  { key: "hours", label: "Hours", numeric: true },
  { key: "rate", label: "Attendance %", numeric: true },
  { key: "overtime", label: "Overtime h", numeric: true, extra: true },
  { key: "email", label: "Email", extra: true },
  { key: "position", label: "Position", extra: true },
];

function loadSort(): { key: SortKey; dir: "asc" | "desc" } {
  try {
    const v = JSON.parse(window.localStorage.getItem(SORT_KEY) ?? "null");
    if (v && SUMMARY_COLUMNS.some((c) => c.key === v.key) && (v.dir === "asc" || v.dir === "desc")) return v;
  } catch { /* default */ }
  return { key: "lateMinutes", dir: "desc" };
}

/** Totals per employee for the month, sortable by any column (for many employees). */
export function AttendanceSummary({ users, departments, lockedDepartment }: ViewProps) {
  const [month, setMonth] = useState(thisMonth);
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState(lockedDepartment || "all");
  const [sort, setSort] = useState(loadSort);
  const query = useMonthRecords(month, lockedDepartment || department);
  const records = useMemo(() => query.data ?? [], [query.data]);
  const rows = useMemo(() => {
    const list = summarize(employeesOf(users, records, { search, department: lockedDepartment || department }), recordsByEmployeeDay(records));
    const dir = sort.dir === "asc" ? 1 : -1;
    return list.sort((a, b) => {
      const x = a[sort.key] ?? "";
      const y = b[sort.key] ?? "";
      if (typeof x === "number" && typeof y === "number") return (x - y) * dir || a.name.localeCompare(b.name);
      return String(x).localeCompare(String(y)) * dir;
    });
  }, [users, records, search, department, lockedDepartment, sort]);

  const sortBy = (key: SortKey) => {
    const next = { key, dir: sort.key === key && sort.dir === "desc" ? "asc" as const : "desc" as const };
    setSort(next);
    try { window.localStorage.setItem(SORT_KEY, JSON.stringify(next)); } catch { /* not kept */ }
  };
  const cell = (s: EmployeeSummary, key: SortKey) => {
    const v = s[key];
    if (key === "rate") return v == null ? "—" : `${v}%`;
    if (v === 0) return <span className="text-muted-foreground/60">0</span>;
    if ((key === "late" || key === "lateMinutes" || key === "early" || key === "earlyMinutes") && v) return <span className="font-medium text-warning-foreground">{v}</span>;
    if ((key === "absent" || key === "missed") && v) return <span className="font-medium text-destructive">{v}</span>;
    return v ?? "—";
  };

  return (
    <Card className="gap-0 py-0">
      <CardContent className="space-y-3 p-3 sm:p-4">
        <Toolbar month={month} setMonth={setMonth} search={search} setSearch={setSearch} department={department} setDepartment={setDepartment} departments={departments} locked={!!lockedDepartment} />
        {query.isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading the month…</p>
        ) : query.isError ? (
          <p className="py-8 text-center text-sm text-destructive">Could not load the attendance of this month.</p>
        ) : (
          <Table persistKey="attendance-summary">
            <TableHeader>
              <TableRow>
                {SUMMARY_COLUMNS.map((c) => (
                  <TableHead key={c.key} defaultHidden={c.extra} className={c.numeric ? "text-right" : ""}>
                    <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => sortBy(c.key)} title={`Sort by ${c.label}`}>
                      {c.label}
                      {sort.key === c.key && (sort.dir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                    </button>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow><TableCell colSpan={SUMMARY_COLUMNS.length} className="py-8 text-center text-muted-foreground">No employees match.</TableCell></TableRow>
              ) : rows.map((s) => (
                <TableRow key={s.userId}>
                  {SUMMARY_COLUMNS.map((c) => (
                    <TableCell key={c.key} className={`${c.numeric ? "text-right tabular-nums" : ""} ${c.key === "name" ? "font-medium" : ""}`}>
                      {cell(s, c.key)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <p className="text-xs text-muted-foreground">{rows.length} employee(s) · click a column to sort · more columns from the icon at the end of the header</p>
      </CardContent>
    </Card>
  );
}
