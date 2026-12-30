import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, defaultRecordCompany, isVisible, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import { csvCell } from '../../common/records/csv';
import { ZERO_RATED_TYPES } from '../invoicing/invoicing.rules';
import { cents, fromCents } from './accounting.rules';
import { AccountingService } from './accounting.service';
import { LedgerService } from './ledger.service';
import {
  PURCHASE_ANNEX_HEADER, PURCHASE_LINE_KEYS, SALES_LINE_KEYS, periodProblem, purchaseKind, salesLineMatches, vatReturn, vatSettlementLines,
  withholdingReturn, type BillWithholdingRow, type CertificateRow, type PurchaseGroup, type SalesGroup, type VatAdjustments,
} from './tax-declarations.rules';

type Row = Record<string, any>;
export type DeclarationKind = 'vat' | 'withholding' | 'tot' | 'excise' | 'profit_tax';
const today = () => new Date().toISOString().slice(0, 10);
const num = (v: unknown) => Number(fromCents(cents(v as number)));
const ZERO_RATED_SQL = `ARRAY[${ZERO_RATED_TYPES.map((t) => `'${t}'`).join(', ')}]::text[]`;
const SETTLEMENT_MODEL = 'tax_vat_settlement';

export interface DeclarationInput {
  kind: DeclarationKind;
  period_from: string;
  period_to: string;
  period_label?: string | null;
  adjustments?: VatAdjustments | null;
  /** Only for the first return made here (no filed return before it): the credit from the last return filed elsewhere. */
  credit_brought_forward?: number | null;
  reference?: string | null;
  notes?: string | null;
}

/**
 * Tax declarations (featureslist §6): the monthly VAT return and the withholding declaration,
 * computed from posted Invoicing documents and withholding certificates, saved as drafts, filed
 * (frozen, with the MoR reference) and, for VAT, settled in the books: input VAT and VAT withheld
 * by customers are cleared against VAT payable so the payable left is what was declared.
 * Every figure can be opened down to its documents, and the return is checked against the ledger.
 */
@Injectable()
export class TaxDeclarationsService {
  constructor(
    private readonly accounting: AccountingService,
    private readonly ledger: LedgerService,
  ) {}

  private async computeForKind(kind: DeclarationKind, conn: Queryable, scope: CompanyScope, company: string | null, from: string, to: string, saved: Row | null,
    override?: { adjustments?: unknown; credit_brought_forward?: number | null }) {
    switch (kind) {
      case 'vat': return this.computeVat(conn, scope, company, from, to, saved, override as Parameters<typeof this.computeVat>[6]);
      case 'withholding': return this.computeWithholding(conn, scope, company, from, to);
      case 'tot': return this.computeTot(conn, scope, company, from, to);
      case 'excise': return this.computeExcise(conn, scope, company, from, to);
      case 'profit_tax': return this.computeProfitTax(conn, scope, company, from, to);
      default: throw new BadRequestException(`Unsupported declaration kind: ${kind}`);
    }
  }

  /** The company a return is for (a return is per TIN): the switcher's, else the user's, else the default company. */
  private async companyOf(conn: Queryable, scope: CompanyScope): Promise<string | null> {
    const c = defaultRecordCompany(scope) ?? scope.ownCompanyId;
    if (c) return c;
    const [d] = await conn.query(`SELECT id FROM companies ORDER BY is_default DESC NULLS LAST, created_at LIMIT 1`);
    return d?.id ?? null;
  }

  private async companyName(conn: Queryable, company: string | null): Promise<string | null> {
    if (!company) return null;
    const [c] = await conn.query(`SELECT name FROM companies WHERE id = $1`, [company]);
    return c?.name ?? null;
  }

  /** WHERE fragment for documents of the alias: the user's scope and the return's company. */
  private docFilter(scope: CompanyScope, company: string | null, alias: string, first: number): { sql: string; params: unknown[] } {
    const parts: string[] = [];
    const params: unknown[] = [];
    const f = companyFilter(scope, alias, first);
    if (f) { parts.push(f.sql); params.push(f.param); }
    if (company) { parts.push(`(${alias}.company_id IS NULL OR ${alias}.company_id = $${first + params.length}::uuid)`); params.push(company); }
    return { sql: parts.length ? `AND ${parts.join(' AND ')}` : '', params };
  }

  private period(from?: string, to?: string) {
    const p = periodProblem(String(from ?? ''), String(to ?? ''));
    if (p) throw new BadRequestException(p);
    return { from: String(from), to: String(to) };
  }

  // ── Figures ──────────────────────────────────────────────────────────────────────

