import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);

// ── Enums ───────────────────────────────────────────────────────────────────

export const BOM_TYPES = ['normal', 'kit', 'phantom', 'subcontracting'] as const;
export const MO_STATES = ['draft', 'confirmed', 'progress', 'done', 'cancelled'] as const;
export const MO_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export const WO_STATES = ['pending', 'ready', 'progress', 'done', 'cancelled'] as const;
export const QC_CHECK_TYPES = ['pass_fail', 'measure', 'photo', 'instruction'] as const;
export const QC_RESULTS = ['pending', 'pass', 'fail', 'warning'] as const;
export const SCRAP_STATES = ['draft', 'done'] as const;
export const UNBUILD_STATES = ['draft', 'done'] as const;
export const BOM_LINE_TYPES = ['component', 'byproduct'] as const;
export const CONSUME_LINE_STATES = ['draft', 'assigned', 'done'] as const;

// ── Paged query ─────────────────────────────────────────────────────────────

export class PagedQueryDto {
  [key: string]: unknown;

  @IsOptional() @Transform(({ value }) => (value ? Number(value) : undefined)) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Transform(({ value }) => (value ? Number(value) : undefined)) @IsInt() @Min(1) @Max(500)
  limit?: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(200)
  search?: string;
}

// ── Work Centers ────────────────────────────────────────────────────────────

export class CreateWorkCenterDto {
  @Transform(trim) @IsString() @Length(1, 200)
  name: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(30)
  code?: string;

  @IsOptional() @IsNumber() @Min(0)
  capacity?: number;

  @IsOptional() @IsNumber() @Min(0) @Max(1000)
  time_efficiency?: number;

  @IsOptional() @IsNumber() @Min(0) @Max(100)
  oee_target?: number;

  @IsOptional() @IsNumber() @Min(0)
  cost_per_hour?: number;

  @IsOptional() @IsNumber() @Min(0)
  setup_time?: number;

  @IsOptional() @IsNumber() @Min(0)
  cleanup_time?: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(10)
  color?: string;

  @IsOptional() @IsUUID()
  company_id?: string | null;

  @IsOptional() @IsUUID()
  branch_id?: string | null;
}

export class UpdateWorkCenterDto {
  @IsOptional() @Transform(trim) @IsString() @Length(1, 200)
  name?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(30)
  code?: string;

  @IsOptional() @IsBoolean()
  active?: boolean;

  @IsOptional() @IsNumber() @Min(0)
  capacity?: number;

  @IsOptional() @IsNumber() @Min(0) @Max(1000)
  time_efficiency?: number;

  @IsOptional() @IsNumber() @Min(0) @Max(100)
  oee_target?: number;

  @IsOptional() @IsNumber() @Min(0)
  cost_per_hour?: number;

  @IsOptional() @IsNumber() @Min(0)
  setup_time?: number;

  @IsOptional() @IsNumber() @Min(0)
  cleanup_time?: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(10)
  color?: string;
}

export class ListWorkCentersQueryDto extends PagedQueryDto {
  @IsOptional() @IsBoolean() @Transform(({ value }) => value === 'true' || value === true)
  active_only?: boolean;
}

// ── Bill of Materials ───────────────────────────────────────────────────────

export class BomLineDto {
  @IsUUID()
  product_id: string;

  @IsNumber() @Min(0.0001)
  quantity: number;

  @IsOptional() @IsUUID()
  uom_id?: string;

  @IsOptional() @IsIn(BOM_LINE_TYPES)
  line_type?: string;

  @IsOptional() @IsNumber() @Min(0) @Max(100)
  scrap_rate?: number;

  @IsOptional() @IsNumber() @Min(0) @Max(100)
  cost_share?: number;

  @IsOptional() @IsInt() @Min(0)
  sequence?: number;

  @IsOptional() @IsUUID()
  operation_id?: string;
}

export class BomOperationDto {
  @IsUUID()
  work_center_id: string;

  @Transform(trim) @IsString() @Length(1, 200)
  name: string;

  @IsOptional() @IsInt() @Min(0)
  sequence?: number;

  @IsOptional() @IsNumber() @Min(0)
  duration?: number;

  @IsOptional() @IsNumber() @Min(0)
  duration_per_unit?: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(5000)
  description?: string;
}

export class CreateBomDto {
  @IsUUID()
  product_id: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(60)
  reference?: string;

  @IsOptional() @IsIn(BOM_TYPES)
  bom_type?: string;

  @IsOptional() @IsNumber() @Min(0.0001)
  quantity?: number;

  @IsOptional() @IsUUID()
  uom_id?: string;

  @IsOptional() @IsDateString()
  effective_from?: string;

  @IsOptional() @IsDateString()
  effective_to?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(5000)
  notes?: string;

  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => BomLineDto)
  lines?: BomLineDto[];

  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => BomOperationDto)
  operations?: BomOperationDto[];

  @IsOptional() @IsUUID()
  company_id?: string | null;

  @IsOptional() @IsUUID()
  branch_id?: string | null;
}

export class UpdateBomDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(60)
  reference?: string;

  @IsOptional() @IsIn(BOM_TYPES)
  bom_type?: string;

  @IsOptional() @IsNumber() @Min(0.0001)
  quantity?: number;

  @IsOptional() @IsUUID()
  uom_id?: string;

  @IsOptional() @IsBoolean()
  active?: boolean;

  @IsOptional() @IsBoolean()
  is_current?: boolean;

  @IsOptional() @IsDateString()
  effective_from?: string;

  @IsOptional() @IsDateString()
  effective_to?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(5000)
  notes?: string;

  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => BomLineDto)
  lines?: BomLineDto[];

  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => BomOperationDto)
  operations?: BomOperationDto[];
}

export class ListBomsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsIn(BOM_TYPES)
  bom_type?: string;

  @IsOptional() @IsBoolean() @Transform(({ value }) => value === 'true' || value === true)
  active_only?: boolean;
}

// ── Manufacturing Orders ────────────────────────────────────────────────────

export class CreateManufacturingOrderDto {
  @IsUUID()
  product_id: string;

  @IsOptional() @IsUUID()
  bom_id?: string;

  @IsNumber() @Min(0.0001)
  quantity: number;

  @IsOptional() @IsUUID()
  uom_id?: string;

  @IsOptional() @IsDateString()
  date_planned?: string;

  @IsOptional() @IsDateString()
  date_deadline?: string;

  @IsOptional() @IsIn(MO_PRIORITIES)
  priority?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(200)
  origin?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(60)
  source_model?: string;

  @IsOptional() @IsUUID()
  source_id?: string;

  @IsOptional() @IsUUID()
  lot_id?: string;

  @IsOptional() @IsUUID()
  location_src_id?: string;

  @IsOptional() @IsUUID()
  location_dest_id?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(5000)
  notes?: string;

  @IsOptional() @IsUUID()
  company_id?: string | null;

  @IsOptional() @IsUUID()
  branch_id?: string | null;
}

export class UpdateManufacturingOrderDto {
  @IsOptional() @IsNumber() @Min(0.0001)
  quantity?: number;

  @IsOptional() @IsUUID()
  uom_id?: string;

  @IsOptional() @IsDateString()
  date_planned?: string;

  @IsOptional() @IsDateString()
  date_deadline?: string;

  @IsOptional() @IsIn(MO_PRIORITIES)
  priority?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(200)
  origin?: string;

  @IsOptional() @IsUUID()
  lot_id?: string;

  @IsOptional() @IsUUID()
  location_src_id?: string;

  @IsOptional() @IsUUID()
  location_dest_id?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(5000)
  notes?: string;
}

export class ListManufacturingOrdersQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(MO_STATES)
  state?: string;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsIn(MO_PRIORITIES)
  priority?: string;

  @IsOptional() @IsDateString()
  date_from?: string;

  @IsOptional() @IsDateString()
  date_to?: string;
}

export class ProduceDto {
  @IsNumber() @Min(0.0001)
  quantity: number;

  @IsOptional() @IsUUID()
  lot_id?: string;
}

export class MarkDoneDto {
  @IsOptional() @IsBoolean()
  create_backorder?: boolean;
}

export class SplitManufacturingOrderDto {
  @IsNumber() @Min(0.0001)
  quantity: number;
}

export class MergeManufacturingOrdersDto {
  @IsArray() @IsUUID(undefined, { each: true })
  order_ids: string[];
}

// ── Work Orders ─────────────────────────────────────────────────────────────

export class ListWorkOrdersQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsOptional() @IsUUID()
  work_center_id?: string;

  @IsOptional() @IsIn(WO_STATES)
  state?: string;
}

export class UpdateWorkOrderDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(5000)
  notes?: string;

  @IsOptional() @IsUUID()
  operator_id?: string;
}

// ── Quality Control Points ──────────────────────────────────────────────────

export class CreateQualityControlPointDto {
  @Transform(trim) @IsString() @Length(1, 200)
  name: string;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsUUID()
  work_center_id?: string;

  @IsOptional() @IsUUID()
  operation_id?: string;

  @IsOptional() @IsIn(QC_CHECK_TYPES)
  check_type?: string;

  @IsOptional() @IsNumber()
  measure_min?: number;

  @IsOptional() @IsNumber()
  measure_max?: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(30)
  measure_unit?: string;

  @IsOptional() @IsBoolean()
  is_blocking?: boolean;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(5000)
  instructions?: string;

  @IsOptional() @IsUUID()
  company_id?: string | null;

  @IsOptional() @IsUUID()
  branch_id?: string | null;
}

export class UpdateQualityControlPointDto {
  @IsOptional() @Transform(trim) @IsString() @Length(1, 200)
  name?: string;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsUUID()
  work_center_id?: string;

  @IsOptional() @IsUUID()
  operation_id?: string;

  @IsOptional() @IsIn(QC_CHECK_TYPES)
  check_type?: string;

  @IsOptional() @IsNumber()
  measure_min?: number;

  @IsOptional() @IsNumber()
  measure_max?: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(30)
  measure_unit?: string;

