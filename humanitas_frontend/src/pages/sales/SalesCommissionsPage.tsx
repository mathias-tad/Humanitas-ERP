import { useState } from 'react';
import { Award, Calculator, CheckCircle2, Download, Lock, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { useCompanyScope } from '@/hooks/useCompanyScope';
import {
  downloadCommissionCsv,
  useCommissionLeaderboard,
  useCommissionMutations,
  useCommissionPeople,
  useCommissionPeriodDetail,
  useCommissionPeriods,
  useCommissionPlans,
  type CommissionBasis,
  type CommissionPeriodType,
} from '@/hooks/useSalesCommissions';

const num = (v: number | undefined | null) =>
  Number(v ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function SalesCommissionsPage() {
  const { hasPermission } = useAuth();
  const canEditPlans = hasPermission('edit_commission_plans');
  const canApprove = hasPermission('approve_commissions');
  const canExport = hasPermission('export_commissions');

  const scopeQuery = useCompanyScope(true);
  const activeBranches = (scopeQuery.data?.companies ?? []).flatMap((c) => c.branches ?? []);

  const currentMonth = new Date().toISOString().slice(0, 7);
  const [tab, setTab] = useState<'leaderboard' | 'periods' | 'plans'>('leaderboard');
  const [periodKey, setPeriodKey] = useState(currentMonth);
  const [periodType, setPeriodType] = useState<CommissionPeriodType>('monthly');
  const [branchId, setBranchId] = useState('');
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');

  // New plan form state
  const [planName, setPlanName] = useState('');
  const [basis, setBasis] = useState<CommissionBasis>('invoiced_revenue');
  const [planPeriodType, setPlanPeriodType] = useState<CommissionPeriodType>('monthly');
  const [tier1Max, setTier1Max] = useState('100000');
  const [tier1Rate, setTier1Rate] = useState('2');
  const [tier2Rate, setTier2Rate] = useState('3');
  const [assignPlanId, setAssignPlanId] = useState('');
  const [assignUserId, setAssignUserId] = useState('');
  const [assignQuota, setAssignQuota] = useState('100000');
  const [payRefById, setPayRefById] = useState<Record<string, string>>({});

  const { data: people = [] } = useCommissionPeople();
  const { data: plans = [] } = useCommissionPlans();
  const { data: periods = [] } = useCommissionPeriods();
  const effectivePeriodId = selectedPeriodId || periods[0]?.id || '';
  const { data: periodDetail } = useCommissionPeriodDetail(effectivePeriodId || undefined);
  const { data: leaderboardData, isLoading: loadingLb } = useCommissionLeaderboard(periodKey, periodType, branchId || undefined);

  const { createPlan, deletePlan, assignUser, computePeriod, closePeriod, markPayoutPaid } = useCommissionMutations();

  const handleCreatePlan = async () => {
    if (!planName.trim()) return toast.error('Plan name is required');
    try {
      await createPlan.mutateAsync({
        name: planName.trim(),
        basis,
        period_type: planPeriodType,
        tiers: [
          { min_amount: 0, max_amount: Number(tier1Max) || null, rate_percent: Number(tier1Rate) || 0 },
          ...(tier1Max && Number(tier2Rate) > 0
            ? [{ min_amount: Number(tier1Max), max_amount: null, rate_percent: Number(tier2Rate) }]
            : []),
        ],
      });
      setPlanName('');
      toast.success('Commission plan created');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create plan');
    }
  };

  const handleAssign = async () => {
    if (!assignPlanId || !assignUserId) return toast.error('Select both a plan and a salesperson');
    try {
      await assignUser.mutateAsync({ planId: assignPlanId, user_id: assignUserId, quota_amount: Number(assignQuota) || 0 });
      toast.success('Quota & plan assigned');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to assign plan');
    }
  };

  const handleCompute = async () => {
    try {
      const res = await computePeriod.mutateAsync({ period_key: periodKey, period_type: periodType, branch_id: branchId || undefined });
      setSelectedPeriodId(res.period.id);
      setTab('periods');
      toast.success(`Computed commissions for ${periodKey}`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to compute period');
    }
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Sales Commissions &amp; Leaderboard</h1>
          <p className="text-sm text-muted-foreground">
            Multi-tier commission plans, order splits, period payouts, and representative quota attainment.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canApprove && (
            <Button size="sm" onClick={handleCompute} disabled={computePeriod.isPending}>
              <Calculator className="mr-1.5 h-4 w-4" /> Compute Period ({periodKey})
            </Button>
          )}
          {canExport && effectivePeriodId && (
            <Button size="sm" variant="outline" onClick={() => downloadCommissionCsv(effectivePeriodId)}>
              <Download className="mr-1.5 h-4 w-4" /> Export CSV
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="pt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <Label className="text-xs">Period ({periodType === 'monthly' ? 'YYYY-MM' : 'YYYY-Q1..Q4'})</Label>
            <Input value={periodKey} onChange={(e) => setPeriodKey(e.target.value)} placeholder="2026-12" />
          </div>
          <div>
            <Label className="text-xs">Cadence</Label>
            <Select value={periodType} onValueChange={(v) => setPeriodType(v as CommissionPeriodType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="monthly">Monthly</SelectItem>
                <SelectItem value="quarterly">Quarterly</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {activeBranches.length > 0 && (
            <div>
              <Label className="text-xs">Branch</Label>
              <Select value={branchId || '__all__'} onValueChange={(v) => setBranchId(v === '__all__' ? '' : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">All permitted branches</SelectItem>
                  {activeBranches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </CardContent>
      </Card>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="leaderboard">Leaderboard</TabsTrigger>
          <TabsTrigger value="periods">Periods &amp; Payouts</TabsTrigger>
          <TabsTrigger value="plans">Plans &amp; Quotas</TabsTrigger>
        </TabsList>

        <TabsContent value="leaderboard" className="pt-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Award className="h-4 w-4 text-amber-500" /> Representative Performance ({periodKey})
              </CardTitle>
              <CardDescription>
                {leaderboardData?.sees_all ? 'All salespeople in scope' : 'Personal performance view'}
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {loadingLb ? (
                <p className="text-sm text-muted-foreground">Loading leaderboard…</p>
              ) : !(leaderboardData?.entries?.length) ? (
                <p className="text-sm text-muted-foreground">No commission data computed for {periodKey} yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-2 pr-3">Rank</th>
                      <th className="py-2 pr-3">Salesperson</th>
                      <th className="py-2 pr-3 text-right">Revenue</th>
                      <th className="py-2 pr-3 text-right">Margin</th>
                      <th className="py-2 pr-3 text-right">Quota</th>
                      <th className="py-2 pr-3 text-right">Attainment %</th>
                      <th className="py-2 pr-3 text-right">Commission</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaderboardData.entries.map((e) => (
                      <tr key={e.user_id} className="border-b last:border-0">
                        <td className="py-2 pr-3 font-semibold">#{e.rank}</td>
                        <td className="py-2 pr-3">{e.user_name}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{num(e.revenue)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{num(e.margin)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{num(e.quota_amount)}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{e.quota_attainment_percent.toFixed(1)}%</td>
                        <td className="py-2 pr-3 text-right font-semibold tabular-nums">{num(e.commission_earned)}</td>
                        <td className="py-2">
                          <Badge variant={e.payout_status === 'paid' ? 'default' : 'secondary'}>
                            {e.payout_status === 'paid' ? 'Paid' : 'To pay'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="periods" className="space-y-4 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {periods.map((p) => (
              <Button
                key={p.id}
                size="sm"
                variant={effectivePeriodId === p.id ? 'default' : 'outline'}
                onClick={() => setSelectedPeriodId(p.id)}
              >
                {p.period_key} ({p.status})
              </Button>
            ))}
          </div>

          {periodDetail && (
            <>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base">Payouts — {periodDetail.period.period_key}</CardTitle>
                    <CardDescription>
                      Status: {periodDetail.period.status === 'closed' ? 'Closed (frozen)' : 'Open'}
                    </CardDescription>
                  </div>
                  {canApprove && periodDetail.period.status === 'open' && (
                    <Button size="sm" variant="secondary" onClick={() => closePeriod.mutate(periodDetail.period.id)}>
                      <Lock className="mr-1.5 h-3.5 w-3.5" /> Close Period
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="py-2 pr-3">Salesperson</th>
                        <th className="py-2 pr-3 text-right">Base</th>
                        <th className="py-2 pr-3 text-right">Quota</th>
                        <th className="py-2 pr-3 text-right">Attainment</th>
                        <th className="py-2 pr-3 text-right">Commission</th>
                        <th className="py-2 pr-3">Payout</th>
                        {canApprove && <th className="py-2">Action</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {periodDetail.payouts.map((py) => (
                        <tr key={py.id} className="border-b last:border-0">
                          <td className="py-2 pr-3">{py.user_name}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{num(py.total_base)}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{num(py.quota_amount)}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{Number(py.quota_attainment_percent).toFixed(1)}%</td>
                          <td className="py-2 pr-3 text-right font-semibold tabular-nums">{num(py.commission_amount)}</td>
                          <td className="py-2 pr-3">
                            {py.status === 'paid' ? (
                              <span className="text-emerald-600 text-xs">Paid {py.paid_date ?? ''} {py.payment_reference ? `(${py.payment_reference})` : ''}</span>
                            ) : (
                              <Badge variant="secondary">To pay</Badge>
                            )}
                          </td>
                          {canApprove && (
                            <td className="py-2">
                              {py.status !== 'paid' && periodDetail.period.status !== 'closed' && (
                                <span className="text-xs text-muted-foreground">Close the period to pay</span>
                              )}
                              {py.status !== 'paid' && periodDetail.period.status === 'closed' && (
                                <div className="flex items-center gap-1.5">
                                  <Input
                                    className="h-7 w-28 text-xs"
                                    placeholder="Ref #"
                                    value={payRefById[py.id] ?? ''}
                                    onChange={(e) => setPayRefById({ ...payRefById, [py.id]: e.target.value })}
                                  />
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => markPayoutPaid.mutate({ id: py.id, payment_reference: payRefById[py.id] })}
                                  >
                                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Pay
                                  </Button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Computed Commission Lines ({periodDetail.lines.length})</CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="py-2 pr-3">Rep</th>
                        <th className="py-2 pr-3">Source</th>
                        <th className="py-2 pr-3 text-right">Split %</th>
                        <th className="py-2 pr-3 text-right">Base</th>
                        <th className="py-2 pr-3 text-right">Rate %</th>
                        <th className="py-2 pr-3 text-right">Accel</th>
                        <th className="py-2 text-right">Commission</th>
                      </tr>
                    </thead>
                    <tbody>
                      {periodDetail.lines.map((l) => (
                        <tr key={l.id} className="border-b last:border-0">
                          <td className="py-2 pr-3">{l.user_name}</td>
                          <td className="py-2 pr-3">{l.invoice_name || l.order_name || l.source_type}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{Number(l.split_percent).toFixed(0)}%</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{num(l.base_amount)}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{Number(l.rate_percent).toFixed(2)}%</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{Number(l.accelerator_multiplier).toFixed(2)}x</td>
                          <td className="py-2 text-right font-semibold tabular-nums">{num(l.commission_amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            </>
          )}
        </TabsContent>

        <TabsContent value="plans" className="space-y-4 pt-3">
          {canEditPlans && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader><CardTitle className="text-base">Create Commission Plan</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <Input placeholder="Plan name (e.g. Standard Tiered)" value={planName} onChange={(e) => setPlanName(e.target.value)} />
                  <div className="grid grid-cols-2 gap-2">
                    <Select value={basis} onValueChange={(v) => setBasis(v as CommissionBasis)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="invoiced_revenue">Invoiced Revenue</SelectItem>
                        <SelectItem value="paid_revenue">Paid Revenue</SelectItem>
                        <SelectItem value="gross_margin">Gross Margin</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select value={planPeriodType} onValueChange={(v) => setPlanPeriodType(v as CommissionPeriodType)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="monthly">Monthly</SelectItem>
                        <SelectItem value="quarterly">Quarterly</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <Label className="text-xs">Tier 1 Max</Label>
                      <Input type="number" value={tier1Max} onChange={(e) => setTier1Max(e.target.value)} />
                    </div>
                    <div>
                      <Label className="text-xs">Tier 1 Rate %</Label>
                      <Input type="number" value={tier1Rate} onChange={(e) => setTier1Rate(e.target.value)} />
                    </div>
                    <div>
                      <Label className="text-xs">Above Rate %</Label>
                      <Input type="number" value={tier2Rate} onChange={(e) => setTier2Rate(e.target.value)} />
                    </div>
                  </div>
                  <Button size="sm" onClick={handleCreatePlan} disabled={createPlan.isPending}>
                    <Plus className="mr-1.5 h-3.5 w-3.5" /> Create Plan
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-base">Assign Salesperson &amp; Quota</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <Select value={assignPlanId} onValueChange={setAssignPlanId}>
                    <SelectTrigger><SelectValue placeholder="Select plan" /></SelectTrigger>
                    <SelectContent>
                      {plans.map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select value={assignUserId} onValueChange={setAssignUserId}>
                    <SelectTrigger><SelectValue placeholder="Select salesperson" /></SelectTrigger>
                    <SelectContent>
                      {people.map((u) => (
                        <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div>
                    <Label className="text-xs">Period Quota</Label>
                    <Input type="number" value={assignQuota} onChange={(e) => setAssignQuota(e.target.value)} />
                  </div>
                  <Button size="sm" onClick={handleAssign} disabled={assignUser.isPending}>Assign Plan &amp; Quota</Button>
                </CardContent>
              </Card>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {plans.map((p) => (
              <Card key={p.id}>
                <CardHeader className="flex flex-row items-start justify-between">
                  <div>
                    <CardTitle className="text-base">{p.name}</CardTitle>
                    <CardDescription>{p.basis.replace('_', ' ')} · {p.period_type}</CardDescription>
                  </div>
                  {canEditPlans && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Delete commission plan"
                      title="Delete commission plan"
                      onClick={() => deletePlan.mutate(p.id)}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex flex-wrap gap-1.5">
                    {p.tiers.map((t, i) => (
                      <Badge key={i} variant="outline">
                        {num(t.min_amount)}–{t.max_amount == null ? '∞' : num(t.max_amount)}: {t.rate_percent}%
                      </Badge>
                    ))}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Assigned: {p.assignments.length ? p.assignments.map((a) => `${a.user_name} (${num(a.quota_amount)})`).join(', ') : 'None'}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
