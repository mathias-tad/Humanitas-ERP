/**
 * How stock becomes journal entries (Inventory <-> Accounting, stock_account bridge; featureslist
 * §6 and Part B). Perpetual inventory, IAS 2: the inventory account always holds what the stock
 * cost, and every valued stock move moves its value between that account and its counterpart.
 *
 * The value of a move is what the valuation engine recorded for it (FIFO, AVCO or standard; the
 * rows of inventory_valuation_layers keyed by the move): positive when goods come into stock,
 * negative when they leave.
 *
 *   Receipt from a vendor        Dr Inventory              Cr Goods received not yet billed
 *   Return to a vendor           Dr Goods received n. b.   Cr Inventory
 *   Delivery to a customer       Dr Cost of goods sold     Cr Inventory
 *   Return from a customer       Dr Inventory              Cr Cost of goods sold
 *   Adjustment, count, scrap     Dr/Cr Inventory           Cr/Dr Inventory adjustments and scrap
 *   Components to production     Dr Work in progress       Cr Inventory
 *   Finished goods from prod.    Dr Inventory              Cr Work in progress
 *   Between two stock locations  nothing (the value moves with the goods)
 *
 * The vendor bill then debits "Goods received not yet billed" instead of an expense, so the
 * account clears when a receipt is billed at the price it was received at; for products at standard
 * cost the purchase price difference moves the rest to "Purchase price differences".
 */
import { cents, fromCents, type EntryLine } from '../accounting/accounting.rules';
import type { DefaultAccountKey } from '../accounting/chart-template';

export type StockAccounts = Pick<Record<DefaultAccountKey, string>, 'stock_valuation' | 'stock_input' | 'cogs' | 'stock_adjustment' | 'price_difference' | 'wip'>;
export type TransitAccounts = Pick<Record<DefaultAccountKey, string>, 'stock_valuation' | 'goods_in_transit'>;
export type Counterpart = 'stock_input' | 'cogs' | 'stock_adjustment' | 'wip';

/** Location usages that hold stock; every other usage (supplier, customer, inventory, scrap, production, view) is outside it. */
export const STOCK_USAGES = ['internal', 'transit'] as const;
const inStock = (usage: string | null | undefined) => !!usage && (STOCK_USAGES as readonly string[]).includes(usage);

export interface MoveForPosting {
  /** Usage of each side's location; null when the side is empty (outside the company, e.g. a receipt's vendor side). */
  from_usage: string | null;
  to_usage: string | null;
  transfer_type: string | null;
  move_type: string | null;
}

/**
 * The account on the other side of the inventory account, or null when the move stays inside the
 * stock (or never touches it) and posts nothing.
 */
export function counterpartOf(m: MoveForPosting): Counterpart | null {
  const fromStock = inStock(m.from_usage);
  const toStock = inStock(m.to_usage);
  if (fromStock === toStock) return null;
  const outside = fromStock ? m.to_usage : m.from_usage;
  if (outside === 'supplier') return 'stock_input';
  if (outside === 'customer') return 'cogs';
  if (outside === 'production') return 'wip';
  if (!outside) {
    // An empty side: the transfer says who is on the other end.
    const t = m.transfer_type ?? '';
    if (toStock && t === 'receipt') return 'stock_input';
    if (fromStock && t === 'return_out') return 'stock_input';
    if (fromStock && t === 'delivery') return 'cogs';
    if (toStock && t === 'return_in') return 'cogs';
  }
  return 'stock_adjustment';
}

/** Whether a done move changes the stock's value (one side in stock, the other outside). */
export function isValuedMove(m: Pick<MoveForPosting, 'from_usage' | 'to_usage'>): boolean {
  return inStock(m.from_usage) !== inStock(m.to_usage);
}

function line(account: string, amountCents: number, label: string, partner: string | null): EntryLine {
  return amountCents >= 0
    ? { account_id: account, debit: amountCents / 100, credit: 0, label, partner_id: partner }
    : { account_id: account, debit: 0, credit: -amountCents / 100, label, partner_id: partner };
}

