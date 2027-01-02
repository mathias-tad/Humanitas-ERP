import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString, type Paged } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

type QS = Record<string, string | number | boolean | null | undefined>;

// ── Types ───────────────────────────────────────────────────────────────────────────
// Field names follow the API exactly (modules/manufacturing on the server): numbers come back as
// strings from PostgreSQL NUMERIC columns.

export interface WorkCenter {
  id: string;
  name: string;
  code: string | null;
  active: boolean;
  capacity: string;
  time_efficiency: string;
  oee_target: string;
  cost_per_hour: string;
  setup_time: string;
  cleanup_time: string;
  description: string | null;
  color: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkCenterInput {
  name?: string;
  code?: string;
  active?: boolean;
  capacity?: number;
  time_efficiency?: number;
  oee_target?: number;
  cost_per_hour?: number;
  setup_time?: number;
  cleanup_time?: number;
  description?: string;
  color?: string;
  company_id?: string | null;
  branch_id?: string | null;
}

export interface WorkCenterFilters {
  search?: string;
  active_only?: boolean;
  page?: number;
  limit?: number;
}

export type BomType = 'normal' | 'kit' | 'phantom' | 'subcontracting';
export const BOM_TYPE_LABELS: Record<BomType, string> = {
  normal: 'Manufacture this product',
  kit: 'Kit',
  phantom: 'Phantom (kit used in other BoMs)',
  subcontracting: 'Subcontracting',
};

export interface BomLine {
  id: string;
  bom_id: string;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  /** The unit of measure (the product's unit when the line has none). */
  uom_name?: string | null;
  quantity: string;
  uom_id: string | null;
  line_type: 'component' | 'byproduct';
  /** The component's cost price, for the BoM's cost. */
  product_cost?: string | null;
  scrap_rate: string;
  cost_share: string;
  sequence: number;
  operation_id: string | null;
}

export interface BomOperation {
  id: string;
  bom_id: string;
  work_center_id: string;
  work_center_name: string;
  work_center_cost_per_hour?: string | null;
  name: string;
  sequence: number;
  duration: string;
  duration_per_unit: string;
  description: string | null;
}

export interface Bom {
  id: string;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  /** The unit of measure (the product's unit when the line has none). */
  uom_name?: string | null;
  reference: string | null;
  bom_type: BomType;
  quantity: string;
  uom_id: string | null;
  active: boolean;
  is_current: boolean;
  version: number;
  effective_from: string | null;
  effective_to: string | null;
  notes: string | null;
  /** In lists only. */
  line_count?: number;
  /** In the record only. */
  lines?: BomLine[];
  operations?: BomOperation[];
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface BomLineInput {
  product_id: string;
  quantity: number;
  uom_id?: string;
  line_type?: 'component' | 'byproduct';
  scrap_rate?: number;
  sequence?: number;
}

export interface BomOperationInput {
  work_center_id: string;
  name: string;
  sequence?: number;
  duration?: number;
  duration_per_unit?: number;
  description?: string;
}

export interface BomInput {
  product_id?: string;
  reference?: string;
  bom_type?: BomType;
  quantity?: number;
  active?: boolean;
  notes?: string;
  lines?: BomLineInput[];
  operations?: BomOperationInput[];
  company_id?: string | null;
  branch_id?: string | null;
}

export interface BomFilters {
  search?: string;
  product_id?: string;
  bom_type?: BomType;
  active_only?: boolean;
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

export type MOPriority = 'low' | 'normal' | 'high' | 'urgent';
export const MO_PRIORITY_LABELS: Record<MOPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

export interface MOConsumeLine {
  id: string;
  mo_id: string;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  /** The unit of measure (the product's unit when the line has none). */
  uom_name?: string | null;
  bom_line_id: string | null;
  quantity_planned: string;
  quantity_consumed: string;
  cost_per_unit: string | null;
  state: 'draft' | 'assigned' | 'done';
}

export interface MOProduceLine {
  id: string;
  mo_id: string;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  /** The unit of measure (the product's unit when the line has none). */
  uom_name?: string | null;
  quantity: string;
  lot_id: string | null;
  is_byproduct: boolean;
  /** Excise tax rate applied to this produce line (NUMERIC(7,4)). */
  excise_rate: string | null;
  /** Excise tax amount for this produce line (NUMERIC(14,2)). */
  excise_amount: string | null;
  created_at: string;
}

export interface ManufacturingOrder {
  id: string;
  name: string;
  state: MOState;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  /** The unit of measure (the product's unit when the line has none). */
  uom_name?: string | null;
  bom_id: string | null;
  /** In lists only. */
  bom_reference?: string | null;
  quantity: string;
  quantity_produced: string;
  uom_id: string | null;
  date_planned: string | null;
  date_start: string | null;
  date_finished: string | null;
  date_deadline: string | null;
  priority: MOPriority;
  origin: string | null;
  lot_id: string | null;
  location_src_id: string | null;
  location_dest_id: string | null;
  /** Code of the components / finished-products location (the record only). */
  location_src_name?: string | null;
  location_dest_name?: string | null;
  notes: string | null;
  /** Total excise tax on this manufacturing order (NUMERIC(14,2)). */
  excise_amount: string | null;
  /** Lineage (record only). */
  backorder_of?: string | null;
  backorder_of_name?: string | null;
  split_from?: string | null;
  split_from_name?: string | null;
  child_backorders?: { id: string; name: string; state: MOState; quantity: string }[];
  /** In the record only. */
  consume_lines?: MOConsumeLine[];
  produce_lines?: MOProduceLine[];
  work_orders?: WorkOrder[];
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface MOInput {
  product_id?: string;
  bom_id?: string;
  quantity?: number;
  date_planned?: string;
  date_deadline?: string;
  priority?: MOPriority;
  origin?: string;
  notes?: string;
  /** Where components are taken from / finished products go; null on edit clears it (the default applies). */
  location_src_id?: string | null;
  location_dest_id?: string | null;
  company_id?: string | null;
  branch_id?: string | null;
}

export interface MOFilters {
  search?: string;
  state?: MOState;
  product_id?: string;
  priority?: MOPriority;
  date_from?: string;
  date_to?: string;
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
  mo_id: string;
  operation_id: string | null;
  work_center_id: string;
  work_center_name: string;
  name: string;
  sequence: number;
  state: WorkOrderState;
  duration_expected: string;
  duration_actual: string;
  date_start: string | null;
  date_finished: string | null;
  operator_id: string | null;
  notes: string | null;
  /** In lists only. */
  mo_name?: string;
  product_name?: string;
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

export type QualityCheckType = 'pass_fail' | 'measure' | 'photo' | 'instruction';
export const QC_CHECK_TYPE_LABELS: Record<QualityCheckType, string> = {
  pass_fail: 'Pass / fail',
  measure: 'Measure',
  photo: 'Photo',
  instruction: 'Instruction',
};
export type QualityCheckResult = 'pending' | 'pass' | 'fail' | 'warning';
export const QC_RESULT_LABELS: Record<QualityCheckResult, string> = {
  pending: 'To do',
  pass: 'Passed',
  fail: 'Failed',
  warning: 'Warning',
};

export interface QualityCheck {
  id: string;
  control_point_id: string;
  control_point_name: string | null;
  mo_id: string | null;
  work_order_id: string | null;
  result: QualityCheckResult;
  measure_value: string | null;
  notes: string | null;
  checked_by: string | null;
  checked_by_name: string | null;
  checked_at: string | null;
  lot_id: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface QualityCheckFilters {
  search?: string;
  result?: QualityCheckResult;
  mo_id?: string;
  work_order_id?: string;
  page?: number;
  limit?: number;
}

export interface RecordQualityCheckInput {
  control_point_id: string;
  mo_id?: string;
  work_order_id?: string;
  result: Exclude<QualityCheckResult, 'pending'>;
  measure_value?: number;
  notes?: string;
}

export interface QualityControlPoint {
  id: string;
  name: string;
  product_id: string | null;
  product_name: string | null;
  work_center_id: string | null;
  work_center_name: string | null;
  operation_id: string | null;
  check_type: QualityCheckType;
  measure_min: string | null;
  measure_max: string | null;
  measure_unit: string | null;
  is_blocking: boolean;
  instructions: string | null;
  active: boolean;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface QualityControlPointInput {
  name?: string;
  product_id?: string;
  work_center_id?: string;
  check_type?: QualityCheckType;
  measure_min?: number;
  measure_max?: number;
  measure_unit?: string;
  is_blocking?: boolean;
  instructions?: string;
  active?: boolean;
  company_id?: string | null;
  branch_id?: string | null;
}

export type ScrapState = 'draft' | 'done';

export interface ScrapOrder {
  id: string;
  mo_id: string | null;
  mo_name: string | null;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  /** The unit of measure (the product's unit when the line has none). */
  uom_name?: string | null;
  quantity: string;
  uom_id: string | null;
  lot_id: string | null;
  reason: string | null;
  location_id: string | null;
  scrap_location_id: string | null;
  transfer_id: string | null;
  state: ScrapState;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface ScrapOrderInput {
  product_id?: string;
  quantity?: number;
  mo_id?: string;
  lot_id?: string;
  location_id?: string;
  reason?: string;
  company_id?: string | null;
  branch_id?: string | null;
}

export interface ScrapOrderFilters {
  search?: string;
  state?: ScrapState;
  mo_id?: string;
  page?: number;
  limit?: number;
}

export type UnbuildState = 'draft' | 'done';

export interface UnbuildOrder {
  id: string;
  mo_id: string | null;
  mo_name: string | null;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  /** The unit of measure (the product's unit when the line has none). */
  uom_name?: string | null;
  bom_id: string | null;
  bom_reference: string | null;
  quantity: string;
  uom_id: string | null;
  lot_id: string | null;
  location_id: string | null;
  transfer_id: string | null;
  state: UnbuildState;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface UnbuildOrderInput {
  product_id?: string;
  bom_id?: string;
  quantity?: number;
  mo_id?: string;
  lot_id?: string;
  location_id?: string;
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
  company_id: string | null;
  own: boolean;
  auto_reserve_materials: boolean;
  auto_create_work_orders: boolean;
  allow_overproduction?: boolean;
  default_location_src: string | null;
  default_location_dest: string | null;
  mo_numbering_prefix: string;
  next_mo_number: number;
}

export type ManufacturingSettingsInput = Partial<Pick<ManufacturingSettings,
  'auto_reserve_materials' | 'auto_create_work_orders' | 'allow_overproduction' | 'mo_numbering_prefix' | 'next_mo_number'>> & {
  default_location_src?: string;
  default_location_dest?: string;
};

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

/** A NUMERIC value from the API as a number (0 when empty). */
export const num = (v: string | number | null | undefined): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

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
  forecasts: (f?: Record<string, unknown>) => ['manufacturing', 'forecasts', ...scopeKey(), f] as const,
  mps: (f?: Record<string, unknown>) => ['manufacturing', 'mps', ...scopeKey(), f] as const,
  plannedOrders: (f?: Record<string, unknown>) => ['manufacturing', 'planned-orders', ...scopeKey(), f] as const,
  mrpRuns: () => ['manufacturing', 'mrp-runs', ...scopeKey()] as const,
  schedule: (f?: Record<string, unknown>) => ['manufacturing', 'schedule', ...scopeKey(), f] as const,
  wcCalendars: (wcId: string) => ['manufacturing', 'wc-calendars', ...scopeKey(), wcId] as const,
  wcBlocks: (f?: Record<string, unknown>) => ['manufacturing', 'wc-blocks', ...scopeKey(), f] as const,
  labour: (f?: Record<string, unknown>) => ['manufacturing', 'labour', ...scopeKey(), f] as const,
  labourSummary: (f?: Record<string, unknown>) => ['manufacturing', 'labour-summary', ...scopeKey(), f] as const,
  subcontracting: (f?: Record<string, unknown>) => ['manufacturing', 'subcontracting', ...scopeKey(), f] as const,
  subcontractingOrder: (id: string) => ['manufacturing', 'subcontracting-order', ...scopeKey(), id] as const,
  nonConformances: (f?: Record<string, unknown>) => ['manufacturing', 'non-conformances', ...scopeKey(), f] as const,
  nonConformance: (id: string) => ['manufacturing', 'non-conformance', ...scopeKey(), id] as const,
  capa: (f?: Record<string, unknown>) => ['manufacturing', 'capa', ...scopeKey(), f] as const,
  capaRecord: (id: string) => ['manufacturing', 'capa-record', ...scopeKey(), id] as const,
  aqlPlans: (f?: Record<string, unknown>) => ['manufacturing', 'aql-plans', ...scopeKey(), f] as const,
  spc: (f?: Record<string, unknown>) => ['manufacturing', 'spc', ...scopeKey(), f] as const,
  spcStats: (cpId: string) => ['manufacturing', 'spc-stats', ...scopeKey(), cpId] as const,
  batchGenealogy: (f?: Record<string, unknown>) => ['manufacturing', 'batch-genealogy', ...scopeKey(), f] as const,
  lotTrace: (lotId: string) => ['manufacturing', 'lot-trace', ...scopeKey(), lotId] as const,
  productionCertificates: (f?: Record<string, unknown>) => ['manufacturing', 'production-certificates', ...scopeKey(), f] as const,
  labelTemplates: (f?: Record<string, unknown>) => ['manufacturing', 'label-templates', ...scopeKey(), f] as const,
  localUnits: (f?: Record<string, unknown>) => ['manufacturing', 'local-units', ...scopeKey(), f] as const,
  qualityReport: (f?: Record<string, unknown>) => ['manufacturing', 'quality-report', ...scopeKey(), f] as const,
  maintenanceReport: (f?: Record<string, unknown>) => ['manufacturing', 'maintenance-report', ...scopeKey(), f] as const,
  oeeTrend: (f?: Record<string, unknown>) => ['manufacturing', 'oee-trend', ...scopeKey(), f] as const,
  ecos: (f?: Record<string, unknown>) => ['manufacturing', 'ecos', ...scopeKey(), f] as const,
  eco: (id: string) => ['manufacturing', 'eco', ...scopeKey(), id] as const,
  bomVersions: (f?: Record<string, unknown>) => ['manufacturing', 'bom-versions', ...scopeKey(), f] as const,
  processRecipes: (f?: Record<string, unknown>) => ['manufacturing', 'process-recipes', ...scopeKey(), f] as const,
  processRecipe: (id: string) => ['manufacturing', 'process-recipe', ...scopeKey(), id] as const,
  equipment: (f?: Record<string, unknown>) => ['manufacturing', 'equipment', ...scopeKey(), f] as const,
  equipmentDetail: (id: string) => ['manufacturing', 'equipment-detail', ...scopeKey(), id] as const,
  maintenanceRequests: (f?: Record<string, unknown>) => ['manufacturing', 'maintenance-requests', ...scopeKey(), f] as const,
  preventiveSchedules: (f?: Record<string, unknown>) => ['manufacturing', 'preventive-schedules', ...scopeKey(), f] as const,
  dueSchedules: () => ['manufacturing', 'due-schedules', ...scopeKey()] as const,
  oeeSnapshots: (f?: Record<string, unknown>) => ['manufacturing', 'oee-snapshots', ...scopeKey(), f] as const,
  labTestMethods: (f?: Record<string, unknown>) => ['manufacturing', 'lab-test-methods', ...scopeKey(), f] as const,
  labSpecifications: (f?: Record<string, unknown>) => ['manufacturing', 'lab-specifications', ...scopeKey(), f] as const,
  stabilityStudies: (f?: Record<string, unknown>) => ['manufacturing', 'stability-studies', ...scopeKey(), f] as const,
  retainedSamples: (f?: Record<string, unknown>) => ['manufacturing', 'retained-samples', ...scopeKey(), f] as const,
  iotDevices: (f?: Record<string, unknown>) => ['manufacturing', 'iot-devices', ...scopeKey(), f] as const,
  iotReadings: (deviceId: string, f?: Record<string, unknown>) => ['manufacturing', 'iot-readings', ...scopeKey(), deviceId, f] as const,
  iotAlerts: (f?: Record<string, unknown>) => ['manufacturing', 'iot-alerts', ...scopeKey(), f] as const,
  iotAlertRules: (f?: Record<string, unknown>) => ['manufacturing', 'iot-alert-rules', ...scopeKey(), f] as const,
  energyMeters: (f?: Record<string, unknown>) => ['manufacturing', 'energy-meters', ...scopeKey(), f] as const,
  energyReadings: (meterId: string, f?: Record<string, unknown>) => ['manufacturing', 'energy-readings', ...scopeKey(), meterId, f] as const,
  energyAllocations: (f?: Record<string, unknown>) => ['manufacturing', 'energy-allocations', ...scopeKey(), f] as const,
  generatorLogs: (f?: Record<string, unknown>) => ['manufacturing', 'generator-logs', ...scopeKey(), f] as const,
  energyCostPerUnit: (f?: Record<string, unknown>) => ['manufacturing', 'energy-cost-per-unit', ...scopeKey(), f] as const,
  energySummary: (f?: Record<string, unknown>) => ['manufacturing', 'energy-summary', ...scopeKey(), f] as const,
  batchRecords: (f?: Record<string, unknown>) => ['manufacturing', 'batch-records', ...scopeKey(), f] as const,
  cleaningLogs: (f?: Record<string, unknown>) => ['manufacturing', 'cleaning-logs', ...scopeKey(), f] as const,
  environmentalMonitoring: (f?: Record<string, unknown>) => ['manufacturing', 'environmental-monitoring', ...scopeKey(), f] as const,
  calibrationRecords: (f?: Record<string, unknown>) => ['manufacturing', 'calibration-records', ...scopeKey(), f] as const,
  productRegistrations: (f?: Record<string, unknown>) => ['manufacturing', 'product-registrations', ...scopeKey(), f] as const,
  deviationLogs: (f?: Record<string, unknown>) => ['manufacturing', 'deviation-logs', ...scopeKey(), f] as const,
  productStandards: (f?: Record<string, unknown>) => ['manufacturing', 'product-standards', ...scopeKey(), f] as const,
  esMarkAuthorizations: (f?: Record<string, unknown>) => ['manufacturing', 'es-mark-authorizations', ...scopeKey(), f] as const,
  conformityCertificates: (f?: Record<string, unknown>) => ['manufacturing', 'conformity-certificates', ...scopeKey(), f] as const,
  metrologyRecords: (f?: Record<string, unknown>) => ['manufacturing', 'metrology-records', ...scopeKey(), f] as const,
  accreditedLabResults: (f?: Record<string, unknown>) => ['manufacturing', 'accredited-lab-results', ...scopeKey(), f] as const,
  lcAllocations: (f?: Record<string, unknown>) => ['manufacturing', 'lc-allocations', ...scopeKey(), f] as const,
  customsDeclarations: (f?: Record<string, unknown>) => ['manufacturing', 'customs-declarations', ...scopeKey(), f] as const,
  dutyDrawbacks: (f?: Record<string, unknown>) => ['manufacturing', 'duty-drawbacks', ...scopeKey(), f] as const,
  exportPermits: (f?: Record<string, unknown>) => ['manufacturing', 'export-permits', ...scopeKey(), f] as const,
  buyerCompliance: (f?: Record<string, unknown>) => ['manufacturing', 'buyer-compliance', ...scopeKey(), f] as const,
  coffeeTraceability: (f?: Record<string, unknown>) => ['manufacturing', 'coffee-traceability', ...scopeKey(), f] as const,
  parkRegistrations: (f?: Record<string, unknown>) => ['manufacturing', 'park-registrations', ...scopeKey(), f] as const,
  parkReports: (f?: Record<string, unknown>) => ['manufacturing', 'park-reports', ...scopeKey(), f] as const,
  effluentLogs: (f?: Record<string, unknown>) => ['manufacturing', 'effluent-logs', ...scopeKey(), f] as const,
  exciseStamps: (f?: Record<string, unknown>) => ['manufacturing', 'excise-stamps', ...scopeKey(), f] as const,
  exciseRemovals: (f?: Record<string, unknown>) => ['manufacturing', 'excise-removals', ...scopeKey(), f] as const,
  sectorTemplates: (f?: Record<string, unknown>) => ['manufacturing', 'sector-templates', ...scopeKey(), f] as const,
  aiPlanningRuns: (f?: Record<string, unknown>) => ['manufacturing', 'ai-planning-runs', ...scopeKey(), f] as const,
  aiPlanningRun: (id: string) => ['manufacturing', 'ai-planning-run', ...scopeKey(), id] as const,
  aiQualityAnalyses: (f?: Record<string, unknown>) => ['manufacturing', 'ai-quality-analyses', ...scopeKey(), f] as const,
  aiQualityAnalysis: (id: string) => ['manufacturing', 'ai-quality-analysis', ...scopeKey(), id] as const,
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
    mutationFn: ({ id, quantity, lot_id }: { id: string; quantity: number; lot_id?: string }) =>
      api.post<ManufacturingOrder>(`/manufacturing/orders/${id}/produce`, { quantity, ...(lot_id ? { lot_id } : {}) }),
    onSuccess: invalidate,
  });
}

export function useDoneManufacturingOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, create_backorder }: { id: string; create_backorder?: boolean }) =>
      api.post<ManufacturingOrder & { backorderId?: string }>(`/manufacturing/orders/${id}/done`, {
        ...(create_backorder != null ? { create_backorder } : {}),
      }),
    onSuccess: invalidate,
  });
}

export function useSplitManufacturingOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, quantity }: { id: string; quantity: number }) =>
      api.post<{ original: ManufacturingOrder; split: ManufacturingOrder }>(`/manufacturing/orders/${id}/split`, { quantity }),
    onSuccess: invalidate,
  });
}

