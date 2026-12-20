import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, Loader2, Plus } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useQuotationTemplates } from '@/hooks/useSales';

/**
 * Quotation templates (Odoo Sales -> Configuration -> Quotation templates): products, sections,
 * notes and optional products a new quotation starts from. Prices come from the customer's price
 * list when the quotation is made, so templates never carry stale prices.
 */
export default function QuotationTemplatesPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [archived, setArchived] = useState(false);
  const templates = useQuotationTemplates(archived);
  const canManage = hasPermission('manage_quotation_templates');

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Quotation templates"
        description="Pick one on a new quotation: its products, sections, notes, optional products, validity and terms fill the quotation, priced on the customer's price list."
        actions={canManage ? (
          <Button onClick={() => navigate('/sales/templates/new')}><Plus className="mr-1 h-4 w-4" /> New template</Button>
        ) : undefined}
      />
      <div className="flex items-center gap-2">
        <Switch id="qt-archived" checked={archived} onCheckedChange={(v: boolean) => setArchived(v)} />
        <Label htmlFor="qt-archived" className="text-sm font-normal">Show archived</Label>
      </div>
      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="w-28 text-right">Products</TableHead>
              <TableHead className="w-36 text-right">Optional products</TableHead>
              <TableHead className="w-36 text-right">Valid for (days)</TableHead>
              <TableHead className="w-28" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {templates.isLoading && (
              <TableRow><TableCell colSpan={5} className="py-8 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" /></TableCell></TableRow>
            )}
            {templates.isError && (
              <TableRow><TableCell colSpan={5} className="py-6 text-center text-sm text-destructive">{errorMessage(templates.error)}</TableCell></TableRow>
            )}
            {templates.data && templates.data.length === 0 && (
              <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                No templates yet.{canManage ? ' Make one for the quotations you send most often.' : ''}
              </TableCell></TableRow>
            )}
            {(templates.data ?? []).map((t) => (
              <TableRow key={t.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/sales/templates/${t.id}`)}>
                <TableCell className="font-medium"><Link to={`/sales/templates/${t.id}`} onClick={(e) => e.stopPropagation()}>{t.name}</Link></TableCell>
                <TableCell className="text-right tabular-nums">{t.products}</TableCell>
                <TableCell className="text-right tabular-nums">{t.options}</TableCell>
                <TableCell className="text-right tabular-nums">{t.validity_days ?? 'Sales Settings'}</TableCell>
                <TableCell>{!t.is_active && <Badge variant="outline"><Archive className="mr-1 h-3 w-3" /> Archived</Badge>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
