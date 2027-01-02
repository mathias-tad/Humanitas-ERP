import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min,
  ValidateNested,
} from 'class-validator';
import { ACCOUNT_TYPES, JOURNAL_TYPES } from './accounting.rules';

export class SetupAccountingDto {
  /** The company to set up; omit for the chart every company shares. */
  @IsOptional() @IsUUID()
  company_id?: string;

  /** Documents from this date on are posted (earlier ones stay out of the ledger). */
  @IsOptional() @IsDateString()
  start_date?: string;
}

export class UpdateSettingsDto {
  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsDateString()
  start_date?: string;

  /** Nothing can be posted on or before this date; null unlocks. */
  @IsOptional() @IsDateString()
  lock_date?: string | null;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(12)
  fiscal_year_end_month?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(31)
  fiscal_year_end_day?: number;

  /** Post documents from other modules automatically. */
  @IsOptional() @IsBoolean()
  auto_post?: boolean;

  /** manual (stock not posted) or perpetual (valued stock moves post to the inventory account). */
  @IsOptional() @IsIn(['manual', 'perpetual'])
  inventory_valuation?: 'manual' | 'perpetual';

  /** Stock moves and vendor bills from this date on follow the perpetual rules. */
  @IsOptional() @IsDateString()
  inventory_valuation_start?: string;

  /** Aggregate POS orders into one journal entry per day (Z-report) instead of per-order posting. */
  @IsOptional() @IsBoolean()
  pos_daily_summary?: boolean;

}

export class UpdateDefaultsDto {
  @IsOptional() @IsUUID()
  company_id?: string;

  /** key -> account id (receivable, payable, income, vat_output ...). */
  @IsObject()
  defaults!: Record<string, string>;
}

export class ListAccountsQueryDto {
  @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @IsOptional() @IsIn(ACCOUNT_TYPES)
  account_type?: string;

  @IsOptional() @IsIn(['active', 'archived', 'all'])
  active?: 'active' | 'archived' | 'all';
}

export class CreateAccountDto {
  @IsString() @MaxLength(20)
  code!: string;

  @IsString() @MaxLength(200)
  name!: string;

  @IsIn(ACCOUNT_TYPES)
  account_type!: string;

  @IsOptional() @IsBoolean()
  reconcile?: boolean;

  @IsOptional() @IsString() @MaxLength(2000)
  note?: string;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsUUID()
  parent_id?: string | null;
}

export class UpdateAccountDto {
  @IsOptional() @IsString() @MaxLength(20)
  code?: string;

  @IsOptional() @IsString() @MaxLength(200)
  name?: string;

  @IsOptional() @IsIn(ACCOUNT_TYPES)
  account_type?: string;

  @IsOptional() @IsBoolean()
  reconcile?: boolean;

  @IsOptional() @IsString() @MaxLength(2000)
  note?: string;

  /** false archives the account (it keeps its entries). */
  @IsOptional() @IsBoolean()
  is_active?: boolean;

  @IsOptional() @IsUUID()
  parent_id?: string | null;
}

export class CreateJournalDto {
  @IsString() @MaxLength(10)
  code!: string;

  @IsString() @MaxLength(100)
  name!: string;

  @IsIn(JOURNAL_TYPES)
  journal_type!: string;

  @IsOptional() @IsUUID()
  default_account_id?: string;

  @IsOptional() @IsUUID()
  company_id?: string;
}

export class UpdateJournalDto {
  @IsOptional() @IsString() @MaxLength(100)
  name?: string;

  @IsOptional() @IsUUID()
  default_account_id?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

export class EntryLineDto {
  @IsUUID()
  account_id!: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  debit?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  credit?: number;

  @IsOptional() @IsString() @MaxLength(300)
  label?: string;

  @IsOptional() @IsUUID()
  partner_id?: string;
}

export class CreateEntryDto {
  @IsUUID()
  journal_id!: string;

  @IsDateString()
  entry_date!: string;

  @IsOptional() @IsString() @MaxLength(300)
  ref?: string;