export function useMergeManufacturingOrders() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (order_ids: string[]) =>
      api.post<ManufacturingOrder>('/manufacturing/orders/merge', { order_ids }),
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

export function usePauseWorkOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<WorkOrder>(`/manufacturing/work-orders/${id}/pause`),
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
    mutationFn: (input: RecordQualityCheckInput) => api.post<QualityCheck>('/manufacturing/quality/checks', input),
    onSuccess: invalidate,
  });
}

export function useQualityControlPoints() {
  return useQuery({
    queryKey: manufacturingKeys.qualityControlPoints(),
    queryFn: () => api.get<Paged<QualityControlPoint>>(`/manufacturing/quality/control-points${toQueryString({ limit: 200 })}`),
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
    mutationFn: (input: ManufacturingSettingsInput) => api.patch<ManufacturingSettings>('/manufacturing/settings', input),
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

// ── Stage 10: Advanced report hooks ────────────────────────────────────────────

export interface QualityReport {
  from: string;
  to: string;
  non_conformances: { by_type_severity: { nc_type: string; severity: string; count: number }[]; by_state: { state: string; count: number }[] };
  capa: { capa_type: string; state: string; count: number }[];
}

export interface MaintenanceReport {
  from: string;
  to: string;
  by_type_state: { request_type: string; state: string; count: number }[];
  mttr: { equipment_name: string; mttr_hours: string; completed_count: number }[];
  overdue_preventive: number;
}

export interface OeeTrendReport {
  from: string;
  to: string;
  trend: { snapshot_date: string; equipment_name: string; availability: string; performance: string; quality_rate: string; oee: string }[];
  by_equipment: { equipment_name: string; avg_availability: string; avg_performance: string; avg_quality: string; avg_oee: string; data_points: number }[];
}

export function useQualityReport(filters?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: manufacturingKeys.qualityReport(filters),
    queryFn: () => api.get<QualityReport>(`/manufacturing/reports/quality${toQueryString({ ...filters })}`),
  });
}

export function useMaintenanceReport(filters?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: manufacturingKeys.maintenanceReport(filters),
    queryFn: () => api.get<MaintenanceReport>(`/manufacturing/reports/maintenance${toQueryString({ ...filters })}`),
  });
}

export function useOeeTrend(filters?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: manufacturingKeys.oeeTrend(filters),
    queryFn: () => api.get<OeeTrendReport>(`/manufacturing/reports/oee-trend${toQueryString({ ...filters })}`),
  });
}

// ── Overview / Dashboard ────────────────────────────────────────────────────────────

export function useManufacturingOverview() {
  return useQuery({
    queryKey: manufacturingKeys.overview(),
    queryFn: () => api.get<ManufacturingOverview>('/manufacturing/reports/overview'),
  });
}

// ── Planning: Demand Forecasts ─────────────────────────────────────────────────

export interface DemandForecast {
  id: string;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  period_start: string;
  period_end: string;
  forecast_qty: string;
  source: string;
  notes: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface DemandForecastInput {
  product_id: string;
  period_start: string;
  period_end: string;
  forecast_qty: number;
  source?: string;
  notes?: string;
}

export function useDemandForecasts(filters: QS = {}) {
  return useQuery({
    queryKey: manufacturingKeys.forecasts(filters),
    queryFn: () => api.get<Paged<DemandForecast>>(`/manufacturing/planning/forecasts${toQueryString(filters)}`),
    placeholderData: (prev) => prev,
  });
}

export function useCreateDemandForecast() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: DemandForecastInput) => api.post<DemandForecast>('/manufacturing/planning/forecasts', input),
    onSuccess: invalidate,
  });
}

export function useUpdateDemandForecast() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<DemandForecastInput> }) =>
      api.patch<DemandForecast>(`/manufacturing/planning/forecasts/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteDemandForecast() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/manufacturing/planning/forecasts/${id}`),
    onSuccess: invalidate,
  });
}

