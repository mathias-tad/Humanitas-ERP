/**
 * Bank reconciliation rules (featureslist §6), pure: statement import (CSV), matching suggestions and
 * the arithmetic of a match. The service reads and writes; these decide.
 *
 * Signs: a statement line is + when money comes into the account and - when it goes out; a journal
 * item on the bank account counts debit - credit, so a customer payment (Dr bank) matches a +
 * line and a vendor payment (Cr bank) a - line.
 */
import { cents, fromCents } from './accounting.rules';

// ── CSV import ─────────────────────────────────────────────────────────────────────

export interface ParsedStatementLine {
  date: string;
  label: string;
  ref: string | null;
  partner_name: string | null;
  amount: number;
  import_key: string;
}

export interface CsvMapping {
  date?: string;
  label?: string;
  ref?: string;
  partner?: string;
  /** One signed amount column... */
  amount?: string;
  /** ...or money in and money out in two columns. */
  credit?: string;
  debit?: string;
}

/** RFC 4180 rows: quoted fields, doubled quotes, commas or semicolons (whichever the header uses). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const GUESS: Record<keyof CsvMapping, string[]> = {
  date: ['date', 'transactiondate', 'valuedate', 'postingdate', 'bookingdate', 'txndate'],
  label: ['description', 'narration', 'details', 'label', 'particulars', 'memo', 'transaction', 'remarks'],
  ref: ['reference', 'ref', 'refno', 'chequeno', 'checkno', 'transactionid', 'txnid'],
  partner: ['partner', 'payee', 'payer', 'name', 'counterparty', 'beneficiary'],
  amount: ['amount', 'amountetb', 'value', 'net'],
  credit: ['credit', 'deposit', 'deposits', 'moneyin', 'in', 'creditamount'],
  debit: ['debit', 'withdrawal', 'withdrawals', 'moneyout', 'out', 'debitamount'],
};

/** Finds the columns from the header (case and punctuation ignored); an explicit mapping wins. */
export function guessMapping(header: string[], given: CsvMapping = {}): Required<Pick<CsvMapping, 'date' | 'label'>> & CsvMapping {
  const h = header.map(norm);
  const pick = (k: keyof CsvMapping) => {
    if (given[k]) return header[h.indexOf(norm(given[k]!))] ?? undefined;
    const i = h.findIndex((x) => GUESS[k].includes(x));
    return i >= 0 ? header[i] : undefined;
  };
  const m: CsvMapping = { date: pick('date'), label: pick('label'), ref: pick('ref'), partner: pick('partner'), amount: pick('amount'), credit: pick('credit'), debit: pick('debit') };
  if (!m.date) throw new Error('The file has no date column (Date, Transaction date, Value date ...)');
  if (!m.label) throw new Error('The file has no description column (Description, Narration, Details ...)');
  if (!m.amount && !(m.credit || m.debit)) throw new Error('The file has no amount column (Amount, or Credit and Debit)');
  return m as Required<Pick<CsvMapping, 'date' | 'label'>> & CsvMapping;
}

/** 1,234.50 / 1.234,50 / (120.00) / -120 / 120 CR / ETB 120 -> number (NaN when it is not a number). */
export function parseAmount(raw: string | undefined | null): number {
  let s = String(raw ?? '').trim();
  if (!s) return 0;
  let sign = 1;
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1); }
  if (/\bDR\b/i.test(s)) sign = -1;
  s = s.replace(/\b(CR|DR|ETB|BIRR|USD)\b/gi, '').replace(/\s/g, '');
  if (s.startsWith('-')) { sign *= -1; s = s.slice(1); }
  if (s.endsWith('-')) { sign *= -1; s = s.slice(0, -1); }
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.234,50
  else s = s.replace(/,/g, ''); // 1,234.50
  if (!/^\d*\.?\d+$/.test(s)) return NaN;
  return sign * Number(s);
}

