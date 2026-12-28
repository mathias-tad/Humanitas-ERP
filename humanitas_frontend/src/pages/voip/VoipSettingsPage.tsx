import React, { useEffect, useState } from 'react';
import { CheckCircle2, Plus, Settings2, Trash2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import {
  useCreateVoipNumber,
  useCreateVoipQueue,
  useDeleteVoipNumber,
  useTestVoipConnection,
  useUpdateVoipSettings,
  useVoipExtensions,
  useVoipNumbers,
  useVoipQueues,
  useVoipSettings,
} from '@/hooks/useVoip';

export const VoipSettingsPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const canEditSettings = hasPermission('edit_voip_settings');
  const canEditExt = hasPermission('edit_voip_extensions');

  const { data: settings } = useVoipSettings();
  const { data: numbers = [] } = useVoipNumbers();
  const { data: extensions = [] } = useVoipExtensions();
  const { data: queues = [] } = useVoipQueues();

  const updateSettings = useUpdateVoipSettings();
  const testConnection = useTestVoipConnection();
  const createNumber = useCreateVoipNumber();
  const deleteNumber = useDeleteVoipNumber();
  const createQueue = useCreateVoipQueue();

  const [form, setForm] = useState({
    enabled: false,
    provider: 'sip_webrtc' as 'sip_webrtc' | 'twilio' | 'africas_talking',
    wss_url: '',
    sip_domain: '',
    outbound_proxy: '',
    account_sid: '',
    api_key: '',
    api_secret: '',
    webhook_secret: '',
    default_caller_id: '',
    recording_policy: 'off' as 'off' | 'all' | 'on_demand',
    consent_announcement: true,
    recording_retention_days: 90,
  });

  const [newNumber, setNewNumber] = useState('');
  const [newNumberLabel, setNewNumberLabel] = useState('');
  const [newQueueName, setNewQueueName] = useState('');

  useEffect(() => {
    if (!settings) return;
    setForm((f) => ({
      ...f,
      enabled: settings.enabled,
      provider: settings.provider,
      wss_url: settings.wss_url ?? '',
      sip_domain: settings.sip_domain ?? '',
      outbound_proxy: settings.outbound_proxy ?? '',
      account_sid: settings.account_sid ?? '',
      default_caller_id: settings.default_caller_id ?? '',
      recording_policy: settings.recording_policy,
      consent_announcement: settings.consent_announcement,
      recording_retention_days: settings.recording_retention_days,
    }));
  }, [settings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      await updateSettings.mutateAsync({
        enabled: form.enabled,
        provider: form.provider,
        wss_url: form.wss_url || null,
        sip_domain: form.sip_domain || null,
        outbound_proxy: form.outbound_proxy || null,
        account_sid: form.account_sid || null,
        ...(form.api_key ? { api_key: form.api_key } : {}),
        ...(form.api_secret ? { api_secret: form.api_secret } : {}),
        ...(form.webhook_secret ? { webhook_secret: form.webhook_secret } : {}),
        default_caller_id: form.default_caller_id || null,
        recording_policy: form.recording_policy,
        consent_announcement: form.consent_announcement,
        recording_retention_days: Number(form.recording_retention_days) || 90,
      });
      setForm((f) => ({ ...f, api_key: '', api_secret: '', webhook_secret: '' }));
      toast.success('VoIP settings saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save VoIP settings');
    }
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Settings2 className="h-5 w-5 text-primary" />
            VoIP & PBX Settings
          </h1>
          <p className="text-sm text-muted-foreground">
            Configure SIP trunks (Ethio Telecom, Asterisk, 3CX), Twilio, Africa&apos;s Talking, numbers, queues, and recording policy
          </p>
        </div>
        {canEditSettings && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={testConnection.isPending}
            onClick={async () => {
              const res = await testConnection.mutateAsync();
              if (res.ok) toast.success(res.detail);
              else toast.error(res.detail);
            }}
          >
            <CheckCircle2 className="mr-1.5 h-4 w-4" />
            Test connection
          </Button>
        )}
      </div>

      {/* Provider Config */}
      <form onSubmit={handleSave}>
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">Telephony Provider</CardTitle>
                <CardDescription>Credentials are encrypted at rest and never returned to the browser.</CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Label htmlFor="voip-enabled">Active</Label>
                <Switch
                  id="voip-enabled"
                  checked={form.enabled}
                  disabled={!canEditSettings}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, enabled: v }))}
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <Label>Provider</Label>
                <Select
                  value={form.provider}
                  disabled={!canEditSettings}
                  onValueChange={(v) => setForm((f) => ({ ...f, provider: v as typeof form.provider }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sip_webrtc">Generic SIP / WebRTC (Asterisk / 3CX / Ethio Telecom)</SelectItem>
                    <SelectItem value="twilio">Twilio Programmable Voice</SelectItem>
                    <SelectItem value="africas_talking">Africa&apos;s Talking Voice</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Default Caller ID</Label>
                <Input
                  disabled={!canEditSettings}
                  value={form.default_caller_id}
                  onChange={(e) => setForm((f) => ({ ...f, default_caller_id: e.target.value }))}
                  placeholder="+251115000000"
                />
              </div>
              <div>
                <Label>Recording Policy</Label>
                <Select
                  value={form.recording_policy}
                  disabled={!canEditSettings}
                  onValueChange={(v) => setForm((f) => ({ ...f, recording_policy: v as typeof form.recording_policy }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="off">Off</SelectItem>
                    <SelectItem value="all">Record all calls</SelectItem>
                    <SelectItem value="on_demand">On demand</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {form.provider === 'sip_webrtc' ? (
              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <Label>WebSocket URL (WSS)</Label>
                  <Input
                    disabled={!canEditSettings}
                    value={form.wss_url}
                    onChange={(e) => setForm((f) => ({ ...f, wss_url: e.target.value }))}
                    placeholder="wss://pbx.example.com:8089/ws"
                  />
                </div>
                <div>
                  <Label>SIP Domain</Label>
                  <Input
                    disabled={!canEditSettings}
                    value={form.sip_domain}
                    onChange={(e) => setForm((f) => ({ ...f, sip_domain: e.target.value }))}
                    placeholder="pbx.example.com"
                  />
                </div>
                <div>
                  <Label>Outbound Proxy (optional)</Label>
                  <Input
                    disabled={!canEditSettings}
                    value={form.outbound_proxy}
                    onChange={(e) => setForm((f) => ({ ...f, outbound_proxy: e.target.value }))}
                  />
                </div>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <Label>{form.provider === 'twilio' ? 'Account SID' : 'Username'}</Label>
                  <Input
                    disabled={!canEditSettings}
                    value={form.account_sid}
                    onChange={(e) => setForm((f) => ({ ...f, account_sid: e.target.value }))}
                  />
                </div>
                <div>
                  <Label>API Key {settings?.has_api_key && <Badge variant="secondary" className="ml-1">Saved</Badge>}</Label>
                  <Input
                    type="password"
                    disabled={!canEditSettings}
                    value={form.api_key}
                    onChange={(e) => setForm((f) => ({ ...f, api_key: e.target.value }))}
                    placeholder={settings?.has_api_key ? '•••••••• (unchanged)' : 'Enter API key'}
                  />
                </div>
                <div>
                  <Label>API Secret / Auth Token {settings?.has_api_secret && <Badge variant="secondary" className="ml-1">Saved</Badge>}</Label>
                  <Input
                    type="password"
                    disabled={!canEditSettings}
                    value={form.api_secret}
                    onChange={(e) => setForm((f) => ({ ...f, api_secret: e.target.value }))}
                    placeholder={settings?.has_api_secret ? '•••••••• (unchanged)' : 'Enter secret'}
                  />
                </div>
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-3 items-center">
              <div>
                <Label>Webhook Signing Secret {settings?.has_webhook_secret && <Badge variant="secondary" className="ml-1">Saved</Badge>}</Label>
                <Input
                  type="password"
                  disabled={!canEditSettings}
                  value={form.webhook_secret}
                  onChange={(e) => setForm((f) => ({ ...f, webhook_secret: e.target.value }))}
                  placeholder={settings?.has_webhook_secret ? '•••••••• (unchanged)' : 'Enter webhook secret'}
                />
              </div>
              <div>
                <Label>Recording Retention (days)</Label>
                <Input
                  type="number"
                  min={1}
                  max={3650}
                  disabled={!canEditSettings}
                  value={form.recording_retention_days}
                  onChange={(e) => setForm((f) => ({ ...f, recording_retention_days: Number(e.target.value) }))}
                />
              </div>
              <div className="flex items-center gap-2 pt-5">
                <Switch
                  id="consent-ann"
                  checked={form.consent_announcement}
                  disabled={!canEditSettings}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, consent_announcement: v }))}
                />
                <Label htmlFor="consent-ann">Play recording consent announcement</Label>
              </div>
            </div>

            {canEditSettings && (
              <div className="flex justify-end">
                <Button type="submit" disabled={updateSettings.isPending}>Save Settings</Button>
              </div>
            )}
          </CardContent>
        </Card>
      </form>

      {/* DIDs & Queues */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Company Numbers (DIDs)</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {canEditSettings && (
              <div className="flex gap-2">
                <Input value={newNumber} onChange={(e) => setNewNumber(e.target.value)} placeholder="+251115000000" />
                <Input value={newNumberLabel} onChange={(e) => setNewNumberLabel(e.target.value)} placeholder="Sales Desk" />
                <Button
                  type="button"
                  size="sm"
                  aria-label="Add company number"
                  title="Add company number"
                  onClick={async () => {
                    if (!newNumber.trim()) return;
                    await createNumber.mutateAsync({ phone_number: newNumber, label: newNumberLabel || null });
                    setNewNumber('');
                    setNewNumberLabel('');
                  }}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            )}
            <div className="divide-y divide-border">
              {numbers.map((n) => (
                <div key={n.id} className="flex items-center justify-between py-2 text-sm">
                  <div>
                    <span className="font-mono font-medium">{n.phone_number}</span>
                    {n.label && <span className="ml-2 text-muted-foreground">({n.label})</span>}
                  </div>
                  {canEditSettings && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Delete number"
                      title="Delete number"
                      onClick={() => deleteNumber.mutate(n.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Call Queues ({queues.length}) & Extensions ({extensions.length})</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {canEditExt && (
              <div className="flex gap-2">
                <Input value={newQueueName} onChange={(e) => setNewQueueName(e.target.value)} placeholder="New queue name (e.g. Support)" />
                <Button
                  type="button"
                  size="sm"
                  aria-label="Add company number"
                  title="Add company number"
                  onClick={async () => {
                    if (!newQueueName.trim()) return;
                    await createQueue.mutateAsync({ name: newQueueName });
                    setNewQueueName('');
                  }}
                >
                  Add Queue
                </Button>
              </div>
            )}
            <div className="divide-y divide-border">
              {queues.map((q) => (
                <div key={q.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="font-medium">{q.name}</span>
                  <Badge variant="outline">{q.strategy}</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default VoipSettingsPage;
