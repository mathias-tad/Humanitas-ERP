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
  usePosConfig,
  usePosSessions,
  useOpenSession,
  useCloseSession,
  usePosDenominations,
  type SessionFilters,
  type SessionState,
  type PosSession,
  type PosCashMove,
  type OpenSessionInput,
  type CloseSessionInput,
} from '@/hooks/usePOS';
import { DenominationCounter } from '@/components/pos/DenominationCounter';
import { denominationCountsToArray, denominationTotal } from '@/lib/posDenominations';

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
  const { data: denominations } = usePosDenominations('ETB');
  const openSession = useOpenSession();
  const [configId, setConfigId] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0.00');
  const [denomCounts, setDenomCounts] = useState<Record<string, number>>({});
  const [useCounter, setUseCounter] = useState(false);

  const handleDenomChange = (counts: Record<string, number>) => {
    setDenomCounts(counts);
    if (useCounter && denominations) {
      setOpeningBalance(denominationTotal(counts, denominations).toFixed(2));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!configId) {
      toast.error('Please select a register');
      return;
    }
    const input: OpenSessionInput = {
      config_id: configId,
      opening_balance: parseFloat(openingBalance) || 0,
      ...(useCounter && denominations ? { opening_denominations: denominationCountsToArray(denomCounts, denominations) } : {}),
    };
    try {
      await openSession.mutateAsync(input);
      toast.success('Register session opened');
      onOpenChange(false);
      setConfigId('');
      setOpeningBalance('0.00');
      setDenomCounts({});
      setUseCounter(false);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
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
              onChange={(e) => { setOpeningBalance(e.target.value); if (useCounter) setUseCounter(false); }}
              required
            />
          </div>
          <div className="space-y-2">
            <button type="button" className="text-sm text-primary underline-offset-2 hover:underline" onClick={() => setUseCounter(!useCounter)}>
              {useCounter ? 'Hide denomination counter' : 'Count denominations instead'}
            </button>
            {useCounter && <DenominationCounter counts={denomCounts} onChange={handleDenomChange} />}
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
  const { hasPermission } = useAuth();
  const [closeDialog, setCloseDialog] = useState(false);
  if (!session) return null;

  const cashMoves: PosCashMove[] = session.cash_moves || [];

  return (
    <>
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
                {session.closing_balance !== null && hasPermission('view_pos_reports') && (
                  <div className="text-sm mt-2">
                    Expected: <span className="font-medium">{money(session.expected_balance)}</span> |
                    Actual: <span className="font-medium">{money(session.closing_balance)}</span>
                    {Math.abs(Number(session.closing_balance || 0) - Number(session.expected_balance || 0)) > 0.01 && (
                      <span className="text-destructive ml-2">Difference: {money(Math.abs(Number(session.closing_balance || 0) - Number(session.expected_balance || 0)))}</span>
                    )}
                  </div>
                )}
              </div>
            )}

            {session.state === 'opened' && hasPermission('create_pos_sessions') && (
              <div className="flex justify-end">
                <Button variant="destructive" onClick={() => { onOpenChange(false); setCloseDialog(true); }}>
                  Close Session
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
      <CloseSessionDialog session={session} open={closeDialog} onOpenChange={setCloseDialog} />
    </>
  );
}

function CloseSessionDialog({ session, open, onOpenChange }: { session: PosSession; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { hasPermission } = useAuth();
  const { data: config } = usePosConfig(session.config_id);
  const { data: denominations } = usePosDenominations('ETB');
  const closeSession = useCloseSession();
  const [closingBalance, setClosingBalance] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [denomCounts, setDenomCounts] = useState<Record<string, number>>({});
  const [useCounter, setUseCounter] = useState(false);

  const isBlind = config?.blind_close ?? false;
  const canSeeExpected = hasPermission('view_pos_reports') && !isBlind;
  const expected = session.expected_balance ? Number(session.expected_balance) : null;

  const handleDenomChange = (counts: Record<string, number>) => {
    setDenomCounts(counts);
    if (useCounter && denominations) {
      setClosingBalance(denominationTotal(counts, denominations).toFixed(2));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const bal = parseFloat(closingBalance);
    if (isNaN(bal) || bal < 0) {
      toast.error('Enter a valid closing balance');
      return;
    }
    const input: CloseSessionInput = {
      closing_balance: bal,
      closing_notes: closingNotes || undefined,
      ...(useCounter && denominations ? { closing_denominations: denominationCountsToArray(denomCounts, denominations) } : {}),
    };
    try {
      await closeSession.mutateAsync({ sessionId: session.id, data: input });
      toast.success('Session closed');
      onOpenChange(false);
      setClosingBalance('');
      setClosingNotes('');
      setDenomCounts({});
      setUseCounter(false);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Close Session — {session.config_name}</DialogTitle>
          <DialogDescription>
            {isBlind ? 'Count and enter the cash in the drawer.' : 'Enter the closing cash balance for reconciliation.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {canSeeExpected && expected !== null && (
            <div className="rounded-lg bg-muted/50 p-3 text-sm">
              Expected closing balance: <span className="font-semibold">{money(expected)}</span>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="closing-bal">Counted Cash</Label>
            <Input
              id="closing-bal"
              type="number"
              step="0.01"
              min="0"
              value={closingBalance}
              onChange={(e) => { setClosingBalance(e.target.value); if (useCounter) setUseCounter(false); }}
              placeholder="0.00"
              required
            />
          </div>
          <div className="space-y-2">
            <button type="button" className="text-sm text-primary underline-offset-2 hover:underline" onClick={() => setUseCounter(!useCounter)}>
              {useCounter ? 'Hide denomination counter' : 'Count denominations instead'}
            </button>
            {useCounter && <DenominationCounter counts={denomCounts} onChange={handleDenomChange} />}
          </div>
          <div className="space-y-2">
            <Label htmlFor="closing-notes">Notes (optional)</Label>
            <Input
              id="closing-notes"
              value={closingNotes}
              onChange={(e) => setClosingNotes(e.target.value)}
              placeholder="End of shift notes..."
            />
          </div>
          {!isBlind && expected !== null && closingBalance && (
            <div className="text-sm">
              Variance:{' '}
              <span className={Math.abs(parseFloat(closingBalance) - expected) > 0.01 ? 'text-destructive font-medium' : 'text-success-foreground font-medium'}>
                {money(Math.abs(parseFloat(closingBalance) - expected))}
                {parseFloat(closingBalance) - expected > 0.01 ? ' over' : parseFloat(closingBalance) - expected < -0.01 ? ' short' : ''}
              </span>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" variant="destructive" disabled={closeSession.isPending}>
              {closeSession.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Close Session
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
