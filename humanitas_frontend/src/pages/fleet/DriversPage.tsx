import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { LoadMore } from '@/components/platform/InfiniteList';
import {
  useDrivers,
  DRIVER_STATUSES, DRIVER_STATUS_LABELS,
  type DriverFilters, type DriverStatus, type Driver,
} from '@/hooks/useFleet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { Users, Plus, Search } from 'lucide-react';

function driverDisplayName(d: Driver): string {
  return d.contact_name || d.employee_name || d.licence_number || 'Unnamed';
}

function safetyBadge(score: number | null) {
  if (score == null) return <span className="text-xs text-muted-foreground">N/A</span>;
  if (score >= 80) return <Badge className="text-[10px] bg-success-surface text-success-foreground dark:bg-success/30">{score}</Badge>;
  if (score >= 60) return <Badge className="text-[10px] bg-warning-surface text-warning-foreground dark:bg-warning/30 dark:text-warning-foreground">{score}</Badge>;
  return <Badge className="text-[10px] bg-destructive-surface text-destructive dark:bg-destructive/30">{score}</Badge>;
}

function licenceExpiryBadge(expiry: string | null) {
  if (!expiry) return <span className="text-xs text-muted-foreground">Not set</span>;
  const d = new Date(expiry);
  const now = new Date();
  const daysLeft = Math.floor((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (daysLeft < 0) return <Badge className="text-[10px] bg-destructive-surface text-destructive dark:bg-destructive/30">Expired</Badge>;
  if (daysLeft < 30) return <Badge className="text-[10px] bg-warning-surface text-warning-foreground dark:bg-warning/30">{daysLeft}d left</Badge>;
  return <span className="text-xs">{d.toLocaleDateString()}</span>;
}

function statusBadge(s: DriverStatus) {
  const colors: Record<DriverStatus, string> = {
    active: 'bg-success-surface text-success-foreground dark:bg-success/30',
    suspended: 'bg-warning-surface text-warning-foreground dark:text-warning-foreground',
    inactive: 'bg-muted text-muted-foreground dark:bg-foreground dark:text-muted-foreground',
  };
  return <Badge className={`text-[10px] ${colors[s] ?? ''}`}>{DRIVER_STATUS_LABELS[s]}</Badge>;
}

export default function DriversPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const filters: DriverFilters = {
    search: search || undefined,
    status: statusFilter !== 'all' ? statusFilter as DriverStatus : undefined,
  };
  const { rows, total, isLoading, error, hasNextPage, isFetchingNextPage, fetchNextPage } = useDrivers(filters);

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-[1400px] mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-lg font-bold flex items-center gap-2"><Users className="h-5 w-5 text-lime-600" /> Drivers</h1>
          <p className="text-xs text-muted-foreground">Manage fleet drivers and safety scores</p>
        </div>
        {hasPermission('create_drivers') && (
          <Button size="sm" onClick={() => navigate('/fleet/drivers/new')} aria-label="Add new driver">
            <Plus className="h-3.5 w-3.5 mr-1" /> Add Driver
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input placeholder="Search drivers..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 h-8 text-sm" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[140px] h-8 text-xs"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {DRIVER_STATUSES.map((s) => <SelectItem key={s} value={s}>{DRIVER_STATUS_LABELS[s]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {isLoading && <div className="flex items-center justify-center h-32"><div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" /></div>}
      {error && <p className="text-sm text-destructive text-center py-4">Failed to load drivers.</p>}

      {!isLoading && !error && (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden md:table-cell">Licence</TableHead>
                    <TableHead className="hidden md:table-cell">Licence Expiry</TableHead>
                    <TableHead className="text-center">Safety Score</TableHead>
                    <TableHead className="hidden lg:table-cell">Vehicle</TableHead>
                    <TableHead className="text-center hidden lg:table-cell">Incidents</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.length === 0 && (
                    <TableRow><TableCell colSpan={7} className="text-center py-8 text-xs text-muted-foreground">No drivers found</TableCell></TableRow>
                  )}
                  {rows.map((d) => (
                    <TableRow key={d.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/fleet/drivers/${d.id}`)}>
                      <TableCell className="text-xs font-medium">{driverDisplayName(d)}</TableCell>
                      <TableCell>{statusBadge(d.status)}</TableCell>
                      <TableCell className="text-xs hidden md:table-cell">
                        {d.licence_number || '—'}
                        {d.licence_classes.length > 0 ? ` (${d.licence_classes.join(', ')})` : ''}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{licenceExpiryBadge(d.licence_expiry)}</TableCell>
                      <TableCell className="text-center">{safetyBadge(d.safety_score)}</TableCell>
                      <TableCell className="text-xs hidden lg:table-cell">{d.assigned_vehicle_plate || <span className="text-muted-foreground">None</span>}</TableCell>
                      <TableCell className="text-xs text-center hidden lg:table-cell">{d.incidents_count}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      <LoadMore hasNextPage={!!hasNextPage} isFetchingNextPage={isFetchingNextPage} fetchNextPage={fetchNextPage} loaded={rows.length} total={total} noun="drivers" />
    </div>
  );
}
