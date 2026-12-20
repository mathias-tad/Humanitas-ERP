import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { LoadMore } from '@/components/platform/InfiniteList';
import {
  useVehicles, useVehicleTypes, useGroups,
  POWERTRAIN_TYPES, POWERTRAIN_LABELS,
  VEHICLE_STATUSES, VEHICLE_STATUS_LABELS,
  type VehicleFilters, type VehicleStatus, type Powertrain,
} from '@/hooks/useFleet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import {
  Truck, Plus, Search, Download, Zap, Fuel, Battery,
} from 'lucide-react';

function powertrainBadge(p: string) {
  if (p === 'electric') return <Badge variant="outline" className="text-[10px] border-success text-success-foreground"><Zap className="h-3 w-3 mr-0.5" />EV</Badge>;
  if (p === 'hybrid' || p === 'plugin_hybrid') return <Badge variant="outline" className="text-[10px] border-info text-info-foreground"><Battery className="h-3 w-3 mr-0.5" />{p === 'plugin_hybrid' ? 'PHEV' : 'Hybrid'}</Badge>;
  return <Badge variant="outline" className="text-[10px]"><Fuel className="h-3 w-3 mr-0.5" />{POWERTRAIN_LABELS[p as Powertrain] ?? p}</Badge>;
}

function statusBadge(s: VehicleStatus) {
  const colors: Record<VehicleStatus, string> = {
    active: 'bg-success-surface text-success-foreground dark:bg-success/30',
    archived: 'bg-muted text-muted-foreground dark:bg-foreground dark:text-muted-foreground',
  };
  return <Badge className={`text-[10px] ${colors[s] ?? ''}`}>{VEHICLE_STATUS_LABELS[s]}</Badge>;
}

export default function VehiclesPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [powertrainFilter, setPowertrainFilter] = useState<string>('all');

  const { data: vehicleTypes } = useVehicleTypes();
  const { data: groups } = useGroups();

  const filters: VehicleFilters = {
    search: search || undefined,
    status: statusFilter !== 'all' ? statusFilter as VehicleStatus : undefined,
    type_id: typeFilter !== 'all' ? typeFilter : undefined,
    group_id: groupFilter !== 'all' ? groupFilter : undefined,
    powertrain: powertrainFilter !== 'all' ? powertrainFilter as Powertrain : undefined,
  };

  const { rows, total, isLoading, error, hasNextPage, isFetchingNextPage, fetchNextPage } = useVehicles(filters);

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-[1400px] mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Truck className="h-5 w-5 text-lime-600" /> Vehicles
          </h1>
          <p className="text-xs text-muted-foreground">Manage your fleet vehicles</p>
        </div>
        <div className="flex items-center gap-2">
          {hasPermission('export_vehicles') && (
            <Button size="sm" variant="outline" aria-label="Export vehicles to CSV">
              <Download className="h-3.5 w-3.5 mr-1" /> Export
            </Button>
          )}
          {hasPermission('create_vehicles') && (
            <Button size="sm" onClick={() => navigate('/fleet/vehicles/new')} aria-label="Add new vehicle">
              <Plus className="h-3.5 w-3.5 mr-1" /> Add Vehicle
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Search plate, make, model, VIN..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 h-8 text-sm"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[140px] h-8 text-xs"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {VEHICLE_STATUSES.map((s) => <SelectItem key={s} value={s}>{VEHICLE_STATUS_LABELS[s]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-[150px] h-8 text-xs"><SelectValue placeholder="Vehicle Type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {(vehicleTypes ?? []).map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={groupFilter} onValueChange={setGroupFilter}>
          <SelectTrigger className="w-[150px] h-8 text-xs"><SelectValue placeholder="Group" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All groups</SelectItem>
            {(groups ?? []).map((g) => <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={powertrainFilter} onValueChange={setPowertrainFilter}>
          <SelectTrigger className="w-[150px] h-8 text-xs"><SelectValue placeholder="Powertrain" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All powertrains</SelectItem>
            {POWERTRAIN_TYPES.map((p) => <SelectItem key={p} value={p}>{POWERTRAIN_LABELS[p]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Loading / Error */}
      {isLoading && (
        <div className="flex items-center justify-center h-32">
          <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
        </div>
      )}
      {error && <p className="text-sm text-destructive text-center py-4">Failed to load vehicles.</p>}

      {/* Table */}
      {!isLoading && !error && (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>Plate</TableHead>
                    <TableHead>Make / Model</TableHead>
                    <TableHead className="hidden sm:table-cell">Type</TableHead>
                    <TableHead className="hidden md:table-cell">Powertrain</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden lg:table-cell">Driver</TableHead>
                    <TableHead className="hidden lg:table-cell">Group</TableHead>
                    <TableHead className="text-right hidden md:table-cell">Odometer</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.length === 0 && (
                    <TableRow><TableCell colSpan={8} className="text-center py-8 text-xs text-muted-foreground">No vehicles found</TableCell></TableRow>
                  )}
                  {rows.map((v) => (
                    <TableRow
                      key={v.id}
                      className="erp-table-row cursor-pointer"
                      onClick={() => navigate(`/fleet/vehicles/${v.id}`)}
                    >
                      <TableCell className="font-mono font-semibold text-xs">{v.plate}</TableCell>
                      <TableCell className="text-xs">{v.make} {v.model}{v.year ? ` (${v.year})` : ''}</TableCell>
                      <TableCell className="hidden sm:table-cell text-xs text-muted-foreground">
                        {v.type_name || '—'}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{powertrainBadge(v.powertrain)}</TableCell>
                      <TableCell>{statusBadge(v.status)}</TableCell>
                      <TableCell className="text-xs hidden lg:table-cell">{v.driver_name || <span className="text-muted-foreground">Unassigned</span>}</TableCell>
                      <TableCell className="text-xs hidden lg:table-cell">{v.group_name || '—'}</TableCell>
                      <TableCell className="text-xs text-right font-mono hidden md:table-cell">{(v.current_odometer_km ?? 0).toLocaleString()} km</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      <LoadMore
        hasNextPage={!!hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        loaded={rows.length}
        total={total}
        noun="vehicles"
      />
    </div>
  );
}
