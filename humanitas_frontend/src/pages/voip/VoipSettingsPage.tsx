import React, { useEffect, useState } from 'react';
import { CheckCircle2, Plus, QrCode, Settings2, Smartphone, Trash2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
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
  useCompanionPairings,
  useCreateVoipIvr,
  useCreateVoipNumber,
  useCreateVoipQueue,
  useDeleteVoipIvr,
  useDeleteVoipNumber,
  useGsmSetupSteps,
  useRemoveCompanionPairing,
  useStartCompanionPairing,
  useTestVoipConnection,
  useUpdateVoipSettings,
  useVoipExtensions,
  useVoipIvrs,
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
  const { data: pairings = [] } = useCompanionPairings();
  const startPairing = useStartCompanionPairing();
  const removePairing = useRemoveCompanionPairing();
  const { data: ivrs = [] } = useVoipIvrs();
  const createIvr = useCreateVoipIvr();
  const deleteIvr = useDeleteVoipIvr();
  const [pairingQr, setPairingQr] = useState<{ pairing_code: string; qr_payload: string; expires_at: string } | null>(null);
  const [ivrName, setIvrName] = useState('');
  const [ivrPromptAm, setIvrPromptAm] = useState('እንኳን ደህና መጡ። ለሽያጭ 1ን ይጫኑ።');
  const [ivrPromptEn, setIvrPromptEn] = useState('Welcome. Press 1 for Sales.');
  const [ivrNodes, setIvrNodes] = useState<Array<{ dtmf: string; label: string; action: string; target: string }>>([
    { dtmf: '1', label: 'Sales Queue', action: 'queue', target: 'sales' },
    { dtmf: '2', label: 'Support Queue', action: 'queue', target: 'support' },
  ]);

  const [form, setForm] = useState({
    enabled: false,
    provider: 'sip_webrtc' as
      | 'sip_webrtc'
      | 'twilio'
      | 'africas_talking'
      | 'telnyx'
      | 'vonage'
      | 'gsm_gateway'
      | 'ethio_telecom_sip'
      | 'safaricom_sip'
      | 'pbx_connector',
    wss_url: '',
    sip_domain: '',
    outbound_proxy: '',
    account_sid: '',
    api_key: '',
    api_secret: '',
    webhook_secret: '',
    telnyx_public_key: '',
    default_caller_id: '',
    recording_policy: 'off' as 'off' | 'all' | 'on_demand',
    consent_announcement: true,
    recording_retention_days: 90,
  });
  const { data: gsmSetup } = useGsmSetupSteps(form.provider === 'gsm_gateway');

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
      telnyx_public_key: settings.telnyx_public_key ?? '',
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
        telnyx_public_key: form.telnyx_public_key || null,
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
                    <SelectItem value="sip_webrtc">Generic SIP / WebRTC (Asterisk / 3CX / FreePBX)</SelectItem>
                    <SelectItem value="ethio_telecom_sip">Ethio Telecom SIP Trunk / Hosted PBX</SelectItem>
                    <SelectItem value="safaricom_sip">Safaricom SIP Trunk (ET / KE)</SelectItem>
                    <SelectItem value="pbx_connector">Existing PBX (Asterisk AMI/ARI, 3CX, Yeastar, Grandstream)</SelectItem>
                    <SelectItem value="gsm_gateway">GSM / 4G VoIP Gateway (Yeastar TG, GoIP, Dinstar SIMs)</SelectItem>
                    <SelectItem value="twilio">Twilio Programmable Voice</SelectItem>
                    <SelectItem value="africas_talking">Africa&apos;s Talking Voice</SelectItem>
                    <SelectItem value="telnyx">Telnyx Call Control</SelectItem>
                    <SelectItem value="vonage">Vonage Voice API</SelectItem>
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
                <Label>
                  {form.provider === 'vonage' ? 'Vonage Signature Secret (HS256)' : 'Webhook Signing Secret'}{' '}
                  {settings?.has_webhook_secret && <Badge variant="secondary" className="ml-1">Saved</Badge>}
                </Label>
                <Input
                  type="password"
                  disabled={!canEditSettings}
                  value={form.webhook_secret}
                  onChange={(e) => setForm((f) => ({ ...f, webhook_secret: e.target.value }))}
                  placeholder={settings?.has_webhook_secret ? '•••••••• (unchanged)' : 'Enter webhook secret'}
                />
              </div>
              {form.provider === 'telnyx' && (
                <div>
                  <Label>Telnyx Ed25519 Public Key</Label>
                  <Input
                    disabled={!canEditSettings}
                    value={form.telnyx_public_key}
                    onChange={(e) => setForm((f) => ({ ...f, telnyx_public_key: e.target.value }))}
                    placeholder="Base64 or PEM Ed25519 public key"
                  />
                </div>
              )}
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

            {form.provider === 'gsm_gateway' && gsmSetup && (
              <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1.5">
                <p className="font-semibold text-foreground">
                  GSM Gateway Setup ({gsmSetup.supported_gateways.join(', ')})
                </p>
                <ol className="list-decimal pl-4 space-y-1 text-muted-foreground">
                  {gsmSetup.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>
            )}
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

      {/* Phone Companion Pairing (QR) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-primary" />
            Phone Companion Pairing (Phone ↔ PC)
          </CardTitle>
          <CardDescription>
            Pair your Android or iPhone with this PC session for live screen pops and click-to-call through your SIM.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={startPairing.isPending}
              onClick={async () => {
                try {
                  const res = await startPairing.mutateAsync();
                  setPairingQr(res);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Failed to generate pairing QR');
                }
              }}
            >
              <QrCode className="mr-1.5 h-4 w-4" />
              Generate Pairing QR
            </Button>
          </div>
          {pairingQr && (
            <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-muted/30 p-4">
              <div className="rounded bg-white p-2">
                <QRCodeSVG value={pairingQr.qr_payload} size={140} />
              </div>
              <div className="space-y-1 text-sm">
                <p className="font-medium">Scan this QR code in the Humanitas mobile app → VoIP Calls → Pair PC</p>
                <p className="text-xs text-muted-foreground">
                  Pairing code: <span className="font-mono font-semibold">{pairingQr.pairing_code}</span>
                </p>
              </div>
            </div>
          )}
          {pairings.length > 0 && (
            <div className="divide-y divide-border">
              {pairings.map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2 text-sm">
                  <div>
                    <span className="font-medium">{p.device_name}</span>
                    <Badge variant="outline" className="ml-2 text-xs uppercase">{p.platform}</Badge>
                    {p.wifi_only_upload && <Badge variant="secondary" className="ml-1.5 text-xs">Wi-Fi only</Badge>}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Unpair phone"
                    title="Unpair phone"
                    onClick={() => removePairing.mutate(p.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* IVR Builder */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">IVR Builder (Multi-Language & Ethiopian Holidays)</CardTitle>
          <CardDescription>Build DTMF menus with Amharic/English prompts and automatic holiday/after-hours routing.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {canEditExt && (
            <div className="space-y-3 rounded-lg border border-border p-3">
              <div className="grid gap-3 md:grid-cols-3">
                <Input value={ivrName} onChange={(e) => setIvrName(e.target.value)} placeholder="IVR name (e.g. Main Reception)" />
                <Input value={ivrPromptAm} onChange={(e) => setIvrPromptAm(e.target.value)} placeholder="Amharic prompt" />
                <Input value={ivrPromptEn} onChange={(e) => setIvrPromptEn(e.target.value)} placeholder="English prompt" />
              </div>
              <div className="space-y-2">
                {ivrNodes.map((node, idx) => (
                  <div
                    key={idx}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', String(idx))}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      const fromIdx = Number(e.dataTransfer.getData('text/plain'));
                      if (Number.isNaN(fromIdx) || fromIdx === idx) return;
                      const copy = [...ivrNodes];
                      const [moved] = copy.splice(fromIdx, 1);
                      copy.splice(idx, 0, moved);
                      setIvrNodes(copy);
                    }}
                    className="flex flex-wrap items-center gap-2 rounded border border-border bg-muted/20 p-2 text-xs cursor-move"
                  >
                    <Badge variant="outline">Key {node.dtmf}</Badge>
                    <Input
                      value={node.label}
                      onChange={(e) => {
                        const copy = [...ivrNodes];
                        copy[idx] = { ...node, label: e.target.value };
                        setIvrNodes(copy);
                      }}
                      className="h-8 w-40"
                    />
                    <Input
                      value={node.target}
                      onChange={(e) => {
                        const copy = [...ivrNodes];
                        copy[idx] = { ...node, target: e.target.value };
                        setIvrNodes(copy);
                      }}
                      className="h-8 w-36"
                      placeholder="Queue / Ext"
                    />
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setIvrNodes((n) => [
                      ...n,
                      { dtmf: String(n.length + 1), label: `Option ${n.length + 1}`, action: 'queue', target: '' },
                    ])
                  }
                >
                  <Plus className="mr-1 h-3.5 w-3.5" />
                  Add Menu Step
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!ivrName.trim() || createIvr.isPending}
                  onClick={async () => {
                    await createIvr.mutateAsync({
                      name: ivrName.trim(),
                      default_language: 'am',
                      prompts: { am: ivrPromptAm, en: ivrPromptEn },
                      nodes: ivrNodes,
                      respect_ethiopian_holidays: true,
                    });
                    setIvrName('');
                    toast.success('IVR saved');
                  }}
                >
                  Save IVR
                </Button>
              </div>
            </div>
          )}
          <div className="divide-y divide-border">
            {ivrs.map((ivr) => (
              <div key={ivr.id} className="flex items-center justify-between py-2 text-sm">
                <div>
                  <span className="font-medium">{ivr.name}</span>
                  <Badge variant="outline" className="ml-2 text-xs">{ivr.nodes?.length ?? 0} nodes</Badge>
                </div>
                {canEditExt && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Delete IVR"
                    title="Delete IVR"
                    onClick={() => deleteIvr.mutate(ivr.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default VoipSettingsPage;
