import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';

// ── Types (mirror /inventory/packages, featureslist §2) ───────────────────────────────
export const PACKAGE_TYPES = ['box', 'pallet', 'crate', 'bag', 'container', 'other'] as const;
export type PackageType = (typeof PACKAGE_TYPES)[number];
export const PACKAGE_TYPE_LABELS: Record<PackageType, string> = {
  box: 'Box', pallet: 'Pallet', crate: 'Crate', bag: 'Bag', container: 'Container', other: 'Other',
};

export interface PackageRow {
  id: string;
  name: string;
  package_type: PackageType;
  location_id: string | null;
  location_code: string | null;
  warehouse_name: string | null;
  product_count: number;
  quantity: number;
  max_weight_kg: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
}

export interface PackageContent {
  product_id: string;
  product_name: string;
  sku: string | null;
  lot_id: string | null;
  lot_name: string | null;
  expiry_date: string | null;
  location_id: string;
  location_code: string;
  quantity: number;
}

export interface PackageDetail extends PackageRow {
  state: 'empty' | 'in_use' | 'split';
  summary: string;
  contents: PackageContent[];
  history: { id: string; done_at: string | null; quantity: string; reason: string | null; source: string; product_name: string;
    from_location_code: string | null; to_location_code: string | null; transfer_name: string | null; into_package: boolean }[];
}

export interface PackLine { product_id: string; lot_id?: string; quantity: number }

// ── Pure helpers (tested) ─────────────────────────────────────────────────────────────
/** "Pallet · WH/A1 · 2 products · 7 units" for a list row. */
export function packageLine(p: Pick<PackageRow, 'package_type' | 'location_code' | 'product_count' | 'quantity'>): string {
  const where = p.location_code ?? 'Empty';
  const what = p.product_count ? `${p.product_count} product${p.product_count === 1 ? '' : 's'} · ${p.quantity} units` : null;
  return [PACKAGE_TYPE_LABELS[p.package_type] ?? p.package_type, where, what].filter(Boolean).join(' · ');
}

/** Pack lines ready to send: only filled lines, quantities as numbers, no empty lot. */
export function packLines(rows: { product_id: string | null; lot_id: string | null; quantity: string }[]): PackLine[] {
  return rows
    .filter((r) => r.product_id && Number(r.quantity) > 0)
    .map((r) => ({ product_id: r.product_id as string, ...(r.lot_id ? { lot_id: r.lot_id } : {}), quantity: Number(r.quantity) }));
}

/** What a history line did to the package. */
export function historyText(h: PackageDetail['history'][number]): string {
  if (h.source === 'package' && h.from_location_code === h.to_location_code) return h.into_package ? 'Packed' : 'Unpacked';
  if (h.source === 'package') return `Moved ${h.from_location_code ?? '?'} → ${h.to_location_code ?? '?'}`;
  return `${h.transfer_name ?? 'Transfer'}: ${h.from_location_code ?? 'Outside'} → ${h.to_location_code ?? 'Outside'}`;
}

// ── Queries ───────────────────────────────────────────────────────────────────────────
const keys = {
  list: (f: object) => ['inventory', 'packages', ...scopeKey(), f] as const,
  one: (id: string) => ['inventory', 'package', ...scopeKey(), id] as const,
};

export function usePackages(filters: { search?: string; warehouse_id?: string; package_type?: string; state?: 'empty' | 'in_use' }) {
  return useQuery({
    queryKey: keys.list(filters),
    queryFn: () => api.get<{ data: PackageRow[] }>(`/inventory/packages${toQueryString({ ...filters })}`),
    placeholderData: (prev) => prev,
  });
}

export function usePackage(id: string | undefined) {
  return useQuery({ queryKey: keys.one(id ?? ''), queryFn: () => api.get<PackageDetail>(`/inventory/packages/${id}`), enabled: !!id });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['inventory'] });
}

export function useCreatePackage() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { package_type?: PackageType; name?: string; notes?: string; max_weight_kg?: number }) => api.post<PackageDetail>('/inventory/packages', input),
    onSuccess: invalidate,
  });
}

export function usePackageAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'pack' | 'unpack' | 'move'; body?: object }) =>
      api.post<PackageDetail>(`/inventory/packages/${id}/${action}`, body ?? {}),
    onSuccess: invalidate,
  });
}

export function useUpdatePackage() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: { package_type?: PackageType; notes?: string; is_active?: boolean } }) =>
      api.patch<PackageDetail>(`/inventory/packages/${id}`, input),
    onSuccess: invalidate,
  });
}

export function usePutInPack() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ transferId, package_type }: { transferId: string; package_type?: PackageType }) =>
      api.post<{ package: PackageDetail; lines: number }>(`/inventory/transfers/${transferId}/put-in-pack`, { package_type }),
    onSuccess: invalidate,
  });
}

export function useAddPackageToTransfer() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ transferId, packageId }: { transferId: string; packageId: string }) =>
      api.post<{ package_id: string; lines: number }>(`/inventory/transfers/${transferId}/packages`, { package_id: packageId }),
    onSuccess: invalidate,
  });
}
