import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useFleetDashboard, type FleetDashboardData } from '@/hooks/useFleet';
import { Truck, MapPin, AlertTriangle, Wrench, Activity, Wifi, BarChart3, DollarSign, Archive } from 'lucide-react';
import { money } from '@/lib/printFormat';

const KPI_COLORS = {
  moving: 'text-green-600 bg-green-50 dark:bg-green-950/30',
  idle: 'text-yellow-600 bg-yellow-50 dark:bg-yellow-950/30',
  parked: 'text-blue-600 bg-blue-50 dark:bg-blue-950/30',
  offline: 'text-gray-500 bg-gray-50 dark:bg-gray-800/30',
  alerts: 'text-red-600 bg-red-50 dark:bg-red-950/30',
  maintenance: 'text-orange-600 bg-orange-50 dark:bg-orange-950/30',
  cost: 'text-violet-600 bg-violet-50 dark:bg-violet-950/30',
};

const EMPTY: FleetDashboardData = {
  vehicles: { total: 0, active: 0, archived: 0 },
  live_states: { moving: 0, idle: 0, parked: 0, offline: 0 },
  alerts: { total: 0, critical: 0, high: 0, medium: 0, low: 0 },
  maintenance: { overdue: 0, due_today: 0, due_soon: 0 },
  costs_this_month: { fuel_cost: 0, maintenance_cost: 0, total_cost: 0 },
};

export default function FleetDashboardPage() {
  const navigate = useNavigate();
  const { data, isLoading, error } = useFleetDashboard();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-center text-sm text-destructive">
        Failed to load fleet dashboard. Please try again.
      </div>
    );
  }

  const d = data ?? EMPTY;

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-foreground flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-lime-600" />
            Fleet Dashboard
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Real-time overview of your fleet operations
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => navigate('/fleet/map')} aria-label="Open live map">
            <MapPin className="h-3.5 w-3.5 mr-1.5" /> Live Map
          </Button>
          <Button size="sm" onClick={() => navigate('/fleet/vehicles')} aria-label="View all vehicles">
            <Truck className="h-3.5 w-3.5 mr-1.5" /> Vehicles
          </Button>
        </div>
      </div>

      {/* Vehicle KPI Cards */}
      <div>
        <h2 className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wide">Vehicles</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <KpiCard label="Total" value={d.vehicles.total} icon={Truck} color="text-foreground bg-muted/50" />
          <KpiCard label="Active" value={d.vehicles.active} icon={Activity} color={KPI_COLORS.moving} />
          <KpiCard label="Archived" value={d.vehicles.archived} icon={Archive} color={KPI_COLORS.offline} />
          <KpiCard label="Moving" value={d.live_states.moving} icon={Activity} color={KPI_COLORS.moving} />
          <KpiCard label="Idle" value={d.live_states.idle} icon={Wifi} color={KPI_COLORS.idle} />
          <KpiCard label="Parked" value={d.live_states.parked} icon={MapPin} color={KPI_COLORS.parked} />
        </div>
      </div>

      {/* Alerts & Maintenance */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-500" /> Active Alerts
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <StatBlock label="Total" value={d.alerts.total} className="text-red-600" />
              <StatBlock label="Critical" value={d.alerts.critical} className="text-red-700" />
              <StatBlock label="High" value={d.alerts.high} className="text-orange-600" />
              <StatBlock label="Medium" value={d.alerts.medium} className="text-yellow-600" />
            </div>
            <Button
              variant="link" size="sm" className="mt-2 px-0 text-xs"
              onClick={() => navigate('/fleet/alerts')}
              aria-label="View all fleet alerts"
            >
              View all alerts
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Wrench className="h-4 w-4 text-orange-500" /> Maintenance
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-3">
              <StatBlock label="Overdue" value={d.maintenance.overdue} className="text-red-600" />
              <StatBlock label="Due Today" value={d.maintenance.due_today} className="text-orange-600" />
              <StatBlock label="Due Soon" value={d.maintenance.due_soon} className="text-yellow-600" />
            </div>
            <Button
              variant="link" size="sm" className="mt-2 px-0 text-xs"
              onClick={() => navigate('/fleet/maintenance')}
              aria-label="View maintenance plans"
            >
              View maintenance
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Costs This Month */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <DollarSign className="h-4 w-4 text-violet-500" /> Costs This Month
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-4">
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Fuel</p>
              <p className="text-lg font-bold text-foreground">{money(d.costs_this_month.fuel_cost, 'ETB')}</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Maintenance</p>
              <p className="text-lg font-bold text-foreground">{money(d.costs_this_month.maintenance_cost, 'ETB')}</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Total</p>
              <p className="text-lg font-bold text-foreground">{money(d.costs_this_month.total_cost, 'ETB')}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function KpiCard({ label, value, icon: Icon, color, onClick }: {
  label: string;
  value: number;
  icon: React.ElementType;
  color: string;
  onClick?: () => void;
}) {
  return (
    <Card
      className={`cursor-default ${onClick ? 'cursor-pointer hover:shadow-md transition-shadow' : ''}`}
      onClick={onClick}
    >
      <CardContent className="p-3">
        <div className={`flex items-center gap-2 rounded-lg px-2 py-1.5 ${color}`}>
          <Icon className="h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <p className="text-lg font-bold leading-none">{value}</p>
            <p className="text-[10px] mt-0.5 opacity-80">{label}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function StatBlock({ label, value, className }: { label: string; value: number; className?: string }) {
  return (
    <div className="text-center">
      <p className={`text-xl font-bold ${className ?? ''}`}>{value}</p>
      <p className="text-[10px] text-muted-foreground">{label}</p>
    </div>
  );
}
