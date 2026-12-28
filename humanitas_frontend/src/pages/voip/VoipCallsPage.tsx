import React, { useState } from 'react';
import { Download, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Plus, Trash2 } from 'lucide-react';
import { useAuth, getAuthHeaders } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import {
  dispatchSoftphoneDial,
  useCreateCall,
  useDeleteCall,
  useUpdateCall,
  useVoipCalls,
  type VoipCallRow,
} from '@/hooks/useVoip';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3002/api/v1';

export const VoipCallsPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('create_calls');
  const canEdit = hasPermission('edit_calls');
  const canDelete = hasPermission('delete_calls');
  const canExport = hasPermission('export_calls');
  const canListen = hasPermission('view_call_recordings');

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [direction, setDirection] = useState('');
  const [status, setStatus] = useState('');
  const [logOpen, setLogOpen] = useState(false);
  const [editing, setEditing] = useState<VoipCallRow | null>(null);

  const [form, setForm] = useState({
    direction: 'outbound',
    to_number: '',
    status: 'answered',
    outcome: 'completed',
    duration_seconds: '60',
    notes: '',
  });

  const { data, isLoading } = useVoipCalls({
    page,
    limit: 40,
    search: search || undefined,
    direction: direction || undefined,
    status: status || undefined,
  });

  const createCall = useCreateCall();
  const updateCall = useUpdateCall();
  const deleteCall = useDeleteCall();

  const rows = data?.data ?? [];
  const total = data?.meta?.total ?? 0;

  async function handleExport() {
    try {
      const res = await fetch(`${API_BASE}/voip/calls/export.csv`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'voip-calls.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed');
    }
  }

  async function handleLogSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createCall.mutateAsync({
        direction: form.direction,
        to_number: form.to_number,
        channel: 'manual',
        status: form.status,
        outcome: form.outcome,
        duration_seconds: Number(form.duration_seconds) || 0,
        notes: form.notes || null,
      });
      toast.success('Call logged');
      setLogOpen(false);
      setForm({ direction: 'outbound', to_number: '', status: 'answered', outcome: 'completed', duration_seconds: '60', notes: '' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to log call');
    }
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Call Log</h1>
          <p className="text-sm text-muted-foreground">
            Inbound, outbound, and mobile Phone Companion call history
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canExport && (
            <Button type="button" variant="outline" size="sm" onClick={handleExport}>
              <Download className="mr-1.5 h-4 w-4" />
              Export CSV
            </Button>
          )}
          {canCreate && (
            <Button type="button" size="sm" onClick={() => setLogOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Log a call
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              placeholder="Search phone, contact, or notes..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="max-w-xs"
            />
            <Select value={direction || 'all'} onValueChange={(v) => { setDirection(v === 'all' ? '' : v); setPage(1); }}>
              <SelectTrigger className="w-36"><SelectValue placeholder="Direction" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All directions</SelectItem>
                <SelectItem value="inbound">Inbound</SelectItem>
                <SelectItem value="outbound">Outbound</SelectItem>
              </SelectContent>
            </Select>
            <Select value={status || 'all'} onValueChange={(v) => { setStatus(v === 'all' ? '' : v); setPage(1); }}>
              <SelectTrigger className="w-36"><SelectValue placeholder="Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="answered">Answered</SelectItem>
                <SelectItem value="missed">Missed</SelectItem>
                <SelectItem value="abandoned">Abandoned</SelectItem>
                <SelectItem value="voicemail">Voicemail</SelectItem>
              </SelectContent>
            </Select>
            <span className="ml-auto text-xs text-muted-foreground">
              Showing {rows.length} of {total}
            </span>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <p className="p-6 text-sm text-muted-foreground">Loading calls...</p>
          ) : rows.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">No calls match your filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-y border-border bg-muted/40 text-left text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">Direction</th>
                    <th className="px-4 py-2.5">Number / Contact</th>
                    <th className="px-4 py-2.5">Agent</th>
                    <th className="px-4 py-2.5">Channel</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Duration</th>
                    <th className="px-4 py-2.5">Recording</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((r) => {
                    const remote = r.direction === 'inbound' ? r.from_number : r.to_number;
                    return (
                      <tr key={r.id} className="hover:bg-muted/30">
                        <td className="px-4 py-2.5">
                          <span className="inline-flex items-center gap-1.5">
                            {r.status === 'missed' ? (
                              <PhoneMissed className="h-4 w-4 text-destructive" />
                            ) : r.direction === 'inbound' ? (
                              <PhoneIncoming className="h-4 w-4 text-success" />
                            ) : (
                              <PhoneOutgoing className="h-4 w-4 text-primary" />
                            )}
                            <span className="capitalize">{r.direction}</span>
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="font-medium">{r.contact_name || remote}</div>
                          {r.contact_name && <div className="text-xs text-muted-foreground">{remote}</div>}
                        </td>
                        <td className="px-4 py-2.5 text-muted-foreground">{r.user_name || '—'}</td>
                        <td className="px-4 py-2.5">
                          <Badge variant="outline">{r.channel}</Badge>
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge variant={r.status === 'missed' ? 'destructive' : 'secondary'}>
                            {r.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs">{r.duration_seconds}s</td>
                        <td className="px-4 py-2.5">
                          {r.recording_id && canListen ? (
                            <audio
                              controls
                              preload="none"
                              className="h-8 w-44"
                              src={`${API_BASE}/voip/recordings/${r.recording_id}/audio`}
                            />
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right space-x-1">
                          {canCreate && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Call ${remote}`}
                              title={`Call ${remote}`}
                              onClick={() => dispatchSoftphoneDial({ phone: remote, contactId: r.contact_id })}
                            >
                              <Phone className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {canEdit && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setEditing(r)}
                            >
                              Notes
                            </Button>
                          )}
                          {canDelete && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Delete call"
                              title="Delete call"
                              onClick={() => deleteCall.mutate(r.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {rows.length < total && (
        <div className="flex justify-center">
          <Button type="button" variant="outline" size="sm" onClick={() => setPage((p) => p + 1)}>
            Load more
          </Button>
        </div>
      )}

      {/* Manual Log Call Dialog */}
      <Dialog open={logOpen} onOpenChange={setLogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log a Call</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleLogSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Direction</Label>
                <Select value={form.direction} onValueChange={(v) => setForm((f) => ({ ...f, direction: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="outbound">Outbound</SelectItem>
                    <SelectItem value="inbound">Inbound</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Phone Number</Label>
                <Input
                  required
                  value={form.to_number}
                  onChange={(e) => setForm((f) => ({ ...f, to_number: e.target.value }))}
                  placeholder="+251911000000"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Status</Label>
                <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="answered">Answered</SelectItem>
                    <SelectItem value="missed">Missed</SelectItem>
                    <SelectItem value="voicemail">Voicemail</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Duration (seconds)</Label>
                <Input
                  type="number"
                  min={0}
                  value={form.duration_seconds}
                  onChange={(e) => setForm((f) => ({ ...f, duration_seconds: e.target.value }))}
                />
              </div>
            </div>
            <div>
              <Label>Notes / Outcome</Label>
              <Textarea
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Call summary..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={createCall.isPending}>Save Call</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Disposition / Notes Dialog */}
      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Call Disposition</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div>
                <Label>Notes</Label>
                <Textarea
                  value={editing.notes ?? ''}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
                <Button
                  type="button"
                  onClick={async () => {
                    await updateCall.mutateAsync({ id: editing.id, notes: editing.notes });
                    toast.success('Call updated');
                    setEditing(null);
                  }}
                >
                  Save
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default VoipCallsPage;