  private async salesGroups(conn: Queryable, scope: CompanyScope, company: string | null, from: string, to: string): Promise<{ groups: SalesGroup[]; withheld: number }> {
    const f = this.docFilter(scope, company, 'i', 3);
    const groups: Row[] = await conn.query(
      `SELECT i.document_type, COALESCE(l.tax_code, 'VAT15') AS tax_code, (i.transaction_type = ANY(${ZERO_RATED_SQL})) AS zero_rated,
              SUM(l.pre_tax_value) AS base, SUM(COALESCE(l.excise_amount, 0)) AS excise, SUM(l.tax_amount) AS tax, COUNT(DISTINCT i.id)::int AS documents
         FROM invoices i JOIN invoice_lines l ON l.invoice_id = i.id AND l.display_type IS NULL
        WHERE i.state = 'posted' AND i.invoice_date BETWEEN $1::date AND $2::date ${f.sql}
        GROUP BY 1, 2, 3`,
      [from, to, ...f.params],
    );
    const [w] = await conn.query(
      `SELECT COALESCE(SUM(CASE WHEN i.document_type = 'CRE' THEN -1 ELSE 1 END * i.amount_vat_withheld), 0) AS withheld
         FROM invoices i WHERE i.state = 'posted' AND i.invoice_date BETWEEN $1::date AND $2::date ${f.sql}`,
      [from, to, ...f.params],
    );
    return { groups: groups as SalesGroup[], withheld: num(w.withheld) };
  }

  private async purchaseGroups(conn: Queryable, scope: CompanyScope, company: string | null, from: string, to: string): Promise<PurchaseGroup[]> {
    const f = this.docFilter(scope, company, 'b', 3);
    return conn.query(
      `SELECT COALESCE(l.tax_code, 'VAT15') AS tax_code, (COALESCE(btrim(b.vendor_vat_number), '') <> '') AS claimable,
              SUM(l.pre_tax_value) AS base, SUM(l.tax_amount) AS tax, COUNT(DISTINCT b.id)::int AS documents
         FROM vendor_bills b JOIN vendor_bill_lines l ON l.bill_id = b.id AND l.display_type IS NULL
        WHERE b.state = 'posted' AND b.bill_date BETWEEN $1::date AND $2::date ${f.sql}
        GROUP BY 1, 2`,
      [from, to, ...f.params],
    );
  }

  /** The credit carried forward by the last filed VAT return before `from`, or null when there is none. */
  private async previousCredit(conn: Queryable, company: string | null, from: string): Promise<{ amount: number; id: string; label: string } | null> {
    const [d] = await conn.query(
      `SELECT id, credit_carried_forward, COALESCE(period_label, period_from::text || ' – ' || period_to::text) AS label
         FROM tax_declarations
        WHERE kind = 'vat' AND state = 'filed' AND company_id IS NOT DISTINCT FROM $1 AND period_to < $2::date
        ORDER BY period_to DESC LIMIT 1`,
      [company, from],
    );
    return d ? { amount: num(d.credit_carried_forward), id: d.id, label: d.label } : null;
  }

  /** Movements of the VAT accounts in the period (settlements left out), for the check against the documents. */
  private async ledgerMovements(conn: Queryable, company: string | null, from: string, to: string) {
    const settings = await this.ledger.settings(conn, company);
    if (!settings) return null;
    const a = await this.ledger.defaults(conn, company);
    const [r] = await conn.query(
      `SELECT COALESCE(SUM(CASE WHEN i.account_id = $3 THEN i.credit - i.debit END), 0) AS output_vat,
              COALESCE(SUM(CASE WHEN i.account_id = $4 THEN i.debit - i.credit END), 0) AS input_vat,
              COALESCE(SUM(CASE WHEN i.account_id = $5 THEN i.debit - i.credit END), 0) AS withheld
         FROM journal_items i JOIN journal_entries e ON e.id = i.entry_id
        WHERE e.state = 'posted' AND e.entry_date BETWEEN $1::date AND $2::date
          AND COALESCE(e.source_model, '') <> '${SETTLEMENT_MODEL}'
          AND i.account_id IN ($3, $4, $5) AND ($6::uuid IS NULL OR e.company_id IS NULL OR e.company_id = $6::uuid)`,
      [from, to, a.vat_output, a.vat_input, a.vat_withheld_receivable, company],
    );
    return { output_vat: num(r.output_vat), input_vat: num(r.input_vat), withheld: num(r.withheld), accounts: a };
  }

  private async saved(conn: Queryable, kind: DeclarationKind, company: string | null, from: string, to: string): Promise<Row | null> {
    const [d] = await conn.query(
      `SELECT d.*, d.period_from::text AS period_from, d.period_to::text AS period_to, e.name AS settlement_entry_name
         FROM tax_declarations d LEFT JOIN journal_entries e ON e.id = d.settlement_entry_id
        WHERE d.kind = $1 AND d.company_id IS NOT DISTINCT FROM $2 AND d.period_from = $3::date AND d.period_to = $4::date`,
      [kind, company, from, to],
    );
    return d ?? null;
  }