/** 2026-12-19 / 19/12/2026 / 19-12-2026 / 19.12.2026 / 2026/12/19 / 19 Dec 2026 -> YYYY-MM-DD (null when unknown). */
export function parseDate(raw: string | undefined | null): string | null {
  const s = String(raw ?? '').trim();
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const named = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-,]+(\d{4})/);
  let y: number, m: number, d: number;
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (dmy) [y, m, d] = [Number(dmy[3]), Number(dmy[2]), Number(dmy[1])];
  else if (named && months.includes(named[2].toLowerCase())) [y, m, d] = [Number(named[3]), months.indexOf(named[2].toLowerCase()) + 1, Number(named[1])];
  else return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

export interface ParseResult {
  lines: ParsedStatementLine[];
  errors: { row: number; message: string }[];
  mapping: CsvMapping;
}

/** Reads a bank's CSV export. Rows that cannot be read are reported (row numbers count the header as 1). */
export function parseStatementCsv(text: string, given: CsvMapping = {}): ParseResult {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error('The file has no lines');
  const header = rows[0].map((c) => c.trim());
  const mapping = guessMapping(header, given);
  const col = (name?: string) => (name ? header.indexOf(name) : -1);
  const ci = { date: col(mapping.date), label: col(mapping.label), ref: col(mapping.ref), partner: col(mapping.partner), amount: col(mapping.amount), credit: col(mapping.credit), debit: col(mapping.debit) };
  const lines: ParsedStatementLine[] = [];
  const errors: { row: number; message: string }[] = [];
  const seen = new Map<string, number>();
  rows.slice(1).forEach((r, i) => {
    const rowNo = i + 2;
    const get = (k: keyof typeof ci) => (ci[k] >= 0 ? (r[ci[k]] ?? '').trim() : '');
    const date = parseDate(get('date'));
    if (!date) { errors.push({ row: rowNo, message: `Date not understood: "${get('date')}"` }); return; }
    let amount: number;
    if (ci.amount >= 0) amount = parseAmount(get('amount'));
    else amount = Math.abs(parseAmount(get('credit')) || 0) - Math.abs(parseAmount(get('debit')) || 0);
    if (Number.isNaN(amount)) { errors.push({ row: rowNo, message: 'Amount not understood' }); return; }
    const c = cents(amount);
    if (c === 0) return; // balance rows, headers repeated by some banks
    const label = get('label') || get('ref') || 'Bank line';
    const ref = get('ref') || null;
    const base = `${date}|${fromCents(c)}|${label.slice(0, 200)}|${ref ?? ''}`;
    const n = (seen.get(base) ?? 0) + 1; // the same fee twice on one day is two lines
    seen.set(base, n);
    lines.push({ date, label: label.slice(0, 300), ref: ref?.slice(0, 120) ?? null, partner_name: get('partner').slice(0, 200) || null, amount: c / 100, import_key: `${base}|${n}`.slice(0, 400) });
  });
  return { lines, errors, mapping };
}

// ── Matching ───────────────────────────────────────────────────────────────────────

export interface StatementLineForMatch {
  date: string;
  amount: number | string;
  label: string;
  ref: string | null;
  partner_name: string | null;
  partner_id: string | null;
}

export interface OpenItem {
  id: string;
  date: string;
  /** debit - credit on the bank account. */
  amount: number | string;
  entry_name: string;
  ref: string | null;
  label: string | null;
  partner_id: string | null;
  partner_name: string | null;
}

