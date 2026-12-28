import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString, type Paged } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

// ── Types ───────────────────────────────────────────────────────────────────────────

export type WorkCenterStatus = 'active' | 'maintenance' | 'inactive';

export interface WorkCenter {
  id: string;
  name: string;
  code: string;
  capacity: number;
  time_efficiency: string;
  oee: string | null;
  costs_per_hour: string;
  status: WorkCenterStatus;
  notes: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkCenterInput {
  name?: string;
  code?: string;
  capacity?: number;
  time_efficiency?: number;
  costs_per_hour?: number;
  status?: WorkCenterStatus;
  notes?: string | null;
  company_id?: string | null;
  branch_id?: string | null;
}

export interface WorkCenterFilters {
  search?: string;
  status?: WorkCenterStatus;
  page?: number;
  limit?: number;
}

export type BomType = 'normal' | 'phantom' | 'subcontracting';
export const BOM_TYPE_LABELS: Record<BomType, string> = {
  normal: 'Manufacture this product',
  phantom: 'Kit / Phantom',
  subcontracting: 'Subcontracting',
};

export interface BomComponent {
  id: string;
  bom_id: string;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  quantity: string;
  uom_id: string;
  uom_name: string;
  cost: string | null;
  notes: string | null;
}

export interface BomOperation {
  id: string;
  bom_id: string;
  work_center_id: string;
  work_center_name: string;
  name: string;
  sequence: number;
  duration_expected: number;
  description: string | null;
}

export interface Bom {
  id: string;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  bom_type: BomType;
  quantity: string;
  uom_id: string;
  uom_name: string;
  version: number;
  is_active: boolean;
  ready_to_produce: string | null;
  cost_total: string | null;
  components: BomComponent[];
  operations: BomOperation[];
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface BomInput {
  product_id?: string;
  bom_type?: BomType;
  quantity?: number;
  uom_id?: string;
  version?: number;
  is_active?: boolean;
  components?: {
    product_id: string;
    quantity: number;
    uom_id?: string;
    notes?: string | null;
  }[];
  operations?: {
    work_center_id: string;
    name: string;
    sequence?: number;
    duration_expected?: number;
    description?: string | null;
  }[];
  company_id?: string | null;
  branch_id?: string | null;
}

export interface BomFilters {
  search?: string;
  product_id?: string;
  bom_type?: BomType;
  page?: number;
  limit?: number;
}

export type MOState = 'draft' | 'confirmed' | 'progress' | 'done' | 'cancelled';
export const MO_STATES: MOState[] = ['draft', 'confirmed', 'progress', 'done', 'cancelled'];
export const MO_STATE_LABELS: Record<MOState, string> = {
  draft: 'Draft',
  confirmed: 'Confirmed',
  progress: 'In Progress',
  done: 'Done',
  cancelled: 'Cancelled',
};

export interface MOConsumeLine {
  id: string;
  mo_id: string;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  quantity_planned: string;
  quantity_done: string;
  uom_name: string;
}

export interface MOProduceLine {
  id: string;
  mo_id: string;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  quantity_planned: string;
  quantity_done: string;
  uom_name: string;
  lot_id: string | null;
  lot_name: string | null;
}

export interface ManufacturingOrder {
  id: string;
  name: string;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  bom_id: string;
  bom_product_name: string | null;
  quantity: string;
  quantity_produced: string;
  uom_name: string;
  state: MOState;
  priority: 'normal' | 'urgent';
  scheduled_start: string | null;
  scheduled_end: string | null;
  actual_start: string | null;
  actual_end: string | null;
  origin: string | null;
  notes: string | null;
  consume_lines: MOConsumeLine[];
  produce_lines: MOProduceLine[];
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface MOInput {
  product_id?: string;
  bom_id?: string;
  quantity?: number;
  priority?: 'normal' | 'urgent';
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  origin?: string | null;
  notes?: string | null;
  company_id?: string | null;
  branch_id?: string | null;
}

export interface MOFilters {
  search?: string;
  state?: MOState;
  product_id?: string;
  priority?: 'normal' | 'urgent';
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export type WorkOrderState = 'pending' | 'ready' | 'progress' | 'done' | 'cancelled';
export const WO_STATES: WorkOrderState[] = ['pending', 'ready', 'progress', 'done', 'cancelled'];
export const WO_STATE_LABELS: Record<WorkOrderState, string> = {
  pending: 'Pending',
  ready: 'Ready',
  progress: 'In Progress',
  done: 'Done',
  cancelled: 'Cancelled',
};

export interface WorkOrder {
  id: string;
  name: string;
  mo_id: string;
  mo_name: string;
  work_center_id: string;
  work_center_name: string;
  operation_name: string;
  sequence: number;
  state: WorkOrderState;
  duration_expected: number;
  duration_actual: number | null;
  started_at: string | null;
  finished_at: string | null;
  product_name: string;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkOrderFilters {
  search?: string;
  state?: WorkOrderState;
  work_center_id?: string;
  mo_id?: string;
  page?: number;
  limit?: number;
}

export type QualityCheckState = 'todo' | 'pass' | 'fail';

export interface QualityCheck {
  id: string;
  name: string;
  control_point_id: string | null;
  control_point_name: string | null;
  mo_id: string | null;
  mo_name: string | null;
  work_order_id: string | null;
  work_order_name: string | null;
  product_id: string;
  product_name: string;
  check_type: 'pass_fail' | 'measure' | 'text' | 'picture';
  state: QualityCheckState;
  measure_value: string | null;
  measure_min: string | null;
  measure_max: string | null;
  measure_uom: string | null;
  notes: string | null;
  checked_by_name: string | null;
  checked_at: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface QualityCheckFilters {
  search?: string;
  state?: QualityCheckState;
  mo_id?: string;
  page?: number;
  limit?: number;
}

export interface QualityControlPoint {
  id: string;
  name: string;
  product_id: string | null;
  product_name: string | null;
  work_center_id: string | null;
  work_center_name: string | null;
  check_type: 'pass_fail' | 'measure' | 'text' | 'picture';
  measure_min: string | null;
  measure_max: string | null;
  measure_uom: string | null;
  instructions: string | null;
  is_active: boolean;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface QualityControlPointInput {
  name?: string;
  product_id?: string | null;
  work_center_id?: string | null;
  check_type?: 'pass_fail' | 'measure' | 'text' | 'picture';
  measure_min?: number | null;
  measure_max?: number | null;
  measure_uom?: string | null;
  instructions?: string | null;
  is_active?: boolean;
  company_id?: string | null;
  branch_id?: string | null;
}

export type ScrapState = 'draft' | 'done';

export interface ScrapOrder {
  id: string;
  name: string;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  quantity: string;
  uom_name: string;
  mo_id: string | null;
  mo_name: string | null;
  location_id: string | null;
  location_name: string | null;
  scrap_location_id: string | null;
  scrap_location_name: string | null;
  reason: string | null;
  state: ScrapState;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface ScrapOrderInput {
  product_id?: string;
  quantity?: number;
  mo_id?: string | null;
  location_id?: string | null;
  scrap_location_id?: string | null;
  reason?: string | null;
  company_id?: string | null;
  branch_id?: string | null;
}

export interface ScrapOrderFilters {
  search?: string;
  state?: ScrapState;
  page?: number;
  limit?: number;
}

export type UnbuildState = 'draft' | 'done';

export interface UnbuildOrder {
  id: string;
  name: string;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  bom_id: string;
  quantity: string;
  uom_name: string;
  mo_id: string | null;
  mo_name: string | null;
  location_id: string | null;
  location_name: string | null;
  state: UnbuildState;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface UnbuildOrderInput {
  product_id?: string;
  bom_id?: string;
  quantity?: number;
  mo_id?: string | null;
  location_id?: string | null;
  company_id?: string | null;
  branch_id?: string | null;
}

export interface UnbuildOrderFilters {
  search?: string;
  state?: UnbuildState;
  page?: number;
  limit?: number;
}

export interface ManufacturingSettings {
  default_work_center_id: string | null;
  auto_confirm_mo: boolean;
  auto_create_work_orders: boolean;
  quality_checks_enabled: boolean;
  scrap_location_id: string | null;
  production_location_id: string | null;
}

export interface ManufacturingReports {
  production_summary: {
    total_orders: number;
    completed: number;
    in_progress: number;
    planned: number;
    completion_rate: number;
  };
  yield_scrap: {
    total_produced: number;
    total_scrapped: number;
    yield_rate: number;
  };
  cost_variance: {
    planned_cost: number;
    actual_cost: number;
    variance: number;
    variance_pct: number;
  };
  production_by_product: {
    product_id: string;
    product_name: string;
    quantity_produced: number;
    quantity_planned: number;
  }[];
  oee_by_work_center: {
    work_center_id: string;
    work_center_name: string;
    availability: number;
    performance: number;
    quality: number;
    oee: number;
  }[];
}

export interface ManufacturingOverview {
  kpis: {
    orders_in_progress: number;
    orders_planned: number;
    orders_done_30d: number;
    late_orders: number;
    oee_avg: number | null;
    scrap_rate: number | null;
  };
  recent_orders: ManufacturingOrder[];
}

// ── Query Keys ──────────────────────────────────────────────────────────────────────

export const manufacturingKeys = {
  all: ['manufacturing'] as const,
  workCenters: (f: WorkCenterFilters) => ['manufacturing', 'work-centers', ...scopeKey(), f] as const,
  workCenter: (id: string) => ['manufacturing', 'work-center', ...scopeKey(), id] as const,
  boms: (f: BomFilters) => ['manufacturing', 'boms', ...scopeKey(), f] as const,
  bom: (id: string) => ['manufacturing', 'bom', ...scopeKey(), id] as const,
  bomsByProduct: (productId: string) => ['manufacturing', 'boms-by-product', ...scopeKey(), productId] as const,
  orders: (f: MOFilters) => ['manufacturing', 'orders', ...scopeKey(), f] as const,
  order: (id: string) => ['manufacturing', 'order', ...scopeKey(), id] as const,
  workOrders: (f: WorkOrderFilters) => ['manufacturing', 'work-orders', ...scopeKey(), f] as const,
  qualityChecks: (f: QualityCheckFilters) => ['manufacturing', 'quality-checks', ...scopeKey(), f] as const,
  qualityControlPoints: () => ['manufacturing', 'quality-control-points', ...scopeKey()] as const,
  scrapOrders: (f: ScrapOrderFilters) => ['manufacturing', 'scrap-orders', ...scopeKey(), f] as const,
  unbuildOrders: (f: UnbuildOrderFilters) => ['manufacturing', 'unbuild-orders', ...scopeKey(), f] as const,
  settings: () => ['manufacturing', 'settings', ...scopeKey()] as const,
  reports: (f?: { from?: string; to?: string }) => ['manufacturing', 'reports', ...scopeKey(), f] as const,
  overview: () => ['manufacturing', 'overview', ...scopeKey()] as const,
};

// ── Invalidation ────────────────────────────────────────────────────────────────────

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: manufacturingKeys.all });
}

// ── Work Centers ────────────────────────────────────────────────────────────────────

export function useWorkCenters(filters: WorkCenterFilters = {}) {
  return useQuery({
    queryKey: manufacturingKeys.workCenters(filters),
    queryFn: () => api.get<Paged<WorkCenter>>(`/manufacturing/work-centers${toQueryString({ ...filters })}`),
    placeholderData: (prev) => prev,
  });
}

export function useInfiniteWorkCenters(filters: Omit<WorkCenterFilters, 'page' | 'limit'> = {}) {
  return useInfiniteList<WorkCenter>(['manufacturing', 'work-centers', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<WorkCenter>>(`/manufacturing/work-centers${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useWorkCenter(id: string | undefined) {
  return useQuery({
    queryKey: manufacturingKeys.workCenter(id ?? ''),
    queryFn: () => api.get<WorkCenter>(`/manufacturing/work-centers/${id}`),
    enabled: !!id,
  });
}

export function useCreateWorkCenter() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: WorkCenterInput) => api.post<WorkCenter>('/manufacturing/work-centers', input),
    onSuccess: invalidate,
  });
}

export function useUpdateWorkCenter() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: WorkCenterInput }) =>
      api.patch<WorkCenter>(`/manufacturing/work-centers/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteWorkCenter() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.delete<WorkCenter>(`/manufacturing/work-centers/${id}`),
    onSuccess: invalidate,
  });
}

// ── Bills of Materials ──────────────────────────────────────────────────────────────

export function useBoms(filters: BomFilters = {}) {
  return useQuery({
    queryKey: manufacturingKeys.boms(filters),
    queryFn: () => api.get<Paged<Bom>>(`/manufacturing/boms${toQueryString({ ...filters })}`),
    placeholderData: (prev) => prev,
  });
}

export function useInfiniteBoms(filters: Omit<BomFilters, 'page' | 'limit'> = {}) {
  return useInfiniteList<Bom>(['manufacturing', 'boms', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<Bom>>(`/manufacturing/boms${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useBom(id: string | undefined) {
  return useQuery({
    queryKey: manufacturingKeys.bom(id ?? ''),
    queryFn: () => api.get<Bom>(`/manufacturing/boms/${id}`),
    enabled: !!id,
  });
}

export function useBomsByProduct(productId: string | undefined) {
  return useQuery({
    queryKey: manufacturingKeys.bomsByProduct(productId ?? ''),
    queryFn: () => api.get<Paged<Bom>>(`/manufacturing/boms${toQueryString({ product_id: productId })}`),
    enabled: !!productId,
  });
}

export function useCreateBom() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: BomInput) => api.post<Bom>('/manufacturing/boms', input),
    onSuccess: invalidate,
  });
}

export function useUpdateBom() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: BomInput }) =>
      api.patch<Bom>(`/manufacturing/boms/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteBom() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.delete<Bom>(`/manufacturing/boms/${id}`),
    onSuccess: invalidate,
  });
}

// ── Manufacturing Orders ────────────────────────────────────────────────────────────

export function useManufacturingOrders(filters: MOFilters = {}) {
  return useQuery({
    queryKey: manufacturingKeys.orders(filters),
    queryFn: () => api.get<Paged<ManufacturingOrder>>(`/manufacturing/orders${toQueryString({ ...filters })}`),
    placeholderData: (prev) => prev,
  });
}

export function useInfiniteManufacturingOrders(filters: Omit<MOFilters, 'page' | 'limit'> = {}) {
  return useInfiniteList<ManufacturingOrder>(['manufacturing', 'orders', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<ManufacturingOrder>>(`/manufacturing/orders${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useManufacturingOrder(id: string | undefined) {
  return useQuery({
    queryKey: manufacturingKeys.order(id ?? ''),
    queryFn: () => api.get<ManufacturingOrder>(`/manufacturing/orders/${id}`),
    enabled: !!id,
  });
}

export function useCreateManufacturingOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: MOInput) => api.post<ManufacturingOrder>('/manufacturing/orders', input),
    onSuccess: invalidate,
  });
}

export function useUpdateManufacturingOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: MOInput }) =>
      api.patch<ManufacturingOrder>(`/manufacturing/orders/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useConfirmManufacturingOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<ManufacturingOrder>(`/manufacturing/orders/${id}/confirm`),
    onSuccess: invalidate,
  });
}

export function useStartManufacturingOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<ManufacturingOrder>(`/manufacturing/orders/${id}/start`),
    onSuccess: invalidate,
  });
}

export function useProduceManufacturingOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, quantities }: { id: string; quantities?: { product_id: string; quantity: number }[] }) =>
      api.post<ManufacturingOrder>(`/manufacturing/orders/${id}/produce`, quantities ? { quantities } : undefined),
    onSuccess: invalidate,
  });
}

export function useDoneManufacturingOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<ManufacturingOrder>(`/manufacturing/orders/${id}/done`),
    onSuccess: invalidate,
  });
}