  /** The VAT return of a period as it stands now (or as filed), with the saved draft's adjustments and the ledger check. */
  async vat(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const { from, to } = this.period(q.from, q.to);
    const company = await this.companyOf(conn, scope);
    const saved = await this.saved(conn, 'vat', company, from, to);
    const company_name = await this.companyName(conn, company);
    if (saved?.state === 'filed') return { from, to, company_id: company, company_name, declaration: this.public(saved), ...saved.figures, filed: true };
    return { from, to, company_id: company, company_name, declaration: saved ? this.public(saved) : null, ...(await this.computeVat(conn, scope, company, from, to, saved)), filed: false };
  }

  private async computeVat(conn: Queryable, scope: CompanyScope, company: string | null, from: string, to: string, saved: Row | null,
    override?: { adjustments?: VatAdjustments | null; credit_brought_forward?: number | null }) {
    const [{ groups, withheld }, purchases, prev] = await Promise.all([
      this.salesGroups(conn, scope, company, from, to),
      this.purchaseGroups(conn, scope, company, from, to),
      this.previousCredit(conn, company, from),
    ]);
    const adjustments = { ...(saved?.adjustments ?? {}), ...(override?.adjustments ?? {}) } as VatAdjustments;
    // Brought forward: the last filed return's carried-forward credit; typed in only for the first return made here.
    const typed = override?.credit_brought_forward ?? (saved ? num(saved.credit_brought_forward) : 0);
    const broughtForward = prev ? prev.amount : typed;
    const result = vatReturn({ sales: groups, purchases, withheld_by_customers: withheld, credit_brought_forward: broughtForward, adjustments });
    const moves = await this.ledgerMovements(conn, company, from, to);
    const docOutput = result.output.filter((l) => !l.manual).reduce((s, l) => s + cents(l.tax ?? 0), 0);
    // Input VAT expected on the VAT receivable account: bills, plus import VAT paid at customs (booked by hand).
    const docInput = result.input.filter((l) => (!l.manual || l.key === 'imported_inputs') && l.key !== 'purchases_without_vat').reduce((s, l) => s + cents(l.tax ?? 0), 0);
    const check = moves
      ? [
        { key: 'output_vat', label: 'Output VAT (VAT payable account)', documents: num(docOutput / 100), ledger: moves.output_vat, difference: num((cents(moves.output_vat) - docOutput) / 100) },
        { key: 'input_vat', label: 'Input VAT (VAT receivable account, with customs)', documents: num(docInput / 100), ledger: moves.input_vat, difference: num((cents(moves.input_vat) - docInput) / 100) },
        { key: 'withheld', label: 'VAT withheld by customers', documents: withheld, ledger: moves.withheld, difference: num((cents(moves.withheld) - cents(withheld)) / 100) },
      ]
      : null;
    const unclaimable = result.input.find((l) => l.key === 'unclaimable_purchases');
    const warnings: string[] = [];
    if (unclaimable && cents(unclaimable.tax ?? 0) > 0) {
      warnings.push(`${fromCents(cents(unclaimable.tax ?? 0))} of VAT is on bills without the vendor's VAT number: it is not claimed. Add the VAT number to the bill if the vendor is registered.`);
    }
    if (cents(adjustments.import_vat ?? 0) > 0) warnings.push('Import VAT is taken from the customs declarations you typed in: book what was paid at customs to the VAT receivable account so the settlement clears it.');
    if (check?.some((c) => c.difference !== 0)) warnings.push('The ledger does not agree with the documents: post pending documents (Accounting -> Settings -> Post now) or look at entries typed by hand on the VAT accounts.');
    if (!check) warnings.push('Accounting is not set up: the return is computed from documents only.');
    return {
      ...result,
      credit_brought_forward_from: prev ? { id: prev.id, label: prev.label } : null,
      adjustments,
      ledger_check: check,
      warnings,
    };
  }

  /** The withholding declaration of a period: certificates issued, bills to fix. */
  async withholding(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const { from, to } = this.period(q.from, q.to);
    const company = await this.companyOf(conn, scope);
    const saved = await this.saved(conn, 'withholding', company, from, to);
    const company_name = await this.companyName(conn, company);
    if (saved?.state === 'filed') return { from, to, company_id: company, company_name, declaration: this.public(saved), ...saved.figures, filed: true };
    return { from, to, company_id: company, company_name, declaration: saved ? this.public(saved) : null, ...(await this.computeWithholding(conn, scope, company, from, to)), filed: false };
  }

