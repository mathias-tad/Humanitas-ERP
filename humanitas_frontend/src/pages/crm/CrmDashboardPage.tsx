import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/context/AuthContext';
import {
  useCrmDashboard, useSalesVelocity, useFunnelReport, useTeamPerformance, useCustomerActivity, formatMoney,
  type CrmDashboard, type SalesVelocity, type FunnelData,
} from '@/hooks/useCrm';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip,
  ResponsiveContainer, Cell,
} from 'recharts';
import { TrendingUp, Users, DollarSign, Target, Gauge, Clock, ArrowRight } from 'lucide-react';

const CHART_COLORS = [
  'var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)',
  'var(--chart-4)', 'var(--chart-5)',
];

const EMPTY_DASHBOARD: CrmDashboard = {
  leads: { total_leads: 0, open_leads: 0, leads_this_month: 0, converted_leads: 0, conversion_rate: 0 },
  deals: { open_deals: 0, won_deals: 0, lost_deals: 0, won_this_month: 0, pipeline_value: 0, won_revenue_this_month: 0, avg_cycle_days: 0, win_rate: 0 },
};

const EMPTY_VELOCITY: SalesVelocity = { open_deals: 0, avg_deal_size: 0, win_rate: 0, avg_cycle_days: 0, velocity: 0 };

const EMPTY_FUNNEL: FunnelData = { leads_created: 0, opportunities_created: 0, deals_won: 0, won_revenue: 0, lead_to_opp_rate: 0, opp_to_won_rate: 0 };