  @IsOptional() @IsUUID()
  partner_id?: string;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsUUID()
  branch_id?: string;

  @ValidateNested({ each: true }) @Type(() => EntryLineDto) @ArrayMinSize(1) @ArrayMaxSize(500)
  lines!: EntryLineDto[];
}

export class UpdateEntryDto {
  @IsOptional() @IsDateString()
  entry_date?: string;

  @IsOptional() @IsString() @MaxLength(300)
  ref?: string;

  @IsOptional() @IsUUID()
  partner_id?: string;

  @IsOptional() @ValidateNested({ each: true }) @Type(() => EntryLineDto) @ArrayMinSize(1) @ArrayMaxSize(500)
  lines?: EntryLineDto[];
}

export class ReverseEntryDto {
  /** The reversal's date (default today; the first open day when locked). */
  @IsOptional() @IsDateString()
  date?: string;

  @IsOptional() @IsString() @MaxLength(200)
  reason?: string;
}

export class ListEntriesQueryDto {
  @IsOptional() @IsIn(['draft', 'posted'])
  state?: string;

  @IsOptional() @IsUUID()
  journal_id?: string;

  @IsOptional() @IsUUID()
  partner_id?: string;

  @IsOptional() @IsUUID()
  account_id?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @IsString() @MaxLength(40)
  source_model?: string;

  @IsOptional() @IsUUID()
  source_id?: string;

  @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;
}

export class ReportRangeQueryDto {
  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsIn(['true', 'false'])
  hide_zero?: string;

  @IsOptional() @IsUUID()
  partner_id?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500)
  limit?: number;
}

export class PartnerBalancesQueryDto {
  @IsOptional() @IsIn(['receivable', 'payable'])
  kind?: string;

  @IsOptional() @IsDateString()
  as_of?: string;
}

export class SettingsQueryDto {
  @IsOptional() @IsUUID()
  company_id?: string;
}

export class ProfitLossQueryDto {
  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @IsDateString()
  compare_from?: string;

  @IsOptional() @IsDateString()
  compare_to?: string;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsIn(['true', 'false'])
  hide_zero?: string;
}

export class BalanceSheetQueryDto {
  @IsOptional() @IsDateString()
  as_of?: string;

  @IsOptional() @IsDateString()
  compare_as_of?: string;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsIn(['true', 'false'])
  hide_zero?: string;
}

// ── Bank reconciliation ─────────────────────────────────────────────────────────────

export class BankStatementsQueryDto {
  @IsOptional() @IsUUID()
  journal_id?: string;

  @IsOptional() @IsIn(['open', 'confirmed'])
  state?: string;
}

export class CreateBankStatementDto {
  @IsUUID()
  journal_id!: string;

  @IsOptional() @IsDateString()
  date?: string;

  @IsOptional() @IsString() @MaxLength(80)
  name?: string;

  /** Defaults to the end balance of the journal's previous statement. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(-999_999_999_999) @Max(999_999_999_999)
  balance_start?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(-999_999_999_999) @Max(999_999_999_999)
  balance_end?: number;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

export class UpdateBankStatementDto {
  @IsOptional() @IsString() @MaxLength(80)
  name?: string;

  @IsOptional() @IsDateString()
  date?: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(-999_999_999_999) @Max(999_999_999_999)
  balance_start?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(-999_999_999_999) @Max(999_999_999_999)
  balance_end?: number;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string | null;
}

export class BankStatementLineDto {
  @IsDateString()
  date!: string;

  @IsString() @MaxLength(300)
  label!: string;

  @IsOptional() @IsString() @MaxLength(120)
  ref?: string | null;

  @IsOptional() @IsString() @MaxLength(200)
  partner_name?: string | null;

  @IsOptional() @IsUUID()
  partner_id?: string | null;

  /** + money in, - money out. */
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(-999_999_999_999) @Max(999_999_999_999)
  amount!: number;
}

export class UpdateBankStatementLineDto {
  @IsOptional() @IsDateString()
  date?: string;