  @IsOptional() @IsBoolean()
  is_blocking?: boolean;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(5000)
  instructions?: string;

  @IsOptional() @IsBoolean()
  active?: boolean;
}

export class ListQualityControlPointsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsUUID()
  work_center_id?: string;

  @IsOptional() @IsBoolean() @Transform(({ value }) => value === 'true' || value === true)
  active_only?: boolean;
}

export class RecordQualityCheckDto {
  @IsUUID()
  control_point_id: string;

  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsOptional() @IsUUID()
  work_order_id?: string;

  @IsIn(QC_RESULTS.filter((r) => r !== 'pending'))
  result: string;

  @IsOptional() @IsNumber()
  measure_value?: number;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(5000)
  notes?: string;

  @IsOptional() @IsUUID()
  lot_id?: string;
}

export class ListQualityChecksQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsOptional() @IsUUID()
  work_order_id?: string;

  @IsOptional() @IsIn(QC_RESULTS)
  result?: string;
}

// ── Scrap Orders ────────────────────────────────────────────────────────────

export class CreateScrapOrderDto {
  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsUUID()
  product_id: string;

  @IsNumber() @Min(0.0001)
  quantity: number;

  @IsOptional() @IsUUID()
  uom_id?: string;

  @IsOptional() @IsUUID()
  lot_id?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(2000)
  reason?: string;

  @IsOptional() @IsUUID()
  location_id?: string;

  @IsOptional() @IsUUID()
  scrap_location_id?: string;

  @IsOptional() @IsUUID()
  company_id?: string | null;

  @IsOptional() @IsUUID()
  branch_id?: string | null;
}

export class ListScrapOrdersQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsOptional() @IsIn(SCRAP_STATES)
  state?: string;
}

// ── Unbuild Orders ──────────────────────────────────────────────────────────

export class CreateUnbuildOrderDto {
  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsUUID()
  product_id: string;

  @IsOptional() @IsUUID()
  bom_id?: string;

  @IsNumber() @Min(0.0001)
  quantity: number;

  @IsOptional() @IsUUID()
  uom_id?: string;

  @IsOptional() @IsUUID()
  lot_id?: string;

  @IsOptional() @IsUUID()
  location_id?: string;

  @IsOptional() @IsUUID()
  company_id?: string | null;

  @IsOptional() @IsUUID()
  branch_id?: string | null;
}

export class ListUnbuildOrdersQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(UNBUILD_STATES)
  state?: string;
}

// ── Settings ────────────────────────────────────────────────────────────────

export class UpdateMrpSettingsDto {
  @IsOptional() @IsBoolean()
  auto_reserve_materials?: boolean;

  @IsOptional() @IsBoolean()
  auto_create_work_orders?: boolean;

  /** Allow producing more than the order's quantity. */
  @IsOptional() @IsBoolean()
  allow_overproduction?: boolean;

  @IsOptional() @IsUUID()
  default_location_src?: string;

  @IsOptional() @IsUUID()
  default_location_dest?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(20)
  mo_numbering_prefix?: string;

  @IsOptional() @IsInt() @Min(1)
  next_mo_number?: number;
}

// ── Reports ─────────────────────────────────────────────────────────────────

export class MrpReportQueryDto {
  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsUUID()
  work_center_id?: string;

  @IsOptional() @IsIn(MO_STATES)
  state?: string;
}

// ── Demand Forecast ───────────────────────────────────────────────────────

export class CreateDemandForecastDto {
  @IsUUID()
  product_id!: string;

  @IsDateString()
  period_start!: string;

  @IsDateString()
  period_end!: string;

  @IsNumber() @Min(0)
  forecast_qty!: number;

  @IsOptional() @IsIn(['manual', 'sales_history', 'sales_orders'])
  source?: string;

  @IsOptional() @IsString() @MaxLength(500)
  notes?: string;
}

export class UpdateDemandForecastDto {
  @IsOptional() @IsNumber() @Min(0)
  forecast_qty?: number;

  @IsOptional() @IsDateString()
  period_start?: string;

  @IsOptional() @IsDateString()
  period_end?: string;

  @IsOptional() @IsString() @MaxLength(500)
  notes?: string;
}

export class DemandForecastQueryDto {
  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @IsInt() @Min(1) @Type(() => Number)
  page?: number;

  @IsOptional() @IsInt() @Min(1) @Max(200) @Type(() => Number)
  limit?: number;
}

// ── MPS (Master Production Schedule) ──────────────────────────────────────

export class MpsQueryDto {
  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @IsInt() @Min(1) @Type(() => Number)
  page?: number;

  @IsOptional() @IsInt() @Min(1) @Max(200) @Type(() => Number)
  limit?: number;
}

export class ComputeMpsDto {
  @IsOptional() @IsArray() @IsUUID(undefined, { each: true })
  product_ids?: string[];

  @IsOptional() @IsDateString()
  horizon_start?: string;

  @IsOptional() @IsDateString()
  horizon_end?: string;

  @IsOptional() @IsIn(['weekly', 'monthly'])
  bucket_size?: string;
}

// ── MRP Run ───────────────────────────────────────────────────────────────

export class RunMrpDto {
  @IsOptional() @IsArray() @IsUUID(undefined, { each: true })
  product_ids?: string[];

  @IsOptional() @IsDateString()
  horizon_end?: string;
}

// ── Planned Orders ────────────────────────────────────────────────────────

export class PlannedOrderQueryDto {
  @IsOptional() @IsUUID()
  run_id?: string;

  @IsOptional() @IsIn(['manufacture', 'purchase'])
  order_type?: string;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsIn(['planned', 'firmed', 'released', 'cancelled'])
  status?: string;

  @IsOptional() @IsInt() @Min(1) @Type(() => Number)
  page?: number;

  @IsOptional() @IsInt() @Min(1) @Max(200) @Type(() => Number)
  limit?: number;
}

export class FirmPlannedOrderDto {
  @IsOptional() @IsNumber() @Min(0.0001)
  quantity?: number;

  @IsOptional() @IsDateString()
  due_date?: string;
}

// ── Scheduling (Stage 3) ─────────────────────────────────────────────────

export class CreateWorkCenterCalendarDto {
  @IsUUID()
  work_center_id!: string;

  @IsInt() @Min(0) @Max(6)
  day_of_week!: number;

  @IsOptional() @IsString() @MaxLength(8)
  start_time?: string;

  @IsOptional() @IsString() @MaxLength(8)
  end_time?: string;

  @IsOptional() @IsNumber() @Min(0) @Max(200)
  capacity_pct?: number;
}

export class UpdateWorkCenterCalendarDto {
  @IsOptional() @IsString() @MaxLength(8)
  start_time?: string;

  @IsOptional() @IsString() @MaxLength(8)
  end_time?: string;

  @IsOptional() @IsNumber() @Min(0) @Max(200)
  capacity_pct?: number;
}

export class ListWorkCenterCalendarsQueryDto {
  @IsUUID()
  work_center_id!: string;
}

export class CreateWorkCenterBlockDto {
  @IsUUID()
  work_center_id!: string;

  @IsDateString()
  block_start!: string;

  @IsDateString()
  block_end!: string;

  @IsOptional() @IsString() @MaxLength(200)
  reason?: string;
}

export class ListWorkCenterBlocksQueryDto {
  @IsUUID()
  work_center_id!: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;
}

export class ScheduleQueryDto {
  @IsOptional() @IsUUID()
  work_center_id?: string;

  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsDateString()
  start!: string;

  @IsDateString()
  end!: string;
}

export class ScheduleMoDto {
  @IsUUID()
  mo_id!: string;

  @IsOptional() @IsIn(['forward', 'backward'])
  direction?: string;

  @IsOptional() @IsDateString()
  anchor_date?: string;
}

export class MoveOperationDto {
  @IsDateString()
  scheduled_start!: string;

  @IsDateString()
  scheduled_end!: string;
}

export class LockOperationDto {
  @IsBoolean()
  locked!: boolean;
}

// ── Labour Tracking (Stage 4) ────────────────────────────────────────────

export class ClockInDto {
  @IsUUID()
  work_order_id!: string;

  @IsOptional() @IsUUID()
  operator_id?: string;

  @IsOptional() @IsNumber() @Min(0)
  hourly_rate?: number;

  @IsOptional() @IsString() @MaxLength(1000)
  notes?: string;
}

export class ClockOutDto {
  @IsOptional() @IsString() @MaxLength(1000)
  notes?: string;
}

export class ListLabourQueryDto {
  @IsOptional() @IsUUID()
  work_order_id?: string;

  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsOptional() @IsUUID()
  operator_id?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @IsInt() @Min(1) @Type(() => Number)
  page?: number;

  @IsOptional() @IsInt() @Min(1) @Max(200) @Type(() => Number)
  limit?: number;
}

export class LabourSummaryQueryDto {
  @IsOptional() @IsUUID()
  operator_id?: string;

  @IsOptional() @IsDateString()
  month?: string;
}

// ── Subcontracting (Stage 5) ─────────────────────────────────────────────

export class CreateSubcontractingOrderDto {
  @IsUUID()
  bom_id!: string;

  @IsUUID()
  product_id!: string;

  @IsUUID()
  vendor_id!: string;

  @IsNumber() @Min(0.0001)
  quantity!: number;

  @IsOptional() @IsNumber() @Min(0)
  unit_cost?: number;

  @IsOptional() @IsDateString()
  date_planned?: string;

  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsOptional() @IsString() @MaxLength(200)
  origin?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class ListSubcontractingOrdersQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(['draft', 'sent', 'received', 'done', 'cancelled'])
  state?: string;

  @IsOptional() @IsUUID()
  vendor_id?: string;

  @IsOptional() @IsUUID()
  product_id?: string;
}

export class ReceiveSubcontractingDto {
  @IsNumber() @Min(0.0001)
  quantity!: number;
}

// ── Stage 6: Advanced Quality ──────────────────────────────────────────────

export class CreateNonConformanceDto {
  @IsIn(['internal', 'supplier', 'customer'])
  nc_type!: string;

