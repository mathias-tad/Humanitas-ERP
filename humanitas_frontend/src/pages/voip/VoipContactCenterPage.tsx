import React, { useState } from 'react';
import { CheckCircle2, Clock, Headphones, PhoneCall, Plus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { toast } from 'sonner';
import {
  dispatchSoftphoneDial,
  useAddVoipDnc,
  useContactCenterBoard,
  useCreateCallback,
  useCreateVoipCampaign,
  useDialNextCampaignLead,
  useMonitorCall,
  useSetAgentState,
  useUpdateCallback,
  useVoipCallbacks,
  useVoipCampaigns,
  useVoipDnc,
  useVoipWallboard,
} from '@/hooks/useVoip';

const AGENT_STATES = [
  { key: 'available', label: 'Available' },
  { key: 'busy', label: 'Busy' },
  { key: 'wrap_up', label: 'Wrap-up' },
  { key: 'offline', label: 'Offline' },
] as const;

export const VoipContactCenterPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('create_calls');
  const canEdit = hasPermission('edit_calls');
  const canMonitor = hasPermission('monitor_calls');
  const canEditExt = hasPermission('edit_voip_extensions');

  const { data: board } = useContactCenterBoard();
  const { data: wallboard } = useVoipWallboard();
  const { data: callbacks = [] } = useVoipCallbacks();
  const { data: campaigns = [] } = useVoipCampaigns();
  const { data: dncList = [] } = useVoipDnc();
  const setAgentState = useSetAgentState();
  const createCallback = useCreateCallback();
  const updateCallback = useUpdateCallback();
  const monitorCall = useMonitorCall();
  const createCampaign = useCreateVoipCampaign();
  const dialNext = useDialNextCampaignLead();
  const addDnc = useAddVoipDnc();

  const [campaignName, setCampaignName] = useState('');
  const [dncNumber, setDncNumber] = useState('');

  const [cbOpen, setCbOpen] = useState(false);
  const [cbPhone, setCbPhone] = useState('');
  const [cbDate, setCbDate] = useState(() => new Date(Date.now() + 3600_000).toISOString().slice(0, 16));
  const [cbNotes, setCbNotes] = useState('');

  const today = board?.today ?? {
    answered_today: 0,
    missed_today: 0,
    abandoned_today: 0,
    avg_wait_seconds: 0,
    avg_handle_seconds: 0,
  };

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Contact Center</h1>
          <p className="text-sm text-muted-foreground">
            Live queue board, agent states, and scheduled callbacks
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {AGENT_STATES.map((s) => (
            <Button
              key={s.key}
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                await setAgentState.mutateAsync(s.key);
                toast.success(`Agent status: ${s.label}`);
              }}
            >
              {s.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Today's Wallboard KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">SLA %</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold text-primary">{wallboard?.sla_percent ?? 100}%</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Answered Today</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold">{today.answered_today}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Missed</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold text-destructive">{today.missed_today}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Abandoned</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold">{today.abandoned_today}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Avg Wait</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold">{today.avg_wait_seconds}s</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Avg Handle</CardTitle></CardHeader>
          <CardContent className="text-2xl font-bold">{today.avg_handle_seconds}s</CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Waiting / Active Calls */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <PhoneCall className="h-4 w-4 text-primary" />
              Active & Waiting Calls
            </CardTitle>
            <Badge variant="secondary">{(board?.waiting_calls ?? []).length}</Badge>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {(board?.waiting_calls ?? []).length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">No calls waiting in queue.</p>
            ) : (
              (board?.waiting_calls ?? []).map((c) => (
                <div key={c.id} className="flex items-center justify-between px-4 py-2.5">
                  <div>
                    <p className="text-sm font-medium">{c.contact_name || c.from_number}</p>
                    <p className="text-xs text-muted-foreground">{c.queue_name || 'Direct'} · {c.status}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {canMonitor && (
                      <>
                        <Button type="button" size="sm" variant="outline" onClick={() => monitorCall.mutate({ id: c.id, mode: 'listen' })}>Listen</Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => monitorCall.mutate({ id: c.id, mode: 'whisper' })}>Whisper</Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => monitorCall.mutate({ id: c.id, mode: 'barge' })}>Barge</Button>
                      </>
                    )}
                    <Badge>{c.wait_seconds}s</Badge>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Agent States */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <Headphones className="h-4 w-4 text-primary" />
              Agents
            </CardTitle>
            <Badge variant="secondary">{(board?.agents ?? []).length}</Badge>
          </CardHeader>
          <CardContent className="divide-y divide-border p-0">
            {(board?.agents ?? []).length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground">No agents online yet.</p>
            ) : (
              (board?.agents ?? []).map((a) => (
                <div key={a.id} className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-sm font-medium">{a.user_name || a.user_id}</span>
                  <Badge variant={a.state === 'available' ? 'default' : 'outline'}>
                    {a.state}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Outbound Campaigns & Do-Not-Call (DNC) */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Outbound Campaigns ({campaigns.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {canEditExt && (
              <div className="flex gap-2">
                <Input value={campaignName} onChange={(e) => setCampaignName(e.target.value)} placeholder="Campaign name (e.g. Q1 Renewals)" />
                <Button
                  type="button"
                  size="sm"
                  onClick={async () => {
                    if (!campaignName.trim()) return;
                    await createCampaign.mutateAsync({ name: campaignName.trim(), mode: 'preview' });
                    setCampaignName('');
                    toast.success('Campaign created');
                  }}
                >
                  Create
                </Button>
              </div>
            )}
            <div className="divide-y divide-border">
              {campaigns.map((camp) => (
                <div key={camp.id} className="flex items-center justify-between py-2 text-sm">
                  <div>
                    <p className="font-medium">{camp.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {camp.mode} · {camp.pending_leads ?? 0} pending / {camp.total_leads ?? 0} total
                    </p>
                  </div>
                  {canCreate && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const r = await dialNext.mutateAsync(camp.id);
                        if (r.done) toast.info('No pending leads in campaign');
                        else if (r.dnc_skipped) toast.info('Lead skipped (on Do-Not-Call list)');
                        else toast.success('Dialing next lead');
                      }}
                    >
                      Dial Next
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Do-Not-Call (DNC) List ({dncList.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {canEditExt && (
              <div className="flex gap-2">
                <Input value={dncNumber} onChange={(e) => setDncNumber(e.target.value)} placeholder="+251911000000" />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    if (!dncNumber.trim()) return;
                    await addDnc.mutateAsync({ phone_number: dncNumber.trim() });
                    setDncNumber('');
                    toast.success('Added to DNC list');
                  }}
                >
                  Add DNC
                </Button>
              </div>
            )}
            <div className="divide-y divide-border">
              {dncList.slice(0, 8).map((d) => (
                <div key={d.id} className="flex items-center justify-between py-2 text-xs">
                  <span className="font-mono font-medium">{d.normalized_number || d.phone_number}</span>
                  <span className="text-muted-foreground">{d.reason || 'Opt-out'}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Scheduled Callbacks */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Clock className="h-4 w-4 text-primary" />
            Scheduled Callbacks
          </CardTitle>
          {canCreate && (
            <Button type="button" size="sm" onClick={() => setCbOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Schedule Callback
            </Button>
          )}
        </CardHeader>
        <CardContent className="divide-y divide-border p-0">
          {callbacks.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">No callbacks scheduled.</p>
          ) : (
            callbacks.map((cb) => (
              <div key={cb.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold">{cb.contact_name || cb.phone_number}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(cb.scheduled_for).toLocaleString()} {cb.notes ? `· ${cb.notes}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={cb.status === 'completed' ? 'secondary' : 'outline'}>{cb.status}</Badge>
                  {canCreate && cb.status === 'pending' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => dispatchSoftphoneDial({ phone: cb.phone_number, contactId: cb.contact_id })}
                    >
                      Call now
                    </Button>
                  )}
                  {canEdit && cb.status === 'pending' && (
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Mark callback completed"
                      title="Mark completed"
                      onClick={() => updateCallback.mutate({ id: cb.id, status: 'completed' })}
                    >
                      <CheckCircle2 className="h-4 w-4 text-success" />
                    </Button>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <Dialog open={cbOpen} onOpenChange={setCbOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Schedule Callback</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Phone Number</Label>
              <Input value={cbPhone} onChange={(e) => setCbPhone(e.target.value)} placeholder="+251911000000" />
            </div>
            <div>
              <Label>Scheduled Time</Label>
              <Input type="datetime-local" value={cbDate} onChange={(e) => setCbDate(e.target.value)} />
            </div>
            <div>
              <Label>Notes</Label>
              <Input value={cbNotes} onChange={(e) => setCbNotes(e.target.value)} placeholder="Follow-up reason" />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCbOpen(false)}>Cancel</Button>
            <Button
              type="button"
              onClick={async () => {
                await createCallback.mutateAsync({
                  phone_number: cbPhone,
                  scheduled_for: new Date(cbDate).toISOString(),
                  notes: cbNotes || null,
                });
                toast.success('Callback scheduled');
                setCbOpen(false);
                setCbPhone('');
                setCbNotes('');
              }}
            >
              Schedule
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default VoipContactCenterPage;