  @IsOptional() @IsString() @MaxLength(300)
  label?: string;

  @IsOptional() @IsString() @MaxLength(120)
  ref?: string | null;

  @IsOptional() @IsString() @MaxLength(200)
  partner_name?: string | null;

  @IsOptional() @IsUUID()
  partner_id?: string | null;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(-999_999_999_999) @Max(999_999_999_999)
  amount?: number;
}

export class CsvMappingDto {
  @IsOptional() @IsString() @MaxLength(80) date?: string;
  @IsOptional() @IsString() @MaxLength(80) label?: string;
  @IsOptional() @IsString() @MaxLength(80) ref?: string;
  @IsOptional() @IsString() @MaxLength(80) partner?: string;
  @IsOptional() @IsString() @MaxLength(80) amount?: string;
  @IsOptional() @IsString() @MaxLength(80) credit?: string;
  @IsOptional() @IsString() @MaxLength(80) debit?: string;
}

export class ImportBankStatementDto {
  /** The bank's CSV export as text (up to 2 MB). */
  @IsString() @MaxLength(2_000_000)
  csv!: string;

  @IsOptional() @ValidateNested() @Type(() => CsvMappingDto)
  mapping?: CsvMappingDto;

  /** Set the end balance to start + lines after the import (default true). */
  @IsOptional() @IsBoolean()
  update_end_balance?: boolean;
}

export class ReconcileLineDto {
  @IsOptional() @IsUUID('all', { each: true }) @ArrayMaxSize(200)
  item_ids?: string[];

  /** Account for what the items leave of the line (bank fee, interest); required when they do not add up. */
  @IsOptional() @IsUUID()
  write_off_account_id?: string | null;

  @IsOptional() @IsString() @MaxLength(300)
  write_off_label?: string | null;
}

export class BankCandidatesQueryDto {
  @IsOptional() @IsString() @MaxLength(100)
  q?: string;
}

export class BankReportQueryDto {
  @IsOptional() @IsDateString()
  as_of?: string;
}

export class ImportOfxDto {
  @IsString() @MaxLength(5_000_000)
  ofx!: string;
  @IsOptional() @IsBoolean()
  update_end_balance?: boolean;
}

export class ImportCamtDto {
  @IsString() @MaxLength(5_000_000)
  xml!: string;
  @IsOptional() @IsBoolean()
  update_end_balance?: boolean;
}

export class CreateReconciliationRuleDto {
  @IsString() @MaxLength(200) name!: string;
  @IsOptional() @IsUUID() journal_id?: string;
  @IsOptional() @IsString() @MaxLength(300) match_label?: string;
  @IsOptional() @IsString() @MaxLength(120) match_ref?: string;
  @IsOptional() @IsString() @MaxLength(200) match_partner?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) match_amount_min?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) match_amount_max?: number;
  @IsUUID() account_id!: string;
  @IsOptional() @IsString() @MaxLength(300) label?: string;
  @IsOptional() @IsBoolean() is_write_off?: boolean;
}

export class UpdateReconciliationRuleDto {
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsUUID() journal_id?: string | null;
  @IsOptional() @IsString() @MaxLength(300) match_label?: string | null;
  @IsOptional() @IsString() @MaxLength(120) match_ref?: string | null;
  @IsOptional() @IsString() @MaxLength(200) match_partner?: string | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) match_amount_min?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) match_amount_max?: number | null;
  @IsOptional() @IsUUID() account_id?: string;
  @IsOptional() @IsString() @MaxLength(300) label?: string;
  @IsOptional() @IsBoolean() is_write_off?: boolean;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class ReconciliationRulesQueryDto {
  @IsOptional() @IsUUID() journal_id?: string;
  @IsOptional() @IsIn(['true', 'false', 'all']) active?: string;
}

// ── Fixed assets ─────────────────────────────────────────────────────────────────

export class AssetCategoryDto {
  @IsString() @MaxLength(120)
  name!: string;

