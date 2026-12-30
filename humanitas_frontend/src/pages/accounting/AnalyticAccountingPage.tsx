import { useState } from 'react';
import { Edit2, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  useAnalyticPlans,
  useSaveAnalyticPlan,
  useAnalyticAccounts,
  useSaveAnalyticAccount,
  type AnalyticPlan,
  type AnalyticAccount,
} from '@/hooks/useAnalyticAccounting';

export default function AnalyticAccountingPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_analytic_accounting');

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="Analytic Accounting" description="Organize costs and revenues by analytic plans and accounts." />

      <Tabs defaultValue="plans">
        <TabsList>
          <TabsTrigger value="plans">Plans</TabsTrigger>
          <TabsTrigger value="accounts">Accounts</TabsTrigger>
        </TabsList>

        <TabsContent value="plans" className="pt-2">
          <PlansTab canManage={canManage} />
        </TabsContent>
        <TabsContent value="accounts" className="pt-2">
          <AccountsTab canManage={canManage} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function PlansTab({ canManage }: { canManage: boolean }) {
  const plans = useAnalyticPlans();
  const save = useSaveAnalyticPlan();
  const [editing, setEditing] = useState<AnalyticPlan | 'new' | null>(null);
  const [name, setName] = useState('');
  const [active, setActive] = useState(true);

  const openNew = () => { setEditing('new'); setName(''); setActive(true); };
  const openEdit = (p: AnalyticPlan) => { setEditing(p); setName(p.name); setActive(p.is_active); };

  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined;
    save
      .mutateAsync({ id, body: { name: name.trim(), is_active: active } })
      .then(() => { toast.success(id ? 'Plan updated' : 'Plan created'); setEditing(null); })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const rows: AnalyticPlan[] = plans.data ?? [];

  return (
    <div className="space-y-3">
      {canManage && (
        <div className="flex justify-end">
          <Button onClick={openNew}><Plus className="mr-2 h-4 w-4" /> New plan</Button>
        </div>
      )}

      {plans.isLoading && <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}

      {!plans.isLoading && rows.length === 0 && (
        <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">No analytic plans yet.</div>
      )}

      {rows.length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Status</TableHead>
                {canManage && <TableHead className="w-16 text-right">Edit</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => (
                <TableRow key={p.id} className={!p.is_active ? 'opacity-60' : ''}>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={p.is_active ? 'border-success text-success-foreground' : 'border-border text-muted-foreground'}>
                      {p.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${p.name}`} title="Edit plan" onClick={() => openEdit(p)}>
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New plan' : 'Edit plan'}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="ap-name">Name</Label>
              <Input id="ap-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="Cost centers" />
            </div>
            {editing !== 'new' && (
              <div className="flex items-center justify-between rounded-md border p-3">
                <Label htmlFor="ap-active">Active</Label>
                <Switch id="ap-active" checked={active} onCheckedChange={setActive} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={!name.trim() || save.isPending} onClick={submit}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AccountsTab({ canManage }: { canManage: boolean }) {
  const plans = useAnalyticPlans();
  const [planFilter, setPlanFilter] = useState('all');
  const accts = useAnalyticAccounts({ plan_id: planFilter === 'all' ? undefined : planFilter });
  const save = useSaveAnalyticAccount();

  const [editing, setEditing] = useState<AnalyticAccount | 'new' | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [planId, setPlanId] = useState('');
  const [active, setActive] = useState(true);

  const openNew = () => { setEditing('new'); setName(''); setCode(''); setPlanId(''); setActive(true); };
  const openEdit = (a: AnalyticAccount) => { setEditing(a); setName(a.name); setCode(a.code ?? ''); setPlanId(a.plan_id); setActive(a.is_active); };

  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined;
    save
      .mutateAsync({ id, body: { name: name.trim(), code: code.trim() || null, plan_id: planId, is_active: active } })
      .then(() => { toast.success(id ? 'Account updated' : 'Account created'); setEditing(null); })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const rows: AnalyticAccount[] = accts.data ?? [];
  const planList: AnalyticPlan[] = plans.data ?? [];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select value={planFilter} onValueChange={setPlanFilter}>
          <SelectTrigger className="w-56" aria-label="Filter by plan"><SelectValue placeholder="All plans" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All plans</SelectItem>
            {planList.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {canManage && (
          <Button onClick={openNew}><Plus className="mr-2 h-4 w-4" /> New account</Button>
        )}
      </div>

      {accts.isLoading && <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}

      {!accts.isLoading && rows.length === 0 && (
        <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">No analytic accounts yet.</div>
      )}

      {rows.length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28">Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Status</TableHead>
                {canManage && <TableHead className="w-16 text-right">Edit</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((a) => (
                <TableRow key={a.id} className={!a.is_active ? 'opacity-60' : ''}>
                  <TableCell className="font-mono text-xs">{a.code ?? '—'}</TableCell>
                  <TableCell className="font-medium">{a.name}</TableCell>
                  <TableCell className="text-sm">{a.plan_name}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={a.is_active ? 'border-success text-success-foreground' : 'border-border text-muted-foreground'}>
                      {a.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${a.name}`} title="Edit account" onClick={() => openEdit(a)}>
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New analytic account' : 'Edit analytic account'}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="aa-code">Code (optional)</Label>
                <Input id="aa-code" value={code} maxLength={20} onChange={(e) => setCode(e.target.value)} placeholder="CC100" />
              </div>
              <div className="space-y-1.5">
                <Label>Plan</Label>
                <Select value={planId || undefined} onValueChange={setPlanId}>
                  <SelectTrigger aria-label="Plan"><SelectValue placeholder="Choose plan" /></SelectTrigger>
                  <SelectContent>
                    {planList.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="aa-name">Name</Label>
              <Input id="aa-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Marketing" />
            </div>
            {editing !== 'new' && (
              <div className="flex items-center justify-between rounded-md border p-3">
                <Label htmlFor="aa-active">Active</Label>
                <Switch id="aa-active" checked={active} onCheckedChange={setActive} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={!name.trim() || !planId || save.isPending} onClick={submit}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
