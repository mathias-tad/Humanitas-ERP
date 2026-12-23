import { useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ALL_OPTION, fromAllOption, toAllOption } from '@/lib/selectAll';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  useFleetDashboard, useFleetReport, useFleetReportCsvUrl, useGroups,
  type FleetDashboardData, type FleetReportRow,
} from '@/hooks/useFleet';
import { HistoryRangeBar } from './HistoryRangeBar';
import { durationText, rangeToUrl, type HistoryRange } from '@/lib/fleetHistoryRange';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { money } from '@/lib/printFormat';
import { API_BASE_URL } from '@/config/api.config';
import { BarChart3, Download, Loader2 } from 'lucide-react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';

const CHART_COLORS = ['var(--success)', 'var(--chart-1)', 'var(--warning)', 'var(--muted-foreground)'];
const ALERT_COLORS = ['var(--destructive)', 'var(--chart-3)', 'var(--warning)', 'var(--success)'];

const EMPTY: FleetDashboardData = {
  vehicles: { total: 0, active: 0, archived: 0 },
  live_states: { moving: 0, idle: 0, parked: 0, offline: 0 },
  alerts: { total: 0, critical: 0, high: 0, medium: 0, low: 0 },
  maintenance: { overdue: 0, due_today: 0, due_soon: 0 },
  costs_this_month: { fuel_cost: 0, maintenance_cost: 0, total_cost: 0 },
};

type SortField = 'plate' | 'trips' | 'distance_km' | 'driving_seconds' | 'idle_seconds' | 'max_speed'
  | 'parking_count' | 'fuel_litres' | 'fuel_cost' | 'litres_per_100km' | 'charging_kwh' | 'alerts' | 'serious_alerts' | 'other_costs';