  @IsIn(['minor', 'major', 'critical'])
  severity!: string;

  @IsString() @MaxLength(5000)
  description!: string;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsOptional() @IsUUID()
  work_order_id?: string;

  @IsOptional() @IsUUID()
  lot_id?: string;

  @IsOptional() @IsNumber() @Min(0)
  quantity_affected?: number;

  @IsOptional() @IsUUID()
  assigned_to?: string;
}

export class UpdateNonConformanceDto {
  @IsOptional() @IsIn(['draft', 'open', 'investigating', 'resolved', 'closed', 'cancelled'])
  state?: string;

  @IsOptional() @IsIn(['minor', 'major', 'critical'])
  severity?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  root_cause?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  corrective_action?: string;

  @IsOptional() @IsIn(['use_as_is', 'rework', 'scrap', 'return_to_vendor', 'concession'])
  disposition?: string;

  @IsOptional() @IsUUID()
  assigned_to?: string;
}

export class ListNonConformancesQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(['draft', 'open', 'investigating', 'resolved', 'closed', 'cancelled'])
  state?: string;

  @IsOptional() @IsIn(['minor', 'major', 'critical'])
  severity?: string;

  @IsOptional() @IsIn(['internal', 'supplier', 'customer'])
  nc_type?: string;

  @IsOptional() @IsUUID()
  product_id?: string;
}

export class CreateCapaDto {
  @IsIn(['corrective', 'preventive'])
  capa_type!: string;

  @IsIn(['low', 'medium', 'high', 'critical'])
  priority!: string;

  @IsString() @MaxLength(5000)
  description!: string;

  @IsOptional() @IsUUID()
  nc_id?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  action_plan?: string;

  @IsOptional() @IsUUID()
  assigned_to?: string;

  @IsOptional() @IsDateString()
  due_date?: string;
}

export class UpdateCapaDto {
  @IsOptional() @IsIn(['draft', 'open', 'in_progress', 'verification', 'closed', 'cancelled'])
  state?: string;

  @IsOptional() @IsIn(['low', 'medium', 'high', 'critical'])
  priority?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  action_plan?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  verification_notes?: string;

  @IsOptional() @IsUUID()
  assigned_to?: string;

  @IsOptional() @IsDateString()
  due_date?: string;
}

export class ListCapaQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(['draft', 'open', 'in_progress', 'verification', 'closed', 'cancelled'])
  state?: string;

  @IsOptional() @IsIn(['corrective', 'preventive'])
  capa_type?: string;

  @IsOptional() @IsIn(['low', 'medium', 'high', 'critical'])
  priority?: string;

  @IsOptional() @IsUUID()
  nc_id?: string;
}

export class CreateAqlPlanDto {
  @IsString() @MaxLength(200)
  name!: string;

  @IsOptional() @IsIn(['S1', 'S2', 'S3', 'S4', 'I', 'II', 'III'])
  inspection_level?: string;

  @IsOptional() @IsNumber() @Min(0)
  aql_value?: number;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class UpdateAqlPlanDto {
  @IsOptional() @IsString() @MaxLength(200)
  name?: string;

  @IsOptional() @IsIn(['S1', 'S2', 'S3', 'S4', 'I', 'II', 'III'])
  inspection_level?: string;

  @IsOptional() @IsNumber() @Min(0)
  aql_value?: number;

  @IsOptional() @IsBoolean()
  active?: boolean;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class ListAqlPlansQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  active_only?: boolean;
}

export class RecordSpcMeasurementDto {
  @IsUUID()
  control_point_id!: string;

  @IsNumber()
  measured_value!: number;

  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsOptional() @IsUUID()
  work_order_id?: string;

  @IsOptional() @IsUUID()
  lot_id?: string;

  @IsOptional() @IsInt() @Min(1)
  sample_number?: number;
}

export class ListSpcQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  control_point_id?: string;

  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;
}

export class CreateBatchGenealogyDto {
  @IsUUID()
  parent_lot_id!: string;

  @IsUUID()
  child_lot_id!: string;

  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsIn(['consumed', 'produced', 'transferred', 'split', 'merged'])
  link_type!: string;

  @IsOptional() @IsNumber() @Min(0)
  quantity?: number;
}

export class ListBatchGenealogyQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  lot_id?: string;

  @IsOptional() @IsIn(['consumed', 'produced', 'transferred', 'split', 'merged'])
  link_type?: string;
}

// ── Stage 7: Plant Maintenance / CMMS ──────────────────────────────────────

export class CreateEquipmentDto {
  @IsString() @MaxLength(200)
  name!: string;

  @IsOptional() @IsString() @MaxLength(50)
  code?: string;

  @IsOptional() @IsIn(['machine', 'tool', 'vehicle', 'instrument', 'other'])
  category?: string;

  @IsOptional() @IsUUID()
  work_center_id?: string;

  @IsOptional() @IsString() @MaxLength(200)
  location?: string;

  @IsOptional() @IsString() @MaxLength(100)
  serial_number?: string;

  @IsOptional() @IsString() @MaxLength(200)
  manufacturer?: string;

  @IsOptional() @IsString() @MaxLength(200)
  model?: string;

  @IsOptional() @IsDateString()
  purchase_date?: string;

  @IsOptional() @IsDateString()
  warranty_expiry?: string;

  @IsOptional() @IsIn(['low', 'medium', 'high', 'critical'])
  criticality?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class UpdateEquipmentDto {
  @IsOptional() @IsString() @MaxLength(200)
  name?: string;

  @IsOptional() @IsString() @MaxLength(50)
  code?: string;

  @IsOptional() @IsIn(['machine', 'tool', 'vehicle', 'instrument', 'other'])
  category?: string;

  @IsOptional() @IsUUID()
  work_center_id?: string;

  @IsOptional() @IsString() @MaxLength(200)
  location?: string;

  @IsOptional() @IsIn(['operational', 'maintenance', 'broken', 'retired'])
  status?: string;

  @IsOptional() @IsIn(['low', 'medium', 'high', 'critical'])
  criticality?: string;

  @IsOptional() @IsBoolean()
  active?: boolean;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class ListEquipmentQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(['operational', 'maintenance', 'broken', 'retired'])
  status?: string;

  @IsOptional() @IsIn(['machine', 'tool', 'vehicle', 'instrument', 'other'])
  category?: string;

  @IsOptional() @IsUUID()
  work_center_id?: string;

  @IsOptional() @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  active_only?: boolean;
}

export class CreateMaintenanceRequestDto {
  @IsUUID()
  equipment_id!: string;

  @IsIn(['corrective', 'preventive', 'predictive'])
  request_type!: string;

  @IsIn(['low', 'medium', 'high', 'critical'])
  priority!: string;

  @IsString() @MaxLength(5000)
  description!: string;

  @IsOptional() @IsUUID()
  assigned_to?: string;

  @IsOptional() @IsDateString()
  scheduled_date?: string;
}

export class UpdateMaintenanceRequestDto {
  @IsOptional() @IsIn(['draft', 'open', 'in_progress', 'done', 'cancelled'])
  state?: string;

  @IsOptional() @IsIn(['low', 'medium', 'high', 'critical'])
  priority?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  cause?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  resolution?: string;

  @IsOptional() @IsUUID()
  assigned_to?: string;

  @IsOptional() @IsInt() @Min(0)
  duration_minutes?: number;

  @IsOptional() @IsNumber() @Min(0)
  cost?: number;

  @IsOptional() @IsInt() @Min(0)
  downtime_minutes?: number;
}

export class ListMaintenanceRequestsQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(['draft', 'open', 'in_progress', 'done', 'cancelled'])
  state?: string;

  @IsOptional() @IsIn(['corrective', 'preventive', 'predictive'])
  request_type?: string;

  @IsOptional() @IsUUID()
  equipment_id?: string;
}

export class CreatePreventiveScheduleDto {
  @IsString() @MaxLength(200)
  name!: string;

  @IsUUID()
  equipment_id!: string;

  @IsInt() @Min(1)
  frequency_days!: number;

  @IsOptional() @IsInt() @Min(1)
  frequency_hours?: number;

  @IsOptional() @IsString() @MaxLength(5000)
  instructions?: string;
}

export class UpdatePreventiveScheduleDto {
  @IsOptional() @IsString() @MaxLength(200)
  name?: string;

  @IsOptional() @IsInt() @Min(1)
  frequency_days?: number;

  @IsOptional() @IsInt() @Min(1)
  frequency_hours?: number;

  @IsOptional() @IsString() @MaxLength(5000)
  instructions?: string;

  @IsOptional() @IsBoolean()
  active?: boolean;

  @IsOptional() @IsDateString()
  last_performed?: string;
}

export class ListPreventiveSchedulesQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  equipment_id?: string;

  @IsOptional() @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  active_only?: boolean;
}

export class CreateSparePartDto {
  @IsUUID()
  equipment_id!: string;

  @IsUUID()
  product_id!: string;

  @IsOptional() @IsNumber() @Min(0)
  min_quantity?: number;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class RecordOeeSnapshotDto {
  @IsUUID()
  equipment_id!: string;

  @IsDateString()
  snapshot_date!: string;

  @IsNumber() @Min(0) @Max(1)
  availability!: number;

  @IsNumber() @Min(0) @Max(1)
  performance!: number;

  @IsNumber() @Min(0) @Max(1)
  quality_rate!: number;

  @IsOptional() @IsInt() @Min(0)
  planned_time_min?: number;

  @IsOptional() @IsInt() @Min(0)
  actual_run_min?: number;

  @IsOptional() @IsInt() @Min(0)
  total_produced?: number;

  @IsOptional() @IsInt() @Min(0)
  good_produced?: number;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class ListOeeQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  equipment_id?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;
}

// ── Stage 8: PLM — Engineering Change Orders, BoM Versioning, Process Recipes ──

export const ECO_STATES = ['draft', 'in_review', 'approved', 'in_progress', 'done', 'cancelled'] as const;
export const ECO_TYPES = ['bom_change', 'routing_change', 'product_change', 'process_change', 'other'] as const;
export const ECO_LINE_CHANGE_TYPES = ['add_line', 'remove_line', 'modify_line', 'change_field', 'add_step', 'remove_step', 'modify_step'] as const;
export const BOM_VERSION_STATES = ['draft', 'active', 'obsolete'] as const;
export const RECIPE_STATES = ['draft', 'active', 'obsolete'] as const;
export const RECIPE_PARAM_TYPES = ['number', 'text', 'boolean', 'range', 'select'] as const;

export class CreateEcoDto {
  @IsString() @MaxLength(200)
  title!: string;