const dayDiff = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
const words = (s: string | null | undefined) => new Set(String(s ?? '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3));

/**
 * Candidates for a statement line, best first: the same amount (required for a score), then the
 * same partner, the document number or reference in the bank's text, and the nearest date.
 * Items with another amount are still listed (a line can be matched with several items).
 */
export function rankCandidates(line: StatementLineForMatch, items: OpenItem[], limit = 20): (OpenItem & { score: number; exact: boolean })[] {
  const target = cents(line.amount);
  const text = `${line.label} ${line.ref ?? ''} ${line.partner_name ?? ''}`.toLowerCase();
  const lw = words(text);
  return items
    .map((it) => {
      const exact = cents(it.amount) === target;
      let score = exact ? 100 : Math.sign(cents(it.amount)) === Math.sign(target) ? 10 : 0;
      if (line.partner_id && it.partner_id === line.partner_id) score += 30;
      if (it.entry_name && text.includes(it.entry_name.toLowerCase())) score += 40;
      if (it.ref && it.ref.length >= 3 && text.includes(it.ref.toLowerCase())) score += 40;
      const pw = words(it.partner_name);
      if ([...pw].some((w) => lw.has(w))) score += 15;
      score -= Math.min(30, dayDiff(line.date, it.date));
      return { ...it, score, exact };
    })
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || dayDiff(line.date, a.date) - dayDiff(line.date, b.date))
    .slice(0, limit);
}

/**
 * Automatic matching: a line is matched only when exactly one open item has its amount within
 * `days`, and that item is not the only candidate of another line too (no guessing).
 */
export function autoMatches(lines: (StatementLineForMatch & { id: string })[], items: OpenItem[], days = 10): { line_id: string; item_id: string }[] {
  const byLine = new Map<string, string>();
  const claims = new Map<string, number>();
  for (const l of lines) {
    const c = items.filter((it) => cents(it.amount) === cents(l.amount) && dayDiff(l.date, it.date) <= days);
    if (c.length === 1) {
      byLine.set(l.id, c[0].id);
      claims.set(c[0].id, (claims.get(c[0].id) ?? 0) + 1);
    }
  }
  return [...byLine.entries()].filter(([, item]) => claims.get(item) === 1).map(([line_id, item_id]) => ({ line_id, item_id }));
}

/**
 * What a match leaves: line amount - matched items (cents). Zero = reconciled; otherwise the
 * remainder needs a write-off account (bank fee, interest) or more items.
 */
export function matchRemainder(lineAmount: number | string, itemAmounts: (number | string)[]): number {
  return cents(lineAmount) - itemAmounts.reduce<number>((s, a) => s + cents(a), 0);
}

/** The entry for a remainder: the bank account takes the remainder, the chosen account the other side. */
export function writeOffLines(remainderCents: number, bankAccount: string, counterAccount: string, label: string, partner: string | null) {
  const amount = remainderCents / 100;
  return remainderCents > 0
    ? [
        { account_id: bankAccount, debit: amount, credit: 0, label, partner_id: partner },
        { account_id: counterAccount, debit: 0, credit: amount, label, partner_id: partner },
      ]
    : [
        { account_id: counterAccount, debit: -amount, credit: 0, label, partner_id: partner },
        { account_id: bankAccount, debit: 0, credit: -amount, label, partner_id: partner },
      ];
}

/** A statement can be confirmed when every line is reconciled and start + lines = end. */
export function statementProblem(s: { balance_start: number | string; balance_end: number | string }, lines: { amount: number | string; reconciled: boolean }[]): string | null {
  const open = lines.filter((l) => !l.reconciled).length;
  if (open) return `${open} line(s) are not reconciled yet`;
  const computed = cents(s.balance_start) + lines.reduce((t, l) => t + cents(l.amount), 0);
  if (computed !== cents(s.balance_end)) {
    return `Start balance + lines = ${fromCents(computed)}, but the statement's end balance is ${fromCents(cents(s.balance_end))}`;
  }
  return null;
}

// ── OFX (Open Financial Exchange) import ──────────────────────────────────

export interface OfxTransaction {
  date: string;
  amount: number;
  fitid: string;
  name: string;
  memo: string | null;
  ref: string | null;
}

export interface OfxParseResult {
  account_id: string | null;
  balance: number | null;
  balance_date: string | null;
  transactions: OfxTransaction[];
}

function ofxTag(xml: string, tag: string): string | null {
  const re = new RegExp(`<${tag}>([^<\\r\\n]+)`, 'i');
  const m = xml.match(re);
  return m ? m[1].trim() : null;
}

function ofxDate(raw: string | null): string | null {
  if (!raw || raw.length < 8) return null;
  const y = raw.slice(0, 4), m = raw.slice(4, 6), d = raw.slice(6, 8);
  const dt = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (dt.getUTCFullYear() !== Number(y)) return null;
  return dt.toISOString().slice(0, 10);
}

export function parseOfx(text: string): OfxParseResult {
  const src = text.replace(/\r\n?/g, '\n');
  const accountId = ofxTag(src, 'ACCTID');
  const balVal = ofxTag(src, 'BALAMT');
  const balDate = ofxDate(ofxTag(src, 'DTASOF'));
  const balance = balVal ? parseAmount(balVal) : null;

  const txBlocks = src.split(/<STMTTRN>/i).slice(1);
  const transactions: OfxTransaction[] = [];
  for (const block of txBlocks) {
    const end = block.indexOf('</STMTTRN>');
    const inner = end >= 0 ? block.slice(0, end) : block;
    const dtPosted = ofxDate(ofxTag(inner, 'DTPOSTED'));
    if (!dtPosted) continue;
    const trnAmt = parseAmount(ofxTag(inner, 'TRNAMT'));
    if (Number.isNaN(trnAmt) || trnAmt === 0) continue;
    transactions.push({
      date: dtPosted,
      amount: trnAmt,
      fitid: ofxTag(inner, 'FITID') ?? '',
      name: ofxTag(inner, 'NAME') ?? ofxTag(inner, 'MEMO') ?? 'OFX transaction',
      memo: ofxTag(inner, 'MEMO'),
      ref: ofxTag(inner, 'CHECKNUM') ?? ofxTag(inner, 'REFNUM') ?? null,
    });
  }
  return { account_id: accountId, balance: Number.isNaN(balance) ? null : balance, balance_date: balDate, transactions };
}

export function ofxToLines(result: OfxParseResult): ParsedStatementLine[] {
  return result.transactions.map((t) => ({
    date: t.date,
    label: t.name.slice(0, 300),
    ref: t.ref?.slice(0, 120) ?? null,
    partner_name: null,
    amount: t.amount,
    import_key: `ofx|${t.fitid || `${t.date}|${t.amount}|${t.name}`}`.slice(0, 400),
  }));
}

// ── CAMT.053 (ISO 20022) import ───────────────────────────────────────────

export interface CamtTransaction {
  date: string;
  amount: number;
  ref: string | null;
  name: string;
  iban: string | null;
  endToEndId: string | null;
}

export interface CamtParseResult {
  iban: string | null;
  balance_opening: number | null;
  balance_closing: number | null;
  transactions: CamtTransaction[];
}

function xmlVal(xml: string, tag: string): string | null {
  const re = new RegExp(`<${tag}[^>]*>([^<]+)</${tag}>`, 'i');
  const m = xml.match(re);
  return m ? m[1].trim() : null;
}

function xmlAttr(xml: string, tag: string, attr: string): string | null {
  const re = new RegExp(`<${tag}[^>]*\\b${attr}="([^"]+)"`, 'i');
  const m = xml.match(re);
  return m ? m[1].trim() : null;
}

function xmlNestedVal(xml: string, outer: string, inner: string): string | null {
  const outerRe = new RegExp(`<${outer}[^>]*>[\\s\\S]*?</${outer}>`, 'i');
  const m = xml.match(outerRe);
  if (!m) return null;
  return xmlVal(m[0], inner);
}

export function parseCamt053(xml: string): CamtParseResult {
  const iban = xmlVal(xml, 'IBAN') ?? xmlNestedVal(xml, 'Othr', 'Id');
  let balanceOpening: number | null = null;
  let balanceClosing: number | null = null;

  const balBlocks = xml.split(/<Bal>/i).slice(1);
  for (const bal of balBlocks) {
    const tp = xmlVal(bal, 'Cd');
    const amtRaw = xmlVal(bal, 'Amt');
    const cdtDbt = xmlVal(bal, 'CdtDbtInd');
    if (!amtRaw || !tp) continue;
    let amt = parseAmount(amtRaw);
    if (cdtDbt === 'DBIT') amt = -amt;
    if (tp === 'OPBD' || tp === 'PRCD') balanceOpening = amt;
    else if (tp === 'CLBD' || tp === 'CLAV') balanceClosing = amt;
  }

  const transactions: CamtTransaction[] = [];
  const ntryBlocks = xml.split(/<Ntry>/i).slice(1);
  for (const block of ntryBlocks) {
    const end = block.indexOf('</Ntry>');
    const inner = end >= 0 ? block.slice(0, end) : block;
    const amtRaw = xmlVal(inner, 'Amt');
    if (!amtRaw) continue;
    let amt = parseAmount(amtRaw);
    const cdtDbt = xmlVal(inner, 'CdtDbtInd');
    if (cdtDbt === 'DBIT') amt = -amt;
    if (amt === 0 || Number.isNaN(amt)) continue;

    const dateRaw = xmlNestedVal(inner, 'BookgDt', 'Dt') ?? xmlNestedVal(inner, 'ValDt', 'Dt');
    const date = dateRaw ? parseDate(dateRaw) : null;
    if (!date) continue;

    const ref = xmlVal(inner, 'AcctSvcrRef') ?? xmlVal(inner, 'EndToEndId') ?? null;
    const name = xmlVal(inner, 'Ustrd') ?? xmlVal(inner, 'AddtlNtryInf') ?? 'CAMT entry';
    const counterIban = xmlNestedVal(inner, 'RltdPties', 'IBAN') ?? null;
    const endToEndId = xmlVal(inner, 'EndToEndId') ?? null;

    transactions.push({ date, amount: amt, ref, name: name.slice(0, 300), iban: counterIban, endToEndId });
  }

  return { iban, balance_opening: balanceOpening, balance_closing: balanceClosing, transactions };
}

export function camtToLines(result: CamtParseResult): ParsedStatementLine[] {
  return result.transactions.map((t) => ({
    date: t.date,
    label: t.name.slice(0, 300),
    ref: t.ref?.slice(0, 120) ?? null,
    partner_name: null,
    amount: t.amount,
    import_key: `camt|${t.endToEndId ?? t.ref ?? `${t.date}|${t.amount}|${t.name}`}`.slice(0, 400),
  }));
}

// ── Reconciliation rules (auto-reconcile models) ──────────────────────────

export interface ReconciliationRule {
  id: string;
  name: string;
  match_label?: string | null;
  match_ref?: string | null;
  match_partner?: string | null;
  match_amount_min?: number | null;
  match_amount_max?: number | null;
  account_id: string;
  label: string;
  is_write_off: boolean;
}

export function matchesRule(line: { label: string; ref: string | null; partner_name: string | null; amount: number }, rule: ReconciliationRule): boolean {
  if (rule.match_label) {
    const pattern = rule.match_label.toLowerCase();
    if (!line.label.toLowerCase().includes(pattern)) return false;
  }
  if (rule.match_ref) {
    if (!line.ref || !line.ref.toLowerCase().includes(rule.match_ref.toLowerCase())) return false;
  }
  if (rule.match_partner) {
    if (!line.partner_name || !line.partner_name.toLowerCase().includes(rule.match_partner.toLowerCase())) return false;
  }
  if (rule.match_amount_min != null && Math.abs(line.amount) < rule.match_amount_min) return false;
  if (rule.match_amount_max != null && Math.abs(line.amount) > rule.match_amount_max) return false;
  return true;
}

export function applyRules(line: { label: string; ref: string | null; partner_name: string | null; amount: number }, rules: ReconciliationRule[]): ReconciliationRule | null {
  return rules.find((r) => matchesRule(line, r)) ?? null;
}
