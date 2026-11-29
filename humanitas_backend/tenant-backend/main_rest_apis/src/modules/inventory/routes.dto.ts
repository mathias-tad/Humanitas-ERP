import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { DELIVERY_STEPS, RECEPTION_STEPS, STEPS } from './routes.rules';

/** How a warehouse receives and delivers (Odoo warehouse routes). */
export class SetRoutesDto {
  @IsOptional() @IsIn(RECEPTION_STEPS)
  reception_steps?: string;

  @IsOptional() @IsIn(DELIVERY_STEPS)
  delivery_steps?: string;
}

/** When goods arrive in `location_in_id`, store them in `location_out_id` (Odoo putaway rule). */
export class CreatePutawayRuleDto {
  @IsUUID()
  location_in_id!: string;

  @IsUUID()
  location_out_id!: string;

  /** A product rule; leave product and category empty for a rule that takes anything. */
  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsUUID()
  category_id?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000)
  sequence?: number;

  /** The most the target may hold; when full the next rule is used. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(1_000_000_000)
  max_quantity?: number;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

export class UpdatePutawayRuleDto {
  @IsOptional() @IsUUID()
  location_in_id?: string;

  @IsOptional() @IsUUID()
  location_out_id?: string;

  /** null clears it. */
  @IsOptional() @IsUUID()
  product_id?: string | null;

  @IsOptional() @IsUUID()
  category_id?: string | null;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100_000)
  sequence?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(1_000_000_000)
  max_quantity?: number | null;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

export class ListPutawayRulesQueryDto {
  @IsOptional() @IsUUID()
  warehouse_id?: string;

  @IsOptional() @IsUUID()
  location_id?: string;

  @IsOptional() @IsString() @MaxLength(200)
  search?: string;
}

/** Where would this product go if it arrived here? */
export class PutawayPreviewQueryDto {
  @IsUUID()
  product_id!: string;

  @IsUUID()
  location_id!: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(1_000_000_000)
  quantity?: number;
}

/** The operations to do: transfers that are not finished, by step. */
export class ListOperationsQueryDto {
  @IsOptional() @IsIn(STEPS)
  step?: string;

  @IsOptional() @IsIn(['receipt', 'delivery', 'internal', 'return_in', 'return_out'])
  transfer_type?: string;

  @IsOptional() @IsUUID()
  warehouse_id?: string;

  /** ready (default): can be done now; waiting: waits for a step before; all: anything open. */
  @IsOptional() @IsIn(['ready', 'waiting', 'all'])
  show?: string;
}