  private async computeWithholding(conn: Queryable, scope: CompanyScope, company: string | null, from: string, to: string) {
    const fc = this.docFilter(scope, company, 'c', 3);
    const certificates: CertificateRow[] = await conn.query(
      `SELECT c.id, c.certificate_number, c.certificate_date::text AS certificate_date, c.vendor_name, c.vendor_tin, c.withhold_type,
              c.pre_tax_amount, c.withholding_amount, c.withhold_rate
         FROM withholding_certificates c
        WHERE c.state IN ('confirmed', 'sent') AND c.certificate_date BETWEEN $1::date AND $2::date ${fc.sql}
        ORDER BY c.certificate_date, c.certificate_number`,
      [from, to, ...fc.params],
    );
    const fb = this.docFilter(scope, company, 'b', 3);
    const bills: BillWithholdingRow[] = await conn.query(
      `SELECT b.id, b.name, b.bill_date::text AS bill_date, b.vendor_name, b.vendor_tin, b.amount_withholding,
              COALESCE(SUM(CASE WHEN COALESCE(p.product_type, 'consumable') <> 'service' THEN l.pre_tax_value END), 0) AS goods_base,
              COALESCE(SUM(CASE WHEN p.product_type = 'service' THEN l.pre_tax_value END), 0) AS services_base,
              EXISTS (SELECT 1 FROM withholding_certificates c WHERE c.vendor_bill_id = b.id AND c.state <> 'cancelled') AS has_certificate
         FROM vendor_bills b JOIN vendor_bill_lines l ON l.bill_id = b.id AND l.display_type IS NULL
         LEFT JOIN products p ON p.id = l.product_id
        WHERE b.state = 'posted' AND b.bill_date BETWEEN $1::date AND $2::date ${fb.sql}
        GROUP BY b.id ORDER BY b.bill_date, b.name`,
      [from, to, ...fb.params],
    );
    const r = withholdingReturn({ certificates, bills });
    const warnings: string[] = [];
    if (r.bills_without_certificate.length) warnings.push(`${r.bills_without_certificate.length} bill(s) withheld tax but have no certificate yet: issue them before filing.`);
    if (r.bills_to_check.length) warnings.push(`${r.bills_to_check.length} bill(s) are over the withholding threshold with nothing withheld: check the vendor (exempt, or a withholding agent).`);
    if (r.certificates_without_tin.length) warnings.push(`${r.certificates_without_tin.length} certificate(s) have no vendor TIN.`);
    return { ...r, warnings };
  }

  // ── TOT (Turnover Tax — 2% on gross revenue for small taxpayers) ──────────────

  async tot(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const { from, to } = this.period(q.from, q.to);
    const company = await this.companyOf(conn, scope);
    const saved = await this.saved(conn, 'tot', company, from, to);
    const company_name = await this.companyName(conn, company);
    if (saved?.state === 'filed') return { from, to, company_id: company, company_name, declaration: this.public(saved), ...saved.figures, filed: true };
    return { from, to, company_id: company, company_name, declaration: saved ? this.public(saved) : null, ...(await this.computeTot(conn, scope, company, from, to)), filed: false };
  }

  private async computeTot(conn: Queryable, scope: CompanyScope, company: string | null, from: string, to: string) {
    const f = this.docFilter(scope, company, 'je', 3);
    const [r] = await conn.query(
      `SELECT COALESCE(SUM(ji.credit - ji.debit), 0) AS gross_revenue
         FROM journal_items ji JOIN journal_entries je ON je.id = ji.entry_id
         JOIN account_accounts a ON a.id = ji.account_id
        WHERE je.state = 'posted' AND je.entry_date BETWEEN $1::date AND $2::date
          AND a.type IN ('income', 'other_income') ${f.sql}`,
      [from, to, ...f.params],
    );
    const gross_revenue = num(r.gross_revenue);
    const rate = 0.02;
    const tax_due = Math.round(gross_revenue * rate * 100) / 100;
    return { totals: { gross_revenue, rate, tax_due, payable: tax_due }, warnings: [] as string[] };
  }

  // ── Excise tax ──────────────────────────────────────────────────────────────

  async excise(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const { from, to } = this.period(q.from, q.to);
    const company = await this.companyOf(conn, scope);
    const saved = await this.saved(conn, 'excise', company, from, to);
    const company_name = await this.companyName(conn, company);
    if (saved?.state === 'filed') return { from, to, company_id: company, company_name, declaration: this.public(saved), ...saved.figures, filed: true };
    return { from, to, company_id: company, company_name, declaration: saved ? this.public(saved) : null, ...(await this.computeExcise(conn, scope, company, from, to)), filed: false };
  }

  private async computeExcise(conn: Queryable, scope: CompanyScope, company: string | null, from: string, to: string) {
    const f = this.docFilter(scope, company, 'i', 3);
    const rows: Row[] = await conn.query(
      `SELECT COALESCE(l.excise_rate, 0) AS excise_rate,
              SUM(l.pre_tax_value) AS base,
              SUM(COALESCE(l.excise_amount, 0)) AS excise_amount,
              COUNT(DISTINCT i.id)::int AS documents
         FROM invoices i JOIN invoice_lines l ON l.invoice_id = i.id AND l.display_type IS NULL
        WHERE i.state = 'posted' AND i.invoice_date BETWEEN $1::date AND $2::date
          AND COALESCE(l.excise_rate, 0) > 0 ${f.sql}
        GROUP BY 1`,
      [from, to, ...f.params],
    );
    const lines = rows.map((r) => ({
      excise_rate: Number(r.excise_rate),
      base: num(r.base),
      excise_amount: num(r.excise_amount),
      documents: r.documents,
    }));
    const totals = {
      excise_base: lines.reduce((s, l) => s + l.base, 0),
      excise_amount: lines.reduce((s, l) => s + l.excise_amount, 0),
      payable: lines.reduce((s, l) => s + l.excise_amount, 0),
    };
    return { lines, totals, warnings: [] as string[] };
  }