/** The entry of one valued move. `value`: positive in, negative out (money, 2 dp after rounding). */
export function moveLines(value: number | string, counterpart: Counterpart, a: StockAccounts, label: string, partner: string | null): EntryLine[] {
  const v = cents(value);
  if (v === 0) return [];
  return [line(a.stock_valuation, v, label, partner), line(a[counterpart], -v, label, partner)];
}

/**
 * Purchase price difference of a receipt at standard cost (inventory_cost_variances, kind
 * purchase_price): positive = paid more than the standard. The receipt credited "goods received"
 * at standard and the bill debits it at the price paid; this moves the difference out of it.
 */
export function priceDifferenceLines(amount: number | string, a: StockAccounts, label: string, partner: string | null): EntryLine[] {
  const v = cents(amount);
  if (v === 0) return [];
  return [line(a.price_difference, v, label, partner), line(a.stock_input, -v, label, partner)];
}

/**
 * Landed-cost variance: the additional cost (freight, insurance, customs) added to the stock
 * value after receipt, from the Purchasing landed-cost tables. The stock's value goes up by the
 * allocated amount.
 *   Dr Inventory (stock_valuation)   Cr the expense/clearing account from the vendor bill line
 * When the vendor bill line has no account, falls back to Goods received not yet billed (stock_input).
 */
export function landedCostLines(amount: number | string, creditAccount: string, defaults: Pick<StockAccounts, 'stock_valuation' | 'stock_input'>, label: string, partner: string | null): EntryLine[] {
  const v = cents(amount);
  if (v === 0) return [];
  return [line(defaults.stock_valuation, v, label, partner), line(creditAccount, -v, label, partner)];
}

/** Opening stock on the day perpetual valuation starts: Dr Inventory, Cr the chosen account. */
export function openingLines(value: number | string, inventoryAccount: string, counterpartAccount: string, label: string): EntryLine[] {
  const v = cents(value);
  if (v === 0) return [];
  return [line(inventoryAccount, v, label, null), line(counterpartAccount, -v, label, null)];
}

/** The ledger's inventory balance against what the valuation says the stock is worth. */
export function valuationCheck(ledgerBalance: number | string, stockValue: number | string) {
  const difference = cents(ledgerBalance) - cents(stockValue);
  return { ledger: fromCents(cents(ledgerBalance)), stock: fromCents(cents(stockValue)), difference: fromCents(difference), matches: difference === 0 };
}

/**
 * Goods in transit: when stock goes into a transit location, its value leaves the main inventory
 * account and sits in Goods in transit until it comes out again.
 *   Into transit:   Dr Goods in transit,  Cr Inventory
 *   Out of transit: Dr Inventory,         Cr Goods in transit
 * `value` is the cost of the goods being transferred (positive = goods shipped out).
 */
export function transitLines(value: number | string, direction: 'ship' | 'receive', a: TransitAccounts, label: string): EntryLine[] {
  const v = cents(value);
  if (v === 0) return [];
  if (direction === 'ship') {
    return [line(a.goods_in_transit, Math.abs(v), label, null), line(a.stock_valuation, -Math.abs(v), label, null)];
  }
  return [line(a.stock_valuation, Math.abs(v), label, null), line(a.goods_in_transit, -Math.abs(v), label, null)];
}

export interface TransitMoveForPosting {
  from_usage: string | null;
  to_usage: string | null;
}

/**
 * Any move into a transit location moves its value to Goods in transit, and any move out of one
 * moves it back, whatever the other side is (another warehouse, a vendor shipping an import, a
 * customer). Together with the usual valuation entry, Goods in transit always equals the value
 * of the stock sitting in transit locations.
 */
export function transitDirection(m: TransitMoveForPosting): 'ship' | 'receive' | null {
  const into = m.to_usage === 'transit';
  const outOf = m.from_usage === 'transit';
  if (into && !outOf) return 'ship';
  if (outOf && !into) return 'receive';
  return null;
}