  @IsOptional() @IsIn(ECO_TYPES as unknown as string[])
  eco_type?: string;

  @IsOptional() @IsIn(['low', 'normal', 'high', 'urgent'])
  priority?: string;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsUUID()
  bom_id?: string;

  @IsOptional() @IsDateString()
  effective_date?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  reason?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  impact_analysis?: string;
}

export class UpdateEcoDto {
  @IsOptional() @IsString() @MaxLength(200)
  title?: string;

  @IsOptional() @IsIn(ECO_STATES as unknown as string[])
  state?: string;

  @IsOptional() @IsIn(['low', 'normal', 'high', 'urgent'])
  priority?: string;

  @IsOptional() @IsDateString()
  effective_date?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  reason?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  impact_analysis?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class ListEcosQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(ECO_STATES as unknown as string[])
  state?: string;

  @IsOptional() @IsIn(ECO_TYPES as unknown as string[])
  eco_type?: string;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsString() @MaxLength(200) @Transform(trim)
  declare search?: string;
}

export class CreateEcoLineDto {
  @IsUUID()
  eco_id!: string;

  @IsIn(ECO_LINE_CHANGE_TYPES as unknown as string[])
  change_type!: string;

  @IsOptional() @IsString() @MaxLength(60)
  target_table?: string;

  @IsOptional() @IsUUID()
  target_id?: string;

  @IsOptional() @IsString() @MaxLength(100)
  field_name?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  old_value?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  new_value?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  description?: string;

  @IsOptional() @IsInt() @Min(0)
  seq?: number;
}

export class CreateBomVersionDto {
  @IsUUID()
  bom_id!: string;

  @IsOptional() @IsUUID()
  eco_id?: string;

  @IsOptional() @IsDateString()
  effective_from?: string;

  @IsOptional() @IsDateString()
  effective_to?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class UpdateBomVersionDto {
  @IsOptional() @IsIn(BOM_VERSION_STATES as unknown as string[])
  state?: string;

  @IsOptional() @IsDateString()
  effective_from?: string;

  @IsOptional() @IsDateString()
  effective_to?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class ListBomVersionsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  bom_id?: string;

  @IsOptional() @IsIn(BOM_VERSION_STATES as unknown as string[])
  state?: string;
}

export class CreateProcessRecipeDto {
  @IsString() @MaxLength(120)
  name!: string;

  @IsUUID()
  bom_id!: string;

  @IsOptional() @IsUUID()
  work_center_id?: string;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;
}

export class UpdateProcessRecipeDto {
  @IsOptional() @IsString() @MaxLength(120)
  name?: string;

  @IsOptional() @IsIn(RECIPE_STATES as unknown as string[])
  state?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class ListProcessRecipesQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  bom_id?: string;

  @IsOptional() @IsUUID()
  work_center_id?: string;

  @IsOptional() @IsIn(RECIPE_STATES as unknown as string[])
  state?: string;

  @IsOptional() @IsString() @MaxLength(200) @Transform(trim)
  declare search?: string;
}

export class CreateRecipeParameterDto {
  @IsUUID()
  recipe_id!: string;

  @IsString() @MaxLength(100)
  param_name!: string;

  @IsOptional() @IsIn(RECIPE_PARAM_TYPES as unknown as string[])
  param_type?: string;

  @IsOptional() @IsString() @MaxLength(500)
  target_value?: string;

  @IsOptional() @IsNumber() @Min(-999999999999)
  min_value?: number;

  @IsOptional() @IsNumber() @Min(-999999999999)
  max_value?: number;

  @IsOptional() @IsString() @MaxLength(30)
  unit?: string;

  @IsOptional() @IsInt() @Min(0)
  seq?: number;

  @IsOptional() @IsBoolean()
  required?: boolean;
}

export class UpdateRecipeParameterDto {
  @IsOptional() @IsString() @MaxLength(100)
  param_name?: string;

  @IsOptional() @IsIn(RECIPE_PARAM_TYPES as unknown as string[])
  param_type?: string;

  @IsOptional() @IsString() @MaxLength(500)
  target_value?: string;

  @IsOptional() @IsNumber() @Min(-999999999999)
  min_value?: number;

  @IsOptional() @IsNumber() @Min(-999999999999)
  max_value?: number;

  @IsOptional() @IsString() @MaxLength(30)
  unit?: string;

  @IsOptional() @IsInt() @Min(0)
  seq?: number;

  @IsOptional() @IsBoolean()
  required?: boolean;
}

// ── Stage 9: Ethiopia-specific manufacturing ──────────────────────────────────

export const CERT_STATUSES = ['draft', 'issued', 'revoked'] as const;
export const LABEL_TYPES = ['product', 'batch', 'shipping', 'warning'] as const;
export const UNIT_CATEGORIES = ['weight', 'volume', 'length', 'area', 'count', 'time'] as const;

export class CreateProductionCertificateDto {
  @IsUUID()
  mo_id!: string;

  @IsUUID()
  product_id!: string;

  @IsDateString()
  production_date!: string;

  @IsNumber() @Min(0)
  quantity!: number;

  @IsOptional() @IsString() @MaxLength(60)
  batch_number?: string;

  @IsOptional() @IsDateString()
  expiry_date?: string;

  @IsOptional() @IsString() @MaxLength(30)
  unit?: string;

  @IsOptional() @IsUUID()
  inspector_id?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class UpdateProductionCertificateDto {
  @IsOptional() @IsIn(CERT_STATUSES as unknown as string[])
  status?: string;

  @IsOptional() @IsDateString()
  expiry_date?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class ListProductionCertificatesQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  mo_id?: string;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsIn(CERT_STATUSES as unknown as string[])
  status?: string;
}

export class CreateLabelTemplateDto {
  @IsString() @MaxLength(120)
  name!: string;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsIn(LABEL_TYPES as unknown as string[])
  label_type?: string;

  @IsOptional() @IsString() @MaxLength(10000)
  content_en?: string;

  @IsOptional() @IsString() @MaxLength(10000)
  content_am?: string;

  @IsOptional() @IsBoolean()
  includes_expiry?: boolean;

  @IsOptional() @IsBoolean()
  includes_batch?: boolean;

  @IsOptional() @IsBoolean()
  includes_origin?: boolean;
}

export class UpdateLabelTemplateDto {
  @IsOptional() @IsString() @MaxLength(120)
  name?: string;

  @IsOptional() @IsString() @MaxLength(10000)
  content_en?: string;

  @IsOptional() @IsString() @MaxLength(10000)
  content_am?: string;

  @IsOptional() @IsBoolean()
  includes_expiry?: boolean;

  @IsOptional() @IsBoolean()
  includes_batch?: boolean;

  @IsOptional() @IsBoolean()
  includes_origin?: boolean;

  @IsOptional() @IsBoolean()
  active?: boolean;
}

export class ListLabelTemplatesQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsIn(LABEL_TYPES as unknown as string[])
  label_type?: string;

  @IsOptional() @IsString() @MaxLength(200) @Transform(trim)
  declare search?: string;
}

export class CreateLocalUnitDto {
  @IsString() @MaxLength(60)
  local_name!: string;

  @IsOptional() @IsString() @MaxLength(60)
  local_name_am?: string;

  @IsString() @MaxLength(10)
  international_code!: string;

  @IsOptional() @IsNumber() @Min(0)
  conversion_factor?: number;

  @IsOptional() @IsIn(UNIT_CATEGORIES as unknown as string[])
  category?: string;
}

export class UpdateLocalUnitDto {
  @IsOptional() @IsString() @MaxLength(60)
  local_name?: string;

  @IsOptional() @IsString() @MaxLength(60)
  local_name_am?: string;

  @IsOptional() @IsString() @MaxLength(10)
  international_code?: string;

  @IsOptional() @IsNumber() @Min(0)
  conversion_factor?: number;

  @IsOptional() @IsIn(UNIT_CATEGORIES as unknown as string[])
  category?: string;

  @IsOptional() @IsBoolean()
  active?: boolean;
}

export class ListLocalUnitsQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(UNIT_CATEGORIES as unknown as string[])
  category?: string;

  @IsOptional() @IsString() @MaxLength(200) @Transform(trim)
  declare search?: string;
}

// ── Machine Down ────────────────────────────────────────────────────────
export class ReportMachineDownDto {
  @IsString() @MaxLength(1000)
  description: string;