  // ── Annual profit tax (30% corporate rate) ──────────────────────────────────

  async profitTax(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const { from, to } = this.period(q.from, q.to);
    const company = await this.companyOf(conn, scope);
    const saved = await this.saved(conn, 'profit_tax', company, from, to);
    const company_name = await this.companyName(conn, company);
    if (saved?.state === 'filed') return { from, to, company_id: company, company_name, declaration: this.public(saved), ...saved.figures, filed: true };
    return { from, to, company_id: company, company_name, declaration: saved ? this.public(saved) : null, ...(await this.computeProfitTax(conn, scope, company, from, to)), filed: false };
  }

  private async computeProfitTax(conn: Queryable, scope: CompanyScope, company: string | null, from: string, to: string) {
    const f = this.docFilter(scope, company, 'je', 3);
    const rows: Row[] = await conn.query(
      `SELECT a.type,
              COALESCE(SUM(ji.debit - ji.credit), 0) AS net
         FROM journal_items ji JOIN journal_entries je ON je.id = ji.entry_id
         JOIN account_accounts a ON a.id = ji.account_id
        WHERE je.state = 'posted' AND je.entry_date BETWEEN $1::date AND $2::date
          AND a.type IN ('income', 'other_income', 'cost_of_revenue', 'expense', 'other_expense') ${f.sql}
        GROUP BY a.type`,
      [from, to, ...f.params],
    );
    let revenue = 0;
    let expenses = 0;
    for (const r of rows) {
      const n = num(r.net);
      if (r.type === 'income' || r.type === 'other_income') revenue += -n;
      else expenses += n;
    }
    const taxable_profit = Math.max(revenue - expenses, 0);
    const rate = 0.30;
    const tax_due = Math.round(taxable_profit * rate * 100) / 100;
    return { totals: { revenue, expenses, taxable_profit, rate, tax_due, payable: tax_due }, warnings: [] as string[] };
  }

  // ── Documents behind a line ──────────────────────────────────────────────────────

