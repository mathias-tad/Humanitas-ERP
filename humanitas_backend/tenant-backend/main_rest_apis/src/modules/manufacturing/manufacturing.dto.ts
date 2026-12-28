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
