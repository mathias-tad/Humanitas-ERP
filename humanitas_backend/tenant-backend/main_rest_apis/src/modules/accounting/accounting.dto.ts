import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min,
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
  @IsOptional() @IsIn(['linear', 'degressive']) method?: 'linear' | 'degressive' | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(100) rate?: number | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1200) life_months?: number | null;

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
  @IsOptional() @IsIn(['linear', 'degressive']) method?: 'linear' | 'degressive' | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(100) rate?: number | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1200) life_months?: number | null;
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
  @IsIn(['vat', 'withholding']) kind!: 'vat' | 'withholding';
  @IsOptional() @IsIn(['return', 'purchases']) annex?: 'return' | 'purchases';
}

export class TaxDeclarationsQueryDto {
  @IsOptional() @IsIn(['vat', 'withholding']) kind?: 'vat' | 'withholding';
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
  @IsIn(['vat', 'withholding']) kind!: 'vat' | 'withholding';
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