export default function FleetReportsPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState('vehicles');

  // Vehicles report state
  const [range, setRange] = useState<HistoryRange | null>(null);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [groupId, setGroupId] = useState<string>('');
  const [sortField, setSortField] = useState<SortField>('distance_km');
  const [sortAsc, setSortAsc] = useState(false);

  const { data: groups } = useGroups();
  const report = useFleetReport(range, groupId || undefined);
  const csvUrl = useFleetReportCsvUrl(range, groupId || undefined);

  // Overview data
  const { data: dashData, isLoading: dashLoading, error: dashError } = useFleetDashboard();
  const d = dashData ?? EMPTY;

  const handleRange = useCallback((r: HistoryRange) => {
    setRange(r);
    setRangeError(null);
  }, []);

  // Handle report errors (e.g. range too long)
  if (report.error && !rangeError) {
    const msg = (report.error as Error).message ?? 'Failed to load report';
    setRangeError(msg);
  }

  // Sorted data
  const sortedData = useMemo(() => {
    if (!report.data?.data) return [];
    const data = [...report.data.data];
    data.sort((a, b) => {
      const field = sortField;
      const av = field === 'plate' ? a.plate : (a[field as keyof FleetReportRow] ?? 0);
      const bv = field === 'plate' ? b.plate : (b[field as keyof FleetReportRow] ?? 0);
      if (typeof av === 'string' && typeof bv === 'string') {
        return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      }
      return sortAsc ? (Number(av) - Number(bv)) : (Number(bv) - Number(av));
    });
    return data;
  }, [report.data, sortField, sortAsc]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const handleExportCsv = () => {
    if (!csvUrl) return;
    // Build full URL with auth
    const fullUrl = `${API_BASE_URL}${csvUrl}`;
    window.open(fullUrl, '_blank');
  };

  const handleRowClick = (vehicleId: string) => {
    const rangeStr = range ? rangeToUrl('custom', range.from.slice(0, 10), new Date(new Date(range.to).getTime() - 86400000).toISOString().slice(0, 10)) : '';
    navigate(`/fleet/vehicles/${vehicleId}?tab=history${rangeStr ? '&' + rangeStr.slice(1) : ''}`);
  };

  // Overview charts
  const statusData = [
    { name: 'Moving', value: d.live_states.moving },
    { name: 'Idle', value: d.live_states.idle },
    { name: 'Parked', value: d.live_states.parked },
    { name: 'Offline', value: d.live_states.offline },
  ];
  const alertData = [
    { name: 'Critical', value: d.alerts.critical },
    { name: 'High', value: d.alerts.high },
    { name: 'Medium', value: d.alerts.medium },
    { name: 'Low', value: d.alerts.low },
  ];
  const costData = [
    { name: 'Fuel', value: d.costs_this_month.fuel_cost },
    { name: 'Maintenance', value: d.costs_this_month.maintenance_cost },
  ];

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-[1400px] mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-lg font-bold flex items-center gap-2"><BarChart3 className="h-5 w-5 text-lime-600" /> Fleet Reports</h1>
          <p className="text-xs text-muted-foreground">Analyze fleet performance, costs and utilization</p>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="text-xs">
          <TabsTrigger value="vehicles">Vehicles</TabsTrigger>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="costs">Costs This Month</TabsTrigger>
          <TabsTrigger value="alerts">Alerts</TabsTrigger>
        </TabsList>

        {/* Vehicles Report */}
        <TabsContent value="vehicles" className="mt-4 space-y-4">
          <HistoryRangeBar onRange={handleRange} error={rangeError} />

          <div className="flex flex-wrap items-center gap-2">
            <Select value={toAllOption(groupId)} onValueChange={(v) => setGroupId(fromAllOption(v))}>
              <SelectTrigger className="w-[200px] h-8 text-xs">
                <SelectValue placeholder="All groups" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_OPTION}>All groups</SelectItem>
                {(groups ?? []).map((g) => (
                  <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {hasPermission('export_fleet_reports') && csvUrl && (
              <Button size="sm" variant="outline" onClick={handleExportCsv} title="Export fleet report to CSV" className="text-xs">
                <Download className="h-3.5 w-3.5 mr-1" /> Export CSV
              </Button>
            )}
          </div>

          {report.isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : report.error ? (
            <div className="text-sm text-destructive text-center py-8">
              {(report.error as Error).message ?? 'Failed to load report'}
            </div>
          ) : report.data && (
            <>
              {/* Totals row on top */}
              {report.data.totals.vehicles > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                  <ReportStat label="Vehicles" value={String(report.data.totals.vehicles)} />
                  <ReportStat label="Trips" value={String(report.data.totals.trips)} />
                  <ReportStat label="Distance" value={`${report.data.totals.distance_km.toFixed(0)} km`} />
                  <ReportStat label="Driving" value={durationText(report.data.totals.driving_seconds)} />
                  <ReportStat label="Fuel" value={`${report.data.totals.fuel_litres.toFixed(0)} L`} />
                  <ReportStat label="Alerts" value={String(report.data.totals.alerts)} />
                </div>
              )}

              {/* Table */}
              {sortedData.length > 0 ? (
                <div className="rounded-lg border overflow-x-auto">
                  <Table className="text-xs whitespace-nowrap">
                    <TableHeader className="erp-table-header">
                      <TableRow>
                        <SortHeader field="plate" label="Plate" current={sortField} asc={sortAsc} onSort={toggleSort} />
                        <TableHead>Make/Model</TableHead>
                        <SortHeader field="trips" label="Trips" current={sortField} asc={sortAsc} onSort={toggleSort} right />
                        <SortHeader field="distance_km" label="Distance" current={sortField} asc={sortAsc} onSort={toggleSort} right />
                        <SortHeader field="driving_seconds" label="Driving" current={sortField} asc={sortAsc} onSort={toggleSort} right />
                        <SortHeader field="idle_seconds" label="Idling" current={sortField} asc={sortAsc} onSort={toggleSort} right />
                        <SortHeader field="max_speed" label="Max spd" current={sortField} asc={sortAsc} onSort={toggleSort} right />
                        <SortHeader field="parking_count" label="Parking" current={sortField} asc={sortAsc} onSort={toggleSort} right />
                        <SortHeader field="fuel_litres" label="Fuel L" current={sortField} asc={sortAsc} onSort={toggleSort} right />
                        <SortHeader field="fuel_cost" label="Fuel cost" current={sortField} asc={sortAsc} onSort={toggleSort} right />
                        <SortHeader field="litres_per_100km" label="L/100km" current={sortField} asc={sortAsc} onSort={toggleSort} right />
                        <SortHeader field="charging_kwh" label="kWh" current={sortField} asc={sortAsc} onSort={toggleSort} right />
                        <SortHeader field="alerts" label="Alerts" current={sortField} asc={sortAsc} onSort={toggleSort} right />
                        <SortHeader field="serious_alerts" label="Serious" current={sortField} asc={sortAsc} onSort={toggleSort} right />
                        <SortHeader field="other_costs" label="Other costs" current={sortField} asc={sortAsc} onSort={toggleSort} right />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedData.map((row) => (
                        <TableRow
                          key={row.vehicle_id}
                          className="erp-table-row cursor-pointer"
                          onClick={() => handleRowClick(row.vehicle_id)}
                        >
                          <TableCell className="font-medium">{row.plate}</TableCell>
                          <TableCell className="text-muted-foreground">{row.make} {row.model}</TableCell>
                          <TableCell className="text-right font-mono">{row.trips}</TableCell>
                          <TableCell className="text-right font-mono">{row.distance_km.toFixed(1)}</TableCell>
                          <TableCell className="text-right">{durationText(row.driving_seconds)}</TableCell>
                          <TableCell className="text-right">{durationText(row.idle_seconds)}</TableCell>
                          <TableCell className="text-right font-mono">{row.max_speed}</TableCell>
                          <TableCell className="text-right font-mono">{row.parking_count}</TableCell>
                          <TableCell className="text-right font-mono">{row.fuel_litres.toFixed(1)}</TableCell>
                          <TableCell className="text-right font-mono">{row.fuel_cost.toFixed(0)}</TableCell>
                          <TableCell className="text-right font-mono">{row.litres_per_100km ?? '-'}</TableCell>
                          <TableCell className="text-right font-mono">{row.charging_kwh.toFixed(1)}</TableCell>
                          <TableCell className="text-right font-mono">{row.alerts}</TableCell>
                          <TableCell className="text-right font-mono">{row.serious_alerts}</TableCell>
                          <TableCell className="text-right font-mono">{row.other_costs.toFixed(0)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="text-center py-12 text-sm text-muted-foreground">No vehicles found for this range.</div>
              )}
            </>
          )}
        </TabsContent>

        {/* Overview tab (preserved from original) */}
        <TabsContent value="overview" className="mt-4 space-y-4">
          {dashLoading ? (
            <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>
          ) : dashError ? (
            <div className="p-6 text-center text-sm text-destructive">Failed to load fleet reports.</div>
          ) : (
            <>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <StatCard label="Total Vehicles" value={d.vehicles.total} />
                <StatCard label="Active" value={d.vehicles.active} />
                <StatCard label="Archived" value={d.vehicles.archived} />
                <StatCard label="Active Alerts" value={d.alerts.total} />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm">Fleet Status</CardTitle></CardHeader>
                  <CardContent className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={statusData}
                          cx="50%" cy="50%" outerRadius={80} dataKey="value"
                          label={({ name, value }) => value > 0 ? `${name}: ${value}` : ''}
                        >
                          {statusData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i]} />)}
                        </Pie>
                        <Tooltip />
                      </PieChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm">Maintenance Status</CardTitle></CardHeader>
                  <CardContent className="space-y-3 pt-4">
                    <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">Overdue</span><span className="text-lg font-bold text-destructive">{d.maintenance.overdue}</span></div>
                    <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">Due Today</span><span className="text-lg font-bold text-warning-foreground">{d.maintenance.due_today}</span></div>
                    <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">Due Soon</span><span className="text-lg font-bold text-warning-foreground">{d.maintenance.due_soon}</span></div>
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </TabsContent>

        {/* Costs tab */}
        <TabsContent value="costs" className="mt-4 space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <StatCard label="Fuel Cost" value={0} displayValue={money(d.costs_this_month.fuel_cost, 'ETB')} />
            <StatCard label="Maintenance Cost" value={0} displayValue={money(d.costs_this_month.maintenance_cost, 'ETB')} />
            <StatCard label="Total Cost" value={0} displayValue={money(d.costs_this_month.total_cost, 'ETB')} />
          </div>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">Cost Breakdown</CardTitle></CardHeader>
            <CardContent className="h-56">
              {d.costs_this_month.total_cost > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={costData}
                      cx="50%" cy="50%" innerRadius={40} outerRadius={80} paddingAngle={3} dataKey="value"
                      label={({ name, value }) => `${name}: ${money(value, 'ETB')}`}
                    >
                      <Cell fill="var(--warning)" /><Cell fill="var(--chart-4)" />
                    </Pie>
                    <Tooltip formatter={(v: unknown) => money(v as number, 'ETB')} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-xs text-muted-foreground">No cost data this month</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Alerts tab */}
        <TabsContent value="alerts" className="mt-4 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <StatCard label="Total Alerts" value={d.alerts.total} />
            <StatCard label="Critical" value={d.alerts.critical} />
            <StatCard label="High" value={d.alerts.high} />
            <StatCard label="Medium" value={d.alerts.medium} />
            <StatCard label="Low" value={d.alerts.low} />
          </div>
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-sm">Alert Severity Distribution</CardTitle></CardHeader>
            <CardContent className="h-56">
              {d.alerts.total > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={alertData}
                      cx="50%" cy="50%" outerRadius={80} dataKey="value"
                      label={({ name, value }) => value > 0 ? `${name}: ${value}` : ''}
                    >
                      {alertData.map((_, i) => <Cell key={i} fill={ALERT_COLORS[i]} />)}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex items-center justify-center h-full text-xs text-muted-foreground">No active alerts</div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function StatCard({ label, value, displayValue }: { label: string; value: number; displayValue?: string }) {
  return (
    <Card>
      <CardContent className="p-3 text-center">
        <p className="text-xl font-bold">{displayValue ?? value}</p>
        <p className="text-[10px] text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  );
}

function ReportStat({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="p-2.5 text-center">
        <p className="text-sm font-bold">{value}</p>
        <p className="text-[10px] text-muted-foreground">{label}</p>
      </CardContent>
    </Card>
  );
}

function SortHeader({ field, label, current, asc, onSort, right }: {
  field: SortField;
  label: string;
  current: SortField;
  asc: boolean;
  onSort: (f: SortField) => void;
  right?: boolean;
}) {
  const active = current === field;
  return (
    <th
      className={`px-2 py-1.5 font-medium cursor-pointer hover:bg-muted/60 select-none ${right ? 'text-right' : 'text-left'}`}
      onClick={() => onSort(field)}
    >
      {label}{active ? (asc ? ' ^' : ' v') : ''}
    </th>
  );
}
