import { useState } from 'react';
import { DollarSign, Loader2, MapPin, Pencil, Plus, Target, Users } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DateInput } from '@/components/ui/date-input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { UserSelect } from '@/components/crm/CrmCommon';
import {
  useTeams, useSaveTeam,
  useTerritories, useSaveTerritory,
  useTargets, useSaveTarget,
  useCommissions, useSetCommission,
  formatMoney,
  type CrmTeam, type CrmTerritory, type CrmTarget,
} from '@/hooks/useCrm';

/* ------------------------------------------------------------------ */
/*  Teams tab                                                          */
/* ------------------------------------------------------------------ */

function TeamDialog({ team, onClose }: { team: CrmTeam | 'new' | null; onClose: () => void }) {
  const editing = team && team !== 'new' ? team : null;
  const save = useSaveTeam();
  const [name, setName] = useState(editing?.name ?? '');
  const [leaderId, setLeaderId] = useState<string | null>(editing?.leader_id ?? null);
  const [isActive, setIsActive] = useState(editing?.is_active ?? true);
  const [memberIds, setMemberIds] = useState(editing?.members.map((m) => m.user_id).join(', ') ?? '');

  const submit = async () => {
    if (!name.trim()) { toast.error('Team name is required'); return; }
    try {
      await save.mutateAsync({
        id: editing?.id,
        input: {
          name: name.trim(),
          leader_id: leaderId,
          member_ids: memberIds ? memberIds.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
          ...(editing ? { is_active: isActive } : {}),
        },
      });
      toast.success(editing ? 'Team saved' : 'Team created');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Dialog open={!!team} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{editing ? `Edit ${editing.name}` : 'New team'}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="team-name">Name</Label>
            <Input id="team-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Enterprise Sales" />
          </div>
          <div className="space-y-1.5">
            <Label>Leader</Label>
            <UserSelect value={leaderId} onChange={setLeaderId} placeholder="No leader" />
          </div>
          {editing && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="team-members">Member IDs (comma-separated)</Label>
                <Input id="team-members" value={memberIds} onChange={(e) => setMemberIds(e.target.value)} placeholder="user-id-1, user-id-2" />
              </div>
              <div className="flex items-center gap-2">
                <Switch id="team-active" checked={isActive} onCheckedChange={setIsActive} />
                <Label htmlFor="team-active">Active</Label>
              </div>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={save.isPending}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TeamsTab() {
  const { hasPermission } = useAuth();
  const [showArchived, setShowArchived] = useState(false);
  const { data: teams } = useTeams(showArchived);
  const [dialog, setDialog] = useState<CrmTeam | 'new' | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {hasPermission('create_crm_teams') && (
          <Button onClick={() => setDialog('new')} title={shortcutHint('New team', 'n')}>
            <Plus className="mr-2 h-4 w-4" /> New team
          </Button>
        )}
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={showArchived} onCheckedChange={setShowArchived} /> Show inactive
        </label>
      </div>
      <Table>
        <TableHeader className="erp-table-header">
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Leader</TableHead>
            <TableHead className="text-right">Members</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="w-12" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {(teams ?? []).map((t) => (
            <TableRow key={t.id} className="erp-table-row">
              <TableCell className="font-medium">{t.name}</TableCell>
              <TableCell>{t.leader_name ?? <span className="text-muted-foreground">None</span>}</TableCell>
              <TableCell className="text-right tabular-nums">{t.member_count}</TableCell>
              <TableCell>
                {t.is_active
                  ? <Badge variant="success-surface">Active</Badge>
                  : <Badge variant="secondary">Inactive</Badge>}
              </TableCell>
              <TableCell>
                {hasPermission('edit_crm_teams') && (
                  <Button size="icon-sm" variant="ghost" aria-label={`Edit ${t.name}`} onClick={() => setDialog(t)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
          {!(teams ?? []).length && (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                <Users className="mx-auto mb-2 h-6 w-6 opacity-40" />
                No teams yet.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {dialog && <TeamDialog team={dialog} onClose={() => setDialog(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Territories tab                                                    */
/* ------------------------------------------------------------------ */

function TerritoryDialog({ territory, teams, onClose }: {
  territory: CrmTerritory | 'new' | null;
  teams: CrmTeam[];
  onClose: () => void;
}) {
  const editing = territory && territory !== 'new' ? territory : null;
  const save = useSaveTerritory();
  const [name, setName] = useState(editing?.name ?? '');
  const [regions, setRegions] = useState(editing?.regions.join(', ') ?? '');
  const [industries, setIndustries] = useState(editing?.industries.join(', ') ?? '');
  const [companySize, setCompanySize] = useState(editing?.company_size ?? '');
  const [teamId, setTeamId] = useState<string | null>(editing?.team_id ?? null);
  const [ownerId, setOwnerId] = useState<string | null>(editing?.owner_id ?? null);

  const submit = async () => {
    if (!name.trim()) { toast.error('Territory name is required'); return; }
    try {
      await save.mutateAsync({
        id: editing?.id,
        input: {
          name: name.trim(),
          regions: regions ? regions.split(',').map((s) => s.trim()).filter(Boolean) : [],
          industries: industries ? industries.split(',').map((s) => s.trim()).filter(Boolean) : [],
          company_size: companySize || null,
          team_id: teamId,
          owner_id: ownerId,
        },
      });
      toast.success(editing ? 'Territory saved' : 'Territory created');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const NONE = '__none__';

  return (
    <Dialog open={!!territory} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{editing ? `Edit ${editing.name}` : 'New territory'}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="terr-name">Name</Label>
            <Input id="terr-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. East Africa" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="terr-regions">Regions (comma-separated)</Label>
            <Input id="terr-regions" value={regions} onChange={(e) => setRegions(e.target.value)} placeholder="e.g. Addis Ababa, Dire Dawa" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="terr-industries">Industries (comma-separated)</Label>
            <Input id="terr-industries" value={industries} onChange={(e) => setIndustries(e.target.value)} placeholder="e.g. Tech, Finance" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="terr-size">Company size</Label>
            <Input id="terr-size" value={companySize} onChange={(e) => setCompanySize(e.target.value)} placeholder="e.g. SMB, Enterprise" />
          </div>
          <div className="space-y-1.5">
            <Label>Team</Label>
            <Select value={teamId ?? NONE} onValueChange={(v) => setTeamId(v === NONE ? null : v)}>
              <SelectTrigger className="w-full"><SelectValue placeholder="No team" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No team</SelectItem>
                {teams.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Owner</Label>
            <UserSelect value={ownerId} onChange={setOwnerId} placeholder="No owner" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={save.isPending}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TerritoriesTab() {
  const { hasPermission } = useAuth();
  const { data: territories } = useTerritories();
  const { data: teams } = useTeams();
  const [dialog, setDialog] = useState<CrmTerritory | 'new' | null>(null);

  return (
    <div className="space-y-4">
      {hasPermission('create_crm_teams') && (
        <Button onClick={() => setDialog('new')}>
          <Plus className="mr-2 h-4 w-4" /> New territory
        </Button>
      )}
      <Table>
        <TableHeader className="erp-table-header">
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Regions</TableHead>
            <TableHead>Industries</TableHead>
            <TableHead>Company size</TableHead>
            <TableHead>Team</TableHead>
            <TableHead>Owner</TableHead>
            <TableHead className="w-12" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {(territories ?? []).map((t) => (
            <TableRow key={t.id} className="erp-table-row">
              <TableCell className="font-medium">{t.name}</TableCell>
              <TableCell>{t.regions.length ? t.regions.join(', ') : <span className="text-muted-foreground">-</span>}</TableCell>
              <TableCell>{t.industries.length ? t.industries.join(', ') : <span className="text-muted-foreground">-</span>}</TableCell>
              <TableCell>{t.company_size ?? <span className="text-muted-foreground">-</span>}</TableCell>
              <TableCell>{t.team_name ?? <span className="text-muted-foreground">-</span>}</TableCell>
              <TableCell>{t.owner_name ?? <span className="text-muted-foreground">-</span>}</TableCell>
              <TableCell>
                {hasPermission('edit_crm_teams') && (
                  <Button size="icon-sm" variant="ghost" aria-label={`Edit ${t.name}`} onClick={() => setDialog(t)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
          {!(territories ?? []).length && (
            <TableRow>
              <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                <MapPin className="mx-auto mb-2 h-6 w-6 opacity-40" />
                No territories yet.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {dialog && <TerritoryDialog territory={dialog} teams={teams ?? []} onClose={() => setDialog(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Targets tab                                                        */
/* ------------------------------------------------------------------ */

function TargetDialog({ target, teams, onClose }: {
  target: CrmTarget | 'new' | null;
  teams: CrmTeam[];
  onClose: () => void;
}) {
  const editing = target && target !== 'new' ? target : null;
  const save = useSaveTarget();
  const [periodType, setPeriodType] = useState(editing?.period_type ?? 'monthly');
  const [periodStart, setPeriodStart] = useState(editing?.period_start ?? '');
  const [periodEnd, setPeriodEnd] = useState(editing?.period_end ?? '');
  const [userId, setUserId] = useState<string | null>(editing?.user_id ?? null);
  const [teamId, setTeamId] = useState<string | null>(editing?.team_id ?? null);
  const [targetRevenue, setTargetRevenue] = useState(editing ? String(editing.target_revenue) : '');
  const [targetDeals, setTargetDeals] = useState(editing ? String(editing.target_deals) : '');
  const [targetLeads, setTargetLeads] = useState(editing ? String(editing.target_leads) : '');

  const NONE = '__none__';

  const submit = async () => {
    if (!periodStart || !periodEnd) { toast.error('Period start and end are required'); return; }
    try {
      await save.mutateAsync({
        id: editing?.id,
        input: {
          period_type: periodType,
          period_start: periodStart,
          period_end: periodEnd,
          user_id: userId,
          team_id: teamId,
          target_revenue: Number(targetRevenue) || 0,
          target_deals: Number(targetDeals) || 0,
          target_leads: Number(targetLeads) || 0,
        },
      });
      toast.success(editing ? 'Target saved' : 'Target created');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{editing ? 'Edit target' : 'New target'}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Period type</Label>
            <Select value={periodType} onValueChange={setPeriodType}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="monthly">Monthly</SelectItem>
                <SelectItem value="quarterly">Quarterly</SelectItem>
                <SelectItem value="yearly">Yearly</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="tgt-start">Period start</Label>
              <DateInput id="tgt-start" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tgt-end">Period end</Label>
              <DateInput id="tgt-end" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>User</Label>
            <UserSelect value={userId} onChange={setUserId} placeholder="No specific user" />
          </div>
          <div className="space-y-1.5">
            <Label>Team</Label>
            <Select value={teamId ?? NONE} onValueChange={(v) => setTeamId(v === NONE ? null : v)}>
              <SelectTrigger className="w-full"><SelectValue placeholder="No team" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No team</SelectItem>
                {teams.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="tgt-rev">Target revenue</Label>
              <Input id="tgt-rev" inputMode="numeric" value={targetRevenue} onChange={(e) => setTargetRevenue(e.target.value)} placeholder="0" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tgt-deals">Target deals</Label>
              <Input id="tgt-deals" inputMode="numeric" value={targetDeals} onChange={(e) => setTargetDeals(e.target.value)} placeholder="0" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tgt-leads">Target leads</Label>
              <Input id="tgt-leads" inputMode="numeric" value={targetLeads} onChange={(e) => setTargetLeads(e.target.value)} placeholder="0" />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={save.isPending}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ProgressBar({ value }: { value: number }) {
  const pct = Math.min(Math.max(value, 0), 100);
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 flex-1 rounded-full bg-muted">
        <div
          className={`h-2 rounded-full ${pct >= 100 ? 'bg-success' : pct >= 50 ? 'bg-primary' : 'bg-warning'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{Math.round(pct)}%</span>
    </div>
  );
}

function TargetsTab() {
  const { hasPermission } = useAuth();
  const { data: targets } = useTargets();
  const { data: teams } = useTeams();
  const [dialog, setDialog] = useState<CrmTarget | 'new' | null>(null);

  const fmtDate = (d: string) => d ? new Date(d).toLocaleDateString() : '-';
  const progress = (t: CrmTarget) =>
    t.target_revenue > 0 ? (t.actual_revenue / t.target_revenue) * 100 : 0;

  return (
    <div className="space-y-4">
      {hasPermission('create_crm_targets') && (
        <Button onClick={() => setDialog('new')}>
          <Plus className="mr-2 h-4 w-4" /> New target
        </Button>
      )}
      <Table>
        <TableHeader className="erp-table-header">
          <TableRow>
            <TableHead>Period</TableHead>
            <TableHead>User / Team</TableHead>
            <TableHead className="text-right">Target revenue</TableHead>
            <TableHead className="text-right">Target deals</TableHead>
            <TableHead className="text-right">Target leads</TableHead>
            <TableHead className="text-right">Actual revenue</TableHead>
            <TableHead className="text-right">Actual deals</TableHead>
            <TableHead className="w-36">Progress</TableHead>
            <TableHead className="w-12" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {(targets ?? []).map((t) => (
            <TableRow key={t.id} className="erp-table-row">
              <TableCell>
                <Badge variant="secondary" className="mr-1">{t.period_type}</Badge>
                <span className="text-xs text-muted-foreground">{fmtDate(t.period_start)} - {fmtDate(t.period_end)}</span>
              </TableCell>
              <TableCell>{t.user_name ?? t.team_name ?? <span className="text-muted-foreground">-</span>}</TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(t.target_revenue)}</TableCell>
              <TableCell className="text-right tabular-nums">{t.target_deals}</TableCell>
              <TableCell className="text-right tabular-nums">{t.target_leads}</TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(t.actual_revenue)}</TableCell>
              <TableCell className="text-right tabular-nums">{t.actual_deals}</TableCell>
              <TableCell><ProgressBar value={progress(t)} /></TableCell>
              <TableCell>
                {hasPermission('edit_crm_targets') && (
                  <Button size="icon-sm" variant="ghost" aria-label="Edit target" onClick={() => setDialog(t)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
          {!(targets ?? []).length && (
            <TableRow>
              <TableCell colSpan={9} className="py-8 text-center text-sm text-muted-foreground">
                <Target className="mx-auto mb-2 h-6 w-6 opacity-40" />
                No targets yet.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {dialog && <TargetDialog target={dialog} teams={teams ?? []} onClose={() => setDialog(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Commissions tab                                                    */
/* ------------------------------------------------------------------ */

function CommissionDialog({ onClose }: { onClose: () => void }) {
  const save = useSetCommission();
  const [userId, setUserId] = useState<string | null>(null);
  const [ratePercent, setRatePercent] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState('');

  const submit = async () => {
    if (!userId) { toast.error('Select a user'); return; }
    const rate = Number(ratePercent);
    if (!(rate > 0 && rate <= 100)) { toast.error('Rate must be between 0 and 100'); return; }
    try {
      await save.mutateAsync({
        user_id: userId,
        rate_percent: rate,
        effective_from: effectiveFrom || undefined,
      });
      toast.success('Commission rate set');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Set commission rate</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Sales rep</Label>
            <UserSelect value={userId} onChange={setUserId} placeholder="Select user" allowNone={false} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="comm-rate">Rate %</Label>
            <Input id="comm-rate" inputMode="numeric" autoFocus value={ratePercent} onChange={(e) => setRatePercent(e.target.value)} placeholder="e.g. 5" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="comm-from">Effective from</Label>
            <DateInput id="comm-from" value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={save.isPending}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CommissionsTab() {
  const { hasPermission } = useAuth();
  const { data: commissions } = useCommissions();
  const [showDialog, setShowDialog] = useState(false);

  return (
    <div className="space-y-4">
      {hasPermission('create_crm_targets') && (
        <Button onClick={() => setShowDialog(true)}>
          <Plus className="mr-2 h-4 w-4" /> Set commission
        </Button>
      )}
      <Table>
        <TableHeader className="erp-table-header">
          <TableRow>
            <TableHead>Rep name</TableHead>
            <TableHead className="text-right">Rate %</TableHead>
            <TableHead>Effective from</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(commissions ?? []).map((c) => (
            <TableRow key={c.id} className="erp-table-row">
              <TableCell className="font-medium">{c.user_name}</TableCell>
              <TableCell className="text-right tabular-nums">{c.rate_percent}%</TableCell>
              <TableCell>{c.effective_from ? new Date(c.effective_from).toLocaleDateString() : <span className="text-muted-foreground">-</span>}</TableCell>
            </TableRow>
          ))}
          {!(commissions ?? []).length && (
            <TableRow>
              <TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground">
                <DollarSign className="mx-auto mb-2 h-6 w-6 opacity-40" />
                No commission rates set.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {showDialog && <CommissionDialog onClose={() => setShowDialog(false)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Main page                                                          */
/* ------------------------------------------------------------------ */

/** CRM -> Teams (CRM 1.6): teams, territories, targets/quotas, commission rates. */
export default function CrmTeamsPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState('teams');

  useShortcuts(
    hasPermission('create_crm_teams')
      ? [{ keys: 'n', description: 'New team', group: 'CRM Teams', run: () => setTab('teams') }]
      : [],
  );

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Teams"
        description="Manage sales teams, territories, targets and quotas, and commission rates."
        actions={hasPermission('create_crm_teams') && (
          <Button onClick={() => setTab('teams')} title={shortcutHint('New team', 'n')}>
            <Users className="mr-2 h-4 w-4" /> Teams
          </Button>
        )}
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="teams">Teams</TabsTrigger>
          <TabsTrigger value="territories">Territories</TabsTrigger>
          <TabsTrigger value="targets">Targets</TabsTrigger>
          <TabsTrigger value="commissions">Commissions</TabsTrigger>
        </TabsList>
        <TabsContent value="teams" className="pt-4"><TeamsTab /></TabsContent>
        <TabsContent value="territories" className="pt-4"><TerritoriesTab /></TabsContent>
        <TabsContent value="targets" className="pt-4"><TargetsTab /></TabsContent>
        <TabsContent value="commissions" className="pt-4"><CommissionsTab /></TabsContent>
      </Tabs>
    </div>
  );
}
