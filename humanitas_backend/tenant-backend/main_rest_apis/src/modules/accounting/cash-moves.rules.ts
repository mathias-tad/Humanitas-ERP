/**
 * Internal transfers and petty cash (featureslist §5 Treasury): moving money between the bank, cash
 * and mobile money accounts, and paying small costs from a cash box with their receipt.
 */
import type { EntryLine } from './accounting.rules';

export const CASH_MOVE_KINDS = ['transfer', 'expense'] as const;
export type CashMoveKind = (typeof CASH_MOVE_KINDS)[number];
export const CASH_MOVE_KIND_LABELS: Record<CashMoveKind, string> = { transfer: 'Internal transfer', expense: 'Petty cash expense' };

/** Accounts money can be held in and moved between. */
export const MONEY_ACCOUNT_TYPES = ['asset_cash'] as const;
/** Accounts a petty cash expense can be booked to. */
export const EXPENSE_ACCOUNT_TYPES = ['expense', 'expense_direct_cost'] as const;

const cents = (v: unknown) => Math.round((Number(v ?? 0) || 0) * 100);

export interface MoveAccount {
  id: string;
  code: string;
  name: string;
  account_type: string;
  is_active: boolean;
}

export interface CashMoveInput {
  kind: CashMoveKind;
  amount: number | string;
  tax_amount?: number | string | null;
  date: string;
  from: MoveAccount | null;
  to: MoveAccount | null;
}

/** Why the transfer or expense cannot be posted, or null. */
export function cashMoveProblem(i: CashMoveInput): string | null {
  const a = Number(i.amount);
  if (!Number.isFinite(a) || a <= 0) return 'The amount is more than zero';
  if (Math.abs(a * 100 - Math.round(a * 100)) > 1e-6) return 'The amount has at most 2 decimals';
  if (!i.from) return 'Choose the account the money leaves';
  if (!i.to) return i.kind === 'transfer' ? 'Choose the account the money goes to' : 'Choose the expense account';
  if (!i.from.is_active) return `${i.from.code} ${i.from.name} is archived`;
  if (!i.to.is_active) return `${i.to.code} ${i.to.name} is archived`;
  if (!(MONEY_ACCOUNT_TYPES as readonly string[]).includes(i.from.account_type)) return `${i.from.code} ${i.from.name} is not a bank, cash or mobile money account`;
  if (i.kind === 'transfer') {
    if (!(MONEY_ACCOUNT_TYPES as readonly string[]).includes(i.to.account_type)) return `${i.to.code} ${i.to.name} is not a bank, cash or mobile money account`;
    if (i.from.id === i.to.id) return 'The money must go to another account';
    if (cents(i.tax_amount) !== 0) return 'A transfer has no VAT';
  } else {
    if (!(EXPENSE_ACCOUNT_TYPES as readonly string[]).includes(i.to.account_type)) return `${i.to.code} ${i.to.name} is not an expense account`;
    const t = Number(i.tax_amount ?? 0);
    if (!Number.isFinite(t) || t < 0) return 'The VAT cannot be negative';
    if (Math.abs(t * 100 - Math.round(t * 100)) > 1e-6) return 'The VAT has at most 2 decimals';
    if (cents(t) >= cents(a)) return 'The VAT is part of the amount paid, so it is less than the amount';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.date)) return 'The date is not valid';
  return null;
}

/**
 * The entry: a transfer debits the destination and credits the source; an expense debits the
 * expense (net of VAT) and the input VAT account, and credits the cash account with what was paid.
 */
export function cashMoveLines(i: {
  kind: CashMoveKind; amount: number | string; tax_amount?: number | string | null; fromAccountId: string; toAccountId: string;
  vatInputAccountId?: string | null; label: string; partnerId?: string | null;
}): EntryLine[] {
  const total = cents(i.amount);
  const tax = i.kind === 'expense' ? cents(i.tax_amount) : 0;
  const partner = i.partnerId ?? null;
  const lines: EntryLine[] = [{ account_id: i.toAccountId, debit: (total - tax) / 100, credit: 0, label: i.label, partner_id: partner }];
  if (tax > 0) {
    if (!i.vatInputAccountId) throw new Error('The input VAT account is not set (Accounting -> Settings -> Default accounts)');
    lines.push({ account_id: i.vatInputAccountId, debit: tax / 100, credit: 0, label: `VAT: ${i.label}`, partner_id: partner, tax_code: 'VAT15' });
  }
  lines.push({ account_id: i.fromAccountId, debit: 0, credit: total / 100, label: i.label, partner_id: partner });
  return lines;
}

/** A warning when the move leaves the money account below zero (often an opening balance not entered yet), or null. */
export function overdrawnWarning(account: { code: string; name: string }, balanceBefore: number | string, amount: number | string): string | null {
  const after = cents(balanceBefore) - cents(amount);
  if (after >= 0) return null;
  return `${account.code} ${account.name} shows ${(after / 100).toFixed(2)} after this. If it really holds money, enter its opening balance.`;
}

/** VAT included in a price at a rate (15% VAT in Ethiopia): 115 -> 15. */
export function vatIncluded(amount: number | string, ratePercent = 15): number {
  const c = cents(amount);
  return Math.round((c * ratePercent) / (100 + ratePercent)) / 100;
}
