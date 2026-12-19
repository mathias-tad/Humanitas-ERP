/**
 * Financial statements (IAS 1 presentation) from account balances, in cents. Pure functions:
 * the reports service reads the balances, these build the sections, subtotals and checks.
 *
 * - Statement of profit or loss: revenue, cost of sales, gross profit, other income, operating
 *   expenses, depreciation, profit for the period. Amounts shown positive on their normal side.
 * - Statement of financial position: current and non-current assets, current and non-current
 *   liabilities, equity with retained earnings of earlier years and profit of the current year.
 *   Assets always equal liabilities plus equity when the ledger is balanced.
 */
import { ACCOUNT_TYPE_LABELS, fromCents, type AccountType } from './accounting.rules';

/** Net debit minus credit, in cents, per account. */
export interface AccountBalance {
  account_id: string | null;
  code: string;
  name: string;
  account_type: string;
  balance: number;
}

export interface StatementLine {
  account_id: string | null;
  code: string;
  name: string;
  amount: string;
  compare?: string;
  /** Set on computed equity lines (retained_earnings, current_year_profit). */
  key?: string;
}

export interface StatementSection {
  key: string;
  label: string;
  lines: StatementLine[];
  total: string;
  compare_total?: string;
}

export interface StatementTotal {
  key: string;
  label: string;
  amount: string;
  compare?: string;
}

const PL_SECTIONS: { key: string; label: string; types: AccountType[]; sign: 1 | -1 }[] = [
  { key: 'revenue', label: 'Revenue', types: ['income'], sign: -1 },
  { key: 'cost_of_sales', label: 'Cost of sales', types: ['expense_direct_cost'], sign: 1 },
  { key: 'other_income', label: 'Other income', types: ['income_other'], sign: -1 },
  { key: 'operating_expenses', label: 'Operating expenses', types: ['expense'], sign: 1 },
  { key: 'depreciation', label: 'Depreciation and amortisation', types: ['expense_depreciation'], sign: 1 },
];

const BS_SECTIONS: { key: string; label: string; types: AccountType[]; sign: 1 | -1 }[] = [
  { key: 'current_assets', label: 'Current assets', types: ['asset_cash', 'asset_receivable', 'asset_current', 'asset_prepayments'], sign: 1 },
  { key: 'non_current_assets', label: 'Non-current assets', types: ['asset_fixed', 'asset_non_current'], sign: 1 },
  { key: 'current_liabilities', label: 'Current liabilities', types: ['liability_payable', 'liability_credit_card', 'liability_current'], sign: -1 },
  { key: 'non_current_liabilities', label: 'Non-current liabilities', types: ['liability_non_current'], sign: -1 },
  { key: 'equity', label: 'Equity', types: ['equity', 'equity_unaffected'], sign: -1 },
];

function byAccount(rows: AccountBalance[]): Map<string, AccountBalance> {
  const m = new Map<string, AccountBalance>();
  for (const r of rows) m.set(r.account_id ?? `${r.account_type}:${r.code}:${r.name}`, r);
  return m;
}

/** Sections with lines for every account that has an amount now or in the comparison. */
function sections(
  defs: typeof PL_SECTIONS,
  current: AccountBalance[],
  compare: AccountBalance[] | null,
  hideZero: boolean,
): { sections: StatementSection[]; totals: Record<string, [number, number]> } {
  const cur = byAccount(current);
  const cmp = compare ? byAccount(compare) : new Map<string, AccountBalance>();
  const keys = [...new Set([...cur.keys(), ...cmp.keys()])];
  const out: StatementSection[] = [];
  const totals: Record<string, [number, number]> = {};
  for (const def of defs) {
    let t = 0;
    let tc = 0;
    const lines: (StatementLine & { _sort: string })[] = [];
    for (const k of keys) {
      const a = cur.get(k) ?? cmp.get(k)!;
      if (!(def.types as string[]).includes(a.account_type)) continue;
      const v = def.sign * (cur.get(k)?.balance ?? 0);
      const vc = def.sign * (cmp.get(k)?.balance ?? 0);
      t += v;
      tc += vc;
      if (hideZero && v === 0 && vc === 0) continue;
      lines.push({
        account_id: a.account_id, code: a.code, name: a.name, amount: fromCents(v),
        ...(compare ? { compare: fromCents(vc) } : {}), _sort: `${a.code}|${a.name}`,
      });
    }
    lines.sort((x, y) => x._sort.localeCompare(y._sort));
    totals[def.key] = [t, tc];
    out.push({
      key: def.key, label: def.label, lines: lines.map(({ _sort, ...l }) => l), total: fromCents(t),
      ...(compare ? { compare_total: fromCents(tc) } : {}),
    });
  }
  return { sections: out, totals };
}

