import { useState } from 'react';
import { CheckCircle2, Eye, Loader2, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { formatEtb } from '@/hooks/useAccounting';
import {
  useOcrScans,
  useOcrScan,
  useUploadOcrScan,
  useConfirmOcrScan,
  useDeleteOcrScan,
  type OcrScan,
  type OcrScanDetail,
} from '@/hooks/useOcr';

function StatusBadge({ status }: { status: string }) {
  const cls: Record<string, string> = {
    pending: 'border-warning text-warning-foreground',
    processing: 'border-primary text-primary',
    completed: 'border-success text-success-foreground',
    confirmed: 'border-success text-success-foreground',
    failed: 'border-destructive text-destructive',
  };
  return <Badge variant="outline" className={cls[status] ?? 'border-border text-muted-foreground'}>{status}</Badge>;
}

export default function OcrScansPage() {
  const { hasPermission } = useAuth();
  const canView = hasPermission('view_ocr_scans');
  const canCreate = hasPermission('create_ocr_scans');
  const canEdit = hasPermission('edit_ocr_scans');
  const canDelete = hasPermission('delete_ocr_scans');

  const scans = useOcrScans();
  const upload = useUploadOcrScan();
  const confirm = useConfirmOcrScan();
  const del = useDeleteOcrScan();

  const [uploadOpen, setUploadOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const scan = useOcrScan(viewingId ?? undefined);

  if (!canView) {
    return <div className="p-6 text-sm text-muted-foreground">You do not have permission to view OCR scans.</div>;
  }

  const doUpload = () => {
    if (!file) return;
    upload
      .mutateAsync(file)
      .then(() => { toast.success('Scan uploaded and processing started'); setUploadOpen(false); setFile(null); })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const doConfirm = (id: string) => {
    confirm
      .mutateAsync(id)
      .then(() => toast.success('Scan confirmed'))
      .catch((e) => toast.error(errorMessage(e)));
  };

  const doDelete = () => {
    if (!confirmDeleteId) return;
    del
      .mutateAsync(confirmDeleteId)
      .then(() => { toast.success('Scan deleted'); setConfirmDeleteId(null); })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const rows: OcrScan[] = scans.data ?? [];
  const detail: OcrScanDetail | undefined = scan.data;

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="OCR Document Scans"
        description="Upload invoices and receipts to extract line items via OCR."
        actions={
          canCreate ? (
            <Button onClick={() => setUploadOpen(true)}>
              <Upload className="mr-2 h-4 w-4" /> Upload
            </Button>
          ) : undefined
        }
      />

      {scans.isLoading && (
        <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      )}

      {!scans.isLoading && rows.length === 0 && (
        <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">No OCR scans yet.</div>
      )}

      {rows.length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>File name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-32 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">{s.file_name}</TableCell>
                  <TableCell><StatusBadge status={s.status} /></TableCell>
                  <TableCell className="text-sm">{new Date(s.created_at).toLocaleString()}</TableCell>
                  <TableCell className="text-right">
                    <div className="inline-flex gap-1">
                      <Button variant="ghost" size="icon-sm" aria-label={`View ${s.file_name}`} title="View details" onClick={() => setViewingId(s.id)}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      {canEdit && s.status === 'ready' && (
                        <Button variant="ghost" size="icon-sm" aria-label={`Confirm ${s.file_name}`} title="Confirm" disabled={confirm.isPending} onClick={() => doConfirm(s.id)}>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {canDelete && (
                        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${s.file_name}`} title="Delete" onClick={() => setConfirmDeleteId(s.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={uploadOpen} onOpenChange={(v) => !v && setUploadOpen(false)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Upload document for OCR</DialogTitle></DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="ocr-file">File (PDF, JPG, PNG)</Label>
            <Input id="ocr-file" type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setUploadOpen(false)}>Cancel</Button>
            <Button disabled={!file || upload.isPending} onClick={doUpload}>
              {upload.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Upload
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewingId} onOpenChange={(v) => !v && setViewingId(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Scan details</DialogTitle></DialogHeader>
          {scan.isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
          {detail && (
            <div className="space-y-3">
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <div><span className="text-muted-foreground">File:</span> {detail.file_name}</div>
                <div><span className="text-muted-foreground">Status:</span> <StatusBadge status={detail.status} /></div>
                {detail.vendor_name && <div><span className="text-muted-foreground">Vendor:</span> {detail.vendor_name}</div>}
                {detail.invoice_number && <div><span className="text-muted-foreground">Invoice:</span> {detail.invoice_number}</div>}
                {detail.invoice_date && <div><span className="text-muted-foreground">Date:</span> {detail.invoice_date}</div>}
                {detail.total != null && <div><span className="text-muted-foreground">Total:</span> {formatEtb(detail.total)}</div>}
              </div>
              {detail.line_items && detail.line_items.length > 0 && (
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Description</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead className="text-right">Unit price</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detail.line_items.map((li, i) => (
                        <TableRow key={i}>
                          <TableCell className="text-sm">{li.description}</TableCell>
                          <TableCell className="text-right tabular-nums">{li.quantity}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatEtb(li.unit_price, false)}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatEtb(li.amount, false)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewingId(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmDeleteId} onOpenChange={(v) => !v && setConfirmDeleteId(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete scan</DialogTitle></DialogHeader>
          <DialogDescription>Are you sure you want to delete this scan? This cannot be undone.</DialogDescription>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDeleteId(null)}>Cancel</Button>
            <Button variant="destructive" disabled={del.isPending} onClick={doDelete}>
              {del.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
