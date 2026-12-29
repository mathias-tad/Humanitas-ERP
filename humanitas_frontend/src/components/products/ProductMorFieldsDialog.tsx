import { useState } from 'react';
import { CheckCircle2, FileUp, Loader2, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useProducts } from '@/hooks/useProducts';
import { MOR_TAX_CODES, MOR_TAX_LABELS, useProductMorFields, type ProductMorImportResult } from '@/hooks/useEimsReports';

const KEEP = '__keep__';
const SAMPLE = 'sku,item_code,tax_code,hs_code,excise_rate,invoice_description\nSOAP-250,SOAP01,VAT15,3401.11,-,Laundry soap 250 g\n';

/**
 * MoR fields of many products at once (featureslist §39): one change for the products picked here,
 * or a CSV keyed by SKU (or product id) that is checked first and saved all together or not at all.
 */
export function ProductMorFieldsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { hasPermission } = useAuth();
  const canBulk = hasPermission('edit_products');
  const canImport = hasPermission('import_product_mor_fields');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>MoR fields of many products</DialogTitle>
          <DialogDescription>
            Set the tax code, HS code and excise rate that e-invoices send to MoR, for several products at once or from a CSV file.
          </DialogDescription>
        </DialogHeader>
        <Tabs defaultValue={canBulk ? 'bulk' : 'import'}>
          <TabsList>
            {canBulk && <TabsTrigger value="bulk">Set for products</TabsTrigger>}
            {canImport && <TabsTrigger value="import">Import CSV</TabsTrigger>}
          </TabsList>
          {canBulk && <TabsContent value="bulk"><BulkTab onDone={() => onOpenChange(false)} /></TabsContent>}
          {canImport && <TabsContent value="import"><ImportTab onDone={() => onOpenChange(false)} /></TabsContent>}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function BulkTab({ onDone }: { onDone: () => void }) {
  const [q, setQ] = useState('');
  const [ids, setIds] = useState<Set<string>>(new Set());
  const [taxCode, setTaxCode] = useState(KEEP);
  const [hs, setHs] = useState('');
  const [clearHs, setClearHs] = useState(false);
  const [excise, setExcise] = useState('');
  const [exciseFromCategory, setExciseFromCategory] = useState(false);
  const { data, isLoading } = useProducts({ q: q || undefined, status: 'active', limit: 50 });
  const { bulk } = useProductMorFields();
  const products = data?.data ?? [];
  const toggle = (id: string) => setIds((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allShown = products.length > 0 && products.every((p) => ids.has(p.id));

  const change = {
    ...(taxCode !== KEEP ? { tax_code: taxCode } : {}),
    ...(clearHs ? { harmonization_code: null } : hs.trim() ? { harmonization_code: hs.trim() } : {}),
    ...(exciseFromCategory ? { excise_rate: null } : excise.trim() ? { excise_rate: Number(excise.replace(',', '.')) } : {}),
  };
  const nothing = Object.keys(change).length === 0;

  const save = () =>
    bulk.mutate({ ids: [...ids], ...change }, {
      onSuccess: (r) => { toast.success(`MoR fields changed on ${r.updated} product${r.updated === 1 ? '' : 's'}`); onDone(); },
      onError: (e) => toast.error(errorMessage(e)),
    });

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <Label>MoR tax code</Label>
          <Select value={taxCode} onValueChange={setTaxCode}>
            <SelectTrigger aria-label="MoR tax code"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={KEEP}>Keep as it is</SelectItem>
              {MOR_TAX_CODES.map((c) => <SelectItem key={c} value={c}>{MOR_TAX_LABELS[c]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="mor-hs">HS code</Label>
          <Input id="mor-hs" value={hs} disabled={clearHs} onChange={(e) => setHs(e.target.value)} placeholder="Keep as it is" maxLength={15} />
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Checkbox checked={clearHs} onCheckedChange={(v) => setClearHs(v === true)} /> Clear the HS code
          </label>
        </div>
        <div className="space-y-1">
          <Label htmlFor="mor-excise">Excise rate %</Label>
          <Input id="mor-excise" inputMode="decimal" value={excise} disabled={exciseFromCategory} onChange={(e) => setExcise(e.target.value)} placeholder="Keep as it is" />
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Checkbox checked={exciseFromCategory} onCheckedChange={(v) => setExciseFromCategory(v === true)} /> Use the category's rate
          </label>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find products by name, SKU or barcode" aria-label="Find products" />
          <Badge variant="secondary">{ids.size} picked</Badge>
        </div>
        <div className="max-h-64 overflow-y-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    aria-label="Pick all shown"
                    checked={allShown}
                    onCheckedChange={(v) => setIds((s) => { const n = new Set(s); for (const p of products) { if (v === true) n.add(p.id); else n.delete(p.id); } return n; })}
                  />
                </TableHead>
                <TableHead>Product</TableHead>
                <TableHead>SKU</TableHead>
                <TableHead>Tax code</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">Loading…</TableCell></TableRow>}
              {!isLoading && products.length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">No products found.</TableCell></TableRow>}
              {products.map((p) => (
                <TableRow key={p.id} className="cursor-pointer" onClick={() => toggle(p.id)}>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Checkbox aria-label={`Pick ${p.name}`} checked={ids.has(p.id)} onCheckedChange={() => toggle(p.id)} />
                  </TableCell>
                  <TableCell>{p.name}</TableCell>
                  <TableCell className="text-muted-foreground">{p.sku ?? '—'}</TableCell>
                  <TableCell>{p.tax_code}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-xs text-muted-foreground">MoR item codes are unique to each product, so change them on the product or through the CSV import.</p>
      </div>

      <DialogFooter>
        <Button onClick={save} disabled={ids.size === 0 || nothing || bulk.isPending}>
          {bulk.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Change {ids.size} product{ids.size === 1 ? '' : 's'}
        </Button>
      </DialogFooter>
    </div>
  );
}

function ImportTab({ onDone }: { onDone: () => void }) {
  const [csv, setCsv] = useState('');
  const [check, setCheck] = useState<ProductMorImportResult | null>(null);
  const { importCsv } = useProductMorFields();

  const readFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 2_000_000) { toast.error('The file is larger than 2 MB. Split it into smaller files.'); return; }
    setCsv(await f.text());
    setCheck(null);
  };
  const run = (dry: boolean) =>
    importCsv.mutate({ csv, dry_run: dry }, {
      onSuccess: (r) => {
        setCheck(r);
        if (r.saved) { toast.success(`MoR fields saved on ${r.updated ?? 0} product${r.updated === 1 ? '' : 's'}`); onDone(); }
      },
      onError: (e) => toast.error(errorMessage(e)),
    });
  const shown = check?.results.filter((r) => r.problems.length || r.changes.length) ?? [];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        One row per product, found by <code>sku</code> (or <code>id</code>). Columns: <code>item_code</code>, <code>tax_code</code>,{' '}
        <code>hs_code</code>, <code>excise_rate</code>, <code>invoice_description</code>. An empty cell keeps the value; <code>-</code> clears an
        optional one. Comma or semicolon separated.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" asChild>
          <label className="cursor-pointer">
            <FileUp className="mr-2 h-4 w-4" /> Choose a CSV file
            <input type="file" accept=".csv,text/csv" className="sr-only" aria-label="CSV file" onChange={(e) => void readFile(e.target.files?.[0])} />
          </label>
        </Button>
        <Button variant="ghost" onClick={() => { setCsv(SAMPLE); setCheck(null); }}>Paste an example</Button>
      </div>
      <Textarea
        value={csv}
        onChange={(e) => { setCsv(e.target.value); setCheck(null); }}
        rows={6}
        className="font-mono text-xs"
        placeholder={SAMPLE}
        aria-label="CSV text"
      />

      {check && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {check.errors ? (
              <span className="flex items-center gap-1 text-destructive"><TriangleAlert className="h-4 w-4" /> {check.errors} row{check.errors === 1 ? '' : 's'} to fix. Nothing was saved.</span>
            ) : (
              <span className="flex items-center gap-1 text-success"><CheckCircle2 className="h-4 w-4" /> Ready to save.</span>
            )}
            <Badge variant="secondary">{check.rows} rows</Badge>
            <Badge variant="secondary">{check.to_change} to change</Badge>
            <Badge variant="outline">{check.unchanged} unchanged</Badge>
            {check.ignored_columns.length > 0 && <span className="text-muted-foreground">Ignored columns: {check.ignored_columns.join(', ')}</span>}
          </div>
          {shown.length > 0 && (
            <div className="max-h-64 overflow-y-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow><TableHead className="w-14">Row</TableHead><TableHead>Product</TableHead><TableHead>Changes or problems</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((r) => (
                    <TableRow key={r.row}>
                      <TableCell>{r.row}</TableCell>
                      <TableCell>{r.product ?? r.key}</TableCell>
                      <TableCell>
                        {r.problems.map((p) => <div key={p} className="text-destructive">{p}</div>)}
                        {!r.problems.length && r.changes.map((c) => <div key={c}>{c}</div>)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={() => run(true)} disabled={!csv.trim() || importCsv.isPending}>Check</Button>
        <Button onClick={() => run(false)} disabled={!check || check.errors > 0 || check.to_change === 0 || importCsv.isPending}>
          {importCsv.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save {check?.to_change ?? 0} change{check?.to_change === 1 ? '' : 's'}
        </Button>
      </DialogFooter>
    </div>
  );
}