// ── Planning: MPS ──────────────────────────────────────────────────────────────

export interface MpsLine {
  id: string;
  product_id: string;
  product_name: string;
  product_sku: string | null;
  period_start: string;
  period_end: string;
  forecast_qty: string;
  confirmed_demand: string;
  safety_stock: string;
  on_hand: string;
  scheduled_receipts: string;
  planned_production: string;
  company_id: string | null;
  branch_id: string | null;
}

export function useMpsLines(filters: QS = {}) {
  return useQuery({
    queryKey: manufacturingKeys.mps(filters),
    queryFn: () => api.get<Paged<MpsLine>>(`/manufacturing/planning/mps${toQueryString(filters)}`),
    placeholderData: (prev) => prev,
  });
}

export function useComputeMps() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { product_ids?: string[]; horizon_start?: string; horizon_end?: string; bucket_size?: string }) =>
      api.post<{ products: number; periods: number; lines: number }>('/manufacturing/planning/mps/compute', input),
    onSuccess: invalidate,
  });
}

// ── Planning: MRP Run ──────────────────────────────────────────────────────────

export interface MrpRunLog {
  id: string;
  run_type: string;
  status: string;
  parameters: Record<string, unknown>;
  result_summary: Record<string, unknown> | null;
  started_at: string;
  finished_at: string | null;
  triggered_by_name: string | null;
}

export interface PlannedOrder {
  id: string;
  run_id: string;
  order_type: 'manufacture' | 'purchase';
  product_id: string;
  product_name: string;
  quantity: string;
  start_date: string | null;
  due_date: string;
  lead_days: number;
  bom_id: string | null;
  vendor_id: string | null;
  source_demand: string | null;
  status: 'planned' | 'firmed' | 'released' | 'cancelled';
  released_mo_id: string | null;
  released_po_id: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export function useMrpRuns() {
  return useQuery({
    queryKey: manufacturingKeys.mrpRuns(),
    queryFn: () => api.get<MrpRunLog[]>('/manufacturing/planning/mrp/runs'),
  });
}

export function useRunMrp() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { product_ids?: string[]; horizon_end?: string }) =>
      api.post<{ run_id: string; planned_manufacture: number; planned_purchase: number }>('/manufacturing/planning/mrp/run', input),
    onSuccess: invalidate,
  });
}

export function usePlannedOrders(filters: QS = {}) {
  return useQuery({
    queryKey: manufacturingKeys.plannedOrders(filters),
    queryFn: () => api.get<Paged<PlannedOrder>>(`/manufacturing/planning/orders${toQueryString(filters)}`),
    placeholderData: (prev) => prev,
  });
}

export function useFirmPlannedOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: { quantity?: number; due_date?: string } }) =>
      api.post<PlannedOrder>(`/manufacturing/planning/orders/${id}/firm`, input),
    onSuccess: invalidate,
  });
}

export function useReleasePlannedOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<PlannedOrder>(`/manufacturing/planning/orders/${id}/release`),
    onSuccess: invalidate,
  });
}

// ── Scheduling (Stage 3) ─────────────────────────────────────────────────────────

export interface WorkCenterCalendar {
  id: string;
  work_center_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  capacity_pct: string;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface WorkCenterBlock {
  id: string;
  work_center_id: string;
  block_start: string;
  block_end: string;
  reason: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface ScheduledOperation {
  id: string;
  work_order_id: string;
  mo_id: string;
  work_center_id: string;
  scheduled_start: string;
  scheduled_end: string;
  duration_minutes: string;
  locked: boolean;
  color: string | null;
  work_order_name: string;
  work_order_state: string;
  work_center_name: string;
  work_center_color: string | null;
  mo_name: string;
  product_name: string;
  company_id: string | null;
  branch_id: string | null;
}

export function useWorkCenterCalendars(workCenterId: string | undefined) {
  return useQuery({
    queryKey: manufacturingKeys.wcCalendars(workCenterId ?? ''),
    queryFn: () => api.get<WorkCenterCalendar[]>(`/manufacturing/scheduling/calendars/${workCenterId}`),
    enabled: !!workCenterId,
  });
}

export function useUpsertWorkCenterCalendar() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { work_center_id: string; day_of_week: number; start_time?: string; end_time?: string; capacity_pct?: number }) =>
      api.post<WorkCenterCalendar>('/manufacturing/scheduling/calendars', input),
    onSuccess: invalidate,
  });
}

export function useUpdateWorkCenterCalendar() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: { start_time?: string; end_time?: string; capacity_pct?: number } }) =>
      api.patch<WorkCenterCalendar>(`/manufacturing/scheduling/calendars/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteWorkCenterCalendar() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/manufacturing/scheduling/calendars/${id}`),
    onSuccess: invalidate,
  });
}

export function useWorkCenterBlocks(filters: { work_center_id: string; from?: string; to?: string }) {
  return useQuery({
    queryKey: manufacturingKeys.wcBlocks(filters),
    queryFn: () => api.get<WorkCenterBlock[]>(`/manufacturing/scheduling/blocks${toQueryString(filters)}`),
    enabled: !!filters.work_center_id,
  });
}

export function useCreateWorkCenterBlock() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { work_center_id: string; block_start: string; block_end: string; reason?: string }) =>
      api.post<WorkCenterBlock>('/manufacturing/scheduling/blocks', input),
    onSuccess: invalidate,
  });
}

export function useDeleteWorkCenterBlock() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/manufacturing/scheduling/blocks/${id}`),
    onSuccess: invalidate,
  });
}

export interface ScheduleFilters {
  [key: string]: string | number | boolean | null | undefined;
  start: string;
  end: string;
  work_center_id?: string;
  mo_id?: string;
}

export function useSchedule(filters: ScheduleFilters) {
  return useQuery({
    queryKey: manufacturingKeys.schedule(filters),
    queryFn: () => api.get<ScheduledOperation[]>(`/manufacturing/scheduling${toQueryString(filters)}`),
    enabled: !!filters.start && !!filters.end,
  });
}

export function useScheduleMo() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { mo_id: string; direction?: 'forward' | 'backward'; anchor_date?: string }) =>
      api.post<ScheduledOperation[]>('/manufacturing/scheduling/schedule', input),
    onSuccess: invalidate,
  });
}

export function useMoveScheduledOperation() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: { scheduled_start: string; scheduled_end: string } }) =>
      api.patch<ScheduledOperation>(`/manufacturing/scheduling/operations/${id}/move`, input),
    onSuccess: invalidate,
  });
}

export function useLockScheduledOperation() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, locked }: { id: string; locked: boolean }) =>
      api.patch<ScheduledOperation>(`/manufacturing/scheduling/operations/${id}/lock`, { locked }),
    onSuccess: invalidate,
  });
}

// ── Labour Tracking (Stage 4) ────────────────────────────────────────────────────

export interface LabourEntry {
  id: string;
  work_order_id: string;
  mo_id: string;
  work_center_id: string;
  operator_id: string;
  clock_in: string;
  clock_out: string | null;
  duration_minutes: string | null;
  hourly_rate: string;
  labour_cost: string | null;
  notes: string | null;
  operator_name: string;
  work_order_name: string;
  work_center_name: string;
  mo_name: string;
  company_id: string | null;
  branch_id: string | null;
}

export interface LabourSummaryRow {
  operator_id: string;
  operator_name: string;
  period_month: string;
  entry_count: number;
  total_minutes: string;
  total_cost: string;
  company_id: string | null;
  branch_id: string | null;
}

export function useLabourEntries(filters: QS = {}) {
  return useQuery({
    queryKey: manufacturingKeys.labour(filters),
    queryFn: () => api.get<Paged<LabourEntry>>(`/manufacturing/labour${toQueryString(filters)}`),
    placeholderData: (prev) => prev,
  });
}

export function useLabourSummary(filters: QS = {}) {
  return useQuery({
    queryKey: manufacturingKeys.labourSummary(filters),
    queryFn: () => api.get<LabourSummaryRow[]>(`/manufacturing/labour/summary${toQueryString(filters)}`),
  });
}

export function useClockIn() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { work_order_id: string; operator_id?: string; hourly_rate?: number; notes?: string }) =>
      api.post<LabourEntry>('/manufacturing/labour/clock-in', input),
    onSuccess: invalidate,
  });
}

export function useClockOut() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, notes }: { id: string; notes?: string }) =>
      api.post<LabourEntry>(`/manufacturing/labour/${id}/clock-out`, { notes }),
    onSuccess: invalidate,
  });
}

export function useDeleteLabourEntry() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/manufacturing/labour/${id}`),
    onSuccess: invalidate,
  });
}

// ── Subcontracting ─────────────────────────────────────────────────────────────────────

export interface SubcontractingOrder {
  id: string;
  name: string;
  state: 'draft' | 'sent' | 'received' | 'done' | 'cancelled';
  bom_id: string;
  product_id: string;
  vendor_id: string;
  quantity: string;
  quantity_received: string;
  unit_cost: string;
  total_cost: string;
  date_planned: string | null;
  date_sent: string | null;
  date_received: string | null;
  mo_id: string | null;
  origin: string | null;
  notes: string | null;
  product_name: string;
  product_sku: string;
  vendor_name: string;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
  lines?: SubcontractingLine[];
}

export interface SubcontractingLine {
  id: string;
  order_id: string;
  product_id: string;
  quantity_planned: string;
  quantity_sent: string;
  product_name: string;
  product_sku: string;
}

export interface SubcontractingOrderInput {
  bom_id: string;
  product_id: string;
  vendor_id: string;
  quantity: number;
  unit_cost?: number;
  date_planned?: string;
  mo_id?: string;
  origin?: string;
  notes?: string;
}

export function useSubcontractingOrders(filters: QS = {}) {
  return useInfiniteList<SubcontractingOrder>(manufacturingKeys.subcontracting(filters), (page, limit) =>
    api.get<Paged<SubcontractingOrder>>(`/manufacturing/subcontracting${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useSubcontractingOrder(id: string | undefined) {
  return useQuery({
    queryKey: manufacturingKeys.subcontractingOrder(id ?? ''),
    queryFn: () => api.get<SubcontractingOrder>(`/manufacturing/subcontracting/${id}`),
    enabled: !!id,
  });
}

export function useCreateSubcontractingOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: SubcontractingOrderInput) =>
      api.post<SubcontractingOrder>('/manufacturing/subcontracting', input),
    onSuccess: invalidate,
  });
}

export function useSendSubcontractingOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) =>
      api.post<SubcontractingOrder>(`/manufacturing/subcontracting/${id}/send`),
    onSuccess: invalidate,
  });
}

export function useReceiveSubcontractingOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, quantity, notes }: { id: string; quantity: number; notes?: string }) =>
      api.patch<SubcontractingOrder>(`/manufacturing/subcontracting/${id}/receive`, { quantity, notes }),
    onSuccess: invalidate,
  });
}

export function useCancelSubcontractingOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) =>
      api.post<SubcontractingOrder>(`/manufacturing/subcontracting/${id}/cancel`),
    onSuccess: invalidate,
  });
}

// ── Non-Conformances ───────────────────────────────────────────────────────────────────

export interface NonConformance {
  id: string;
  name: string;
  nc_type: 'internal' | 'supplier' | 'customer';
  state: 'draft' | 'open' | 'investigating' | 'resolved' | 'closed' | 'cancelled';
  severity: 'minor' | 'major' | 'critical';
  product_id: string | null;
  mo_id: string | null;
  work_order_id: string | null;
  lot_id: string | null;
  quantity_affected: string;
  description: string;
  root_cause: string | null;
  corrective_action: string | null;
  disposition: string | null;
  reported_by: string;
  assigned_to: string | null;
  product_name: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export function useNonConformances(filters: QS = {}) {
  return useInfiniteList<NonConformance>(manufacturingKeys.nonConformances(filters), (page, limit) =>
    api.get<Paged<NonConformance>>(`/manufacturing/quality-advanced/non-conformances${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useNonConformance(id: string | undefined) {
  return useQuery({
    queryKey: manufacturingKeys.nonConformance(id ?? ''),
    queryFn: () => api.get<NonConformance>(`/manufacturing/quality-advanced/non-conformances/${id}`),
    enabled: !!id,
  });
}

export function useCreateNonConformance() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: Partial<NonConformance>) =>
      api.post<NonConformance>('/manufacturing/quality-advanced/non-conformances', input),
    onSuccess: invalidate,
  });
}

export function useUpdateNonConformance() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Partial<NonConformance>) =>
      api.patch<NonConformance>(`/manufacturing/quality-advanced/non-conformances/${id}`, data),
    onSuccess: invalidate,
  });
}

// ── CAPA ───────────────────────────────────────────────────────────────────────────────

