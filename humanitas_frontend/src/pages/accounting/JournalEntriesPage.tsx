import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Plus, Search } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { DateInput } from '@/components/ui/date-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoadMore } from '@/components/platform/InfiniteList';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { useAuth } from '@/context/AuthContext';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  formatEtb,
  useAccountingJournals,
  useInfiniteJournalEntries,
  type EntryFilters,
} from '@/hooks/useAccounting';

/**
 * Journal Entries (/accounting/entries): filterable, server-paginated infinite list of
 * draft and posted journal entries.
 */
export default function JournalEntriesPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('create_journal_entries');

  const [stateFilter, setStateFilter] = useState<'all' | 'draft' | 'posted'>('all');
  const [journalId, setJournalId] = useState<string>('all');
  const [partnerId, setPartnerId] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const journals = useAccountingJournals();
  const filters: EntryFilters = {
    ...(stateFilter !== 'all' ? { state: stateFilter } : {}),
    ...(journalId !== 'all' ? { journal_id: journalId } : {}),
    ...(partnerId ? { partner_id: partnerId } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(debounced ? { q: debounced } : {}),
  };
  const list = useInfiniteJournalEntries(filters);

  const create = () => navigate('/accounting/entries/new');
  useShortcuts([
    ...(canCreate ? [{ keys: 'n', description: 'New journal entry', group: 'Accounting', run: create }] : []),
    { keys: '/', description: 'Search journal entries', group: 'Accounting', run: () => searchRef.current?.focus() },
  ]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Journal Entries"
        description="Manual and automated double-entry postings across all journals."
        actions={
          canCreate ? (
            <Button onClick={create} title={shortcutHint('New journal entry', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New entry
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            ref={searchRef}
            className="pl-8"
            placeholder="Number or reference"
            aria-label="Search journal entries"
            title={shortcutHint('Search', '/')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <Select value={stateFilter} onValueChange={(v) => setStateFilter(v as 'all' | 'draft' | 'posted')}>
          <SelectTrigger aria-label="Filter by state" className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All states</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="posted">Posted</SelectItem>
          </SelectContent>
        </Select>

        <Select value={journalId} onValueChange={setJournalId}>
          <SelectTrigger aria-label="Filter by journal" className="w-48">
            <SelectValue placeholder="All journals" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All journals</SelectItem>
            {(journals.data ?? []).map((j) => (
              <SelectItem key={j.id} value={j.id}>{j.code} · {j.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="w-48">
          <EntityPicker
            type="contact"
            value={partnerId}
            onChange={(id) => setPartnerId(id)}
            placeholder="Partner…"
          />
        </div>

        <DateInput aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-36" />
        <DateInput aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} className="w-36" />
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Number</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Journal</TableHead>
              <TableHead>Partner</TableHead>
              <TableHead>Reference</TableHead>
              <TableHead className="text-right">Total</TableHead>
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
                  No journal entries match the current filters.
                </TableCell>
              </TableRow>
            )}
            {list.rows.map((e) => (
              <TableRow key={e.id} className="cursor-pointer" onClick={() => navigate(`/accounting/entries/${e.id}`)}>
                <TableCell className="font-mono text-xs font-medium">{e.name ?? 'Draft entry'}</TableCell>
                <TableCell className="text-sm">{e.entry_date}</TableCell>
                <TableCell className="text-sm">{e.journal_code} · {e.journal_name}</TableCell>
                <TableCell className="text-sm">{e.partner_name ?? '—'}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{e.ref ?? '—'}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatEtb(e.amount_total)}</TableCell>
                <TableCell>
                  <Badge
                    variant="outline"
                    className={
                      e.state === 'posted'
                        ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20'
                        : 'bg-slate-500/10 text-slate-700 border-slate-500/20'
                    }
                  >
                    {e.state === 'posted' ? 'Posted' : 'Draft'}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <LoadMore
        hasNextPage={!!list.hasNextPage}
        isFetchingNextPage={list.isFetchingNextPage}
        fetchNextPage={list.fetchNextPage}
        loaded={list.rows.length}
        total={list.total}
        noun="journal entries"
      />
    </div>
  );
}
