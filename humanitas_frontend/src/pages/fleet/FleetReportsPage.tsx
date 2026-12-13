import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useFleetDashboard, type FleetDashboardData } from '@/hooks/useFleet';
import { money } from '@/lib/printFormat';
import { BarChart3 } from 'lucide-react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts';

const CHART_COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#9ca3af'];
const ALERT_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e'];

const EMPTY: FleetDashboardData = {
  vehicles: { total: 0, active: 0, archived: 0 },
  live_states: { moving: 0, idle: 0, parked: 0, offline: 0 },
  alerts: { total: 0, critical: 0, high: 0, medium: 0, low: 0 },
  maintenance: { overdue: 0, due_today: 0, due_soon: 0 },
  costs_this_month: { fuel_cost: 0, maintenance_cost: 0, total_cost: 0 },
};

export default function FleetReportsPage() {
  const [tab, setTab] = useState('overview');
  const { data, isLoading, error } = useFleetDashboard();

  const d = data ?? EMPTY;

  if (isLoading) {
    return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>;
  }

  if (error) {
    return <div className="p-6 text-center text-sm text-destructive">Failed to load fleet reports.</div>;
  }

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
    <div className="p-4 md:p-6 space-y-4 max-w-[1200px] mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-lg font-bold flex items-center gap-2"><BarChart3 className="h-5 w-5 text-lime-600" /> Fleet Reports</h1>
          <p className="text-xs text-muted-foreground">Analyze fleet performance, costs and utilization</p>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="text-xs">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="costs">Costs This Month</TabsTrigger>
          <TabsTrigger value="alerts">Alerts</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-4 space-y-4">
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
                <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">Overdue</span><span className="text-lg font-bold text-red-600">{d.maintenance.overdue}</span></div>
                <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">Due Today</span><span className="text-lg font-bold text-orange-600">{d.maintenance.due_today}</span></div>
                <div className="flex justify-between items-center"><span className="text-sm text-muted-foreground">Due Soon</span><span className="text-lg font-bold text-yellow-600">{d.maintenance.due_soon}</span></div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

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
                      <Cell fill="#f59e0b" /><Cell fill="#8b5cf6" />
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