  @IsIn(['linear', 'degressive'])
  method!: 'linear' | 'degressive';

  /** Yearly rate in percent. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(100)
  rate?: number | null;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1200)
  life_months?: number | null;

  @IsUUID() asset_account_id!: string;
  @IsUUID() depreciation_account_id!: string;
  @IsUUID() expense_account_id!: string;

  @IsOptional() @IsUUID()
  journal_id?: string | null;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

export class UpdateAssetCategoryDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsIn(['linear', 'degressive']) method?: 'linear' | 'degressive';
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(100) rate?: number | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1200) life_months?: number | null;
  @IsOptional() @IsUUID() asset_account_id?: string;
  @IsOptional() @IsUUID() depreciation_account_id?: string;
  @IsOptional() @IsUUID() expense_account_id?: string;
  @IsOptional() @IsUUID() journal_id?: string | null;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class AssetDto {
  @IsString() @MaxLength(200)
  name!: string;

  @IsUUID()
  category_id!: string;

  @IsDateString()
  acquisition_date!: string;

  /** Defaults to the month of acquisition. */
  @IsOptional() @IsDateString()
  depreciation_start?: string | null;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999_999_999_999)
  cost!: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  salvage_value?: number | null;

  /** Depreciation done before the asset entered these books. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  opening_depreciation?: number | null;

  /** Default: the category's. */
  @IsOptional() @IsIn(['linear', 'degressive', 'units_of_production']) method?: 'linear' | 'degressive' | 'units_of_production' | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(100) rate?: number | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1200) life_months?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) total_units?: number | null;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) quantity?: number | null;
  @IsOptional() @IsString() @MaxLength(120) serial_number?: string | null;
  @IsOptional() @IsString() @MaxLength(200) location?: string | null;
  @IsOptional() @IsUUID() custodian_id?: string | null;
  @IsOptional() @IsString() @MaxLength(200) custodian_name?: string | null;
  @IsOptional() @IsDateString() warranty_until?: string | null;
  @IsOptional() @IsUUID() partner_id?: string | null;

  /** Not from a vendor bill: the account it was paid from (bank, payable, opening equity); the acquisition is posted on confirm. */
  @IsOptional() @IsUUID() counterpart_account_id?: string | null;

  @IsOptional() @IsString() @MaxLength(4000) notes?: string | null;
}

export class UpdateAssetDto {
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsUUID() category_id?: string;
  @IsOptional() @IsDateString() acquisition_date?: string;
  @IsOptional() @IsDateString() depreciation_start?: string | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999_999_999_999) cost?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999) salvage_value?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999) opening_depreciation?: number | null;
  @IsOptional() @IsIn(['linear', 'degressive', 'units_of_production']) method?: 'linear' | 'degressive' | 'units_of_production' | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(100) rate?: number | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1200) life_months?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) total_units?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) quantity?: number | null;
  @IsOptional() @IsString() @MaxLength(120) serial_number?: string | null;
  @IsOptional() @IsString() @MaxLength(200) location?: string | null;
  @IsOptional() @IsUUID() custodian_id?: string | null;
  @IsOptional() @IsString() @MaxLength(200) custodian_name?: string | null;
  @IsOptional() @IsDateString() warranty_until?: string | null;
  @IsOptional() @IsUUID() partner_id?: string | null;
  @IsOptional() @IsUUID() counterpart_account_id?: string | null;
  @IsOptional() @IsString() @MaxLength(4000) notes?: string | null;
}

export class AssetsQueryDto {
  @IsOptional() @IsIn(['draft', 'running', 'closed', 'disposed', 'cancelled', 'active']) state?: string;
  @IsOptional() @IsUUID() category_id?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

export class AssetFromBillLineDto {
  @IsUUID() bill_line_id!: string;
  @IsUUID() category_id!: string;
  @IsOptional() @IsString() @MaxLength(200) name?: string | null;
  @IsOptional() @IsDateString() depreciation_start?: string | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) salvage_value?: number | null;
}