  @IsOptional() @IsIn(['low', 'medium', 'high', 'critical'])
  priority?: string;
}

// ══════════════════════════════════════════════════════════════════════════
// §38 COMPLETION DTOs
// ══════════════════════════════════════════════════════════════════════════

// ── Excise Stamps ──────────────────────────────────────────────────────

export const STAMP_TYPES = ['band', 'seal', 'hologram', 'digital'] as const;
export const STAMP_STATUSES = ['available', 'applied', 'used', 'void', 'expired'] as const;

export class CreateExciseStampDto {
  @IsUUID() product_id: string;
  @IsString() @MaxLength(100) stamp_number: string;
  @IsOptional() @IsIn(STAMP_TYPES as unknown as string[]) stamp_type?: string;
  @IsOptional() @IsUUID() mo_id?: string;
  @IsOptional() @IsString() @MaxLength(100) batch_lot?: string;
  @IsOptional() @IsNumber() excise_amount?: number;
}

export class UpdateExciseStampDto {
  @IsOptional() @IsIn(STAMP_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsString() @MaxLength(100) batch_lot?: string;
  @IsOptional() @IsNumber() excise_amount?: number;
}

export class ApplyExciseStampDto {
  @IsOptional() @IsUUID() delivery_transfer_id?: string;
}

export class ListExciseStampsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsUUID() mo_id?: string;
  @IsOptional() @IsIn(STAMP_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsIn(STAMP_TYPES as unknown as string[]) stamp_type?: string;
}

// ── Lab Test Methods ───────────────────────────────────────────────────

export const LAB_METHOD_TYPES = ['chemical', 'physical', 'microbiological', 'sensory', 'environmental'] as const;

export class CreateLabTestMethodDto {
  @IsString() @MaxLength(200) name: string;
  @IsOptional() @IsString() @MaxLength(50) code?: string;
  @IsOptional() @IsIn(LAB_METHOD_TYPES as unknown as string[]) method_type?: string;
  @IsOptional() @IsString() @MaxLength(200) standard_reference?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() equipment_required?: string;
  @IsOptional() @IsString() sample_preparation?: string;
  @IsOptional() @IsString() procedure?: string;
  @IsOptional() @IsString() acceptance_criteria?: string;
  @IsOptional() @IsString() @MaxLength(50) unit_of_measure?: string;
  @IsOptional() @IsNumber() precision_value?: number;
  @IsOptional() @IsBoolean() is_accredited?: boolean;
  @IsOptional() @IsString() @MaxLength(200) accreditation_body?: string;
}

export class UpdateLabTestMethodDto {
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(50) code?: string;
  @IsOptional() @IsIn(LAB_METHOD_TYPES as unknown as string[]) method_type?: string;
  @IsOptional() @IsString() @MaxLength(200) standard_reference?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() equipment_required?: string;
  @IsOptional() @IsString() sample_preparation?: string;
  @IsOptional() @IsString() procedure?: string;
  @IsOptional() @IsString() acceptance_criteria?: string;
  @IsOptional() @IsString() @MaxLength(50) unit_of_measure?: string;
  @IsOptional() @IsNumber() precision_value?: number;
  @IsOptional() @IsBoolean() is_accredited?: boolean;
  @IsOptional() @IsString() @MaxLength(200) accreditation_body?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class ListLabTestMethodsQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(LAB_METHOD_TYPES as unknown as string[]) method_type?: string;
  @IsOptional() @IsString() @MaxLength(200) @Transform(trim) declare search?: string;
}

// ── Lab Specifications ──────────────────────────────────────────────────

export const SPEC_TYPES = ['raw_material', 'in_process', 'finished', 'stability'] as const;

export class CreateLabSpecificationDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsString() @MaxLength(200) name: string;
  @IsOptional() @IsIn(SPEC_TYPES as unknown as string[]) spec_type?: string;
  @IsOptional() @IsUUID() test_method_id?: string;
  @IsString() @MaxLength(200) parameter: string;
  @IsOptional() @IsNumber() min_value?: number;
  @IsOptional() @IsNumber() max_value?: number;
  @IsOptional() @IsNumber() target_value?: number;
  @IsOptional() @IsString() @MaxLength(50) unit?: string;
  @IsOptional() @IsString() @MaxLength(500) text_criteria?: string;
  @IsOptional() @IsBoolean() is_critical?: boolean;
  @IsOptional() @IsDateString() effective_from?: string;
  @IsOptional() @IsDateString() effective_to?: string;
}

export class UpdateLabSpecificationDto {
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsIn(SPEC_TYPES as unknown as string[]) spec_type?: string;
  @IsOptional() @IsUUID() test_method_id?: string;
  @IsOptional() @IsString() @MaxLength(200) parameter?: string;
  @IsOptional() @IsNumber() min_value?: number;
  @IsOptional() @IsNumber() max_value?: number;
  @IsOptional() @IsNumber() target_value?: number;
  @IsOptional() @IsString() @MaxLength(50) unit?: string;
  @IsOptional() @IsString() @MaxLength(500) text_criteria?: string;
  @IsOptional() @IsBoolean() is_critical?: boolean;
  @IsOptional() @IsDateString() effective_from?: string;
  @IsOptional() @IsDateString() effective_to?: string;
}

export class ListLabSpecificationsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsIn(SPEC_TYPES as unknown as string[]) spec_type?: string;
}

// ── Stability Studies ──────────────────────────────────────────────────

export const STUDY_TYPES = ['long_term', 'accelerated', 'intermediate', 'in_use', 'photostability'] as const;
export const STUDY_STATUSES = ['active', 'completed', 'cancelled', 'on_hold'] as const;

export class CreateStabilityStudyDto {
  @IsUUID() product_id: string;
  @IsString() @MaxLength(200) study_name: string;
  @IsOptional() @IsIn(STUDY_TYPES as unknown as string[]) study_type?: string;
  @IsOptional() @IsString() @MaxLength(100) batch_number?: string;
  @IsOptional() @IsString() @MaxLength(200) storage_condition?: string;
  @IsDateString() start_date: string;
  @IsOptional() @IsDateString() end_date?: string;
  @IsOptional() @IsString() @MaxLength(200) protocol_reference?: string;
  @IsOptional() @IsDateString() next_test_date?: string;
}

export class UpdateStabilityStudyDto {
  @IsOptional() @IsString() @MaxLength(200) study_name?: string;
  @IsOptional() @IsIn(STUDY_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsDateString() end_date?: string;
  @IsOptional() @IsString() @MaxLength(200) storage_condition?: string;
  @IsOptional() @IsDateString() next_test_date?: string;
}

export class ListStabilityStudiesQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsIn(STUDY_STATUSES as unknown as string[]) status?: string;
}

export class CreateStabilityResultDto {
  @IsUUID() study_id: string;
  @IsDateString() test_date: string;
  @IsOptional() @IsString() @MaxLength(50) time_point?: string;
  @IsOptional() @IsUUID() test_method_id?: string;
  @IsOptional() @IsString() @MaxLength(200) parameter?: string;
  @IsOptional() @IsNumber() result_value?: number;
  @IsOptional() @IsString() @MaxLength(500) result_text?: string;
  @IsOptional() @IsString() @MaxLength(50) unit?: string;
  @IsOptional() @IsBoolean() passes?: boolean;
  @IsOptional() @IsString() notes?: string;
}

export class ListStabilityResultsQueryDto extends PagedQueryDto {
  @IsUUID() study_id: string;
}

// ── Retained Samples ──────────────────────────────────────────────────

export const SAMPLE_STATUSES = ['stored', 'in_testing', 'consumed', 'disposed', 'expired'] as const;

export class CreateRetainedSampleDto {
  @IsUUID() product_id: string;
  @IsString() @MaxLength(100) batch_number: string;
  @IsOptional() @IsString() @MaxLength(100) lot_number?: string;
  @IsNumber() quantity: number;
  @IsOptional() @IsString() @MaxLength(50) unit?: string;
  @IsOptional() @IsString() @MaxLength(200) storage_location?: string;
  @IsOptional() @IsString() @MaxLength(200) storage_condition?: string;
  @IsDateString() collection_date: string;
  @IsOptional() @IsDateString() expiry_date?: string;
  @IsOptional() @IsInt() retention_period_months?: number;
}

export class UpdateRetainedSampleDto {
  @IsOptional() @IsIn(SAMPLE_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsString() @MaxLength(200) storage_location?: string;
  @IsOptional() @IsString() @MaxLength(200) storage_condition?: string;
  @IsOptional() @IsDateString() disposed_date?: string;
  @IsOptional() @IsString() disposal_reason?: string;
}

export class ListRetainedSamplesQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsIn(SAMPLE_STATUSES as unknown as string[]) status?: string;
}

// ── IoT Devices ────────────────────────────────────────────────────────

export const IOT_DEVICE_TYPES = ['sensor', 'plc', 'meter', 'gateway', 'actuator'] as const;
export const IOT_PROTOCOLS = ['mqtt', 'opcua', 'modbus', 'http', 'custom'] as const;
export const IOT_DEVICE_STATUSES = ['online', 'offline', 'error', 'maintenance'] as const;

export class CreateIotDeviceDto {
  @IsString() @MaxLength(200) name: string;
  @IsOptional() @IsString() @MaxLength(100) device_code?: string;
  @IsOptional() @IsIn(IOT_DEVICE_TYPES as unknown as string[]) device_type?: string;
  @IsOptional() @IsIn(IOT_PROTOCOLS as unknown as string[]) protocol?: string;
  @IsOptional() @IsString() connection_string?: string;
  @IsOptional() @IsUUID() equipment_id?: string;
  @IsOptional() @IsUUID() work_center_id?: string;
  @IsOptional() @IsString() @MaxLength(200) location?: string;
  @IsOptional() @IsInt() @Min(1) polling_interval_seconds?: number;
}

export class UpdateIotDeviceDto {
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsIn(IOT_DEVICE_TYPES as unknown as string[]) device_type?: string;
  @IsOptional() @IsIn(IOT_PROTOCOLS as unknown as string[]) protocol?: string;
  @IsOptional() @IsString() connection_string?: string;
  @IsOptional() @IsIn(IOT_DEVICE_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsInt() @Min(1) polling_interval_seconds?: number;
}

export class ListIotDevicesQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(IOT_DEVICE_TYPES as unknown as string[]) device_type?: string;
  @IsOptional() @IsIn(IOT_DEVICE_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsUUID() equipment_id?: string;
  @IsOptional() @IsUUID() work_center_id?: string;
  @IsOptional() @IsString() @MaxLength(200) @Transform(trim) declare search?: string;
}

export class CreateIotReadingDto {
  @IsUUID() device_id: string;
  @IsString() @MaxLength(100) metric: string;
  @IsOptional() @IsNumber() value?: number;
  @IsOptional() @IsString() @MaxLength(50) unit?: string;
  @IsOptional() @IsString() @MaxLength(500) string_value?: string;
}

export class ListIotReadingsQueryDto extends PagedQueryDto {
  @IsUUID() device_id: string;
  @IsOptional() @IsString() @MaxLength(100) metric?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

export class ListIotAlertsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() device_id?: string;
  @IsOptional() @IsIn(['info', 'warning', 'critical']) severity?: string;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() acknowledged?: boolean;
}

export class CreateIotAlertRuleDto {
  @IsOptional() @IsUUID() device_id?: string;
  @IsString() @MaxLength(100) metric: string;
  @IsIn(['gt', 'gte', 'lt', 'lte', 'eq', 'neq', 'offline']) condition: string;
  @IsOptional() @IsNumber() threshold?: number;
  @IsOptional() @IsIn(['info', 'warning', 'critical']) severity?: string;
  @IsOptional() @IsArray() notify_users?: string[];
}

export class UpdateIotAlertRuleDto {
  @IsOptional() @IsString() @MaxLength(100) metric?: string;
  @IsOptional() @IsIn(['gt', 'gte', 'lt', 'lte', 'eq', 'neq', 'offline']) condition?: string;
  @IsOptional() @IsNumber() threshold?: number;
  @IsOptional() @IsIn(['info', 'warning', 'critical']) severity?: string;
  @IsOptional() @IsArray() notify_users?: string[];
  @IsOptional() @IsBoolean() active?: boolean;
}

export class ListIotAlertRulesQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() device_id?: string;
}

