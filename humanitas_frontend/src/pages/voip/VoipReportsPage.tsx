import React, { useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { useAuth, getAuthHeaders } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DateInput } from '@/components/ui/date-input';
import { Label } from '@/components/ui/label';
import { useVoipExtendedKpis, useVoipMetering, useVoipReports } from '@/hooks/useVoip';
import { toast } from 'sonner';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3002/api/v1';

export const VoipReportsPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const canExport = hasPermission('export_calls');

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data, isLoading } = useVoipReports(from || undefined, to || undefined);
  const { data: metering } = useVoipMetering(from || undefined, to || undefined);
  const { data: kpis } = useVoipExtendedKpis(from || undefined, to || undefined);

  const s = data?.summary ?? {
    total_calls: 0,
    inbound_calls: 0,
    outbound_calls: 0,
    answered_calls: 0,
    missed_calls: 0,
    abandoned_calls: 0,
    avg_handle_seconds: 0,
    avg_wait_seconds: 0,
  };

  async function handleExport() {
    try {
      const qs = new URLSearchParams();
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const res = await fetch(`${API_BASE}/voip/calls/export.csv?${qs.toString()}`, {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'voip-report.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed');
    }
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-primary" />
            VoIP & Contact Center Reports
          </h1>
          <p className="text-sm text-muted-foreground">
            Call volumes, answer rates, handle times, and top contacts
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <Label className="text-xs">From</Label>
            <DateInput value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">To</Label>
            <DateInput value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          {canExport && (
            <Button type="button" variant="outline" size="sm" onClick={handleExport}>
              <Download className="mr-1.5 h-4 w-4" />
              Export CSV
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card><CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Total Calls</CardTitle></CardHeader><CardContent className="text-2xl font-bold">{s.total_calls}</CardContent></Card>
        <Card><CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Answered / Missed</CardTitle></CardHeader><CardContent className="text-2xl font-bold">{s.answered_calls} / {s.missed_calls}</CardContent></Card>
        <Card><CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Inbound / Outbound</CardTitle></CardHeader><CardContent className="text-2xl font-bold">{s.inbound_calls} / {s.outbound_calls}</CardContent></Card>
        <Card><CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Avg Handle / Wait</CardTitle></CardHeader><CardContent className="text-2xl font-bold">{s.avg_handle_seconds}s / {s.avg_wait_seconds}s</CardContent></Card>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card><CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">First-Call Resolution (FCR)</CardTitle></CardHeader><CardContent className="text-2xl font-bold text-primary">{kpis?.fcr_percent ?? 100}%</CardContent></Card>
        <Card><CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Abandonment Rate</CardTitle></CardHeader><CardContent className="text-2xl font-bold">{kpis?.abandonment_percent ?? 0}%</CardContent></Card>
        <Card><CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Total Minutes / AI Min</CardTitle></CardHeader><CardContent className="text-2xl font-bold">{metering?.total_minutes ?? 0} / {metering?.total_ai_minutes ?? 0}</CardContent></Card>
        <Card><CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">Recording Storage</CardTitle></CardHeader><CardContent className="text-2xl font-bold">{((metering?.recording_bytes ?? 0) / (1024 * 1024)).toFixed(2)} MB</CardContent></Card>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading report data...</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Calls by Agent</CardTitle></CardHeader>
            <CardContent className="divide-y divide-border p-0">
              {(data?.by_user ?? []).length === 0 ? (
                <p className="p-6 text-sm text-muted-foreground">No calls in range.</p>
              ) : (
                (data?.by_user ?? []).map((u, idx) => (
                  <div key={u.user_id || idx} className="flex items-center justify-between px-4 py-2.5 text-sm">
                    <span className="font-medium">{u.user_name}</span>
                    <span className="text-muted-foreground">
                      {u.total} calls ({u.answered} ans · {u.avg_handle_seconds}s avg)
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Calls per Contact</CardTitle></CardHeader>
            <CardContent className="divide-y divide-border p-0">
              {(data?.by_contact ?? []).length === 0 ? (
                <p className="p-6 text-sm text-muted-foreground">No contact call history in range.</p>
              ) : (
                (data?.by_contact ?? []).map((c, idx) => (
                  <div key={c.contact_id || idx} className="flex items-center justify-between px-4 py-2.5 text-sm">
                    <span className="font-medium">{c.contact_name}</span>
                    <span className="text-muted-foreground">
                      {c.total} calls · {c.total_duration_seconds}s
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};

export default VoipReportsPage;