export interface CapaRecord {
  id: string;
  name: string;
  capa_type: 'corrective' | 'preventive';
  state: 'draft' | 'open' | 'in_progress' | 'verification' | 'closed' | 'cancelled';
  priority: 'low' | 'medium' | 'high' | 'critical';
  nc_id: string | null;
  nc_name: string | null;
  description: string;
  action_plan: string | null;
  verification_notes: string | null;
  assigned_to: string | null;
  due_date: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export function useCapaRecords(filters: QS = {}) {
  return useInfiniteList<CapaRecord>(manufacturingKeys.capa(filters), (page, limit) =>
    api.get<Paged<CapaRecord>>(`/manufacturing/quality-advanced/capa${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useCapaRecord(id: string | undefined) {
  return useQuery({
    queryKey: manufacturingKeys.capaRecord(id ?? ''),
    queryFn: () => api.get<CapaRecord>(`/manufacturing/quality-advanced/capa/${id}`),
    enabled: !!id,
  });
}

export function useCreateCapa() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: Partial<CapaRecord>) =>
      api.post<CapaRecord>('/manufacturing/quality-advanced/capa', input),
    onSuccess: invalidate,
  });
}

export function useUpdateCapa() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Partial<CapaRecord>) =>
      api.patch<CapaRecord>(`/manufacturing/quality-advanced/capa/${id}`, data),
    onSuccess: invalidate,
  });
}

// ── AQL Sampling Plans ─────────────────────────────────────────────────────────────────

export interface AqlPlan {
  id: string;
  name: string;
  inspection_level: string;
  aql_value: string;
  product_id: string | null;
  product_name: string | null;
  active: boolean;
  notes: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export function useAqlPlans(filters: QS = {}) {
  return useInfiniteList<AqlPlan>(manufacturingKeys.aqlPlans(filters), (page, limit) =>
    api.get<Paged<AqlPlan>>(`/manufacturing/quality-advanced/aql-plans${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useCreateAqlPlan() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: Partial<AqlPlan> & { name: string }) =>
      api.post<AqlPlan>('/manufacturing/quality-advanced/aql-plans', input),
    onSuccess: invalidate,
  });
}

export function useUpdateAqlPlan() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Partial<AqlPlan>) =>
      api.patch<AqlPlan>(`/manufacturing/quality-advanced/aql-plans/${id}`, data),
    onSuccess: invalidate,
  });
}

export function useDeleteAqlPlan() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/manufacturing/quality-advanced/aql-plans/${id}`),
    onSuccess: invalidate,
  });
}

// ── SPC (Statistical Process Control) ──────────────────────────────────────────────────

export interface SpcMeasurement {
  id: string;
  control_point_id: string;
  control_point_name: string;
  mo_id: string | null;
  work_order_id: string | null;
  lot_id: string | null;
  sample_number: number;
  measured_value: string;
  measure_min: string | null;
  measure_max: string | null;
  measure_unit: string | null;
  measured_at: string;
  measured_by: string;
  in_spec?: boolean;
}

export interface SpcStats {
  control_point: Record<string, unknown>;
  count: number;
  mean: number;
  std_dev: number;
  min: number;
  max: number;
  ucl: number;
  lcl: number;
  usl: number | null;
  lsl: number | null;
  cpk: number | null;
}

export function useSpcMeasurements(filters: QS = {}) {
  return useInfiniteList<SpcMeasurement>(manufacturingKeys.spc(filters), (page, limit) =>
    api.get<Paged<SpcMeasurement>>(`/manufacturing/quality-advanced/spc${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useRecordSpcMeasurement() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { control_point_id: string; measured_value: number; mo_id?: string; work_order_id?: string; lot_id?: string; sample_number?: number }) =>
      api.post<SpcMeasurement>('/manufacturing/quality-advanced/spc', input),
    onSuccess: invalidate,
  });
}

export function useSpcStats(controlPointId: string | undefined) {
  return useQuery({
    queryKey: manufacturingKeys.spcStats(controlPointId ?? ''),
    queryFn: () => api.get<SpcStats>(`/manufacturing/quality-advanced/spc/stats/${controlPointId}`),
    enabled: !!controlPointId,
  });
}

// ── Batch Genealogy ────────────────────────────────────────────────────────────────────

export interface BatchGenealogyLink {
  id: string;
  parent_lot_id: string;
  child_lot_id: string;
  mo_id: string | null;
  link_type: 'consumed' | 'produced' | 'transferred' | 'split' | 'merged';
  quantity: string | null;
  linked_at: string;
}

export interface LotTrace {
  lot_id: string;
  upstream: BatchGenealogyLink[];
  downstream: BatchGenealogyLink[];
}

export function useBatchGenealogy(filters: QS = {}) {
  return useInfiniteList<BatchGenealogyLink>(manufacturingKeys.batchGenealogy(filters), (page, limit) =>
    api.get<Paged<BatchGenealogyLink>>(`/manufacturing/quality-advanced/batch-genealogy${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useCreateGenealogyLink() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { parent_lot_id: string; child_lot_id: string; link_type: string; mo_id?: string; quantity?: number }) =>
      api.post<BatchGenealogyLink>('/manufacturing/quality-advanced/batch-genealogy', input),
    onSuccess: invalidate,
  });
}

export function useLotTrace(lotId: string | undefined) {
  return useQuery({
    queryKey: manufacturingKeys.lotTrace(lotId ?? ''),
    queryFn: () => api.get<LotTrace>(`/manufacturing/quality-advanced/batch-genealogy/trace/${lotId}`),
    enabled: !!lotId,
  });
}

// ── Stage 9: Ethiopia-specific manufacturing ──────────────────────────────────

export interface ProductionCertificate {
  id: string;
  mo_id: string;
  certificate_no: string;
  product_id: string;
  batch_number: string | null;
  production_date: string;
  expiry_date: string | null;
  quantity: string;
  unit: string;
  inspector_id: string | null;
  status: 'draft' | 'issued' | 'revoked';
  notes: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
  product_name?: string;
}

export interface LabelTemplate {
  id: string;
  name: string;
  product_id: string | null;
  label_type: 'product' | 'batch' | 'shipping' | 'warning';
  content_en: string | null;
  content_am: string | null;
  includes_expiry: boolean;
  includes_batch: boolean;
  includes_origin: boolean;
  active: boolean;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface LocalUnit {
  id: string;
  local_name: string;
  local_name_am: string | null;
  international_code: string;
  conversion_factor: string;
  category: 'weight' | 'volume' | 'length' | 'area' | 'count' | 'time';
  active: boolean;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

// ── Production Certificate hooks ──

export function useProductionCertificates(filters: QS = {}) {
  return useInfiniteList<ProductionCertificate>(manufacturingKeys.productionCertificates(filters), (page, limit) =>
    api.get<Paged<ProductionCertificate>>(`/manufacturing/ethiopia/certificates${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useCreateProductionCertificate() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { mo_id: string; product_id: string; production_date: string; quantity: number; batch_number?: string; expiry_date?: string; unit?: string; inspector_id?: string; notes?: string }) =>
      api.post<ProductionCertificate>('/manufacturing/ethiopia/certificates', input),
    onSuccess: invalidate,
  });
}

export function useUpdateProductionCertificate() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string; status?: ProductionCertificate['status']; expiry_date?: string; notes?: string }) =>
      api.patch<ProductionCertificate>(`/manufacturing/ethiopia/certificates/${id}`, input),
    onSuccess: invalidate,
  });
}

// ── Label Template hooks ──

export function useLabelTemplates(filters: QS = {}) {
  return useInfiniteList<LabelTemplate>(manufacturingKeys.labelTemplates(filters), (page, limit) =>
    api.get<Paged<LabelTemplate>>(`/manufacturing/ethiopia/label-templates${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useCreateLabelTemplate() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { name: string; product_id?: string; label_type?: string; content_en?: string; content_am?: string; includes_expiry?: boolean; includes_batch?: boolean; includes_origin?: boolean }) =>
      api.post<LabelTemplate>('/manufacturing/ethiopia/label-templates', input),
    onSuccess: invalidate,
  });
}

export function useUpdateLabelTemplate() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string; name?: string; content_en?: string; content_am?: string; includes_expiry?: boolean; includes_batch?: boolean; includes_origin?: boolean; active?: boolean }) =>
      api.patch<LabelTemplate>(`/manufacturing/ethiopia/label-templates/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteLabelTemplate() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) =>
      api.delete(`/manufacturing/ethiopia/label-templates/${id}`),
    onSuccess: invalidate,
  });
}

// ── Local Unit hooks ──

export function useLocalUnits(filters: QS = {}) {
  return useInfiniteList<LocalUnit>(manufacturingKeys.localUnits(filters), (page, limit) =>
    api.get<Paged<LocalUnit>>(`/manufacturing/ethiopia/local-units${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useCreateLocalUnit() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { local_name: string; international_code: string; local_name_am?: string; conversion_factor?: number; category?: string }) =>
      api.post<LocalUnit>('/manufacturing/ethiopia/local-units', input),
    onSuccess: invalidate,
  });
}

export function useUpdateLocalUnit() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string; local_name?: string; local_name_am?: string; international_code?: string; conversion_factor?: number; category?: string; active?: boolean }) =>
      api.patch<LocalUnit>(`/manufacturing/ethiopia/local-units/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteLocalUnit() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) =>
      api.delete(`/manufacturing/ethiopia/local-units/${id}`),
    onSuccess: invalidate,
  });
}

// ── Stage 8: PLM — Engineering Change Orders, BoM Versioning, Process Recipes ─

export interface Eco {
  id: string;
  name: string;
  title: string;
  state: 'draft' | 'in_review' | 'approved' | 'in_progress' | 'done' | 'cancelled';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  eco_type: 'bom_change' | 'routing_change' | 'product_change' | 'process_change' | 'other';
  product_id: string | null;
  bom_id: string | null;
  requested_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  effective_date: string | null;
  description: string | null;
  reason: string | null;
  impact_analysis: string | null;
  notes: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
  lines?: EcoLine[];
}

export interface EcoInput {
  title: string;
  eco_type?: Eco['eco_type'];
  priority?: Eco['priority'];
  product_id?: string;
  bom_id?: string;
  effective_date?: string;
  description?: string;
  reason?: string;
  impact_analysis?: string;
}

export interface EcoLine {
  id: string;
  eco_id: string;
  change_type: 'add_line' | 'remove_line' | 'modify_line' | 'change_field' | 'add_step' | 'remove_step' | 'modify_step';
  target_table: string | null;
  target_id: string | null;
  field_name: string | null;
  old_value: string | null;
  new_value: string | null;
  description: string | null;
  seq: number;
  created_at: string;
}

export interface BomVersion {
  id: string;
  bom_id: string;
  version: number;
  eco_id: string | null;
  state: 'draft' | 'active' | 'obsolete';
  effective_from: string | null;
  effective_to: string | null;
  snapshot: Record<string, unknown>;
  notes: string | null;
  created_by: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  bom_name?: string;
}

export interface ProcessRecipe {
  id: string;
  name: string;
  bom_id: string;
  work_center_id: string | null;
  product_id: string | null;
  version: number;
  state: 'draft' | 'active' | 'obsolete';
  description: string | null;
  notes: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
  bom_name?: string;
  work_center_name?: string;
  parameters?: RecipeParameter[];
}

export interface RecipeParameter {
  id: string;
  recipe_id: string;
  param_name: string;
  param_type: 'number' | 'text' | 'boolean' | 'range' | 'select';
  target_value: string | null;
  min_value: string | null;
  max_value: string | null;
  unit: string | null;
  seq: number;
  required: boolean;
  created_at: string;
}

// ── ECO hooks ──

export function useEcos(filters: QS = {}) {
  return useInfiniteList<Eco>(manufacturingKeys.ecos(filters), (page, limit) =>
    api.get<Paged<Eco>>(`/manufacturing/plm/ecos${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useEco(id: string | undefined) {
  return useQuery({
    queryKey: manufacturingKeys.eco(id ?? ''),
    queryFn: () => api.get<Eco>(`/manufacturing/plm/ecos/${id}`),
    enabled: !!id,
  });
}

export function useCreateEco() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: EcoInput) =>
      api.post<Eco>('/manufacturing/plm/ecos', input),
    onSuccess: invalidate,
  });
}

export function useUpdateEco() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...input }: Partial<EcoInput> & { id: string; state?: Eco['state']; notes?: string }) =>
      api.patch<Eco>(`/manufacturing/plm/ecos/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useAddEcoLine() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { eco_id: string; change_type: EcoLine['change_type']; target_table?: string; target_id?: string; field_name?: string; old_value?: string; new_value?: string; description?: string; seq?: number }) =>
      api.post<EcoLine>('/manufacturing/plm/eco-lines', input),
    onSuccess: invalidate,
  });
}

// ── BoM Version hooks ──

