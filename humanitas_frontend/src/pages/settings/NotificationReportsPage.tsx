import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { getAuthHeaders } from '@/context/AuthContext';
import { API_BASE_URL } from '@/config/api.config';
import { BarChart2, Users, Mail, Bell, AlertCircle, ArrowLeft, Copy, Check, Webhook, Send } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from 'sonner';

const API = import.meta.env.VITE_API_URL || API_BASE_URL;

export default function NotificationReportsPage() {
  const [days, setDays] = useState(30);

  const { data: deliveryStats } = useQuery({
    queryKey: ['notif-delivery-stats', days],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch(`${API}/notifications/reports/delivery-stats?days=${days}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      return res.ok ? res.json() : {};
    },
  });

  const { data: prefDist } = useQuery({
    queryKey: ['notif-pref-dist'],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch(`${API}/notifications/reports/preference-distribution`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      return res.ok ? res.json() : {};
    },
  });

  const { data: channelSummary = [] } = useQuery({
    queryKey: ['notif-channel-summary', days],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch(`${API}/notifications/reports/channel-summary?days=${days}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      return res.ok ? res.json() : [];
    },
  });

  const { data: emailAnalytics } = useQuery({
    queryKey: ['notif-email-analytics', days],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch(`${API}/notifications/reports/email-analytics?days=${days}`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      return res.ok ? res.json() : {};
    },
  });

  const { data: bouncedEmails = [], refetch: refetchBounced } = useQuery({
    queryKey: ['notif-bounced-emails'],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch(`${API}/notifications/reports/bounced-emails?limit=25`, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      return res.ok ? res.json() : [];
    },
  });

  const bounceWebhookUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/api/notifications/email/webhook/bounce`
    : '/api/notifications/email/webhook/bounce';
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);

  const handleCopyWebhook = () => {
    navigator.clipboard.writeText(bounceWebhookUrl);
    setCopiedWebhook(true);
    toast.success('Bounce webhook URL copied to clipboard');
    setTimeout(() => setCopiedWebhook(false), 2000);
  };

  const handleSimulateBounce = async () => {
    setIsSimulating(true);
    try {
      await fetch(`${API}/notifications/email/webhook/bounce`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          messageId: 'sim-' + Date.now(),
          reason: 'Simulated hard bounce: User mailbox inactive or unreachable',
          email: 'sample.bounce@example.com',
        }),
      });
      toast.success('Simulated bounce event recorded successfully');
      refetchBounced();
    } catch {
      toast.error('Failed to simulate bounce');
    } finally {
      setIsSimulating(false);
    }
  };

  const totalSent = deliveryStats?.total_sent ?? deliveryStats?.summary?.total_sent ?? 0;
  const delivered = deliveryStats?.total_delivered ?? deliveryStats?.delivered ?? deliveryStats?.summary?.delivered ?? 0;
  const failed = deliveryStats?.total_failed ?? deliveryStats?.failed ?? deliveryStats?.summary?.failed ?? 0;
  const deliveryRate =
    deliveryStats?.delivery_rate !== undefined
      ? `${deliveryStats.delivery_rate}%`
      : totalSent > 0
      ? `${Math.round((delivered * 100) / totalSent)}%`
      : '—';

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/settings/notifications"
            className="p-2 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-surface-1 transition-colors"
            title="Back to Preferences"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Notification Reports</h1>
            <p className="text-muted-foreground text-sm">Delivery rates, preference distribution, and channel analytics</p>
          </div>
        </div>
        <select
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="border border-border rounded-lg px-3 py-1.5 text-sm bg-card shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
        >
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
      </div>

      {/* Delivery Stats KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          {
            label: 'Total Sent',
            value: totalSent,
            icon: Bell,
            color: 'text-primary',
            bg: 'bg-primary/10',
          },
          {
            label: 'Delivered',
            value: delivered,
            icon: BarChart2,
            color: 'text-success-foreground',
            bg: 'bg-success-surface',
          },
          {
            label: 'Failed',
            value: failed,
            icon: AlertCircle,
            color: 'text-destructive',
            bg: 'bg-destructive-surface',
          },
          {
            label: 'Delivery Rate',
            value: deliveryRate,
            icon: Mail,
            color: 'text-warning-foreground',
            bg: 'bg-warning-surface',
          },
        ].map(({ label, value, icon: Icon, color, bg }) => (
          <div key={label} className="bg-card rounded-xl border border-border p-4 shadow-sm">
            <div className="flex items-center gap-3">
              <div className={`p-2.5 rounded-lg ${bg}`}>
                <Icon className={`w-5 h-5 ${color}`} />
              </div>
              <div>
                <p className="text-2xl font-bold text-foreground">{value}</p>
                <p className="text-xs text-muted-foreground">{label}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Preference Distribution */}
      <div className="bg-card rounded-xl border border-border p-5 shadow-sm">
        <h2 className="font-semibold text-foreground mb-4 flex items-center gap-2">
          <Users className="w-4 h-4 text-primary" /> User Preference Distribution
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            ['Email Only', prefDist?.email_only ?? 0],
            ['Push Only', prefDist?.push_only ?? 0],
            ['Both', prefDist?.both ?? 0],
            ['None', prefDist?.none ?? 0],
          ].map(([label, count]) => (
            <div key={label} className="text-center p-3 rounded-lg bg-surface-1 border border-border">
              <p className="text-3xl font-bold text-foreground">{count}</p>
              <p className="text-xs text-muted-foreground mt-1">{label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Email Engagement & Deliverability (Opens & Bounces) */}
      <div className="bg-card rounded-xl border border-border p-5 shadow-sm">
        <h2 className="font-semibold text-foreground mb-4 flex items-center gap-2">
          <Mail className="w-4 h-4 text-primary" /> Email Open & Bounce Analytics
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="text-center p-3 rounded-lg bg-primary/5 border border-primary/20">
            <p className="text-3xl font-bold text-foreground">{emailAnalytics?.total_emails_sent ?? 0}</p>
            <p className="text-xs text-muted-foreground mt-1">Total Emails</p>
          </div>
          <div className="text-center p-3 rounded-lg bg-success-surface/50 border border-success/20">
            <p className="text-3xl font-bold text-success-foreground">{emailAnalytics?.opened_count ?? 0}</p>
            <p className="text-xs text-muted-foreground mt-1">
              Opened ({emailAnalytics?.open_rate_percent ?? 0}%)
            </p>
          </div>
          <div className="text-center p-3 rounded-lg bg-warning-surface/50 border border-warning/20">
            <p className="text-3xl font-bold text-warning-foreground">{emailAnalytics?.bounced_count ?? 0}</p>
            <p className="text-xs text-muted-foreground mt-1">
              Bounced ({emailAnalytics?.bounce_rate_percent ?? 0}%)
            </p>
          </div>
          <div className="text-center p-3 rounded-lg bg-primary/5 border border-primary/20">
            <p className="text-3xl font-bold text-primary">{emailAnalytics?.delivery_rate_percent ?? 100}%</p>
            <p className="text-xs text-muted-foreground mt-1">Deliverability Rate</p>
          </div>
        </div>
      </div>

      {/* Channel Summary Table */}
      <div className="bg-card rounded-xl border border-border overflow-hidden shadow-sm">
        <div className="px-4 py-3 border-b border-border">
          <h2 className="font-semibold text-foreground">Channel Performance</h2>
        </div>
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              {['Channel', 'Sent', 'Delivered', 'Failed', 'Rate'].map((h) => (
                <TableHead key={h} className="uppercase tracking-wider">
                  {h}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {channelSummary.map((row: any) => (
              <TableRow key={row.channel} className="erp-table-row">
                <TableCell className="font-medium capitalize">{row.channel}</TableCell>
                <TableCell>{row.sent}</TableCell>
                <TableCell className="text-success-foreground font-medium">{row.delivered}</TableCell>
                <TableCell className="text-destructive font-medium">{row.failed}</TableCell>
                <TableCell className="font-medium">
                  {row.sent > 0 ? `${Math.round((row.delivered * 100) / row.sent)}%` : '—'}
                </TableCell>
              </TableRow>
            ))}
            {!channelSummary.length && (
              <TableRow>
                <TableCell colSpan={5} className="p-8 text-center text-muted-foreground">
                  No delivery data yet for the selected period.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Email Bounce Webhook Configuration */}
      <div className="bg-card rounded-xl border border-border p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Webhook className="w-5 h-5 text-primary" />
            <div>
              <h2 className="font-semibold text-foreground">Email Bounce Webhook Integration</h2>
              <p className="text-xs text-muted-foreground">
                Configure this endpoint in your email provider (SendGrid, Mailgun, AWS SES, Postmark) to automatically record bounces.
              </p>
            </div>
          </div>
          <button
            onClick={handleSimulateBounce}
            disabled={isSimulating}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-foreground bg-surface-1 hover:bg-surface-2 rounded-lg transition-colors disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {isSimulating ? 'Sending...' : 'Simulate Test Bounce'}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={bounceWebhookUrl}
            className="flex-1 bg-surface-1 border border-border text-foreground font-mono text-xs px-3 py-2 rounded-lg select-all"
          />
          <button
            onClick={handleCopyWebhook}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-primary-foreground bg-primary hover:bg-primary/90 rounded-lg transition-colors shrink-0"
          >
            {copiedWebhook ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedWebhook ? 'Copied' : 'Copy URL'}
          </button>
        </div>
      </div>

      {/* Bounced Emails Activity Log */}
      <div className="bg-card rounded-xl border border-border overflow-hidden shadow-sm">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <h2 className="font-semibold text-foreground flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-warning-foreground" /> Bounced Emails Log
          </h2>
          <span className="text-xs text-muted-foreground">Recent {bouncedEmails.length} records</span>
        </div>
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              {['Recipient', 'Category / Template', 'Reason', 'Bounced Date'].map((h) => (
                <TableHead key={h} className="uppercase tracking-wider">
                  {h}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {bouncedEmails.map((item: any) => (
              <TableRow key={item.id} className="erp-table-row">
                <TableCell className="font-medium">{item.recipient_email || '—'}</TableCell>
                <TableCell className="text-xs font-mono">{item.template_name || item.category || 'email'}</TableCell>
                <TableCell className="text-xs text-destructive max-w-xs truncate" title={item.error_message}>
                  {item.error_message || 'Delivery bounced by remote server'}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {item.sent_at ? new Date(item.sent_at).toLocaleString() : '—'}
                </TableCell>
              </TableRow>
            ))}
            {!bouncedEmails.length && (
              <TableRow>
                <TableCell colSpan={4} className="p-8 text-center text-muted-foreground">
                  No bounced emails detected. Your deliverability health is optimal!
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