// ── Energy Meters ──────────────────────────────────────────────────────

export const ENERGY_METER_TYPES = ['electricity', 'water', 'steam', 'gas', 'fuel', 'compressed_air', 'other'] as const;

export class CreateEnergyMeterDto {
  @IsString() @MaxLength(200) name: string;
  @IsOptional() @IsString() @MaxLength(100) meter_code?: string;
  @IsIn(ENERGY_METER_TYPES as unknown as string[]) meter_type: string;
  @IsString() @MaxLength(50) unit: string;
  @IsOptional() @IsUUID() work_center_id?: string;
  @IsOptional() @IsString() @MaxLength(200) location?: string;
  @IsOptional() @IsUUID() iot_device_id?: string;
}

export class UpdateEnergyMeterDto {
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(100) meter_code?: string;
  @IsOptional() @IsIn(ENERGY_METER_TYPES as unknown as string[]) meter_type?: string;
  @IsOptional() @IsString() @MaxLength(50) unit?: string;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class ListEnergyMetersQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(ENERGY_METER_TYPES as unknown as string[]) meter_type?: string;
  @IsOptional() @IsUUID() work_center_id?: string;
  @IsOptional() @IsString() @MaxLength(200) @Transform(trim) declare search?: string;
}

export class CreateEnergyReadingDto {
  @IsUUID() meter_id: string;
  @IsDateString() reading_date: string;
  @IsNumber() reading_value: number;
  @IsOptional() @IsNumber() previous_value?: number;
  @IsOptional() @IsNumber() consumption?: number;
  @IsOptional() @IsNumber() cost_per_unit?: number;
  @IsOptional() @IsNumber() total_cost?: number;
  @IsOptional() @IsString() notes?: string;
}

export class ListEnergyReadingsQueryDto extends PagedQueryDto {
  @IsUUID() meter_id: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

export class CreateEnergyAllocationDto {
  @IsDateString() period_start: string;
  @IsDateString() period_end: string;
  @IsUUID() work_center_id: string;
  @IsOptional() @IsUUID() meter_id?: string;
  @IsString() @MaxLength(50) energy_type: string;
  @IsOptional() @IsNumber() consumption?: number;
  @IsOptional() @IsNumber() cost?: number;
  @IsOptional() @IsIn(['direct', 'machine_hours', 'output_units', 'floor_area', 'headcount']) allocation_method?: string;
  @IsOptional() @IsNumber() allocation_factor?: number;
}

export class UpdateEnergyAllocationDto {
  @IsOptional() @IsNumber() consumption?: number;
  @IsOptional() @IsNumber() cost?: number;
  @IsOptional() @IsIn(['direct', 'machine_hours', 'output_units', 'floor_area', 'headcount']) allocation_method?: string;
  @IsOptional() @IsNumber() allocation_factor?: number;
}

export class ListEnergyAllocationsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() work_center_id?: string;
  @IsOptional() @IsDateString() period_start?: string;
  @IsOptional() @IsDateString() period_end?: string;
}

export class CreateGeneratorLogDto {
  @IsOptional() @IsString() @MaxLength(200) generator_name?: string;
  @IsOptional() @IsUUID() work_center_id?: string;
  @IsIn(['start', 'stop', 'fuel_added', 'maintenance']) event_type: string;
  @IsOptional() @IsDateString() event_at?: string;
  @IsOptional() @IsNumber() run_hours?: number;
  @IsOptional() @IsNumber() fuel_litres?: number;
  @IsOptional() @IsNumber() fuel_cost?: number;
  @IsOptional() @IsString() @MaxLength(200) reason?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ListGeneratorLogsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() work_center_id?: string;
  @IsOptional() @IsIn(['start', 'stop', 'fuel_added', 'maintenance']) event_type?: string;
}

// ── EFDA Compliance ────────────────────────────────────────────────────

export const BATCH_RECORD_TYPES = ['production', 'packaging', 'cleaning', 'line_clearance'] as const;
export const BATCH_RECORD_STATUSES = ['draft', 'in_progress', 'review', 'approved', 'rejected'] as const;
export const CLEANING_TYPES = ['routine', 'deep', 'line_clearance', 'sanitization', 'sterilization'] as const;
export const CLEANING_STATUSES = ['pending', 'in_progress', 'completed', 'verified', 'failed'] as const;
export const CLEANING_RESULTS = ['pass', 'fail', 'conditional'] as const;
export const ENV_MONITORING_TYPES = ['temperature', 'humidity', 'particulate', 'microbial', 'differential_pressure'] as const;
export const CALIBRATION_TYPES = ['initial', 'periodic', 'after_repair', 'verification'] as const;
export const CALIBRATION_RESULTS = ['pass', 'fail', 'adjusted'] as const;
export const REGISTRATION_TYPES = ['food', 'drug', 'cosmetic', 'medical_device', 'supplement', 'traditional_medicine'] as const;
export const REGISTRATION_STATUSES = ['pending', 'submitted', 'under_review', 'approved', 'rejected', 'suspended', 'expired', 'renewed'] as const;
export const DEVIATION_SOURCES = ['batch_record', 'cleaning', 'environmental', 'calibration', 'process', 'material'] as const;
export const DEVIATION_SEVERITIES = ['minor', 'major', 'critical'] as const;
export const DEVIATION_STATUSES = ['open', 'investigating', 'resolved', 'closed'] as const;

