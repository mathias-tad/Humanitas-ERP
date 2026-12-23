import { useState } from 'react';
import { Calculator, ChevronDown, ChevronRight, Download, Loader2, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ALL_OPTION, fromAllOption, toAllOption } from '@/lib/selectAll';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DateInput } from '@/components/ui/date-input';
import { Label } from '@/components/ui/label';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { money } from '@/lib/printFormat';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { usePosConfigs, useZReports, downloadPosZReportsCsv, type ReportFilters, type ZReport } from '@/hooks/usePOS';

const datetime = (v: string | null | undefined) => (v ? new Date(v).toLocaleString() : '');

export default function POSZReportsPage() {
  const { hasPermission } = useAuth();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [configId, setConfigId] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const { data: configs } = usePosConfigs();

  const filters: ReportFilters = {
    ...(dateFrom ? { from: dateFrom } : {}),
    ...(dateTo ? { to: dateTo } : {}),
    ...(configId ? { config_id: configId } : {}),
  };

  const list = useZReports(filters);

  const exportCsv = async () => {
    try {
      await downloadPosZReportsCsv(filters);
      toast.success('CSV exported');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed');
    }
  };

  useShortcuts([
    ...(hasPermission('export_pos_reports') ? [{ keys: 'e', description: 'Export to CSV', group: 'POS', run: exportCsv }] : []),
  ]);

  const toggleExpand = (id: string) => {
    setExpandedId(expandedId === id ? null : id);
  };

  const handlePrint = (report: ZReport) => {
    // Names come from users and settings: escape them before they go into the print window's HTML.
    const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
    const printContent = `
      <html><head><title>Z-Report — ${esc(report.config_name)}</title>
      <style>body{font-family:monospace;font-size:12px;padding:16px;max-width:300px;margin:0 auto}
      h2{font-size:16px;margin:0 0 8px}hr{border:none;border-top:1px dashed currentColor;margin:8px 0}
      .row{display:flex;justify-content:space-between;margin:2px 0}.bold{font-weight:bold}
      .big{font-size:14px}</style></head><body>
      <h2>Z-Report</h2>
      <div class="row"><span>Terminal</span><span class="bold">${esc(report.config_name)}</span></div>
      <div class="row"><span>Cashier</span><span>${esc(report.user_name)}</span></div>
      <div class="row"><span>Opened</span><span>${new Date(report.opened_at).toLocaleString()}</span></div>
      <div class="row"><span>Closed</span><span>${new Date(report.closed_at).toLocaleString()}</span></div>
      <hr/>
      <div class="row"><span>Opening Balance</span><span>${Number(report.opening_balance).toFixed(2)}</span></div>
      <div class="row"><span>Sales</span><span>${Number(report.total_sales).toFixed(2)}</span></div>
      <div class="row"><span>Refunds</span><span>${Number(report.total_refunds).toFixed(2)}</span></div>
      <div class="row"><span>Cash In</span><span>${Number(report.total_cash_in).toFixed(2)}</span></div>
      <div class="row"><span>Cash Out</span><span>${Number(report.total_cash_out).toFixed(2)}</span></div>
      <hr/>
      <div class="row big bold"><span>Expected</span><span>${Number(report.expected_balance).toFixed(2)}</span></div>
      <div class="row big bold"><span>Actual</span><span>${Number(report.closing_balance).toFixed(2)}</span></div>
      <div class="row big bold"><span>Difference</span><span>${Number(report.difference).toFixed(2)}</span></div>
      <hr/>
      <div class="row"><span>Orders</span><span>${esc(report.order_count)}</span></div>
      ${(report.by_payment_method ?? []).map(pm => `<div class="row"><span>${esc(pm.name)}</span><span>${Number(pm.amount).toFixed(2)}</span></div>`).join('')}
      </body></html>`;
    const w = window.open('', '_blank', 'width=400,height=600');
    if (w) { w.document.write(printContent); w.document.close(); w.print(); }
  };

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Z-Reports & Cash Reconciliation"
        description="End-of-day cash reconciliation reports showing expected vs. actual balances, payment breakdowns, and variance analysis."
        actions={
          hasPermission('export_pos_reports') ? (
            <Button variant="outline" onClick={exportCsv} title={shortcutHint('Export to CSV', 'e')}>
              <Download className="mr-2 h-4 w-4" /> Export
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label htmlFor="date-from" className="text-xs text-muted-foreground">From</Label>
          <DateInput id="date-from" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="date-to" className="text-xs text-muted-foreground">To</Label>
          <DateInput id="date-to" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="register" className="text-xs text-muted-foreground">Register</Label>
          <Select value={toAllOption(configId)} onValueChange={(v) => setConfigId(fromAllOption(v))}>
            <SelectTrigger id="register">
              <SelectValue placeholder="All registers" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_OPTION}>All registers</SelectItem>
              {configs?.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead className="w-12"></TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Register</TableHead>
              <TableHead>Cashier</TableHead>
              <TableHead className="text-right">Opening</TableHead>
              <TableHead className="text-right">Sales</TableHead>
              <TableHead className="text-right">Refunds</TableHead>
              <TableHead className="text-right">Cash In/Out</TableHead>
              <TableHead className="text-right">Expected</TableHead>
              <TableHead className="text-right">Actual</TableHead>
              <TableHead className="text-right">Difference</TableHead>
              <TableHead className="w-12"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isLoading && (
              <TableRow>
                <TableCell colSpan={12} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            )}
            {!list.isLoading && list.rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={12} className="py-12 text-center text-muted-foreground">
                  {dateFrom || dateTo || configId ? 'No Z-reports match these filters.' : 'No Z-reports yet. Close a register session to generate one.'}
                </TableCell>
              </TableRow>
            )}
            {list.rows.map((r) => (
              <>
                <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => toggleExpand(r.id)}>
                  <TableCell>
                    <button type="button" className="p-1 hover:bg-muted rounded" aria-label="Expand row">
                      {expandedId === r.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                  </TableCell>
                  <TableCell>{datetime(r.closed_at)}</TableCell>
                  <TableCell>{r.config_name}</TableCell>
                  <TableCell>{r.user_name}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(r.opening_balance)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(r.total_sales)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(r.total_refunds)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(Number(r.total_cash_in) - Number(r.total_cash_out))}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{money(r.expected_balance)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{money(r.closing_balance)}</TableCell>
                  <TableCell className={`text-right font-bold tabular-nums ${Math.abs(Number(r.difference)) > 0.01 ? 'text-destructive' : 'text-success-foreground'}`}>
                    {money(r.difference)}
                  </TableCell>
                  <TableCell>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePrint(r);
                      }}
                      title="Print Z-report"
                      aria-label="Print Z-report"
                    >
                      <Printer className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
                {expandedId === r.id && (
                  <TableRow>
                    <TableCell colSpan={12} className="bg-muted/30 p-4">
                      <div className="max-w-2xl">
                        <h4 className="font-medium mb-2 flex items-center gap-2">
                          <Calculator className="h-4 w-4" />
                          Payment Breakdown
                        </h4>
                        <div className="grid grid-cols-2 gap-4">
                          {r.by_payment_method?.map((pm) => (
                            <div key={pm.name} className="flex justify-between items-center rounded-lg border bg-background p-2">
                              <span className="text-sm text-muted-foreground capitalize">{pm.name}</span>
                              <span className="font-medium tabular-nums">{money(pm.amount)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </>
            ))}
          </TableBody>
        </Table>
        <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="Z-reports" />
      </div>
    </div>
  );
}