export function useBomVersions(filters: QS = {}) {
  return useInfiniteList<BomVersion>(manufacturingKeys.bomVersions(filters), (page, limit) =>
    api.get<Paged<BomVersion>>(`/manufacturing/plm/bom-versions${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useCreateBomVersion() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { bom_id: string; eco_id?: string; effective_from?: string; effective_to?: string; notes?: string }) =>
      api.post<BomVersion>('/manufacturing/plm/bom-versions', input),
    onSuccess: invalidate,
  });
}

export function useUpdateBomVersion() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string; state?: BomVersion['state']; effective_from?: string; effective_to?: string; notes?: string }) =>
      api.patch<BomVersion>(`/manufacturing/plm/bom-versions/${id}`, input),
    onSuccess: invalidate,
  });
}

// ── Process Recipe hooks ──

export function useProcessRecipes(filters: QS = {}) {
  return useInfiniteList<ProcessRecipe>(manufacturingKeys.processRecipes(filters), (page, limit) =>
    api.get<Paged<ProcessRecipe>>(`/manufacturing/plm/recipes${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useProcessRecipe(id: string | undefined) {
  return useQuery({
    queryKey: manufacturingKeys.processRecipe(id ?? ''),
    queryFn: () => api.get<ProcessRecipe>(`/manufacturing/plm/recipes/${id}`),
    enabled: !!id,
  });
}

export function useCreateProcessRecipe() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { name: string; bom_id: string; work_center_id?: string; product_id?: string; description?: string }) =>
      api.post<ProcessRecipe>('/manufacturing/plm/recipes', input),
    onSuccess: invalidate,
  });
}

export function useUpdateProcessRecipe() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string; name?: string; state?: ProcessRecipe['state']; description?: string; notes?: string }) =>
      api.patch<ProcessRecipe>(`/manufacturing/plm/recipes/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteProcessRecipe() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) =>
      api.delete(`/manufacturing/plm/recipes/${id}`),
    onSuccess: invalidate,
  });
}

export function useAddRecipeParameter() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { recipe_id: string; param_name: string; param_type?: string; target_value?: string; min_value?: number; max_value?: number; unit?: string; seq?: number; required?: boolean }) =>
      api.post<RecipeParameter>('/manufacturing/plm/recipe-parameters', input),
    onSuccess: invalidate,
  });
}

export function useUpdateRecipeParameter() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string; param_name?: string; param_type?: string; target_value?: string; min_value?: number; max_value?: number; unit?: string; seq?: number; required?: boolean }) =>
      api.patch<RecipeParameter>(`/manufacturing/plm/recipe-parameters/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteRecipeParameter() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) =>
      api.delete(`/manufacturing/plm/recipe-parameters/${id}`),
    onSuccess: invalidate,
  });
}

// ── Stage 7: Plant Maintenance / CMMS ──────────────────────────────────────────

export interface Equipment {
  id: string;
  name: string;
  code: string;
  category: 'machine' | 'tool' | 'vehicle' | 'fixture' | 'other';
  status: 'operational' | 'maintenance' | 'broken' | 'retired';
  criticality: 'critical' | 'important' | 'normal' | 'low';
  work_center_id: string | null;
  serial_number: string | null;
  model: string | null;
  manufacturer: string | null;
  purchase_date: string | null;
  warranty_expiry: string | null;
  location: string | null;
  notes: string | null;
  active: boolean;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
  work_center_name?: string;
  spare_parts?: SparePart[];
}

export interface EquipmentInput {
  name: string;
  code: string;
  category: Equipment['category'];
  status?: Equipment['status'];
  criticality?: Equipment['criticality'];
  work_center_id?: string;
  serial_number?: string;
  model?: string;
  manufacturer?: string;
  purchase_date?: string;
  warranty_expiry?: string;
  location?: string;
  notes?: string;
  active?: boolean;
}

export interface SparePart {
  id: string;
  equipment_id: string;
  product_id: string;
  min_quantity: number;
  product_name?: string;
  product_code?: string;
}

export interface SparePartInput {
  equipment_id: string;
  product_id: string;
  min_quantity?: number;
}

export interface MaintenanceRequest {
  id: string;
  name: string;
  equipment_id: string;
  request_type: 'corrective' | 'preventive' | 'predictive';
  state: 'draft' | 'waiting' | 'in_progress' | 'done' | 'cancelled';
  priority: 'urgent' | 'high' | 'medium' | 'low';
  description: string | null;
  assigned_to: string | null;
  scheduled_date: string | null;
  started_at: string | null;
  completed_at: string | null;
  duration_hours: string | null;
  cost: string | null;
  notes: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
  equipment_name?: string;
}

export interface MaintenanceRequestInput {
  equipment_id: string;
  request_type: MaintenanceRequest['request_type'];
  priority?: MaintenanceRequest['priority'];
  description?: string;
  assigned_to?: string;
  scheduled_date?: string;
}

export interface PreventiveSchedule {
  id: string;
  name: string;
  equipment_id: string;
  frequency_days: number;
  last_performed: string | null;
  next_due: string;
  description: string | null;
  active: boolean;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  updated_at: string;
  equipment_name?: string;
}

export interface PreventiveScheduleInput {
  name: string;
  equipment_id: string;
  frequency_days: number;
  last_performed?: string;
  description?: string;
  active?: boolean;
}

export interface OeeSnapshot {
  id: string;
  equipment_id: string;
  snapshot_date: string;
  availability: string;
  performance: string;
  quality_rate: string;
  oee: string;
  notes: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
  equipment_name?: string;
}

export interface OeeSnapshotInput {
  equipment_id: string;
  snapshot_date: string;
  availability: number;
  performance: number;
  quality_rate: number;
  notes?: string;
}

// ── Equipment hooks ──

export function useEquipment(filters: QS = {}) {
  return useInfiniteList<Equipment>(manufacturingKeys.equipment(filters), (page, limit) =>
    api.get<Paged<Equipment>>(`/manufacturing/maintenance/equipment${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useEquipmentDetail(id: string | undefined) {
  return useQuery({
    queryKey: manufacturingKeys.equipmentDetail(id ?? ''),
    queryFn: () => api.get<Equipment>(`/manufacturing/maintenance/equipment/${id}`),
    enabled: !!id,
  });
}

export function useCreateEquipment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: EquipmentInput) =>
      api.post<Equipment>('/manufacturing/maintenance/equipment', input),
    onSuccess: invalidate,
  });
}

export function useUpdateEquipment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...input }: Partial<EquipmentInput> & { id: string }) =>
      api.patch<Equipment>(`/manufacturing/maintenance/equipment/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteEquipment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) =>
      api.delete(`/manufacturing/maintenance/equipment/${id}`),
    onSuccess: invalidate,
  });
}

// ── Report Machine Down ──

export type MachineDownPriority = 'low' | 'medium' | 'high' | 'critical';

export interface ReportMachineDownInput {
  description: string;
  priority?: MachineDownPriority;
}

export function useReportMachineDown() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ReportMachineDownInput }) =>
      api.post(`/manufacturing/equipment/${id}/report-down`, input),
    onSuccess: invalidate,
  });
}

// ── Spare Parts hooks ──

export function useAddSparePart() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: SparePartInput) =>
      api.post<SparePart>('/manufacturing/maintenance/spare-parts', input),
    onSuccess: invalidate,
  });
}

export function useRemoveSparePart() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) =>
      api.delete(`/manufacturing/maintenance/spare-parts/${id}`),
    onSuccess: invalidate,
  });
}

// ── Maintenance Request hooks ──

export function useMaintenanceRequests(filters: QS = {}) {
  return useInfiniteList<MaintenanceRequest>(manufacturingKeys.maintenanceRequests(filters), (page, limit) =>
    api.get<Paged<MaintenanceRequest>>(`/manufacturing/maintenance/requests${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useCreateMaintenanceRequest() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: MaintenanceRequestInput) =>
      api.post<MaintenanceRequest>('/manufacturing/maintenance/requests', input),
    onSuccess: invalidate,
  });
}

export function useUpdateMaintenanceRequest() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...input }: Partial<MaintenanceRequestInput> & { id: string; state?: MaintenanceRequest['state']; notes?: string; cost?: number; duration_hours?: number }) =>
      api.patch<MaintenanceRequest>(`/manufacturing/maintenance/requests/${id}`, input),
    onSuccess: invalidate,
  });
}

// ── Preventive Schedule hooks ──

export function usePreventiveSchedules(filters: QS = {}) {
  return useInfiniteList<PreventiveSchedule>(manufacturingKeys.preventiveSchedules(filters), (page, limit) =>
    api.get<Paged<PreventiveSchedule>>(`/manufacturing/maintenance/preventive-schedules${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useDueSchedules() {
  return useQuery({
    queryKey: manufacturingKeys.dueSchedules(),
    queryFn: () => api.get<PreventiveSchedule[]>('/manufacturing/maintenance/preventive-schedules/due'),
  });
}

export function useCreatePreventiveSchedule() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: PreventiveScheduleInput) =>
      api.post<PreventiveSchedule>('/manufacturing/maintenance/preventive-schedules', input),
    onSuccess: invalidate,
  });
}

export function useUpdatePreventiveSchedule() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, ...input }: Partial<PreventiveScheduleInput> & { id: string }) =>
      api.patch<PreventiveSchedule>(`/manufacturing/maintenance/preventive-schedules/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeletePreventiveSchedule() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) =>
      api.delete(`/manufacturing/maintenance/preventive-schedules/${id}`),
    onSuccess: invalidate,
  });
}

// ── OEE hooks ──

export function useOeeSnapshots(filters: QS = {}) {
  return useInfiniteList<OeeSnapshot>(manufacturingKeys.oeeSnapshots(filters), (page, limit) =>
    api.get<Paged<OeeSnapshot>>(`/manufacturing/maintenance/oee${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useRecordOeeSnapshot() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: OeeSnapshotInput) =>
      api.post<OeeSnapshot>('/manufacturing/maintenance/oee', input),
    onSuccess: invalidate,
  });
}

// ── §38 Types ──────────────────────────────────────────────────────────────────────────

