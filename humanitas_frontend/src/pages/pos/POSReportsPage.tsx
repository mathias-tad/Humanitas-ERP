import { useState } from 'react';
import { BarChart3, Download, Loader2, PieChart as PieChartIcon, TrendingUp, Users } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ALL_OPTION, fromAllOption, toAllOption } from '@/lib/selectAll';
import { DateInput } from '@/components/ui/date-input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { money } from '@/lib/printFormat';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  usePosConfigs,
  useSalesSummary,
  useTopProducts,
  useHourlySales,
  useDiscountAudit,
  downloadPosSalesCsv,
  type ReportFilters,
} from '@/hooks/usePOS';
import { BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from 'recharts';

// Chart colours come from the theme (src/index.css --chart-1..5, success, warning, destructive).
const CHART_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)', 'var(--success)', 'var(--warning)', 'var(--destructive)'];

const datetime = (v: string | null | undefined) => (v ? new Date(v).toLocaleString() : '');

export default function POSReportsPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState('summary');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [configId, setConfigId] = useState('');

  const { data: configs } = usePosConfigs();

  const filters: ReportFilters = {
    ...(dateFrom ? { date_from: dateFrom } : {}),
    ...(dateTo ? { date_to: dateTo } : {}),
    ...(configId ? { config_id: configId } : {}),
  };

  const { data: summary, isLoading: summaryLoading } = useSalesSummary(filters);
  const { data: topProducts, isLoading: topProductsLoading } = useTopProducts(filters);
  const { data: hourlySales, isLoading: hourlyLoading } = useHourlySales(filters);
  const { data: discountAudit, isLoading: discountLoading } = useDiscountAudit(filters);

  const exportCsv = async () => {
    try {
      await downloadPosSalesCsv(filters);
      toast.success('CSV exported');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed');
    }
  };

  useShortcuts([
    ...(hasPermission('export_pos_reports') ? [{ keys: 'e', description: 'Export to CSV', group: 'POS', run: exportCsv }] : []),
  ]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="POS Reports & Analytics"
        description="Sales performance analytics, top products, hourly trends, discount auditing, and payment method breakdowns."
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

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="summary">Sales Summary</TabsTrigger>
          <TabsTrigger value="products">Top Products</TabsTrigger>
          <TabsTrigger value="hourly">Hourly Heatmap</TabsTrigger>
          <TabsTrigger value="audit">Discount Audit</TabsTrigger>
        </TabsList>

        <TabsContent value="summary" className="space-y-4">
          {summaryLoading && (
            <div className="py-10 text-center text-muted-foreground">
              <Loader2 className="mx-auto h-5 w-5 animate-spin" />
            </div>
          )}
          {!summaryLoading && summary && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Total Revenue</CardTitle>
                    <TrendingUp className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">{money(summary.total_revenue)}</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Orders</CardTitle>
                    <BarChart3 className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">{summary.total_orders}</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Avg Order Value</CardTitle>
                    <TrendingUp className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">{money(summary.avg_order_value)}</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Refunds</CardTitle>
                    <TrendingUp className="h-4 w-4 text-muted-foreground" />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold text-destructive">{money(summary.total_refunds)}</div>
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <PieChartIcon className="h-5 w-5" />
                      Payment Methods
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={300}>
                      <PieChart>
                        <Pie
                          data={summary.by_payment_method.map((item, idx) => ({
                            name: item.name,
                            value: Number(item.amount),
                            fill: CHART_COLORS[idx % CHART_COLORS.length],
                          }))}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          outerRadius={80}
                          label={(entry) => `${entry.name}: ${money(entry.value)}`}
                        >
                          {summary.by_payment_method.map((_, idx) => (
                            <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v) => money(Number(v))} />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Users className="h-5 w-5" />
                      Top Cashiers
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart data={summary.by_cashier}>
                        <XAxis dataKey="name" />
                        <YAxis />
                        <Tooltip formatter={(v) => money(Number(v))} />
                        <Bar dataKey="amount" fill="var(--chart-1)" />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="products" className="space-y-4">
          {topProductsLoading && (
            <div className="py-10 text-center text-muted-foreground">
              <Loader2 className="mx-auto h-5 w-5 animate-spin" />
            </div>
          )}
          {!topProductsLoading && topProducts && (
            <>
              <Card>
                <CardHeader>
                  <CardTitle>Top 10 Products by Revenue</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={400}>
                    <BarChart data={topProducts.slice(0, 10)}>
                      <XAxis dataKey="product_name" angle={-45} textAnchor="end" height={120} />
                      <YAxis />
                      <Tooltip formatter={(v) => money(Number(v))} />
                      <Bar dataKey="revenue" fill="var(--chart-2)" />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <div className="rounded-lg border">
                <Table>
                  <TableHeader className="erp-table-header">
                    <TableRow>
                      <TableHead>Product</TableHead>
                      <TableHead className="text-right">Quantity Sold</TableHead>
                      <TableHead className="text-right">Revenue</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {topProducts.map((p, idx) => (
                      <TableRow key={idx} className="erp-table-row">
                        <TableCell className="font-medium">{p.product_name}</TableCell>
                        <TableCell className="text-right tabular-nums">{p.quantity_sold}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{money(p.revenue)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="hourly" className="space-y-4">
          {hourlyLoading && (
            <div className="py-10 text-center text-muted-foreground">
              <Loader2 className="mx-auto h-5 w-5 animate-spin" />
            </div>
          )}
          {!hourlyLoading && hourlySales && (
            <Card>
              <CardHeader>
                <CardTitle>Sales by Hour of Day</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={400}>
                  <BarChart data={hourlySales}>
                    <XAxis dataKey="hour" label={{ value: 'Hour', position: 'insideBottom', offset: -5 }} />
                    <YAxis yAxisId="left" orientation="left" stroke="var(--chart-1)" />
                    <YAxis yAxisId="right" orientation="right" stroke="var(--chart-2)" />
                    <Tooltip />
                    <Legend />
                    <Bar yAxisId="left" dataKey="order_count" fill="var(--chart-1)" name="Orders" />
                    <Bar yAxisId="right" dataKey="revenue" fill="var(--chart-2)" name="Revenue" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="audit" className="space-y-4">
          {discountLoading && (
            <div className="py-10 text-center text-muted-foreground">
              <Loader2 className="mx-auto h-5 w-5 animate-spin" />
            </div>
          )}
          {!discountLoading && discountAudit && (
            <div className="rounded-lg border">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Order</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Cashier</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {discountAudit.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                        No discounts, voids, or refunds in this period.
                      </TableCell>
                    </TableRow>
                  )}
                  {discountAudit.map((d, idx) => (
                    <TableRow key={idx} className="erp-table-row">
                      <TableCell>{datetime(d.date)}</TableCell>
                      <TableCell className="font-medium">{d.order_name}</TableCell>
                      <TableCell>
                        <span className={`text-sm ${d.type === 'discount' ? 'text-warning-foreground' : d.type === 'void' ? 'text-destructive' : 'text-info-foreground'}`}>
                          {d.type.charAt(0).toUpperCase() + d.type.slice(1)}
                        </span>
                      </TableCell>
                      <TableCell>{d.user_name}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{money(d.discount_amount)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{d.product_name || '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