const total = (key: string, label: string, v: [number, number], withCompare: boolean): StatementTotal => ({
  key, label, amount: fromCents(v[0]), ...(withCompare ? { compare: fromCents(v[1]) } : {}),
});

/** Profit for a period in cents from P&L balances (credit-normal income makes it negative of debit-credit). */
export function profitOf(rows: AccountBalance[]): number {
  return -rows
    .filter((r) => r.account_type.startsWith('income') || r.account_type.startsWith('expense'))
    .reduce((s, r) => s + r.balance, 0);
}

export function buildProfitAndLoss(current: AccountBalance[], compare: AccountBalance[] | null, hideZero = true) {
  const withCompare = !!compare;
  const { sections: secs, totals: t } = sections(PL_SECTIONS, current, compare, hideZero);
  const pair = (f: (i: 0 | 1) => number): [number, number] => [f(0), f(1)];
  const gross = pair((i) => t.revenue[i] - t.cost_of_sales[i]);
  const operating = pair((i) => gross[i] + t.other_income[i] - t.operating_expenses[i] - t.depreciation[i]);
  const totals = [
    total('gross_profit', 'Gross profit', gross, withCompare),
    total('profit', 'Profit for the period', operating, withCompare),
  ];
  // The statement's profit must equal the ledger's: every P&L account type is in a section.
  const check = profitOf(current) === operating[0] && (!compare || profitOf(compare) === operating[1]);
  return { sections: secs, totals, consistent: check };
}

/**
 * current/compare: balances from the beginning up to the date for every account.
 * currentYear: P&L balances from the fiscal year start to the date (shown as profit of the year);
 * the rest of the P&L balances (earlier years) become retained earnings.
 */
export function buildBalanceSheet(
  current: { all: AccountBalance[]; currentYear: AccountBalance[] },
  compare: { all: AccountBalance[]; currentYear: AccountBalance[] } | null,
  hideZero = true,
) {
  const withCompare = !!compare;
  const bs = (rows: AccountBalance[]) => rows.filter((r) => !(r.account_type.startsWith('income') || r.account_type.startsWith('expense')) && r.account_type !== 'off_balance');
  const { sections: secs, totals: t } = sections(BS_SECTIONS, bs(current.all), compare ? bs(compare.all) : null, hideZero);
  const yearProfit: [number, number] = [profitOf(current.currentYear), compare ? profitOf(compare.currentYear) : 0];
  const allProfit: [number, number] = [profitOf(current.all), compare ? profitOf(compare.all) : 0];
  const retained: [number, number] = [allProfit[0] - yearProfit[0], allProfit[1] - yearProfit[1]];

  const equity = secs.find((s) => s.key === 'equity')!;
  const extra: [string, string, [number, number]][] = [
    ['retained_earnings', 'Retained earnings (earlier years)', retained],
    ['current_year_profit', 'Profit for the current year', yearProfit],
  ];
  for (const [key, label, v] of extra) {
    if (hideZero && v[0] === 0 && v[1] === 0) continue;
    equity.lines.push({ account_id: null, code: '', name: label, amount: fromCents(v[0]), ...(withCompare ? { compare: fromCents(v[1]) } : {}), key });
  }
  t.equity = [t.equity[0] + retained[0] + yearProfit[0], t.equity[1] + retained[1] + yearProfit[1]];
  equity.total = fromCents(t.equity[0]);
  if (withCompare) equity.compare_total = fromCents(t.equity[1]);

  const pair = (f: (i: 0 | 1) => number): [number, number] => [f(0), f(1)];
  const assets = pair((i) => t.current_assets[i] + t.non_current_assets[i]);
  const liabilities = pair((i) => t.current_liabilities[i] + t.non_current_liabilities[i]);
  const le = pair((i) => liabilities[i] + t.equity[i]);
  const totals = [
    total('total_assets', 'Total assets', assets, withCompare),
    total('total_liabilities', 'Total liabilities', liabilities, withCompare),
    total('total_equity', 'Total equity', t.equity, withCompare),
    total('total_liabilities_equity', 'Total liabilities and equity', le, withCompare),
  ];
  const balanced = assets[0] === le[0] && (!compare || assets[1] === le[1]);
  return { sections: secs, totals, balanced, difference: fromCents(assets[0] - le[0]) };
}

export const statementTypeLabel = (t: string) => ACCOUNT_TYPE_LABELS[t as AccountType] ?? t;