export function useCancelManufacturingOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<ManufacturingOrder>(`/manufacturing/orders/${id}/cancel`),
    onSuccess: invalidate,
  });
}

// ── Work Orders ─────────────────────────────────────────────────────────────────────

export function useWorkOrders(filters: WorkOrderFilters = {}) {
  return useQuery({
    queryKey: manufacturingKeys.workOrders(filters),
    queryFn: () => api.get<Paged<WorkOrder>>(`/manufacturing/work-orders${toQueryString({ ...filters })}`),
    placeholderData: (prev) => prev,
  });
}

export function useInfiniteWorkOrders(filters: Omit<WorkOrderFilters, 'page' | 'limit'> = {}) {
  return useInfiniteList<WorkOrder>(['manufacturing', 'work-orders', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<WorkOrder>>(`/manufacturing/work-orders${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useStartWorkOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<WorkOrder>(`/manufacturing/work-orders/${id}/start`),
    onSuccess: invalidate,
  });
}

export function useFinishWorkOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<WorkOrder>(`/manufacturing/work-orders/${id}/finish`),
    onSuccess: invalidate,
  });
}

// ── Quality ─────────────────────────────────────────────────────────────────────────

export function useQualityChecks(filters: QualityCheckFilters = {}) {
  return useQuery({
    queryKey: manufacturingKeys.qualityChecks(filters),
    queryFn: () => api.get<Paged<QualityCheck>>(`/manufacturing/quality/checks${toQueryString({ ...filters })}`),
    placeholderData: (prev) => prev,
  });
}

export function useInfiniteQualityChecks(filters: Omit<QualityCheckFilters, 'page' | 'limit'> = {}) {
  return useInfiniteList<QualityCheck>(['manufacturing', 'quality-checks', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<QualityCheck>>(`/manufacturing/quality/checks${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useRecordQualityCheck() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, result }: { id: string; result: { state: QualityCheckState; measure_value?: number; notes?: string } }) =>
      api.post<QualityCheck>('/manufacturing/quality/checks', { ...result, quality_check_id: id }),
    onSuccess: invalidate,
  });
}