/** CRM Dashboard -- executive overview with KPIs and quick-glance charts (featureslist 4.1 item 1.10). */
export default function CrmDashboardPage() {
  const { hasPermission } = useAuth();
  const { data: dashboard, isLoading: dashLoading, error: dashError } = useCrmDashboard();
  const { data: velocity, isLoading: velLoading } = useSalesVelocity();
  const { data: funnel, isLoading: funnelLoading } = useFunnelReport();
  const { data: teamPerf } = useTeamPerformance();
  const { data: custActivity } = useCustomerActivity();

  if (!hasPermission('view_crm_reports')) {
    return <p className="p-6 text-sm text-muted-foreground">You do not have permission to view CRM reports.</p>;
  }

  const d = dashboard ?? EMPTY_DASHBOARD;
  const v = velocity ?? EMPTY_VELOCITY;
  const f = funnel ?? EMPTY_FUNNEL;

  const pipelineChartData = [
    { name: 'Open', value: d.deals.open_deals },
    { name: 'Won', value: d.deals.won_deals },
    { name: 'Lost', value: d.deals.lost_deals },
  ];

  const funnelChartData = [
    { name: 'Leads', value: f.leads_created },
    { name: 'Opportunities', value: f.opportunities_created },
    { name: 'Won', value: f.deals_won },
  ];

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-[1400px] mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-lg font-bold text-foreground flex items-center gap-2">
          <Gauge className="h-5 w-5 text-primary" />
          CRM Dashboard
        </h1>
        <p className="text-xs text-muted-foreground mt-0.5">
          Executive overview of leads, deals, pipeline and sales velocity.
        </p>
      </div>

      {dashError && <p className="text-sm text-destructive">Failed to load dashboard data.</p>}

      {/* KPI Row 1 -- Leads */}
      <div>
        <h2 className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wide">Leads</h2>
        {dashLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[82px] rounded-lg" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <KpiCard icon={Users} label="Total Leads" value={d.leads.total_leads.toLocaleString()} />
            <KpiCard icon={Target} label="Open Leads" value={d.leads.open_leads.toLocaleString()} />
            <KpiCard icon={TrendingUp} label="Leads This Month" value={d.leads.leads_this_month.toLocaleString()} />
            <KpiCard icon={ArrowRight} label="Conversion Rate" value={`${d.leads.conversion_rate}%`} />
          </div>
        )}
      </div>

      {/* KPI Row 2 -- Deals */}
      <div>
        <h2 className="text-xs font-semibold text-muted-foreground mb-2 uppercase tracking-wide">Deals</h2>
        {dashLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[82px] rounded-lg" />)}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <KpiCard icon={Target} label="Open Deals" value={d.deals.open_deals.toLocaleString()} />
            <KpiCard icon={TrendingUp} label="Won Deals" value={d.deals.won_deals.toLocaleString()} />
            <KpiCard icon={DollarSign} label="Pipeline Value" value={formatMoney(d.deals.pipeline_value)} />
            <KpiCard icon={DollarSign} label="Won Revenue (Month)" value={formatMoney(d.deals.won_revenue_this_month)} />
          </div>
        )}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Pipeline Overview */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Pipeline Overview</CardTitle>
          </CardHeader>
          <CardContent>
            {dashLoading ? (
              <Skeleton className="h-[250px] w-full rounded-lg" />
            ) : (
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={pipelineChartData} barSize={48}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                    <RechartsTooltip />
                    <Bar dataKey="value" name="Deals" radius={[4, 4, 0, 0]}>
                      {pipelineChartData.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Sales Funnel */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Sales Funnel</CardTitle>
          </CardHeader>
          <CardContent>
            {funnelLoading ? (
              <Skeleton className="h-[250px] w-full rounded-lg" />
            ) : (
              <div className="h-[250px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={funnelChartData} layout="vertical" barSize={32}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                    <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                    <RechartsTooltip />
                    <Bar dataKey="value" name="Count" radius={[0, 4, 4, 0]}>
                      {funnelChartData.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            {!funnelLoading && (
              <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
                <span>Lead-to-Opp: <strong className="text-foreground">{f.lead_to_opp_rate}%</strong></span>
                <span>Opp-to-Won: <strong className="text-foreground">{f.opp_to_won_rate}%</strong></span>
                <span>Won Revenue: <strong className="text-foreground">{formatMoney(f.won_revenue)}</strong></span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Sales Velocity */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Gauge className="h-4 w-4 text-primary" /> Sales Velocity
            </CardTitle>
          </CardHeader>
          <CardContent>
            {velLoading ? (
              <Skeleton className="h-[160px] w-full rounded-lg" />
            ) : (
              <div className="space-y-4">
                <div className="text-center">
                  <p className="text-xs text-muted-foreground mb-1">Pipeline Velocity (revenue per day)</p>
                  <p className="text-3xl font-bold tabular-nums">{formatMoney(v.velocity)}</p>
                </div>
                <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground flex-wrap">
                  <span className="rounded bg-muted px-2 py-1 font-medium text-foreground">{v.open_deals} deals</span>
                  <span>x</span>
                  <span className="rounded bg-muted px-2 py-1 font-medium text-foreground">{v.win_rate}% win</span>
                  <span>x</span>
                  <span className="rounded bg-muted px-2 py-1 font-medium text-foreground">{formatMoney(v.avg_deal_size)}</span>
                  <span>/</span>
                  <span className="rounded bg-muted px-2 py-1 font-medium text-foreground">{v.avg_cycle_days}d</span>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Win Rate and Cycle */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-primary" /> Win Rate & Cycle
            </CardTitle>
          </CardHeader>
          <CardContent>
            {dashLoading ? (
              <Skeleton className="h-[160px] w-full rounded-lg" />
            ) : (
              <div className="grid grid-cols-2 gap-6">
                {/* Win Rate visual */}
                <div className="flex flex-col items-center justify-center">
                  <div className="relative h-28 w-28">
                    <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                      <circle cx="50" cy="50" r="40" fill="none" strokeWidth="10" className="stroke-muted" />
                      <circle
                        cx="50" cy="50" r="40" fill="none" strokeWidth="10"
                        className="stroke-primary"
                        strokeDasharray={`${2 * Math.PI * 40 * (d.deals.win_rate / 100)} ${2 * Math.PI * 40}`}
                        strokeLinecap="round"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-2xl font-bold tabular-nums">{d.deals.win_rate}%</span>
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">Win Rate</p>
                </div>

                {/* Avg Cycle Days */}
                <div className="flex flex-col items-center justify-center">
                  <Clock className="h-8 w-8 text-muted-foreground mb-2" />
                  <span className="text-3xl font-bold tabular-nums">{d.deals.avg_cycle_days}</span>
                  <p className="mt-1 text-xs text-muted-foreground">Avg Cycle (days)</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Team Performance & Activity Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Sales Team Performance */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" /> Team Performance
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!teamPerf?.teams?.length ? (
              <p className="py-4 text-sm text-muted-foreground">No team data available.</p>
            ) : (
              <div className="space-y-2">
                {teamPerf.teams.slice(0, 5).map((t) => (
                  <div key={t.id} className="flex items-center justify-between rounded border px-3 py-2 text-sm">
                    <div>
                      <span className="font-medium">{t.name}</span>
                      <span className="ml-2 text-xs text-muted-foreground">{t.member_count} members</span>
                    </div>
                    <div className="flex gap-3 text-xs text-muted-foreground">
                      <span>Won: <strong className="text-foreground">{t.deals_won}</strong></span>
                      <span>Revenue: <strong className="text-foreground">{formatMoney(t.won_revenue)}</strong></span>
                      <span>Pipeline: <strong className="text-foreground">{formatMoney(t.pipeline_value)}</strong></span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Customer Activity */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-primary" /> Customer Activity
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!custActivity ? (
              <p className="py-4 text-sm text-muted-foreground">No activity data available.</p>
            ) : (
              <div className="space-y-3">
                {custActivity.overdue_count > 0 && (
                  <p className="rounded bg-warning-surface px-3 py-1.5 text-xs text-warning-foreground">
                    {custActivity.overdue_count} overdue activities
                  </p>
                )}
                <div className="space-y-1">
                  {custActivity.by_type.slice(0, 5).map((a) => (
                    <div key={a.type} className="flex items-center justify-between text-sm">
                      <span className="capitalize">{a.type}</span>
                      <span className="text-xs text-muted-foreground">{a.completed}/{a.total} completed</span>
                    </div>
                  ))}
                </div>
                {custActivity.top_reps.length > 0 && (
                  <div>
                    <h4 className="mb-1 text-xs font-semibold text-muted-foreground uppercase">Top Reps</h4>
                    {custActivity.top_reps.slice(0, 3).map((r) => (
                      <div key={r.rep} className="flex items-center justify-between text-sm">
                        <span>{r.rep}</span>
                        <span className="text-xs text-muted-foreground">{r.completed} completed</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// ── Internal Components ──────────────────────────────────────────────────────

function KpiCard({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center gap-2 mb-1">
          <Icon className="h-4 w-4 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{label}</p>
        </div>
        <p className="text-3xl font-bold tabular-nums">{value}</p>
      </CardContent>
    </Card>
  );
}