export class CreateBatchRecordDto {
  @IsOptional() @IsUUID() mo_id?: string;
  @IsString() @MaxLength(100) batch_number: string;
  @IsOptional() @IsUUID() product_id?: string;
  @IsIn(BATCH_RECORD_TYPES as unknown as string[]) record_type: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateBatchRecordDto {
  @IsOptional() @IsIn(BATCH_RECORD_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ListBatchRecordsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() mo_id?: string;
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsIn(BATCH_RECORD_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsIn(BATCH_RECORD_TYPES as unknown as string[]) record_type?: string;
}

export class CreateCleaningLogDto {
  @IsOptional() @IsUUID() equipment_id?: string;
  @IsOptional() @IsUUID() work_center_id?: string;
  @IsIn(CLEANING_TYPES as unknown as string[]) cleaning_type: string;
  @IsOptional() @IsString() @MaxLength(200) product_before?: string;
  @IsOptional() @IsString() @MaxLength(200) product_after?: string;
  @IsDateString() started_at: string;
  @IsOptional() @IsUUID() performed_by?: string;
}

export class UpdateCleaningLogDto {
  @IsOptional() @IsIn(CLEANING_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsDateString() completed_at?: string;
  @IsOptional() @IsIn(CLEANING_RESULTS as unknown as string[]) result?: string;
  @IsOptional() @IsString() @MaxLength(200) swab_result?: string;
  @IsOptional() @IsString() notes?: string;
}

export class VerifyCleaningLogDto {
  @IsIn(CLEANING_RESULTS as unknown as string[]) result: string;
}

export class ListCleaningLogsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() equipment_id?: string;
  @IsOptional() @IsUUID() work_center_id?: string;
  @IsOptional() @IsIn(CLEANING_TYPES as unknown as string[]) cleaning_type?: string;
  @IsOptional() @IsIn(CLEANING_STATUSES as unknown as string[]) status?: string;
}

export class CreateEnvironmentalMonitoringDto {
  @IsString() @MaxLength(200) location: string;
  @IsIn(ENV_MONITORING_TYPES as unknown as string[]) monitoring_type: string;
  @IsOptional() @IsNumber() reading_value?: number;
  @IsOptional() @IsString() @MaxLength(50) unit?: string;
  @IsOptional() @IsNumber() min_limit?: number;
  @IsOptional() @IsNumber() max_limit?: number;
  @IsOptional() @IsIn(['within_limits', 'out_of_limits', 'alert']) result?: string;
  @IsOptional() @IsUUID() iot_device_id?: string;
  @IsOptional() @IsUUID() work_center_id?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ListEnvironmentalMonitoringQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() work_center_id?: string;
  @IsOptional() @IsIn(ENV_MONITORING_TYPES as unknown as string[]) monitoring_type?: string;
  @IsOptional() @IsIn(['within_limits', 'out_of_limits', 'alert']) result?: string;
}

export class CreateCalibrationRecordDto {
  @IsUUID() equipment_id: string;
  @IsIn(CALIBRATION_TYPES as unknown as string[]) calibration_type: string;
  @IsDateString() calibrated_at: string;
  @IsOptional() @IsDateString() next_calibration?: string;
  @IsOptional() @IsUUID() performed_by?: string;
  @IsOptional() @IsString() @MaxLength(200) performed_by_external?: string;
  @IsOptional() @IsString() @MaxLength(200) certificate_number?: string;
  @IsOptional() @IsString() @MaxLength(200) standard_used?: string;
  @IsOptional() @IsString() @MaxLength(200) standard_traceable_to?: string;
  @IsIn(CALIBRATION_RESULTS as unknown as string[]) result: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateCalibrationRecordDto {
  @IsOptional() @IsDateString() next_calibration?: string;
  @IsOptional() @IsString() @MaxLength(200) certificate_number?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ListCalibrationRecordsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() equipment_id?: string;
  @IsOptional() @IsIn(CALIBRATION_RESULTS as unknown as string[]) result?: string;
}

export class CreateProductRegistrationDto {
  @IsUUID() product_id: string;
  @IsIn(REGISTRATION_TYPES as unknown as string[]) registration_type: string;
  @IsOptional() @IsString() @MaxLength(200) registration_number?: string;
  @IsOptional() @IsString() @MaxLength(200) efda_reference?: string;
  @IsOptional() @IsDateString() submitted_at?: string;
  @IsOptional() @IsString() @MaxLength(200) marketing_authorization?: string;
  @IsOptional() @IsString() conditions?: string;
}

export class UpdateProductRegistrationDto {
  @IsOptional() @IsIn(REGISTRATION_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsString() @MaxLength(200) registration_number?: string;
  @IsOptional() @IsString() @MaxLength(200) efda_reference?: string;
  @IsOptional() @IsDateString() approved_at?: string;
  @IsOptional() @IsDateString() expires_at?: string;
  @IsOptional() @IsDateString() renewal_due?: string;
  @IsOptional() @IsString() conditions?: string;
}

export class ListProductRegistrationsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsIn(REGISTRATION_TYPES as unknown as string[]) registration_type?: string;
  @IsOptional() @IsIn(REGISTRATION_STATUSES as unknown as string[]) status?: string;
}

export class CreateDeviationLogDto {
  @IsOptional() @IsIn(DEVIATION_SOURCES as unknown as string[]) source_type?: string;
  @IsOptional() @IsUUID() source_id?: string;
  @IsString() description: string;
  @IsIn(DEVIATION_SEVERITIES as unknown as string[]) severity: string;
  @IsOptional() @IsUUID() capa_id?: string;
}

export class UpdateDeviationLogDto {
  @IsOptional() @IsIn(DEVIATION_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsString() root_cause?: string;
  @IsOptional() @IsString() corrective_action?: string;
  @IsOptional() @IsUUID() capa_id?: string;
}

export class ListDeviationLogsQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(DEVIATION_SOURCES as unknown as string[]) source_type?: string;
  @IsOptional() @IsIn(DEVIATION_SEVERITIES as unknown as string[]) severity?: string;
  @IsOptional() @IsIn(DEVIATION_STATUSES as unknown as string[]) status?: string;
}

// ── IES Standards ──────────────────────────────────────────────────────

export const STANDARD_STATUSES = ['active', 'superseded', 'withdrawn'] as const;
export const ES_MARK_STATUSES = ['pending', 'active', 'suspended', 'expired', 'renewed', 'withdrawn'] as const;
export const CERT_TYPES = ['product', 'system', 'inspection'] as const;
export const CONFORMITY_CERT_STATUSES = ['valid', 'expired', 'suspended', 'withdrawn'] as const;
export const METROLOGY_STATUSES = ['valid', 'expired', 'suspended'] as const;
export const LAB_RESULTS = ['pass', 'fail', 'conditional'] as const;

export class CreateProductStandardDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsUUID() category_id?: string;
  @IsString() @MaxLength(100) standard_number: string;
  @IsOptional() @IsString() @MaxLength(500) standard_title?: string;
  @IsOptional() @IsString() @MaxLength(50) ies_edition?: string;
  @IsOptional() @IsDateString() effective_date?: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateProductStandardDto {
  @IsOptional() @IsString() @MaxLength(500) standard_title?: string;
  @IsOptional() @IsIn(STANDARD_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ListProductStandardsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsUUID() category_id?: string;
  @IsOptional() @IsIn(STANDARD_STATUSES as unknown as string[]) status?: string;
}

export class CreateEsMarkAuthorizationDto {
  @IsUUID() product_id: string;
  @IsOptional() @IsString() @MaxLength(200) authorization_number?: string;
  @IsOptional() @IsDateString() authorized_at?: string;
  @IsOptional() @IsDateString() expires_at?: string;
  @IsOptional() @IsString() scope_description?: string;
  @IsOptional() @IsString() conditions?: string;
}

export class UpdateEsMarkAuthorizationDto {
  @IsOptional() @IsIn(ES_MARK_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsDateString() expires_at?: string;
  @IsOptional() @IsDateString() renewal_due?: string;
  @IsOptional() @IsString() conditions?: string;
}

export class ListEsMarkAuthorizationsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsIn(ES_MARK_STATUSES as unknown as string[]) status?: string;
}

export class CreateConformityCertificateDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsString() @MaxLength(200) certificate_number: string;
  @IsOptional() @IsString() @MaxLength(200) issuing_body?: string;
  @IsIn(CERT_TYPES as unknown as string[]) certificate_type: string;
  @IsDateString() issued_at: string;
  @IsOptional() @IsDateString() expires_at?: string;
  @IsOptional() @IsString() scope_description?: string;
  @IsOptional() @IsUUID() standard_id?: string;
}

export class UpdateConformityCertificateDto {
  @IsOptional() @IsIn(CONFORMITY_CERT_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsDateString() expires_at?: string;
  @IsOptional() @IsString() scope_description?: string;
}

export class ListConformityCertificatesQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsIn(CERT_TYPES as unknown as string[]) certificate_type?: string;
  @IsOptional() @IsIn(CONFORMITY_CERT_STATUSES as unknown as string[]) status?: string;
}

export class CreateMetrologyRecordDto {
  @IsUUID() equipment_id: string;
  @IsOptional() @IsString() @MaxLength(200) instrument_type?: string;
  @IsOptional() @IsString() @MaxLength(200) serial_number?: string;
  @IsOptional() @IsString() @MaxLength(200) calibration_certificate?: string;
  @IsOptional() @IsString() @MaxLength(200) calibrated_by?: string;
  @IsDateString() calibrated_at: string;
  @IsOptional() @IsDateString() valid_until?: string;
  @IsOptional() @IsString() @MaxLength(200) traceable_to?: string;
  @IsOptional() @IsNumber() uncertainty?: number;
  @IsOptional() @IsString() @MaxLength(50) unit?: string;
}

export class UpdateMetrologyRecordDto {
  @IsOptional() @IsIn(METROLOGY_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsDateString() valid_until?: string;
  @IsOptional() @IsString() @MaxLength(200) calibration_certificate?: string;
}

export class ListMetrologyRecordsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() equipment_id?: string;
  @IsOptional() @IsIn(METROLOGY_STATUSES as unknown as string[]) status?: string;
}

export class CreateAccreditedLabResultDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsString() @MaxLength(200) lab_name: string;
  @IsOptional() @IsString() @MaxLength(200) accreditation_number?: string;
  @IsOptional() @IsString() @MaxLength(200) test_report_number?: string;
  @IsDateString() tested_at: string;
  @IsOptional() @IsArray() parameters?: unknown[];
  @IsOptional() @IsIn(LAB_RESULTS as unknown as string[]) overall_result?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsUUID() standard_id?: string;
}

export class UpdateAccreditedLabResultDto {
  @IsOptional() @IsIn(LAB_RESULTS as unknown as string[]) overall_result?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ListAccreditedLabResultsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsIn(LAB_RESULTS as unknown as string[]) overall_result?: string;
}

// ── Import / Export ────────────────────────────────────────────────────

export const LC_STATUSES = ['pending', 'opened', 'partially_used', 'used', 'expired', 'cancelled'] as const;
export const CUSTOMS_TYPES = ['import', 'transit', 'warehouse', 're_export', 'temporary'] as const;
export const CUSTOMS_STATUSES = ['filed', 'under_assessment', 'assessed', 'paid', 'cleared', 'released', 'disputed'] as const;

export const EXPORT_PERMIT_TYPES = ['general', 'specific', 'temporary', 're_export'] as const;
export const EXPORT_PERMIT_STATUSES = ['pending', 'issued', 'used', 'expired', 'cancelled'] as const;
export const DRAWBACK_STATUSES = ['pending', 'submitted', 'approved', 'paid', 'rejected'] as const;
export const COMPLIANCE_TYPES = ['eu_deforestation', 'organic', 'fairtrade', 'rainforest', 'utz', 'global_gap', 'other'] as const;
export const COMPLIANCE_STATUSES = ['active', 'expired', 'suspended', 'withdrawn'] as const;
export const PROCESSING_METHODS = ['washed', 'natural', 'honey', 'semi_washed'] as const;

export class CreateLcAllocationDto {
  @IsString() @MaxLength(200) lc_number: string;
  @IsOptional() @IsString() @MaxLength(200) opening_bank?: string;
  @IsOptional() @IsNumber() amount?: number;
  @IsOptional() @IsString() @MaxLength(10) currency?: string;
  @IsOptional() @IsNumber() forex_rate?: number;
  @IsOptional() @IsNumber() forex_allocated?: number;
  @IsOptional() @IsDateString() allocated_date?: string;
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsUUID() po_id?: string;
  @IsOptional() @IsDateString() expires_at?: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateLcAllocationDto {
  @IsOptional() @IsIn(LC_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsNumber() forex_allocated?: number;
  @IsOptional() @IsNumber() forex_rate?: number;
  @IsOptional() @IsString() notes?: string;
}

export class ListLcAllocationsQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(LC_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsUUID() product_id?: string;
}

export class CreateCustomsDeclarationDto {
  @IsString() @MaxLength(200) declaration_number: string;
  @IsIn(CUSTOMS_TYPES as unknown as string[]) declaration_type: string;
  @IsOptional() @IsString() @MaxLength(200) customs_office?: string;
  @IsOptional() @IsDateString() filed_at?: string;
  @IsOptional() @IsNumber() duty_amount?: number;
  @IsOptional() @IsNumber() vat_amount?: number;
  @IsOptional() @IsNumber() sur_tax?: number;
  @IsOptional() @IsNumber() excise_amount?: number;
  @IsOptional() @IsNumber() withholding?: number;
  @IsOptional() @IsNumber() total_tax?: number;
  @IsOptional() @IsString() @MaxLength(20) hs_code?: string;
  @IsOptional() @IsString() @MaxLength(100) origin_country?: string;
  @IsOptional() @IsUUID() po_id?: string;
  @IsOptional() @IsUUID() lc_id?: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateCustomsDeclarationDto {
  @IsOptional() @IsIn(CUSTOMS_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsDateString() cleared_at?: string;
  @IsOptional() @IsNumber() total_tax?: number;
  @IsOptional() @IsString() notes?: string;
}

export class ListCustomsDeclarationsQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(CUSTOMS_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsIn(CUSTOMS_TYPES as unknown as string[]) declaration_type?: string;
}

export class CreateExportPermitDto {
  @IsString() @MaxLength(200) permit_number: string;
  @IsIn(EXPORT_PERMIT_TYPES as unknown as string[]) permit_type: string;
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsString() @MaxLength(100) destination_country?: string;
  @IsOptional() @IsNumber() quantity?: number;
  @IsOptional() @IsString() @MaxLength(50) unit?: string;
  @IsOptional() @IsNumber() value_fob?: number;
  @IsOptional() @IsString() @MaxLength(10) currency?: string;
  @IsOptional() @IsDateString() issued_at?: string;
  @IsOptional() @IsDateString() expires_at?: string;
  @IsOptional() @IsString() @MaxLength(200) issuing_authority?: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateExportPermitDto {
  @IsOptional() @IsIn(EXPORT_PERMIT_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsDateString() expires_at?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ListExportPermitsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsIn(EXPORT_PERMIT_STATUSES as unknown as string[]) status?: string;
}

export class CreateDutyDrawbackDto {
  @IsOptional() @IsString() @MaxLength(200) application_number?: string;
  @IsOptional() @IsUUID() export_permit_id?: string;
  @IsOptional() @IsUUID() mo_id?: string;
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsUUID() imported_material_id?: string;
  @IsOptional() @IsNumber() duty_paid?: number;
  @IsOptional() @IsNumber() drawback_amount?: number;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateDutyDrawbackDto {
  @IsOptional() @IsIn(DRAWBACK_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsString() @MaxLength(200) voucher_number?: string;
  @IsOptional() @IsDateString() approved_at?: string;
  @IsOptional() @IsDateString() paid_at?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ListDutyDrawbacksQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() export_permit_id?: string;
  @IsOptional() @IsIn(DRAWBACK_STATUSES as unknown as string[]) status?: string;
}

export class CreateBuyerComplianceDto {
  @IsString() @MaxLength(200) buyer_name: string;
  @IsOptional() @IsString() @MaxLength(100) buyer_country?: string;
  @IsIn(COMPLIANCE_TYPES as unknown as string[]) compliance_type: string;
  @IsOptional() @IsString() @MaxLength(200) certificate_number?: string;
  @IsOptional() @IsDateString() valid_from?: string;
  @IsOptional() @IsDateString() valid_until?: string;
  @IsOptional() @IsString() @MaxLength(200) audited_by?: string;
  @IsOptional() @IsDateString() last_audit_date?: string;
  @IsOptional() @IsDateString() next_audit_date?: string;
}

export class UpdateBuyerComplianceDto {
  @IsOptional() @IsIn(COMPLIANCE_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsDateString() valid_until?: string;
  @IsOptional() @IsDateString() next_audit_date?: string;
  @IsOptional() @IsString() @MaxLength(200) audited_by?: string;
}

export class ListBuyerComplianceQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(COMPLIANCE_TYPES as unknown as string[]) compliance_type?: string;
  @IsOptional() @IsIn(COMPLIANCE_STATUSES as unknown as string[]) status?: string;
}

export class CreateCoffeeTraceabilityDto {
  [key: string]: unknown;
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsUUID() mo_id?: string;
  @IsOptional() @IsString() @MaxLength(50) ecx_grade?: string;
  @IsOptional() @IsString() @MaxLength(200) washing_station?: string;
  @IsOptional() @IsString() @MaxLength(200) farm_name?: string;
  @IsOptional() @IsString() @MaxLength(200) farm_region?: string;
  @IsOptional() @IsString() @MaxLength(100) farm_geolocation?: string;
  @IsOptional() @IsInt() altitude_meters?: number;
  @IsOptional() @IsString() @MaxLength(50) harvest_season?: string;
  @IsOptional() @IsIn(PROCESSING_METHODS as unknown as string[]) processing_method?: string;
  @IsOptional() @IsArray() certification?: unknown[];
  @IsOptional() @IsBoolean() eu_ddr_compliant?: boolean;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateCoffeeTraceabilityDto {
  @IsOptional() @IsString() @MaxLength(50) ecx_grade?: string;
  @IsOptional() @IsString() @MaxLength(200) washing_station?: string;
  @IsOptional() @IsIn(PROCESSING_METHODS as unknown as string[]) processing_method?: string;
  @IsOptional() @IsBoolean() eu_ddr_compliant?: boolean;
  @IsOptional() @IsString() notes?: string;
}

export class ListCoffeeTraceabilityQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsIn(PROCESSING_METHODS as unknown as string[]) processing_method?: string;
}

// ── Industrial Park ────────────────────────────────────────────────────

export const PARK_TYPES = ['industrial', 'agro_processing', 'ict', 'textile', 'integrated'] as const;
export const PARK_STATUSES = ['active', 'suspended', 'terminated'] as const;
export const PARK_REPORT_TYPES = ['production', 'employment', 'export', 'utility', 'environmental', 'investment'] as const;
export const PARK_REPORT_STATUSES = ['draft', 'submitted', 'accepted', 'returned'] as const;
export const EFFLUENT_TYPES = ['wastewater', 'air_emission', 'solid_waste', 'hazardous', 'noise'] as const;

export class CreateParkRegistrationDto {
  @IsString() @MaxLength(200) park_name: string;
  @IsOptional() @IsIn(PARK_TYPES as unknown as string[]) park_type?: string;
  @IsOptional() @IsString() @MaxLength(200) tenant_registration_number?: string;
  @IsOptional() @IsString() @MaxLength(100) shed_number?: string;
  @IsOptional() @IsDateString() lease_start?: string;
  @IsOptional() @IsDateString() lease_end?: string;
  @IsOptional() @IsString() @MaxLength(200) investment_permit_number?: string;
  @IsOptional() @IsString() @MaxLength(200) sector?: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateParkRegistrationDto {
  @IsOptional() @IsIn(PARK_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsDateString() lease_end?: string;
  @IsOptional() @IsString() notes?: string;
}

export class ListParkRegistrationsQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(PARK_STATUSES as unknown as string[]) status?: string;
  @IsOptional() @IsIn(PARK_TYPES as unknown as string[]) park_type?: string;
}

export class CreateParkReportDto {
  [key: string]: unknown;
  @IsUUID() park_id: string;
  @IsIn(PARK_REPORT_TYPES as unknown as string[]) report_type: string;
  @IsDateString() period_start: string;
  @IsDateString() period_end: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateParkReportDto {
  [key: string]: unknown;
  @IsOptional() @IsString() notes?: string;
}

export class ListParkReportsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() park_id?: string;
  @IsOptional() @IsIn(PARK_REPORT_TYPES as unknown as string[]) report_type?: string;
  @IsOptional() @IsIn(PARK_REPORT_STATUSES as unknown as string[]) status?: string;
}

export class CreateEffluentLogDto {
  [key: string]: unknown;
  @IsOptional() @IsUUID() park_id?: string;
  @IsOptional() @IsUUID() work_center_id?: string;
  @IsDateString() log_date: string;
  @IsIn(EFFLUENT_TYPES as unknown as string[]) effluent_type: string;
  @IsOptional() @IsString() @MaxLength(200) parameter?: string;
  @IsOptional() @IsNumber() measured_value?: number;
  @IsOptional() @IsString() @MaxLength(50) unit?: string;
  @IsOptional() @IsNumber() permitted_limit?: number;
  @IsOptional() @IsBoolean() compliant?: boolean;
  @IsOptional() @IsString() notes?: string;
}

export class ListEffluentLogsQueryDto extends PagedQueryDto {
  @IsOptional() @IsUUID() park_id?: string;
  @IsOptional() @IsUUID() work_center_id?: string;
  @IsOptional() @IsIn(EFFLUENT_TYPES as unknown as string[]) effluent_type?: string;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() compliant?: boolean;
}

// ── Sector Templates ───────────────────────────────────────────────────

export class ListSectorTemplatesQueryDto extends PagedQueryDto {
  @IsOptional() @IsString() @MaxLength(200) @Transform(trim) declare search?: string;
}

// ── AI Planning / Quality ──────────────────────────────────────────────

export const AI_PLANNING_TYPES = ['schedule_suggestion', 'capacity_analysis', 'material_forecast'] as const;
export const AI_QUALITY_TYPES = ['anomaly_detection', 'capa_draft', 'sop_qa', 'trend_analysis'] as const;
export const AI_RUN_STATUSES = ['pending', 'running', 'completed', 'failed'] as const;

export class CreateAiPlanningRunDto {
  @IsIn(AI_PLANNING_TYPES as unknown as string[]) run_type: string;
  @IsOptional() parameters?: Record<string, unknown>;
}

export class ListAiPlanningRunsQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(AI_PLANNING_TYPES as unknown as string[]) run_type?: string;
  @IsOptional() @IsIn(AI_RUN_STATUSES as unknown as string[]) status?: string;
}

export class CreateAiQualityAnalysisDto {
  @IsIn(AI_QUALITY_TYPES as unknown as string[]) analysis_type: string;
  @IsOptional() input_data?: Record<string, unknown>;
}

export class ListAiQualityAnalysesQueryDto extends PagedQueryDto {
  @IsOptional() @IsIn(AI_QUALITY_TYPES as unknown as string[]) analysis_type?: string;
  @IsOptional() @IsIn(AI_RUN_STATUSES as unknown as string[]) status?: string;
}