export interface LabTestMethod { id: string; name: string; code: string | null; description: string | null; category: 'chemical' | 'physical' | 'microbiological' | 'organoleptic'; equipment: string | null; standard_reference: string | null; company_id: string | null; branch_id: string | null; created_at: string; }
export interface LabSpecification { id: string; product_id: string; product_name?: string; test_method_id: string; test_method_name?: string; parameter: string; min_value: string | null; max_value: string | null; target_value: string | null; unit: string | null; company_id: string | null; branch_id: string | null; created_at: string; }
export interface StabilityStudy { id: string; product_id: string; product_name?: string; batch_number: string; condition: string; start_date: string; duration_months: number; protocol: string | null; status: 'active' | 'completed' | 'cancelled'; company_id: string | null; branch_id: string | null; created_at: string; }
export interface StabilityResult { id: string; study_id: string; timepoint_months: number; parameter: string; value: string; unit: string | null; in_spec: boolean; tested_at: string; }
export interface RetainedSample { id: string; batch_number: string; product_id: string; product_name?: string; quantity: string; unit: string | null; storage_location: string; collection_date: string; expiry_date: string; status: 'stored' | 'tested' | 'disposed'; disposal_reason: string | null; company_id: string | null; branch_id: string | null; created_at: string; }
export interface IotDevice { id: string; name: string; device_id_external: string; protocol: 'mqtt' | 'opcua' | 'modbus' | 'http'; connection_string: string | null; work_center_id: string | null; work_center_name?: string; metric_type: string; unit: string | null; polling_interval_seconds: number; active: boolean; company_id: string | null; branch_id: string | null; last_reading_at: string | null; created_at: string; }
export interface IotReading { id: string; device_id: string; value: string; unit: string | null; reading_at: string; }
export interface IotAlert { id: string; device_id: string; device_name?: string; rule_id: string | null; severity: 'info' | 'warning' | 'critical'; message: string; triggered_at: string; acknowledged: boolean; acknowledged_at: string | null; resolved: boolean; resolved_at: string | null; }
export interface IotAlertRule { id: string; device_id: string; device_name?: string; metric: string; operator: 'gt' | 'lt' | 'eq' | 'gte' | 'lte'; threshold: string; severity: 'info' | 'warning' | 'critical'; cooldown_seconds: number; active: boolean; company_id: string | null; branch_id: string | null; }
export interface EnergyMeter { id: string; name: string; meter_type: 'electricity' | 'water' | 'steam' | 'gas' | 'fuel'; work_center_id: string | null; work_center_name?: string; unit: string; cost_per_unit: string; company_id: string | null; branch_id: string | null; created_at: string; }
export interface EnergyReading { id: string; meter_id: string; value: string; reading_at: string; consumption: string | null; }
export interface EnergyAllocation { id: string; period: string; work_center_id: string; work_center_name?: string; meter_id: string; meter_name?: string; consumption: string; cost: string; company_id: string | null; branch_id: string | null; }
export interface GeneratorLog { id: string; generator_name: string; start_time: string; end_time: string; fuel_liters: string; kwh_produced: string; company_id: string | null; branch_id: string | null; created_at: string; }
export interface BatchRecord { [k: string]: unknown; id: string; batch_number: string; mo_id: string | null; product_id: string; product_name?: string; gmp_status: 'draft' | 'in_review' | 'approved' | 'rejected'; environmental_conditions: string | null; production_date: string; approved_by: string | null; company_id: string | null; branch_id: string | null; created_at: string; }
export interface CleaningLog { [k: string]: unknown; id: string; area: string; equipment_id: string | null; cleaning_type: string; procedure: string | null; performed_by: string | null; verified: boolean; verified_by: string | null; company_id: string | null; branch_id: string | null; created_at: string; }
export interface EnvironmentalReading { [k: string]: unknown; id: string; location: string; parameter: string; value: string; unit: string; reading_time: string; in_spec: boolean; company_id: string | null; branch_id: string | null; }
export interface CalibrationRecord { [k: string]: unknown; id: string; equipment_id: string | null; instrument_name: string; standard_used: string; result: string; calibrated_by: string | null; calibration_date: string; next_due_date: string; certificate_number: string | null; company_id: string | null; branch_id: string | null; }
export interface ProductRegistration { id: string; product_id: string; product_name?: string; registration_number: string; authority: string; category: string | null; status: 'pending' | 'approved' | 'renewal'; issue_date: string | null; expiry_date: string | null; company_id: string | null; branch_id: string | null; }
export interface DeviationLog { id: string; batch_number: string | null; severity: 'minor' | 'major' | 'critical'; description: string; root_cause: string | null; corrective_action: string | null; status: 'open' | 'investigating' | 'resolved' | 'closed'; resolution_date: string | null; company_id: string | null; branch_id: string | null; created_at: string; }
export interface ProductStandard { id: string; product_id: string; product_name?: string; es_number: string; title: string; revision: string | null; effective_date: string | null; company_id: string | null; branch_id: string | null; }
export interface EsMarkAuthorization { id: string; product_id: string; product_name?: string; es_number: string; authorization_number: string; issue_date: string; expiry_date: string; status: 'active' | 'expired' | 'suspended'; company_id: string | null; branch_id: string | null; }
export interface ConformityCertificate { id: string; product_id: string; product_name?: string; certificate_number: string; issuing_body: string; test_report_number: string | null; issue_date: string; expiry_date: string; company_id: string | null; branch_id: string | null; }
export interface MetrologyRecord { id: string; instrument_name: string; equipment_id: string | null; traceable_to: string; calibration_date: string; next_due: string; certificate_number: string | null; company_id: string | null; branch_id: string | null; }
export interface AccreditedLabResult { id: string; test_id: string | null; lab_name: string; accreditation_number: string; sample_id: string | null; parameter: string; result: string; unit: string | null; pass: boolean; company_id: string | null; branch_id: string | null; created_at: string; }
export interface LcAllocation { id: string; lc_number: string; bank_name: string; currency: string; amount: string; allocation_date: string; product_id: string | null; product_name?: string; status: 'pending' | 'allocated' | 'utilized' | 'expired'; company_id: string | null; branch_id: string | null; created_at: string; }
export interface CustomsDeclaration { id: string; declaration_number: string; declaration_type: 'import' | 'export'; hs_code: string; description: string | null; value: string; currency: string; duty_amount: string; status: 'draft' | 'submitted' | 'cleared' | 'held'; company_id: string | null; branch_id: string | null; created_at: string; }
export interface DutyDrawback { id: string; export_permit_id: string | null; product_id: string | null; product_name?: string; drawback_amount: string; claim_date: string; status: 'pending' | 'approved' | 'paid' | 'rejected'; company_id: string | null; branch_id: string | null; }
export interface ExportPermit { id: string; permit_number: string; product_id: string | null; product_name?: string; destination_country: string; quantity: string; unit: string | null; issue_date: string; expiry_date: string; status: 'active' | 'expired' | 'revoked'; company_id: string | null; branch_id: string | null; }
export interface BuyerCompliance { id: string; buyer_name: string; country: string; compliance_type: string; status: 'compliant' | 'non_compliant' | 'pending_review'; last_audit_date: string | null; next_audit_date: string | null; company_id: string | null; branch_id: string | null; }
export interface CoffeeTraceability { id: string; lot_number: string; ecx_grade: string | null; origin_region: string; washing_station: string | null; processing_method: string | null; eu_deforestation_status: 'compliant' | 'pending' | 'non_compliant' | null; company_id: string | null; branch_id: string | null; created_at: string; }
export interface ParkRegistration { id: string; park_name: string; registration_number: string; registration_date: string; zone: string | null; status: 'active' | 'inactive' | 'suspended'; company_id: string | null; branch_id: string | null; }
export interface ParkReport { id: string; park_id: string; park_name?: string; period: string; report_type: 'monthly' | 'quarterly' | 'annual'; production_data: string | null; environmental_data: string | null; status: 'draft' | 'submitted'; company_id: string | null; branch_id: string | null; created_at: string; }
export interface EffluentLog { id: string; park_id: string; park_name?: string; parameter: string; value: string; unit: string; sample_date: string; limit_value: string | null; in_compliance: boolean; company_id: string | null; branch_id: string | null; }
export interface ExciseStamp { id: string; stamp_number: string; stamp_type: string; product_id: string; product_name?: string; mo_id: string | null; batch_lot: string | null; excise_amount: number | null; delivery_transfer_id: string | null; delivery_id: string | null; status: 'available' | 'applied' | 'used' | 'void' | 'expired'; applied_at: string | null; applied_by: string | null; void_reason: string | null; voided_by: string | null; voided_at: string | null; company_id: string | null; branch_id: string | null; created_at: string; }
export interface ExciseRemoval { id: string; product_id: string | null; product_name?: string; quantity: number; stamp_serial: string | null; destination: string | null; removal_date: string | null; company_id: string | null; branch_id: string | null; created_at: string; }
export interface SectorTemplate { id: string; sector_key: string; sector_name: string; description: string | null; default_work_center_types: unknown[]; default_quality_parameters: unknown[]; default_bom_structure: Record<string, unknown>; regulatory_requirements: unknown[]; common_equipment: unknown[]; active: boolean; bom_count: number | null; work_center_count: number | null; bom_template: string | null; work_center_template: string | null; quality_template: string | null; default_settings: Record<string, unknown> | null; company_id: string | null; branch_id: string | null; }
export interface AiPlanningRun { id: string; horizon_days: number | null; status: 'pending' | 'running' | 'completed' | 'failed'; input_parameters: Record<string, unknown> | null; notes: string | null; result_summary: string | null; result: string | Record<string, unknown> | null; result_data: Record<string, unknown> | null; error: string | null; requested_by: string | null; company_id: string | null; branch_id: string | null; created_at: string; completed_at: string | null; }
export interface AiQualityAnalysis { id: string; analysis_type: 'anomaly_detection' | 'capa_draft' | 'sop_qa'; input_data: Record<string, unknown> | null; notes: string | null; status: 'pending' | 'running' | 'completed' | 'failed'; anomaly_count: number | null; result: string | Record<string, unknown> | null; recommendations: string | null; error: string | null; requested_by: string | null; company_id: string | null; branch_id: string | null; created_at: string; completed_at: string | null; }

// ── §38 Permission constants for UI checks ─────────────────────────────────────────────

export const LAB_TEST_METHOD_PERMISSIONS = { view: 'view_lab_test_methods', create: 'create_lab_test_methods', edit: 'edit_lab_test_methods', delete: 'delete_lab_test_methods' } as const;
export const LAB_SPECIFICATION_PERMISSIONS = { view: 'view_lab_specifications', create: 'create_lab_specifications', edit: 'edit_lab_specifications', delete: 'delete_lab_specifications' } as const;
export const STABILITY_STUDY_PERMISSIONS = { view: 'view_stability_studies', create: 'create_stability_studies', edit: 'edit_stability_studies' } as const;
export const RETAINED_SAMPLE_PERMISSIONS = { view: 'view_retained_samples', create: 'create_retained_samples', edit: 'edit_retained_samples', dispose: 'dispose_retained_samples' } as const;
export const IOT_DEVICE_PERMISSIONS = { view: 'view_iot_devices', create: 'create_iot_devices', edit: 'edit_iot_devices', delete: 'delete_iot_devices' } as const;
export const IOT_ALERT_PERMISSIONS = { view: 'view_iot_alerts', acknowledge: 'acknowledge_iot_alerts', resolve: 'resolve_iot_alerts' } as const;
export const IOT_ALERT_RULE_PERMISSIONS = { view: 'view_iot_alert_rules', create: 'create_iot_alert_rules', edit: 'edit_iot_alert_rules', delete: 'delete_iot_alert_rules' } as const;
export const ENERGY_METER_PERMISSIONS = { view: 'view_energy_meters', create: 'create_energy_meters', edit: 'edit_energy_meters', delete: 'delete_energy_meters' } as const;
export const ENERGY_ALLOCATION_PERMISSIONS = { view: 'view_energy_allocations', create: 'create_energy_allocations', edit: 'edit_energy_allocations' } as const;
export const GENERATOR_LOG_PERMISSIONS = { view: 'view_generator_logs', create: 'create_generator_logs' } as const;
export const BATCH_RECORD_PERMISSIONS = { view: 'view_batch_records', create: 'create_batch_records', edit: 'edit_batch_records', approve: 'approve_batch_records' } as const;
export const CLEANING_LOG_PERMISSIONS = { view: 'view_cleaning_logs', create: 'create_cleaning_logs', verify: 'verify_cleaning_logs' } as const;
export const CALIBRATION_PERMISSIONS = { view: 'view_calibration_records', create: 'create_calibration_records', edit: 'edit_calibration_records' } as const;
export const PRODUCT_REGISTRATION_PERMISSIONS = { view: 'view_product_registrations', create: 'create_product_registrations', edit: 'edit_product_registrations' } as const;
export const DEVIATION_LOG_PERMISSIONS = { view: 'view_deviation_logs', create: 'create_deviation_logs', edit: 'edit_deviation_logs', resolve: 'resolve_deviation_logs' } as const;
export const PRODUCT_STANDARD_PERMISSIONS = { view: 'view_product_standards', create: 'create_product_standards', edit: 'edit_product_standards', delete: 'delete_product_standards' } as const;
export const ES_MARK_PERMISSIONS = { view: 'view_es_mark_authorizations', create: 'create_es_mark_authorizations', edit: 'edit_es_mark_authorizations' } as const;
export const CONFORMITY_CERT_PERMISSIONS = { view: 'view_conformity_certificates', create: 'create_conformity_certificates', edit: 'edit_conformity_certificates' } as const;
export const METROLOGY_PERMISSIONS = { view: 'view_metrology_records', create: 'create_metrology_records', edit: 'edit_metrology_records' } as const;
export const ACCREDITED_LAB_PERMISSIONS = { view: 'view_accredited_lab_results', create: 'create_accredited_lab_results' } as const;
export const LC_ALLOCATION_PERMISSIONS = { view: 'view_lc_allocations', create: 'create_lc_allocations', edit: 'edit_lc_allocations', delete: 'delete_lc_allocations' } as const;
export const CUSTOMS_DECLARATION_PERMISSIONS = { view: 'view_customs_declarations', create: 'create_customs_declarations', edit: 'edit_customs_declarations' } as const;
export const EXPORT_PERMIT_PERMISSIONS = { view: 'view_export_permits', create: 'create_export_permits', edit: 'edit_export_permits' } as const;
export const DUTY_DRAWBACK_PERMISSIONS = { view: 'view_duty_drawbacks', create: 'create_duty_drawbacks', edit: 'edit_duty_drawbacks' } as const;
export const BUYER_COMPLIANCE_PERMISSIONS = { view: 'view_buyer_compliance', create: 'create_buyer_compliance', edit: 'edit_buyer_compliance', delete: 'delete_buyer_compliance' } as const;
export const COFFEE_TRACEABILITY_PERMISSIONS = { view: 'view_coffee_traceability', create: 'create_coffee_traceability' } as const;
export const PARK_REGISTRATION_PERMISSIONS = { view: 'view_park_registrations', create: 'create_park_registrations', edit: 'edit_park_registrations', delete: 'delete_park_registrations' } as const;
export const PARK_REPORT_PERMISSIONS = { view: 'view_park_reports', create: 'create_park_reports', edit: 'edit_park_reports', submit: 'submit_park_reports' } as const;
export const EFFLUENT_LOG_PERMISSIONS = { view: 'view_effluent_logs', create: 'create_effluent_logs' } as const;
export const EXCISE_STAMP_PERMISSIONS = { view: 'view_excise_stamps', create: 'create_excise_stamps', apply: 'apply_excise_stamps', void_stamp: 'void_excise_stamps' } as const;
export const AI_PLANNING_PERMISSIONS = { view: 'view_ai_planning', run: 'run_ai_planning' } as const;
export const AI_QUALITY_PERMISSIONS = { view: 'view_ai_quality', run: 'run_ai_quality' } as const;

