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