export class PostDepreciationDto {
  /** Post the months that end on or before this date (default today). */
  @IsOptional() @IsDateString() up_to?: string | null;
  @IsOptional() @IsUUID('all', { each: true }) @ArrayMaxSize(1000) asset_ids?: string[] | null;
}

export class DisposeAssetDto {
  @IsDateString() date!: string;
  @IsIn(['sale', 'scrap']) type!: 'sale' | 'scrap';
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999) sale_amount?: number | null;
  /** Where the sale money went (bank, cash, receivable). */
  @IsOptional() @IsUUID() proceeds_account_id?: string | null;
  @IsOptional() @IsString() @MaxLength(4000) notes?: string | null;
}

export class AssetReportQueryDto {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

export class AssetLookupQueryDto {
  @IsString() @MaxLength(120) code!: string;
}

export class AssetBillLinesQueryDto {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}

export class RevalueAssetDto {
  @IsDateString() date!: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999_999_999_999) new_cost!: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999) new_salvage?: number | null;
  @IsIn(['revaluation', 'impairment']) kind!: 'revaluation' | 'impairment';
  @IsOptional() @IsString() @MaxLength(500) reason?: string | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999) recoverable_amount?: number | null;
}

export class ImpairmentTestDto {
  @IsDateString() date!: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999) recoverable_amount!: number;
  @IsOptional() @IsString() @MaxLength(500) reason?: string | null;
}

export class AssetUnitsDto {
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) units!: number;
  @IsDateString() date!: string;
}

export class CreateMaintenanceDto {
  @IsDateString() date!: string;
  @IsString() @MaxLength(500) description!: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999) cost?: number;
  @IsOptional() @IsString() @MaxLength(200) vendor?: string | null;
  @IsIn(['preventive', 'corrective', 'upgrade']) kind!: string;
  @IsOptional() @IsDateString() next_date?: string | null;
  @IsOptional() @IsString() @MaxLength(4000) notes?: string | null;
}

export class MaintenanceQueryDto {
  @IsOptional() @IsUUID() asset_id?: string;
  @IsOptional() @IsIn(['preventive', 'corrective', 'upgrade']) kind?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Tax declarations ─────────────────────────────────────────────────────────────

const MONEY = { maxDecimalPlaces: 2 } as const;

export class TaxPeriodQueryDto {
  @IsDateString() from!: string;
  @IsDateString() to!: string;
}

export class TaxDocumentsQueryDto extends TaxPeriodQueryDto {
  @IsString() @MaxLength(40) key!: string;
}

export class TaxExportQueryDto extends TaxPeriodQueryDto {
  @IsIn(['vat', 'withholding', 'tot', 'excise', 'profit_tax']) kind!: 'vat' | 'withholding' | 'tot' | 'excise' | 'profit_tax';
  @IsOptional() @IsIn(['return', 'purchases']) annex?: 'return' | 'purchases';
}

export class TaxDeclarationsQueryDto {
  @IsOptional() @IsIn(['vat', 'withholding', 'tot', 'excise', 'profit_tax']) kind?: 'vat' | 'withholding' | 'tot' | 'excise' | 'profit_tax';
  @IsOptional() @Type(() => Number) @IsInt() @Min(2000) @Max(2200) year?: number;
}

/** Typed-in lines of a VAT return (imports come from customs declarations, not from bills). */
export class VatAdjustmentsDto {
  @IsOptional() @Type(() => Number) @IsNumber(MONEY) @Min(0) @Max(999_999_999_999) import_base?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber(MONEY) @Min(0) @Max(999_999_999_999) import_vat?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber(MONEY) @Min(-999_999_999_999) @Max(999_999_999_999) other_output_vat?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber(MONEY) @Min(-999_999_999_999) @Max(999_999_999_999) other_input_vat?: number | null;
}

export class TaxDeclarationDto {
  @IsIn(['vat', 'withholding', 'tot', 'excise', 'profit_tax']) kind!: 'vat' | 'withholding' | 'tot' | 'excise' | 'profit_tax';
  @IsDateString() period_from!: string;
  @IsDateString() period_to!: string;
  @IsOptional() @IsString() @MaxLength(60) period_label?: string | null;
  @IsOptional() @ValidateNested() @Type(() => VatAdjustmentsDto) adjustments?: VatAdjustmentsDto | null;
  /** Only used for the first VAT return made here (no filed return before it). */
  @IsOptional() @Type(() => Number) @IsNumber(MONEY) @Min(0) @Max(999_999_999_999) credit_brought_forward?: number | null;
  @IsOptional() @IsString() @MaxLength(120) reference?: string | null;
  @IsOptional() @IsString() @MaxLength(4000) notes?: string | null;
}

export class FileTaxDeclarationDto {
  /** The MoR acknowledgement or receipt number. */
  @IsOptional() @IsString() @MaxLength(120) reference?: string | null;
  /** VAT: post the entry clearing input VAT and VAT withheld by customers against VAT payable. */
  @IsOptional() @IsBoolean() settle?: boolean;
}

// ── Fiscal periods ──────────────────────────────────────────────────────────

export class ListFiscalPeriodsQueryDto {
  @IsOptional() @IsIn(['open', 'closed', 'all']) state?: 'open' | 'closed' | 'all';
  @IsOptional() @IsUUID() company_id?: string;
}

export class CreateFiscalPeriodDto {
  @IsString() @MaxLength(40) name!: string;
  @IsDateString() date_from!: string;
  @IsDateString() date_to!: string;
}

export class CloseFiscalPeriodDto {}

// ── Recurring entries ───────────────────────────────────────────────────────

const FREQUENCIES = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly'] as const;

export class RecurringLineDto {
  @IsUUID() account_id!: string;
  @IsOptional() @IsString() @MaxLength(300) label?: string;
  @IsOptional() @IsUUID() partner_id?: string;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) debit?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) credit?: number;
}

