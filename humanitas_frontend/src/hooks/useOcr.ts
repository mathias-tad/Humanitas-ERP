import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

export type OcrScanStatus = 'pending' | 'processing' | 'ready' | 'confirmed' | 'failed';

export interface OcrScanLine {
  description: string | null; quantity: number | null; unit_price: number | null;
  amount: number | null; account_id: string | null; tax_code: string | null;
}

export interface OcrScan {
  id: string; file_name: string; file_path: string | null;
  file_size: number | null; mime_type: string | null;
  status: OcrScanStatus;
  vendor_name: string | null; vendor_tin: string | null;
  invoice_number: string | null; invoice_date: string | null;
  total_amount: string | null; currency: string | null;
  lines: OcrScanLine[];
  entry_id: string | null; entry_name: string | null;
  confidence: number | null; raw_text: string | null;
  company_id: string | null; created_at: string;
}

function useInvalidateOcr() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['accounting'] });
}

export function useInfiniteOcrScans(filters: { status?: string } = {}) {
  return useInfiniteList<OcrScan>(
    ['accounting', 'ocr', 'scans', ...scopeKey(), filters] as const,
    (page, limit) => api.get(`/accounting/ocr/scans${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useOcrScan(id: string | undefined) {
  return useQuery({
    queryKey: ['accounting', 'ocr', 'scan', ...scopeKey(), id ?? ''],
    queryFn: () => api.get<OcrScan>(`/accounting/ocr/scans/${id}`),
    enabled: !!id,
  });
}

export function useCreateOcrScan() {
  const invalidate = useInvalidateOcr();
  return useMutation({
    mutationFn: (body: { file_name: string; file_path?: string; file_size?: number; mime_type?: string }) =>
      api.post<OcrScan>('/accounting/ocr/scans', body),
    onSuccess: invalidate,
  });
}

export function useUpdateOcrScan() {
  const invalidate = useInvalidateOcr();
  return useMutation({
    mutationFn: ({ id, body }: {
      id: string;
      body: Partial<{
        vendor_name: string; vendor_tin: string; invoice_number: string; invoice_date: string;
        total_amount: string; currency: string;
      }>;
    }) => api.patch<OcrScan>(`/accounting/ocr/scans/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useSaveOcrLines() {
  const invalidate = useInvalidateOcr();
  return useMutation({
    mutationFn: ({ id, lines }: { id: string; lines: OcrScanLine[] }) =>
      api.post<OcrScan>(`/accounting/ocr/scans/${id}/lines`, { lines }),
    onSuccess: invalidate,
  });
}

export function useConfirmOcrScan() {
  const invalidate = useInvalidateOcr();
  return useMutation({
    mutationFn: (id: string) => api.post<OcrScan>(`/accounting/ocr/scans/${id}/confirm`, {}),
    onSuccess: invalidate,
  });
}

export function useDeleteOcrScan() {
  const invalidate = useInvalidateOcr();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/accounting/ocr/scans/${id}`),
    onSuccess: invalidate,
  });
}

// ── Convenience wrappers for OcrScansPage ─────────────────────────────────────────────────

export type OcrScanDetail = OcrScan & { line_items?: OcrScanLine[]; total?: string | number };

export function useOcrScans(filters: { status?: string } = {}) {
  return useQuery({
    queryKey: ['accounting', 'ocr', 'scans', ...scopeKey(), filters],
    queryFn: () => api.get<OcrScan[]>(`/accounting/ocr/scans${toQueryString(filters)}`),
  });
}

export function useUploadOcrScan() {
  const invalidate = useInvalidateOcr();
  return useMutation({
    mutationFn: (file: File) =>
      api.post<OcrScan>('/accounting/ocr/scans', { file_name: file.name, file_size: file.size, mime_type: file.type }),
    onSuccess: invalidate,
  });
}
