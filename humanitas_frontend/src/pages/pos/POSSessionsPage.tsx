import { useRef, useState } from 'react';
import { Clock, DollarSign, Loader2, Plus, Search, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { money } from '@/lib/printFormat';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  usePosConfigs,
  usePosSessions,
  useOpenSession,
  type SessionFilters,
  type SessionState,
  type PosSession,
  type PosCashMove,
  type OpenSessionInput,
} from '@/hooks/usePOS';

type FilterTab = 'all' | 'active' | 'closed';

const STATE_STYLE: Record<SessionState, string> = {
  opening: 'bg-amber-500/10 text-amber-700 border-amber-500/20',
  opened: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20',
  closing: 'bg-blue-500/10 text-blue-700 border-blue-500/20',
  closed: 'bg-slate-500/10 text-slate-700 border-slate-500/20',
};

const STATE_LABEL: Record<SessionState, string> = { opening: 'Opening', opened: 'Active', closing: 'Closing', closed: 'Closed' };

function SessionStateBadge({ state }: { state: SessionState }) {
  return <Badge variant="outline" className={STATE_STYLE[state]}>{STATE_LABEL[state]}</Badge>;
}

const datetime = (v: string | null | undefined) => (v ? new Date(v).toLocaleString() : '');

export default function POSSessionsPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<FilterTab>('all');
  const [search, setSearch] = useState('');
  const [openDialog, setOpenDialog] = useState(false);
  const [selectedSession, setSelectedSession] = useState<PosSession | null>(null);
  const [detailDialog, setDetailDialog] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const filters: SessionFilters = tab === 'active' ? { state: 'opened' } : tab === 'closed' ? { state: 'closed' } : {};

  const list = usePosSessions(filters);

  const openSessionCreate = () => setOpenDialog(true);
  useShortcuts([
    ...(hasPermission('create_pos_sessions') ? [{ keys: 'n', description: 'Open register', group: 'POS', run: openSessionCreate }] : []),
    { keys: '/', description: 'Search sessions', group: 'POS', run: () => searchRef.current?.focus() },
  ]);

  const handleRowClick = (session: PosSession) => {
    setSelectedSession(session);
    setDetailDialog(true);
  };

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="POS Sessions"
        description="Register sessions track opening floats, cash in/out movements, sales totals, and end-of-day closing reconciliation."
        actions={
          hasPermission('create_pos_sessions') ? (
            <Button onClick={openSessionCreate} title={shortcutHint('Open register', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> Open Register
            </Button>
          ) : null
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            ref={searchRef}
            className="pl-8"
            placeholder="Register, cashier or session"
            aria-label="Search sessions"
            title={shortcutHint('Search', '/')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Tabs value={tab} onValueChange={(v) => setTab(v as FilterTab)}>
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="active">Active</TabsTrigger>
            <TabsTrigger value="closed">Closed</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Register</TableHead>
              <TableHead>Cashier</TableHead>
              <TableHead>Opened</TableHead>
              <TableHead>Closed</TableHead>
              <TableHead className="text-right">Orders</TableHead>
              <TableHead className="text-right">Revenue</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isLoading && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            )}
            {!list.isLoading && list.rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                  {search.trim() ? 'No sessions match this search.' : 'No sessions yet. Open a register to begin.'}
                </TableCell>
              </TableRow>
            )}
            {list.rows.map((s) => (
              <TableRow key={s.id} className="cursor-pointer" onClick={() => handleRowClick(s)}>
                <TableCell className="font-medium">{s.config_name}</TableCell>
                <TableCell>{s.user_name}</TableCell>
                <TableCell>{datetime(s.opened_at)}</TableCell>
                <TableCell>{s.closed_at ? datetime(s.closed_at) : '—'}</TableCell>
                <TableCell className="text-right tabular-nums">{s.order_count}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{money(s.total_revenue)}</TableCell>
                <TableCell>
                  <SessionStateBadge state={s.state} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="sessions" />
      </div>

      <OpenSessionDialog open={openDialog} onOpenChange={setOpenDialog} />
      <SessionDetailDialog session={selectedSession} open={detailDialog} onOpenChange={setDetailDialog} />
    </div>
  );
}

function OpenSessionDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { data: configs } = usePosConfigs();
  const openSession = useOpenSession();
  const [configId, setConfigId] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0.00');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configId) {
      toast.error('Please select a register');
      return;
    }
    const input: OpenSessionInput = { config_id: configId, opening_balance: parseFloat(openingBalance) || 0 };
    try {
      await openSession.mutateAsync(input);
      toast.success('Register session opened');
      onOpenChange(false);
      setConfigId('');
      setOpeningBalance('0.00');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Open Register Session</DialogTitle>
          <DialogDescription>Select a POS register and enter the opening cash float.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="config">Register</Label>
            <Select value={configId} onValueChange={setConfigId}>
              <SelectTrigger id="config">
                <SelectValue placeholder="Select register..." />
              </SelectTrigger>
              <SelectContent>
                {configs?.map((c) => (
                  <SelectItem key={c.id} value={c.id}>{c.name} ({c.code})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="opening">Opening Cash Balance</Label>
            <Input
              id="opening"
              type="number"
              step="0.01"
              min="0"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={openSession.isPending}>
              {openSession.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Open Session
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SessionDetailDialog({ session, open, onOpenChange }: { session: PosSession | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  if (!session) return null;

  const cashMoves: PosCashMove[] = session.cash_moves || [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{session.config_name} — {session.user_name}</DialogTitle>
          <DialogDescription>Opened {datetime(session.opened_at)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="rounded-lg border p-3">
              <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                <DollarSign className="h-4 w-4" />
                Opening Balance
              </div>
              <div className="font-semibold text-lg">{money(session.opening_balance)}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                <TrendingUp className="h-4 w-4" />
                Revenue
              </div>
              <div className="font-semibold text-lg">{money(session.total_revenue)}</div>
            </div>
            <div className="rounded-lg border p-3">
              <div className="flex items-center gap-2 text-muted-foreground text-sm mb-1">
                <Clock className="h-4 w-4" />
                Orders
              </div>
              <div className="font-semibold text-lg">{session.order_count}</div>
            </div>
          </div>

          {cashMoves.length > 0 && (
            <div>
              <h4 className="font-medium mb-2">Cash Movements</h4>
              <div className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Time</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Reason</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cashMoves.map((m, idx) => (
                      <TableRow key={idx}>
                        <TableCell>{datetime(m.created_at)}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className={m.type === 'in' ? 'text-emerald-700' : 'text-rose-700'}>
                            {m.type === 'in' ? 'Cash In' : 'Cash Out'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{money(m.amount)}</TableCell>
                        <TableCell className="text-muted-foreground text-sm">{m.reason || '—'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          {session.state === 'closed' && (
            <div className="rounded-lg bg-muted/50 p-4">
              <div className="font-medium mb-1">Session Closed</div>
              <div className="text-sm text-muted-foreground">Closed at {datetime(session.closed_at)}</div>
              {session.closing_balance !== null && (
                <div className="text-sm mt-2">
                  Expected: <span className="font-medium">{money(session.expected_balance)}</span> |
                  Actual: <span className="font-medium">{money(session.closing_balance)}</span>
                  {Math.abs(Number(session.closing_balance || 0) - Number(session.expected_balance || 0)) > 0.01 && (
                    <span className="text-rose-600 ml-2">Difference: {money(Math.abs(Number(session.closing_balance || 0) - Number(session.expected_balance || 0)))}</span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