export class CreateRecurringEntryDto {
  @IsString() @MaxLength(200) name!: string;
  @IsUUID() journal_id!: string;
  @IsOptional() @IsString() @MaxLength(300) ref?: string;
  @IsOptional() @IsUUID() partner_id?: string;
  @IsIn(FREQUENCIES) frequency!: string;
  @IsDateString() next_date!: string;
  @IsOptional() @IsDateString() end_date?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(9999) remaining?: number | null;
  @ValidateNested({ each: true }) @Type(() => RecurringLineDto) @ArrayMinSize(2) @ArrayMaxSize(500) lines!: RecurringLineDto[];
}

export class UpdateRecurringEntryDto {
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsUUID() journal_id?: string;
  @IsOptional() @IsString() @MaxLength(300) ref?: string;
  @IsOptional() @IsUUID() partner_id?: string | null;
  @IsOptional() @IsIn(FREQUENCIES) frequency?: string;
  @IsOptional() @IsDateString() next_date?: string;
  @IsOptional() @IsDateString() end_date?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(9999) remaining?: number | null;
  @IsOptional() @IsBoolean() is_active?: boolean;
  @IsOptional() @ValidateNested({ each: true }) @Type(() => RecurringLineDto) @ArrayMinSize(2) @ArrayMaxSize(500) lines?: RecurringLineDto[];
}

export class ListRecurringQueryDto {
  @IsOptional() @IsIn(['true', 'false', 'all']) active?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Audit log ───────────────────────────────────────────────────────────────

export class AuditLogQueryDto {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsString() @MaxLength(60) action?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

// ── Multi-currency ─────────────────────────────────────────────────────────

export class FxRevaluationDto {
  @IsDateString() date!: string;
  @IsDateString() rate_date!: string;
}

export class FxRevaluationsQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

export class CreatePaymentTermDto {
  @IsString() @MaxLength(120) name!: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(3650) due_days!: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) discount_days?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(100) discount_percent?: number | null;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class UpdatePaymentTermDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) due_days?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650) discount_days?: number | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(100) discount_percent?: number | null;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class PaymentTermsQueryDto {
  @IsOptional() @IsIn(['true', 'false', 'all']) active?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}