// ── Lab hooks ──────────────────────────────────────────────────────────────────────────

export function useLabTestMethods(filters: QS = {}) {
  return useInfiniteList<LabTestMethod>(manufacturingKeys.labTestMethods(filters), (page, limit) =>
    api.get<Paged<LabTestMethod>>(`/manufacturing/lab/test-methods${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateLabTestMethod() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<LabTestMethod>) => api.post<LabTestMethod>('/manufacturing/lab/test-methods', input), onSuccess: invalidate });
}
export function useUpdateLabTestMethod() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<LabTestMethod> & { id: string }) => api.patch<LabTestMethod>(`/manufacturing/lab/test-methods/${id}`, input), onSuccess: invalidate });
}
export function useDeleteLabTestMethod() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/manufacturing/lab/test-methods/${id}`), onSuccess: invalidate });
}
export function useLabSpecifications(filters: QS = {}) {
  return useInfiniteList<LabSpecification>(manufacturingKeys.labSpecifications(filters), (page, limit) =>
    api.get<Paged<LabSpecification>>(`/manufacturing/lab/specifications${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateLabSpecification() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<LabSpecification>) => api.post<LabSpecification>('/manufacturing/lab/specifications', input), onSuccess: invalidate });
}
export function useUpdateLabSpecification() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<LabSpecification> & { id: string }) => api.patch<LabSpecification>(`/manufacturing/lab/specifications/${id}`, input), onSuccess: invalidate });
}
export function useDeleteLabSpecification() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/manufacturing/lab/specifications/${id}`), onSuccess: invalidate });
}
export function useStabilityStudies(filters: QS = {}) {
  return useInfiniteList<StabilityStudy>(manufacturingKeys.stabilityStudies(filters), (page, limit) =>
    api.get<Paged<StabilityStudy>>(`/manufacturing/lab/stability-studies${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateStabilityStudy() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<StabilityStudy>) => api.post<StabilityStudy>('/manufacturing/lab/stability-studies', input), onSuccess: invalidate });
}
export function useUpdateStabilityStudy() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<StabilityStudy> & { id: string }) => api.patch<StabilityStudy>(`/manufacturing/lab/stability-studies/${id}`, input), onSuccess: invalidate });
}
export function useRetainedSamples(filters: QS = {}) {
  return useInfiniteList<RetainedSample>(manufacturingKeys.retainedSamples(filters), (page, limit) =>
    api.get<Paged<RetainedSample>>(`/manufacturing/lab/retained-samples${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateRetainedSample() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<RetainedSample>) => api.post<RetainedSample>('/manufacturing/lab/retained-samples', input), onSuccess: invalidate });
}
export function useUpdateRetainedSample() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<RetainedSample> & { id: string }) => api.patch<RetainedSample>(`/manufacturing/lab/retained-samples/${id}`, input), onSuccess: invalidate });
}
export function useDisposeRetainedSample() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => api.post(`/manufacturing/lab/retained-samples/${id}/dispose`, { reason }), onSuccess: invalidate });
}

// ── IoT hooks ──────────────────────────────────────────────────────────────────────────

export function useIotDevices(filters: QS = {}) {
  return useInfiniteList<IotDevice>(manufacturingKeys.iotDevices(filters), (page, limit) =>
    api.get<Paged<IotDevice>>(`/manufacturing/iot/devices${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateIotDevice() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<IotDevice>) => api.post<IotDevice>('/manufacturing/iot/devices', input), onSuccess: invalidate });
}
export function useUpdateIotDevice() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<IotDevice> & { id: string }) => api.patch<IotDevice>(`/manufacturing/iot/devices/${id}`, input), onSuccess: invalidate });
}
export function useDeleteIotDevice() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/manufacturing/iot/devices/${id}`), onSuccess: invalidate });
}
export function useIotReadings(deviceId: string, filters: QS = {}) {
  return useInfiniteList<IotReading>(manufacturingKeys.iotReadings(deviceId, filters), (page, limit) =>
    api.get<Paged<IotReading>>(`/manufacturing/iot/devices/${deviceId}/readings${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useIotAlerts(filters: QS = {}) {
  return useInfiniteList<IotAlert>(manufacturingKeys.iotAlerts(filters), (page, limit) =>
    api.get<Paged<IotAlert>>(`/manufacturing/iot/alerts${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useAcknowledgeIotAlert() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.patch(`/manufacturing/iot/alerts/${id}/acknowledge`, {}), onSuccess: invalidate });
}
export function useResolveIotAlert() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.patch(`/manufacturing/iot/alerts/${id}/resolve`, {}), onSuccess: invalidate });
}
export function useIotAlertRules(filters: QS = {}) {
  return useInfiniteList<IotAlertRule>(manufacturingKeys.iotAlertRules(filters), (page, limit) =>
    api.get<Paged<IotAlertRule>>(`/manufacturing/iot/alert-rules${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateIotAlertRule() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<IotAlertRule>) => api.post<IotAlertRule>('/manufacturing/iot/alert-rules', input), onSuccess: invalidate });
}
export function useUpdateIotAlertRule() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<IotAlertRule> & { id: string }) => api.patch<IotAlertRule>(`/manufacturing/iot/alert-rules/${id}`, input), onSuccess: invalidate });
}
export function useDeleteIotAlertRule() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/manufacturing/iot/alert-rules/${id}`), onSuccess: invalidate });
}

// ── Energy hooks ───────────────────────────────────────────────────────────────────────