export function useQualityControlPoints() {
  return useQuery({
    queryKey: manufacturingKeys.qualityControlPoints(),
    queryFn: () => api.get<QualityControlPoint[]>('/manufacturing/quality/control-points'),
  });
}

export function useCreateQualityControlPoint() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: QualityControlPointInput) => api.post<QualityControlPoint>('/manufacturing/quality/control-points', input),
    onSuccess: invalidate,
  });
}

export function useUpdateQualityControlPoint() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: QualityControlPointInput }) =>
      api.patch<QualityControlPoint>(`/manufacturing/quality/control-points/${id}`, input),
    onSuccess: invalidate,
  });
}

// ── Scrap ───────────────────────────────────────────────────────────────────────────

export function useScrapOrders(filters: ScrapOrderFilters = {}) {
  return useQuery({
    queryKey: manufacturingKeys.scrapOrders(filters),
    queryFn: () => api.get<Paged<ScrapOrder>>(`/manufacturing/scrap${toQueryString({ ...filters })}`),
    placeholderData: (prev) => prev,
  });
}

export function useInfiniteScrapOrders(filters: Omit<ScrapOrderFilters, 'page' | 'limit'> = {}) {
  return useInfiniteList<ScrapOrder>(['manufacturing', 'scrap', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<ScrapOrder>>(`/manufacturing/scrap${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useCreateScrapOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: ScrapOrderInput) => api.post<ScrapOrder>('/manufacturing/scrap', input),
    onSuccess: invalidate,
  });
}

export function useConfirmScrapOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<ScrapOrder>(`/manufacturing/scrap/${id}/confirm`),
    onSuccess: invalidate,
  });
}

// ── Unbuild ─────────────────────────────────────────────────────────────────────────

export function useUnbuildOrders(filters: UnbuildOrderFilters = {}) {
  return useQuery({
    queryKey: manufacturingKeys.unbuildOrders(filters),
    queryFn: () => api.get<Paged<UnbuildOrder>>(`/manufacturing/unbuild${toQueryString({ ...filters })}`),
    placeholderData: (prev) => prev,
  });
}

export function useInfiniteUnbuildOrders(filters: Omit<UnbuildOrderFilters, 'page' | 'limit'> = {}) {
  return useInfiniteList<UnbuildOrder>(['manufacturing', 'unbuild', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<UnbuildOrder>>(`/manufacturing/unbuild${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useCreateUnbuildOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: UnbuildOrderInput) => api.post<UnbuildOrder>('/manufacturing/unbuild', input),
    onSuccess: invalidate,
  });
}

export function useConfirmUnbuildOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<UnbuildOrder>(`/manufacturing/unbuild/${id}/confirm`),
    onSuccess: invalidate,
  });
}

// ── Settings ────────────────────────────────────────────────────────────────────────

export function useManufacturingSettings() {
  return useQuery({
    queryKey: manufacturingKeys.settings(),
    queryFn: () => api.get<ManufacturingSettings>('/manufacturing/settings'),
  });
}

export function useUpdateManufacturingSettings() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: Partial<ManufacturingSettings>) => api.patch<ManufacturingSettings>('/manufacturing/settings', input),
    onSuccess: invalidate,
  });
}

// ── Reports ─────────────────────────────────────────────────────────────────────────

export function useManufacturingReports(filters?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: manufacturingKeys.reports(filters),
    queryFn: () => api.get<ManufacturingReports>(`/manufacturing/reports${toQueryString({ ...filters })}`),
  });
}

// ── Overview / Dashboard ────────────────────────────────────────────────────────────

export function useManufacturingOverview() {
  return useQuery({
    queryKey: manufacturingKeys.overview(),
    queryFn: () => api.get<ManufacturingOverview>('/manufacturing/reports/overview'),
  });
}