  async documents(ctx: CatalogContext, q: { key: string; from?: string; to?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const { from, to } = this.period(q.from, q.to);
    const company = await this.companyOf(conn, scope);
    if ((SALES_LINE_KEYS as readonly string[]).includes(q.key)) {
      const f = this.docFilter(scope, company, 'i', 3);
      const rows: Row[] = await conn.query(
        `SELECT i.id, i.name, i.invoice_date::text AS date, i.document_type, i.customer_name AS partner_name, i.customer_tin AS partner_tin,
                COALESCE(l.tax_code, 'VAT15') AS tax_code, (i.transaction_type = ANY(${ZERO_RATED_SQL})) AS zero_rated, i.amount_vat_withheld AS vat_withheld,
                SUM(l.pre_tax_value) + SUM(COALESCE(l.excise_amount, 0)) AS base, SUM(l.tax_amount) AS tax
           FROM invoices i JOIN invoice_lines l ON l.invoice_id = i.id AND l.display_type IS NULL
          WHERE i.state = 'posted' AND i.invoice_date BETWEEN $1::date AND $2::date ${f.sql}
          GROUP BY i.id, 7, 8 ORDER BY i.invoice_date, i.name`,
        [from, to, ...f.params],
      );
      const merged = new Map<string, Row>();
      for (const r of rows.filter((x) => salesLineMatches(q.key, x as Parameters<typeof salesLineMatches>[1]))) {
        const sign = r.document_type === 'CRE' ? -1 : 1;
        const m = merged.get(r.id) ?? { id: r.id, model: 'invoice', name: r.name, date: r.date, document_type: r.document_type, partner_name: r.partner_name, partner_tin: r.partner_tin, base: 0, tax: 0 };
        if (q.key === 'vat_withheld_by_customers') { m.base = 0; m.tax = sign * cents(r.vat_withheld); } else { m.base += sign * cents(r.base); m.tax += sign * cents(r.tax); }
        merged.set(r.id, m);
      }
      return [...merged.values()].map((m) => ({ ...m, base: num(m.base / 100), tax: num(m.tax / 100) }));
    }
    if ((PURCHASE_LINE_KEYS as readonly string[]).includes(q.key)) {
      return (await this.purchaseRows(conn, scope, company, from, to)).filter((r) => purchaseKind(r as PurchaseGroup) === q.key)
        .reduce((out: Row[], r) => {
          const m = out.find((x) => x.id === r.id);
          if (m) { m.base = num(m.base + num(r.base)); m.tax = num(m.tax + num(r.tax)); } else out.push({ id: r.id, model: 'vendor_bill', name: r.name, date: r.date, partner_name: r.partner_name, partner_tin: r.partner_tin, vendor_invoice: r.vendor_invoice, base: num(r.base), tax: num(r.tax) });
          return out;
        }, []);
    }
    throw new BadRequestException('That line has no documents to list');
  }

  private async purchaseRows(conn: Queryable, scope: CompanyScope, company: string | null, from: string, to: string): Promise<Row[]> {
    const f = this.docFilter(scope, company, 'b', 3);
    return conn.query(
      `SELECT b.id, b.name, b.bill_date::text AS date, b.vendor_name AS partner_name, b.vendor_tin AS partner_tin, b.vendor_vat_number,
              b.vendor_reference AS vendor_invoice, COALESCE(l.tax_code, 'VAT15') AS tax_code,
              (COALESCE(btrim(b.vendor_vat_number), '') <> '') AS claimable, SUM(l.pre_tax_value) AS base, SUM(l.tax_amount) AS tax
         FROM vendor_bills b JOIN vendor_bill_lines l ON l.bill_id = b.id AND l.display_type IS NULL
        WHERE b.state = 'posted' AND b.bill_date BETWEEN $1::date AND $2::date ${f.sql}
        GROUP BY b.id, 8, 9 ORDER BY b.bill_date, b.name`,
      [from, to, ...f.params],
    );
  }

  /** The return (or its annex: purchases with VAT, certificates) as CSV. */
  async exportCsv(ctx: CatalogContext, q: { kind: DeclarationKind; from?: string; to?: string; annex?: string }) {
    const rows: unknown[][] = [];
    if (q.kind === 'vat' && q.annex === 'purchases') {
      const { conn, scope } = await this.accounting.open(ctx);
      const { from, to } = this.period(q.from, q.to);
      const list = (await this.purchaseRows(conn, scope, await this.companyOf(conn, scope), from, to)).filter((r) => purchaseKind(r as PurchaseGroup) !== 'purchases_without_vat');
      rows.push(PURCHASE_ANNEX_HEADER);
      for (const r of list) rows.push([r.partner_name, r.partner_tin, r.vendor_vat_number, r.vendor_invoice ?? r.name, r.date, fromCents(cents(r.base)), fromCents(cents(r.tax)), r.claimable ? 'yes' : 'no']);
    } else if (q.kind === 'vat') {
      const r = await this.vat(ctx, q);
      rows.push(['Section', 'Line', 'Value before VAT', 'VAT', 'Documents']);
      for (const [section, lines] of [['Output', r.output], ['Input', r.input], ['Turnover tax', r.turnover], ['Credits', r.credits]] as const) {
        for (const l of lines ?? []) rows.push([section, l.label, l.base === null ? '' : fromCents(cents(l.base)), l.tax === null ? '' : fromCents(cents(l.tax)), l.documents ?? '']);
      }
      rows.push(['Result', 'Output VAT', '', fromCents(cents(r.totals.output_vat)), '']);
      rows.push(['Result', 'Input VAT claimed', '', fromCents(cents(r.totals.input_vat)), '']);
      rows.push(['Result', 'Credits', '', fromCents(cents(r.totals.credits)), '']);
      rows.push(['Result', 'VAT payable', '', fromCents(cents(r.totals.payable)), '']);
      rows.push(['Result', 'Credit carried forward', '', fromCents(cents(r.totals.credit_carried_forward)), '']);
    } else if (q.kind === 'withholding') {
      const r = await this.withholding(ctx, q);
      rows.push(['Certificate', 'Date', 'Vendor', 'Vendor TIN', 'Type', 'Rate %', 'Value before tax', 'Withheld']);
      for (const c of r.certificates ?? []) rows.push([c.certificate_number, c.certificate_date, c.vendor_name, c.vendor_tin, c.withhold_type, c.withhold_rate ?? '', fromCents(cents(c.pre_tax_amount)), fromCents(cents(c.withholding_amount))]);
      rows.push(['Total', '', '', '', '', '', fromCents(cents(r.totals.base)), fromCents(cents(r.totals.withheld))]);
    } else if (q.kind === 'tot') {
      const r = await this.tot(ctx, q);
      rows.push(['Metric', 'Amount']);
      rows.push(['Gross revenue', fromCents(cents(r.totals.gross_revenue))]);
      rows.push(['Rate', `${(r.totals.rate * 100).toFixed(0)}%`]);
      rows.push(['TOT payable', fromCents(cents(r.totals.tax_due))]);
    } else if (q.kind === 'excise') {
      const r = await this.excise(ctx, q);
      rows.push(['Excise rate %', 'Base', 'Excise amount', 'Documents']);
      for (const l of r.lines ?? []) rows.push([l.excise_rate, fromCents(cents(l.base)), fromCents(cents(l.excise_amount)), l.documents]);
      rows.push(['Total', fromCents(cents(r.totals.excise_base)), fromCents(cents(r.totals.excise_amount)), '']);
    } else if (q.kind === 'profit_tax') {
      const r = await this.profitTax(ctx, q);
      rows.push(['Metric', 'Amount']);
      rows.push(['Revenue', fromCents(cents(r.totals.revenue))]);
      rows.push(['Expenses', fromCents(cents(r.totals.expenses))]);
      rows.push(['Taxable profit', fromCents(cents(r.totals.taxable_profit))]);
      rows.push(['Rate', `${(r.totals.rate * 100).toFixed(0)}%`]);
      rows.push(['Profit tax payable', fromCents(cents(r.totals.tax_due))]);
    }
    return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  // ── Saved returns ────────────────────────────────────────────────────────────────

  private public(d: Row) {
    return {
      id: d.id, kind: d.kind, period_from: String(d.period_from).slice(0, 10), period_to: String(d.period_to).slice(0, 10), period_label: d.period_label,
      state: d.state, adjustments: d.adjustments ?? {}, credit_brought_forward: num(d.credit_brought_forward), amount_payable: num(d.amount_payable),
      credit_carried_forward: num(d.credit_carried_forward), reference: d.reference, notes: d.notes, settlement_entry_id: d.settlement_entry_id,
      settlement_entry_name: d.settlement_entry_name ?? null, filed_at: d.filed_at, company_id: d.company_id,
    };
  }

  async list(ctx: CatalogContext, q: { kind?: DeclarationKind; year?: number }) {
    const { conn, scope } = await this.accounting.open(ctx);
    // A return is company-wide: only the company limits who sees it (not the branch).
    const where = [scope.companyIds === null ? 'TRUE' : '(d.company_id IS NULL OR d.company_id = ANY($1::uuid[]))'];
    const params: unknown[] = scope.companyIds === null ? [] : [scope.companyIds];
    if (q.kind) { params.push(q.kind); where.push(`d.kind = $${params.length}`); }
    if (q.year) { params.push(Number(q.year)); where.push(`extract(year FROM d.period_to) = $${params.length}`); }
    const rows: Row[] = await conn.query(
      `SELECT d.*, d.period_from::text AS period_from, d.period_to::text AS period_to, e.name AS settlement_entry_name
         FROM tax_declarations d LEFT JOIN journal_entries e ON e.id = d.settlement_entry_id
        WHERE ${where.join(' AND ')} ORDER BY d.period_to DESC, d.kind LIMIT 200`,
      params,
    );
    return rows.map((r) => this.public(r));
  }

  private async row(conn: Queryable, scope: CompanyScope, id: string, lock = false): Promise<Row> {
    const [d] = await conn.query(
      `SELECT d.*, d.period_from::text AS period_from, d.period_to::text AS period_to FROM tax_declarations d WHERE d.id = $1 ${lock ? 'FOR UPDATE' : ''}`,
      [id],
    );
    if (!d || !isVisible(scope, d.company_id)) throw new NotFoundException('Tax declaration not found');
    return d;
  }

  /** Saves a draft (adjustments, reference, notes) with the figures as they are now. */
  async save(ctx: CatalogContext, dto: DeclarationInput) {
    const { conn, scope } = await this.accounting.open(ctx);
    const { from, to } = this.period(dto.period_from, dto.period_to);
    const company = await this.companyOf(conn, scope);
    return conn.transaction(async (m) => {
      const existing = await this.saved(m, dto.kind, company, from, to);
      if (existing?.state === 'filed') throw new ConflictException('This return is filed: set it back to draft to change it');
      const figures = await this.computeForKind(dto.kind, m, scope, company, from, to, existing, { adjustments: dto.adjustments, credit_brought_forward: dto.credit_brought_forward });
      const payable = (figures as Row).totals.payable;
      const carried = dto.kind === 'vat' ? (figures as Row).totals.credit_carried_forward : 0;
      const bf = dto.kind === 'vat' ? (figures as Row).credits?.find((c: Row) => c.key === 'credit_brought_forward')?.tax ?? 0 : 0;
      const values = [
        dto.period_label ?? existing?.period_label ?? null, JSON.stringify(dto.kind === 'vat' ? (figures as Row).adjustments : {}), bf,
        JSON.stringify(figures), payable, carried, dto.reference ?? existing?.reference ?? null, dto.notes ?? existing?.notes ?? null,
      ];
      if (existing) {
        await m.query(
          `UPDATE tax_declarations SET period_label = $2, adjustments = $3::jsonb, credit_brought_forward = $4, figures = $5::jsonb,
                  amount_payable = $6, credit_carried_forward = $7, reference = $8, notes = $9, updated_at = now() WHERE id = $1`,
          [existing.id, ...values],
        );
        return this.get(ctx, existing.id, m);
      }
      const [d] = await m.query(
        `INSERT INTO tax_declarations (kind, period_from, period_to, period_label, adjustments, credit_brought_forward, figures,
                                       amount_payable, credit_carried_forward, reference, notes, company_id, created_by)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb, $8, $9, $10, $11, $12, $13) RETURNING id`,
        [dto.kind, from, to, ...values, company, ctx.user?.sub ?? null],
      );
      return this.get(ctx, d.id, m);
    });
  }

  async get(ctx: CatalogContext, id: string, via?: Queryable) {
    const { conn, scope } = await this.accounting.open(ctx);
    const d = await this.row(via ?? conn, scope, id);
    const [e] = d.settlement_entry_id ? await (via ?? conn).query(`SELECT name FROM journal_entries WHERE id = $1`, [d.settlement_entry_id]) : [];
    return { ...this.public({ ...d, settlement_entry_name: e?.name ?? null }), figures: d.figures };
  }

  /**
   * Draft -> filed: the figures are computed again and frozen with the MoR reference. For VAT,
   * `settle` posts the entry clearing input VAT and VAT withheld by customers against VAT payable.
   */
  async file(ctx: CatalogContext, id: string, dto: { reference?: string | null; settle?: boolean }) {
    const { conn, scope } = await this.accounting.open(ctx);
    await conn.transaction(async (m) => {
      const d = await this.row(m, scope, id, true);
      if (d.state === 'filed') throw new ConflictException('This return is already filed');
      const later = await m.query(
        `SELECT 1 FROM tax_declarations WHERE kind = $1 AND company_id IS NOT DISTINCT FROM $2 AND state = 'filed' AND period_from > $3::date LIMIT 1`,
        [d.kind, d.company_id, d.period_to],
      );
      if (later.length && d.kind === 'vat') throw new BadRequestException('A later VAT return is filed: set it back to draft first (its brought-forward credit comes from this one)');
      const figures: Row = await this.computeForKind(d.kind, m, scope, d.company_id, d.period_from, d.period_to, d);
      let entryId: string | null = null;
      if (d.kind === 'vat' && dto.settle) {
        const moves = await this.ledgerMovements(m, d.company_id, d.period_from, d.period_to);
        if (!moves) throw new BadRequestException('Accounting is not set up: file without the settlement entry');
        const label = `VAT return ${d.period_label ?? `${d.period_from} – ${d.period_to}`}`.slice(0, 300);
        const lines = vatSettlementLines(moves.accounts, { input_vat: figures.totals.input_vat, withheld: figures.credits.find((c: Row) => c.key === 'vat_withheld_by_customers')?.tax ?? 0, label });
        if (lines.length) {
          entryId = await this.ledger.record(m, {
            journalCode: 'MISC', date: d.period_to, ref: label, companyId: d.company_id ?? null, branchId: null, lines,
            source: { model: SETTLEMENT_MODEL, id: d.id, version: `v1|${fromCents(cents(figures.totals.input_vat))}` }, userId: ctx.user?.sub ?? null,
          });
        }
      }
      const bf = d.kind === 'vat' ? figures.credits.find((c: Row) => c.key === 'credit_brought_forward')?.tax ?? 0 : 0;
      await m.query(
        `UPDATE tax_declarations SET state = 'filed', figures = $2::jsonb, amount_payable = $3, credit_carried_forward = $4, credit_brought_forward = $5,
                adjustments = $6::jsonb, reference = COALESCE($7, reference), settlement_entry_id = $8, filed_at = now(), filed_by = $9, updated_at = now()
          WHERE id = $1`,
        [id, JSON.stringify(figures), figures.totals.payable, d.kind === 'vat' ? figures.totals.credit_carried_forward : 0, bf,
          JSON.stringify(d.kind === 'vat' ? figures.adjustments : {}), dto.reference ?? null, entryId, ctx.user?.sub ?? null],
      );
    });
    return this.get(ctx, id);
  }

  /** Filed -> draft (to correct and file again): the settlement entry is reversed. */
  async reopen(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    await conn.transaction(async (m) => {
      const d = await this.row(m, scope, id, true);
      if (d.state !== 'filed') throw new BadRequestException('This return is not filed');
      if (d.kind === 'vat') {
        const later = await m.query(
          `SELECT 1 FROM tax_declarations WHERE kind = 'vat' AND company_id IS NOT DISTINCT FROM $1 AND state = 'filed' AND period_from > $2::date LIMIT 1`,
          [d.company_id, d.period_to],
        );
        if (later.length) throw new BadRequestException('A later VAT return is filed: set that one back to draft first');
      }
      if (d.settlement_entry_id) await this.ledger.reverse(m, d.settlement_entry_id, today(), `VAT return ${d.period_from} – ${d.period_to} back to draft`, ctx.user?.sub ?? null);
      await m.query(
        `UPDATE tax_declarations SET state = 'draft', filed_at = NULL, filed_by = NULL, settlement_entry_id = NULL, updated_at = now() WHERE id = $1`,
        [id],
      );
    });
    return this.get(ctx, id);
  }

  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const d = await this.row(conn, scope, id);
    if (d.state === 'filed') throw new BadRequestException('A filed return cannot be deleted; set it back to draft first');
    await conn.query(`DELETE FROM tax_declarations WHERE id = $1`, [id]);
    return { deleted: true };
  }
}