// ── Analytic accounting ────────────────────────────────────────────────────

export class CreateAnalyticPlanDto {
  @IsString() @MaxLength(120) name!: string;
}

export class UpdateAnalyticPlanDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class AnalyticPlansQueryDto {
  @IsOptional() @IsIn(['true', 'false', 'all']) active?: string;
}

export class CreateAnalyticAccountDto {
  @IsUUID() plan_id!: string;
  @IsOptional() @IsString() @MaxLength(20) code?: string;
  @IsString() @MaxLength(200) name!: string;
  @IsOptional() @IsUUID() partner_id?: string;
}

export class UpdateAnalyticAccountDto {
  @IsOptional() @IsString() @MaxLength(20) code?: string;
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsUUID() partner_id?: string | null;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class AnalyticAccountsQueryDto {
  @IsOptional() @IsUUID() plan_id?: string;
  @IsOptional() @IsIn(['true', 'false', 'all']) active?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

export class CreateBudgetDto {
  @IsString() @MaxLength(200) name!: string;
  @IsDateString() date_from!: string;
  @IsDateString() date_to!: string;
  @IsOptional() @IsUUID() analytic_id?: string;
}

export class UpdateBudgetDto {
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsDateString() date_from?: string;
  @IsOptional() @IsDateString() date_to?: string;
  @IsOptional() @IsUUID() analytic_id?: string | null;
  @IsOptional() @IsIn(['draft', 'confirmed', 'done', 'cancelled']) state?: string;
}

export class BudgetLineDto {
  @IsUUID() account_id!: string;
  @IsOptional() @IsUUID() analytic_id?: string;
  @IsDateString() date_from!: string;
  @IsDateString() date_to!: string;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(-999_999_999_999) @Max(999_999_999_999) planned_amount!: number;
}

export class SetBudgetLinesDto {
  @ValidateNested({ each: true }) @Type(() => BudgetLineDto) @ArrayMinSize(1) @ArrayMaxSize(1000) lines!: BudgetLineDto[];
}

export class BudgetsQueryDto {
  @IsOptional() @IsIn(['draft', 'confirmed', 'done', 'cancelled', 'all']) state?: string;
  @IsOptional() @IsUUID() analytic_id?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

export class BudgetVsActualQueryDto {
  @IsOptional() @IsUUID() budget_id?: string;
  @IsOptional() @IsUUID() analytic_id?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

// ── Bridge: payroll mapping ────────────────────────────────────────────────

export class CreatePayrollMappingDto {
  @IsString() @MaxLength(60) component_key!: string;
  @IsString() @MaxLength(200) component_label!: string;
  @IsUUID() debit_account_id!: string;
  @IsUUID() credit_account_id!: string;
  @IsOptional() @IsString() @MaxLength(10) journal_code?: string;
}

export class UpdatePayrollMappingDto {
  @IsOptional() @IsString() @MaxLength(200) component_label?: string;
  @IsOptional() @IsUUID() debit_account_id?: string;
  @IsOptional() @IsUUID() credit_account_id?: string;
  @IsOptional() @IsString() @MaxLength(10) journal_code?: string;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class PayrollMappingsQueryDto {
  @IsOptional() @IsIn(['true', 'false', 'all']) active?: string;
}

// ── Financial reports (Python calc service) ─────────────────────────────

export class FinancialReportQueryDto {
  @IsOptional() @IsDateString() date_from?: string;
  @IsDateString() date_to!: string;
}

export class EbitdaQueryDto extends FinancialReportQueryDto {
  @IsOptional() @IsArray() @IsString({ each: true }) depreciation_account_codes?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) amortization_account_codes?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) interest_account_codes?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) tax_account_codes?: string[];
}

export class ConsolidatedQueryDto {
  @IsDateString() date_to!: string;
}

export class EliminationsQueryDto {
  @IsOptional() @IsDateString() date_from?: string;
  @IsDateString() date_to!: string;
}

// ── IFRS reporting framework ────────────────────────────────────────────

const FRAMEWORKS = ['IFRS', 'LOCAL_GAAP', 'US_GAAP'] as const;
const STATEMENTS = ['balance_sheet', 'income_statement', 'cash_flow', 'equity_changes', 'notes'] as const;

export class SetFrameworkDto {
  @IsIn(FRAMEWORKS) framework!: string;
  @IsOptional() @IsDateString() effective_from?: string;
  @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}

export class CreateStatementLineDto {
  @IsIn(STATEMENTS) statement!: string;
  @IsString() @MaxLength(20) code!: string;
  @IsString() @MaxLength(200) name!: string;
  @IsOptional() @IsUUID() parent_id?: string;
  @IsOptional() @IsString() @MaxLength(60) section?: string;
  @IsOptional() @IsInt() @Min(0) @Max(999) sequence?: number;
  @IsOptional() @IsBoolean() is_total?: boolean;
  @IsOptional() @IsIn([-1, 1]) sign?: number;
}

export class UpdateStatementLineDto {
  @IsOptional() @IsString() @MaxLength(20) code?: string;
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsUUID() parent_id?: string;
  @IsOptional() @IsString() @MaxLength(60) section?: string;
  @IsOptional() @IsInt() @Min(0) @Max(999) sequence?: number;
  @IsOptional() @IsBoolean() is_total?: boolean;
  @IsOptional() @IsIn([-1, 1]) sign?: number;
}

export class StatementLinesQueryDto {
  @IsIn(STATEMENTS) statement!: string;
}

export class SetMappingsDto {
  @IsArray() @IsUUID('4', { each: true }) account_ids!: string[];
}

export class MappingsQueryDto {
  @IsOptional() @IsUUID() statement_line_id?: string;
}

export class GenerateStatementQueryDto {
  @IsIn(STATEMENTS) statement!: string;
  @IsOptional() @IsDateString() date_from?: string;
  @IsDateString() date_to!: string;
}

export class CreateNoteDto {
  @IsIn(STATEMENTS) statement!: string;
  @IsOptional() @IsUUID() statement_line_id?: string;
  @IsDateString() period_from!: string;
  @IsDateString() period_to!: string;
  @IsString() @MaxLength(300) title!: string;
  @IsOptional() @IsString() body?: string;
  @IsOptional() @IsInt() @Min(0) @Max(999) sequence?: number;
}

export class UpdateNoteDto {
  @IsOptional() @IsString() @MaxLength(300) title?: string;
  @IsOptional() @IsString() body?: string;
  @IsOptional() @IsInt() @Min(0) @Max(999) sequence?: number;
}

export class NotesQueryDto {
  @IsIn(STATEMENTS) statement!: string;
  @IsOptional() @IsDateString() period_from?: string;
  @IsOptional() @IsDateString() period_to?: string;
}

// ── Fleet bridge mappings ───────────────────────────────────────────────

export class FleetMappingsQueryDto {
  @IsOptional() @IsIn(['true', 'false', 'all']) active?: string;
}

export class CreateFleetMappingDto {
  @IsString() @MaxLength(60) cost_type!: string;
  @IsString() @MaxLength(200) cost_label!: string;
  @IsUUID() debit_account_id!: string;
  @IsUUID() credit_account_id!: string;
  @IsOptional() @IsString() @MaxLength(10) journal_code?: string;
}

export class UpdateFleetMappingDto {
  @IsOptional() @IsString() @MaxLength(200) cost_label?: string;
  @IsOptional() @IsUUID() debit_account_id?: string;
  @IsOptional() @IsUUID() credit_account_id?: string;
  @IsOptional() @IsString() @MaxLength(10) journal_code?: string;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

// ── Salary payment confirmation ─────────────────────────────────────────

export class ConfirmSalaryPaymentDto {
  @IsDateString() date!: string;
  @IsOptional() @IsUUID() bank_account_id?: string;
}