export function useEnergyMeters(filters: QS = {}) {
  return useInfiniteList<EnergyMeter>(manufacturingKeys.energyMeters(filters), (page, limit) =>
    api.get<Paged<EnergyMeter>>(`/manufacturing/energy/meters${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateEnergyMeter() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<EnergyMeter>) => api.post<EnergyMeter>('/manufacturing/energy/meters', input), onSuccess: invalidate });
}
export function useUpdateEnergyMeter() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<EnergyMeter> & { id: string }) => api.patch<EnergyMeter>(`/manufacturing/energy/meters/${id}`, input), onSuccess: invalidate });
}
export function useDeleteEnergyMeter() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/manufacturing/energy/meters/${id}`), onSuccess: invalidate });
}
export function useEnergyReadings(meterId: string, filters: QS = {}) {
  return useInfiniteList<EnergyReading>(manufacturingKeys.energyReadings(meterId, filters), (page, limit) =>
    api.get<Paged<EnergyReading>>(`/manufacturing/energy/meters/${meterId}/readings${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useAddEnergyReading() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ meterId, ...input }: { meterId: string; value: number; reading_at?: string }) => api.post(`/manufacturing/energy/meters/${meterId}/readings`, input), onSuccess: invalidate });
}
export function useEnergyAllocations(filters: QS = {}) {
  return useInfiniteList<EnergyAllocation>(manufacturingKeys.energyAllocations(filters), (page, limit) =>
    api.get<Paged<EnergyAllocation>>(`/manufacturing/energy/allocations${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateEnergyAllocation() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<EnergyAllocation>) => api.post<EnergyAllocation>('/manufacturing/energy/allocations', input), onSuccess: invalidate });
}
export function useUpdateEnergyAllocation() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<EnergyAllocation> & { id: string }) => api.patch<EnergyAllocation>(`/manufacturing/energy/allocations/${id}`, input), onSuccess: invalidate });
}
export function useGeneratorLogs(filters: QS = {}) {
  return useInfiniteList<GeneratorLog>(manufacturingKeys.generatorLogs(filters), (page, limit) =>
    api.get<Paged<GeneratorLog>>(`/manufacturing/energy/generator-logs${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useAddGeneratorLog() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<GeneratorLog>) => api.post<GeneratorLog>('/manufacturing/energy/generator-logs', input), onSuccess: invalidate });
}
export function useEnergyCostPerUnit(filters: QS = {}) {
  return useQuery({ queryKey: manufacturingKeys.energyCostPerUnit(filters), queryFn: () => api.get(`/manufacturing/energy/reports/cost-per-unit${toQueryString(filters)}`) });
}
export function useEnergySummary(filters: QS = {}) {
  return useQuery({ queryKey: manufacturingKeys.energySummary(filters), queryFn: () => api.get(`/manufacturing/energy/reports/summary${toQueryString(filters)}`) });
}

// ── Compliance hooks ───────────────────────────────────────────────────────────────────

export function useBatchRecords(filters: QS = {}) {
  return useInfiniteList<BatchRecord>(manufacturingKeys.batchRecords(filters), (page, limit) =>
    api.get<Paged<BatchRecord>>(`/manufacturing/compliance/batch-records${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateBatchRecord() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<BatchRecord>) => api.post<BatchRecord>('/manufacturing/compliance/batch-records', input), onSuccess: invalidate });
}
export function useUpdateBatchRecord() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<BatchRecord> & { id: string }) => api.patch<BatchRecord>(`/manufacturing/compliance/batch-records/${id}`, input), onSuccess: invalidate });
}
export function useApproveBatchRecord() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.post(`/manufacturing/compliance/batch-records/${id}/approve`, {}), onSuccess: invalidate });
}
export function useCleaningLogs(filters: QS = {}) {
  return useInfiniteList<CleaningLog>(manufacturingKeys.cleaningLogs(filters), (page, limit) =>
    api.get<Paged<CleaningLog>>(`/manufacturing/compliance/cleaning-logs${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateCleaningLog() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<CleaningLog>) => api.post<CleaningLog>('/manufacturing/compliance/cleaning-logs', input), onSuccess: invalidate });
}
export function useVerifyCleaningLog() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, notes }: { id: string; notes?: string }) => api.post(`/manufacturing/compliance/cleaning-logs/${id}/verify`, { notes }), onSuccess: invalidate });
}
export function useEnvironmentalMonitoring(filters: QS = {}) {
  return useInfiniteList<EnvironmentalReading>(manufacturingKeys.environmentalMonitoring(filters), (page, limit) =>
    api.get<Paged<EnvironmentalReading>>(`/manufacturing/compliance/environmental${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useAddEnvironmentalReading() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<EnvironmentalReading>) => api.post<EnvironmentalReading>('/manufacturing/compliance/environmental', input), onSuccess: invalidate });
}
export function useCalibrationRecords(filters: QS = {}) {
  return useInfiniteList<CalibrationRecord>(manufacturingKeys.calibrationRecords(filters), (page, limit) =>
    api.get<Paged<CalibrationRecord>>(`/manufacturing/compliance/calibration${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateCalibrationRecord() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<CalibrationRecord>) => api.post<CalibrationRecord>('/manufacturing/compliance/calibration', input), onSuccess: invalidate });
}
export function useUpdateCalibrationRecord() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<CalibrationRecord> & { id: string }) => api.patch<CalibrationRecord>(`/manufacturing/compliance/calibration/${id}`, input), onSuccess: invalidate });
}
export function useProductRegistrations(filters: QS = {}) {
  return useInfiniteList<ProductRegistration>(manufacturingKeys.productRegistrations(filters), (page, limit) =>
    api.get<Paged<ProductRegistration>>(`/manufacturing/compliance/registrations${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateProductRegistration() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<ProductRegistration>) => api.post<ProductRegistration>('/manufacturing/compliance/registrations', input), onSuccess: invalidate });
}
export function useUpdateProductRegistration() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<ProductRegistration> & { id: string }) => api.patch<ProductRegistration>(`/manufacturing/compliance/registrations/${id}`, input), onSuccess: invalidate });
}
export function useDeviationLogs(filters: QS = {}) {
  return useInfiniteList<DeviationLog>(manufacturingKeys.deviationLogs(filters), (page, limit) =>
    api.get<Paged<DeviationLog>>(`/manufacturing/compliance/deviations${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateDeviationLog() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<DeviationLog>) => api.post<DeviationLog>('/manufacturing/compliance/deviations', input), onSuccess: invalidate });
}
export function useUpdateDeviationLog() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<DeviationLog> & { id: string }) => api.patch<DeviationLog>(`/manufacturing/compliance/deviations/${id}`, input), onSuccess: invalidate });
}
export function useResolveDeviationLog() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: { id: string; root_cause?: string; corrective_action?: string }) => api.post(`/manufacturing/compliance/deviations/${id}/resolve`, input), onSuccess: invalidate });
}

// ── Standards hooks ────────────────────────────────────────────────────────────────────

export function useProductStandards(filters: QS = {}) {
  return useInfiniteList<ProductStandard>(manufacturingKeys.productStandards(filters), (page, limit) =>
    api.get<Paged<ProductStandard>>(`/manufacturing/standards/product-standards${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateProductStandard() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<ProductStandard>) => api.post<ProductStandard>('/manufacturing/standards/product-standards', input), onSuccess: invalidate });
}
export function useUpdateProductStandard() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<ProductStandard> & { id: string }) => api.patch<ProductStandard>(`/manufacturing/standards/product-standards/${id}`, input), onSuccess: invalidate });
}
export function useDeleteProductStandard() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/manufacturing/standards/product-standards/${id}`), onSuccess: invalidate });
}
export function useEsMarkAuthorizations(filters: QS = {}) {
  return useInfiniteList<EsMarkAuthorization>(manufacturingKeys.esMarkAuthorizations(filters), (page, limit) =>
    api.get<Paged<EsMarkAuthorization>>(`/manufacturing/standards/es-marks${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateEsMarkAuthorization() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<EsMarkAuthorization>) => api.post<EsMarkAuthorization>('/manufacturing/standards/es-marks', input), onSuccess: invalidate });
}
export function useUpdateEsMarkAuthorization() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<EsMarkAuthorization> & { id: string }) => api.patch<EsMarkAuthorization>(`/manufacturing/standards/es-marks/${id}`, input), onSuccess: invalidate });
}
export function useConformityCertificates(filters: QS = {}) {
  return useInfiniteList<ConformityCertificate>(manufacturingKeys.conformityCertificates(filters), (page, limit) =>
    api.get<Paged<ConformityCertificate>>(`/manufacturing/standards/conformity-certificates${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateConformityCertificate() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<ConformityCertificate>) => api.post<ConformityCertificate>('/manufacturing/standards/conformity-certificates', input), onSuccess: invalidate });
}
export function useUpdateConformityCertificate() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<ConformityCertificate> & { id: string }) => api.patch<ConformityCertificate>(`/manufacturing/standards/conformity-certificates/${id}`, input), onSuccess: invalidate });
}
export function useMetrologyRecords(filters: QS = {}) {
  return useInfiniteList<MetrologyRecord>(manufacturingKeys.metrologyRecords(filters), (page, limit) =>
    api.get<Paged<MetrologyRecord>>(`/manufacturing/standards/metrology${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateMetrologyRecord() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<MetrologyRecord>) => api.post<MetrologyRecord>('/manufacturing/standards/metrology', input), onSuccess: invalidate });
}
export function useUpdateMetrologyRecord() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<MetrologyRecord> & { id: string }) => api.patch<MetrologyRecord>(`/manufacturing/standards/metrology/${id}`, input), onSuccess: invalidate });
}
export function useAccreditedLabResults(filters: QS = {}) {
  return useInfiniteList<AccreditedLabResult>(manufacturingKeys.accreditedLabResults(filters), (page, limit) =>
    api.get<Paged<AccreditedLabResult>>(`/manufacturing/standards/lab-results${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateAccreditedLabResult() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<AccreditedLabResult>) => api.post<AccreditedLabResult>('/manufacturing/standards/lab-results', input), onSuccess: invalidate });
}

// ── Trade hooks ────────────────────────────────────────────────────────────────────────

export function useLcAllocations(filters: QS = {}) {
  return useInfiniteList<LcAllocation>(manufacturingKeys.lcAllocations(filters), (page, limit) =>
    api.get<Paged<LcAllocation>>(`/manufacturing/trade/lc-allocations${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateLcAllocation() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<LcAllocation>) => api.post<LcAllocation>('/manufacturing/trade/lc-allocations', input), onSuccess: invalidate });
}
export function useUpdateLcAllocation() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<LcAllocation> & { id: string }) => api.patch<LcAllocation>(`/manufacturing/trade/lc-allocations/${id}`, input), onSuccess: invalidate });
}
export function useDeleteLcAllocation() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/manufacturing/trade/lc-allocations/${id}`), onSuccess: invalidate });
}
export function useCustomsDeclarations(filters: QS = {}) {
  return useInfiniteList<CustomsDeclaration>(manufacturingKeys.customsDeclarations(filters), (page, limit) =>
    api.get<Paged<CustomsDeclaration>>(`/manufacturing/trade/customs${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateCustomsDeclaration() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<CustomsDeclaration>) => api.post<CustomsDeclaration>('/manufacturing/trade/customs', input), onSuccess: invalidate });
}
export function useUpdateCustomsDeclaration() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<CustomsDeclaration> & { id: string }) => api.patch<CustomsDeclaration>(`/manufacturing/trade/customs/${id}`, input), onSuccess: invalidate });
}
export function useDutyDrawbacks(filters: QS = {}) {
  return useInfiniteList<DutyDrawback>(manufacturingKeys.dutyDrawbacks(filters), (page, limit) =>
    api.get<Paged<DutyDrawback>>(`/manufacturing/trade/duty-drawbacks${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateDutyDrawback() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<DutyDrawback>) => api.post<DutyDrawback>('/manufacturing/trade/duty-drawbacks', input), onSuccess: invalidate });
}
export function useUpdateDutyDrawback() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<DutyDrawback> & { id: string }) => api.patch<DutyDrawback>(`/manufacturing/trade/duty-drawbacks/${id}`, input), onSuccess: invalidate });
}
export function useExportPermits(filters: QS = {}) {
  return useInfiniteList<ExportPermit>(manufacturingKeys.exportPermits(filters), (page, limit) =>
    api.get<Paged<ExportPermit>>(`/manufacturing/trade/export-permits${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateExportPermit() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<ExportPermit>) => api.post<ExportPermit>('/manufacturing/trade/export-permits', input), onSuccess: invalidate });
}
export function useUpdateExportPermit() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<ExportPermit> & { id: string }) => api.patch<ExportPermit>(`/manufacturing/trade/export-permits/${id}`, input), onSuccess: invalidate });
}
export function useBuyerCompliance(filters: QS = {}) {
  return useInfiniteList<BuyerCompliance>(manufacturingKeys.buyerCompliance(filters), (page, limit) =>
    api.get<Paged<BuyerCompliance>>(`/manufacturing/trade/buyer-compliance${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateBuyerCompliance() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<BuyerCompliance>) => api.post<BuyerCompliance>('/manufacturing/trade/buyer-compliance', input), onSuccess: invalidate });
}
export function useUpdateBuyerCompliance() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<BuyerCompliance> & { id: string }) => api.patch<BuyerCompliance>(`/manufacturing/trade/buyer-compliance/${id}`, input), onSuccess: invalidate });
}
export function useCoffeeTraceability(filters: QS = {}) {
  return useInfiniteList<CoffeeTraceability>(manufacturingKeys.coffeeTraceability(filters), (page, limit) =>
    api.get<Paged<CoffeeTraceability>>(`/manufacturing/trade/coffee-traceability${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateCoffeeTraceability() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<CoffeeTraceability>) => api.post<CoffeeTraceability>('/manufacturing/trade/coffee-traceability', input), onSuccess: invalidate });
}

// ── Parks hooks ────────────────────────────────────────────────────────────────────────

export function useParkRegistrations(filters: QS = {}) {
  return useInfiniteList<ParkRegistration>(manufacturingKeys.parkRegistrations(filters), (page, limit) =>
    api.get<Paged<ParkRegistration>>(`/manufacturing/parks/registrations${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateParkRegistration() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<ParkRegistration>) => api.post<ParkRegistration>('/manufacturing/parks/registrations', input), onSuccess: invalidate });
}
export function useUpdateParkRegistration() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<ParkRegistration> & { id: string }) => api.patch<ParkRegistration>(`/manufacturing/parks/registrations/${id}`, input), onSuccess: invalidate });
}
export function useParkReports(filters: QS = {}) {
  return useInfiniteList<ParkReport>(manufacturingKeys.parkReports(filters), (page, limit) =>
    api.get<Paged<ParkReport>>(`/manufacturing/parks/reports${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateParkReport() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<ParkReport>) => api.post<ParkReport>('/manufacturing/parks/reports', input), onSuccess: invalidate });
}
export function useUpdateParkReport() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<ParkReport> & { id: string }) => api.patch<ParkReport>(`/manufacturing/parks/reports/${id}`, input), onSuccess: invalidate });
}
export function useSubmitParkReport() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.post(`/manufacturing/parks/reports/${id}/submit`, {}), onSuccess: invalidate });
}
export function useEffluentLogs(filters: QS = {}) {
  return useInfiniteList<EffluentLog>(manufacturingKeys.effluentLogs(filters), (page, limit) =>
    api.get<Paged<EffluentLog>>(`/manufacturing/parks/effluent-logs${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateEffluentLog() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<EffluentLog>) => api.post<EffluentLog>('/manufacturing/parks/effluent-logs', input), onSuccess: invalidate });
}

// ── Excise Stamp hooks ─────────────────────────────────────────────────────────────────

export function useExciseStamps(filters: QS = {}) {
  return useInfiniteList<ExciseStamp>(manufacturingKeys.exciseStamps(filters), (page, limit) =>
    api.get<Paged<ExciseStamp>>(`/manufacturing/excise-stamps${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateExciseStamp() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: { product_id: string; stamp_number: string; stamp_type?: string; mo_id?: string; batch_lot?: string; excise_amount?: number }) => api.post<ExciseStamp>('/manufacturing/excise-stamps', input), onSuccess: invalidate });
}
export function useApplyExciseStamp() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: { id: string; product_id?: string; mo_id?: string; delivery_id?: string }) => api.post(`/manufacturing/excise-stamps/${id}/apply`, input), onSuccess: invalidate });
}
export function useVoidExciseStamp() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, reason }: { id: string; reason: string }) => api.post(`/manufacturing/excise-stamps/${id}/void`, { reason }), onSuccess: invalidate });
}

// ── Excise Removal hooks ──────────────────────────────────────────────────────────────

export function useExciseRemovals(filters: QS = {}) {
  return useInfiniteList<ExciseRemoval>(manufacturingKeys.exciseRemovals(filters), (page, limit) =>
    api.get<Paged<ExciseRemoval>>(`/manufacturing/excise-stamps/removals${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateExciseRemoval() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<ExciseRemoval>) => api.post<ExciseRemoval>('/manufacturing/excise-stamps/removals', input), onSuccess: invalidate });
}

// ── Sector Template hooks ──────────────────────────────────────────────────────────────

export function useSectorTemplates(filters: QS = {}) {
  return useInfiniteList<SectorTemplate>(manufacturingKeys.sectorTemplates(filters), (page, limit) =>
    api.get<Paged<SectorTemplate>>(`/manufacturing/sector-templates${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useCreateSectorTemplate() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<SectorTemplate>) => api.post<SectorTemplate>('/manufacturing/sector-templates', input), onSuccess: invalidate });
}
export function useUpdateSectorTemplate() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: ({ id, ...input }: Partial<SectorTemplate> & { id: string }) => api.patch<SectorTemplate>(`/manufacturing/sector-templates/${id}`, input), onSuccess: invalidate });
}

// ── AI Manufacturing hooks ─────────────────────────────────────────────────────────────

export function useAiPlanningRuns(filters: QS = {}) {
  return useInfiniteList<AiPlanningRun>(manufacturingKeys.aiPlanningRuns(filters), (page, limit) =>
    api.get<Paged<AiPlanningRun>>(`/manufacturing/ai/planning-runs${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useRequestAiPlanningRun() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: { horizon_days?: number; parameters?: Record<string, unknown>; notes?: string }) => api.post<AiPlanningRun>('/manufacturing/ai/planning-runs', input), onSuccess: invalidate });
}
export function useAiPlanningRun(id: string) {
  return useQuery({ queryKey: manufacturingKeys.aiPlanningRun(id), queryFn: () => api.get<AiPlanningRun>(`/manufacturing/ai/planning-runs/${id}`), enabled: !!id });
}
export function useAiQualityAnalyses(filters: QS = {}) {
  return useInfiniteList<AiQualityAnalysis>(manufacturingKeys.aiQualityAnalyses(filters), (page, limit) =>
    api.get<Paged<AiQualityAnalysis>>(`/manufacturing/ai/quality-analyses${toQueryString({ ...filters, page, limit })}`),
  );
}
export function useRequestAiQualityAnalysis() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: { analysis_type?: string; notes?: string; input_data?: Record<string, unknown> }) => api.post<AiQualityAnalysis>('/manufacturing/ai/quality-analyses', input), onSuccess: invalidate });
}
export function useAiQualityAnalysis(id: string) {
  return useQuery({ queryKey: manufacturingKeys.aiQualityAnalysis(id), queryFn: () => api.get<AiQualityAnalysis>(`/manufacturing/ai/quality-analyses/${id}`), enabled: !!id });
}
