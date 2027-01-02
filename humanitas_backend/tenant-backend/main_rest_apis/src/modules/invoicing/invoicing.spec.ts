import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { EimsRefusal } from './eims/eims.service';
import { shouldAutoSend } from './eims/eims.service';
import { InvoicesService } from './invoices.service';
import type { TaxClient } from './tax.client';
import {
  amountDue, buyerSnapshot, cancelProblem, coverage, creditEverything, creditNoteProblem, creditableAmounts, creditableQuantities, daysOverdue, debitNoteProblem, debitZeroLinesProblem, discountShare, fixedDiscountProblem, fixedDiscountValue, dueDate, formatNumber, invoiceAmounts,
  linesProblem, paymentProblem, paymentState, paymentTerm, postProblem, regionCode, resetProblem, residual,
  defaultTransactionType, effectiveTaxCode, transactionTypeProblem, BUYER_REQUIREMENTS, TRANSACTION_TYPES, buyerMissing, buyerProblem,
} from './invoicing.rules';
import {
  ALL_INVOICING_PERMISSIONS, INVOICING_ADMIN_ONLY_PERMISSIONS, INVOICING_EMPLOYEE_PERMISSIONS, INVOICING_MANAGER_PERMISSIONS,
} from './invoicing.permissions';
import { SalesInvoicingService } from '../sales/sales-invoicing.service';
import { invoiceProblem, invoiceStatus, toInvoice } from '../sales/sales.rules';
import { PERMISSION_CATALOG } from '../roles/permission-catalog';

/**
 * Invoicing (featureslist §4 and §39): invoices, credit notes and payments, the MoR rules they
 * follow before e-invoicing registers them, and Sales invoicing its orders through it.
 */
type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  const conn = { query, calls, transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(conn)) };
  return conn;
}

const scope: Route[] = [
  [/FROM users WHERE id = \$1 AND COALESCE/, () => [{ id: 'u1', full_name: 'Sara Bekele' }]],
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }, { id: 'c2' }]],
];

const admin: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

const CUSTOMER = { id: 'k1', name: 'Abebe Trading', legal_name: 'Abebe Trading PLC', tin: '0012345678', vat_number: '123456', phone: '0911000000',
  mobile: null, email: 'abebe@example.com', region: 'Addis Ababa', city: 'Addis Ababa', subcity: 'Bole', woreda: '03', is_customer: true,
  is_active: true, payment_terms_days: 30, company_id: 'c1' };
const TEFF = { id: 'p1', name: 'Teff', has_variants: false, is_active: true, can_be_sold: true, company_id: 'c1', item_code: 'P0000001',
  sales_price: '100.0000', tax_code: 'VAT15', excise_rate: '0', invoice_description: 'Teff 50kg', nature_of_supply: 'goods',
  harmonization_code: null, uom_id: 'kg', mor_code: 'KLG' };

function taxOf(lines: { quantity: number | string; unit_price: number | string; discount_percent?: number | string | null }[], tt = 'B2B') {
  const out = lines.map((l) => {
    const total = Math.round(Number(l.quantity) * Number(l.unit_price) * 100) / 100;
    const disc = Math.round(total * Number(l.discount_percent ?? 0)) / 100;
    const pre = total - disc;
    const tax = Math.round(pre * 15) / 100;
    return { line_total: String(total), excise_amount: '0', discount_amount: String(disc), pre_tax_value: String(pre), tax_amount: String(tax), total: String(pre + tax), tax_code: 'VAT15' };
  });
  const sum = (k: keyof (typeof out)[number]) => out.reduce((s, l) => s + Number(l[k]), 0);
  const vat = sum('tax_amount');
  return { lines: out, totals: { total_amount: String(sum('line_total')), total_discount: String(sum('discount_amount')), total_excise: '0',
    untaxed_amount: String(sum('pre_tax_value')), tax_amount: String(vat), grand_total: String(sum('total')),
    vat_withheld: tt === 'B2G' ? String(Math.round(vat * 50) / 100) : '0', income_withholding: '0' } };
}

function build(conn: ReturnType<typeof fakeConn>, opts: { engineDown?: boolean; eims?: unknown } = {}) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn(), list: jest.fn() } as unknown as ActivityTimelineService;
  const taxes = {
    calculate: jest.fn(async (_t: string, tt: string, lines: Parameters<typeof taxOf>[0]) => {
      if (opts.engineDown) throw new ServiceUnavailableException('down');
      return taxOf(lines, tt);
    }),
  } as unknown as TaxClient;
  const hooks = new ModuleHooksService();
  return { service: new InvoicesService(db, timeline, taxes, hooks, opts.eims as never), hooks, timeline, taxes, db };
}

const invoiceRow = (over: Record<string, unknown> = {}) => ({
  id: 'i1', name: null, document_type: 'INV', state: 'draft', payment_state: 'not_paid', transaction_type: 'B2B', customer_id: 'k1',
  customer_name: 'Abebe Trading PLC', customer_tin: '0012345678', currency: 'ETB', invoice_date: '2026-11-29', due_date: '2026-12-29', payment_terms_days: 30,
  payment_mode: 'CASH', amount_total: '1150', amount_due: '1150', amount_paid: '0', amount_credited: '0', amount_residual: '1150',
  totals_stale: false, company_id: 'c1', branch_id: null, irn: null, eims_status: 'not_required', reversed_invoice_id: null,
  customer_region_code: '13', customer_city: 'Addis Ababa',
  source_model: null, source_id: null, ...over,
});

const common = (inv: Record<string, unknown>, lines: Record<string, unknown>[] = [], extra: Route[] = []): Route[] => [
  ...extra,
  ...scope,
  [/FROM contacts WHERE id = \$1/, () => [CUSTOMER]],
  [/FROM eims_codes WHERE list_name = 'region'/, () => [{ code: '13', name: 'Addis Ababa' }, { code: '2', name: 'Oromia' }]],
  [/FROM products p\s+LEFT JOIN product_categories/, (p) => [TEFF].filter((x) => (p[0] as string[]).includes(x.id))],
  [/FROM invoicing_settings/, () => [{ default_payment_mode: 'CASH', default_terms: 'Payment within 30 days' }]],
  [/INSERT INTO invoice_sequences/, (p) => [{ prefix: p[0] === 'CRE' ? 'RINV' : p[0] === 'PAY' ? 'PAY' : 'INV', n: 1 }]],
  [/INSERT INTO invoices/, () => [{ id: 'i1' }]],
  [/INSERT INTO invoice_payments/, () => [{ id: 'pay1' }]],
  [/SELECT \* FROM invoices WHERE id = \$1/, () => [inv]],
  [/SELECT document_type, amount_due, amount_paid, amount_credited FROM invoices/, () => [inv]],
  [/SELECT \* FROM invoice_lines WHERE invoice_id/, () => lines],
  [/FROM invoice_lines l\s+LEFT JOIN products/, () => lines],
  [/count\(\*\)::int AS n FROM invoice_lines/, () => [{ n: lines.filter((l) => !l.display_type).length }]],
  [/SELECT name, amount, payment_mode FROM invoice_payments/, () => [{ name: 'PAY/2026/00001', amount: '500', payment_mode: 'CASH' }]],
];

const LINE = { id: 'il1', invoice_id: 'i1', display_type: null, product_id: 'p1', name: 'Teff 50kg', item_code: 'P0000001', invoice_description: 'Teff 50kg',
  uom_id: 'kg', unit_code: 'KLG', nature_of_supply: 'goods', harmonization_code: null, tax_code: 'VAT15', excise_rate: '0', quantity: '10',
  unit_price: '100', discount_percent: '0', source_line_id: 'sl1', reversed_line_id: null };

describe('Invoicing rules', () => {
  it('numbers, dates and MoR payment terms', () => {
    expect(formatNumber('INV', 2026, 1)).toBe('INV/2026/00001');
    expect(formatNumber('RINV', 2026, 123456)).toBe('RINV/2026/123456');
    expect(dueDate('2026-11-29', 30)).toBe('2026-12-29');
    expect(dueDate('2026-12-31', 0)).toBe('2026-12-31');
    // MoR's own spelling: IMMIDIATE.
    expect(paymentTerm('2026-11-29', '2026-11-29')).toBe('IMMIDIATE');
    expect(paymentTerm('2026-11-29', '2026-12-29')).toBe('CREDIT');
    expect(daysOverdue('2026-11-20', '2026-11-29')).toBe(9);
    expect(daysOverdue('2026-12-20', '2026-11-29')).toBe(0);
  });

  it('owes the total less the VAT a government buyer withholds', () => {
    expect(amountDue('117300', '0')).toBe(117300);
    expect(amountDue('117300', '7650')).toBe(109650);
    expect(invoiceAmounts({ grand_total: '117300.00', vat_withheld: '7650.00' }).amount_due).toBe('109650.00');
    expect(residual(1150, 500, 0)).toBe(650);
    expect(residual(1150, 1000, 300)).toBe(0);
  });

  it('works out the payment state', () => {
    expect(paymentState({ amount_due: 1150, amount_paid: 0, amount_credited: 0 })).toBe('not_paid');
    expect(paymentState({ amount_due: 1150, amount_paid: 500, amount_credited: 0 })).toBe('partial');
    expect(paymentState({ amount_due: 1150, amount_paid: 1150, amount_credited: 0 })).toBe('paid');
    expect(paymentState({ amount_due: 1150, amount_paid: 0, amount_credited: 1150 })).toBe('reversed');
    expect(paymentState({ amount_due: 1150, amount_paid: 650, amount_credited: 500 })).toBe('paid');
  });

  it('follows MoR receipt rules: more than zero, never more than what is due', () => {
    expect(paymentProblem(500, 1150, 'posted')).toBeNull();
    expect(paymentProblem(1150, 1150, 'posted')).toBeNull();
    expect(paymentProblem(0, 1150, 'posted')).toMatch(/more than zero/);
    expect(paymentProblem(1150.01, 1150, 'posted')).toMatch(/more than the 1150.00 still due/);
    expect(paymentProblem(10.005, 1150, 'posted')).toMatch(/2 decimals/);
    expect(paymentProblem(10, 0, 'posted')).toMatch(/already paid/);
    expect(paymentProblem(10, 100, 'draft')).toMatch(/posted invoice/);
    expect(coverage(0)).toBe('FULL');
    expect(coverage(0.01)).toBe('PARTIAL');
  });

  it('posts, resets and cancels only when the law allows', () => {
    expect(postProblem({ state: 'draft', document_type: 'INV', amount_total: 100 }, 1)).toBeNull();
    expect(postProblem({ state: 'draft', document_type: 'INV', amount_total: 100 }, 0)).toMatch(/at least one product line/);
    expect(postProblem({ state: 'draft', document_type: 'INV', amount_total: 100, totals_stale: true }, 1)).toMatch(/tax calculator/);
    expect(postProblem({ state: 'posted', document_type: 'INV', amount_total: 100 }, 1)).toMatch(/Only a draft/);
    const posted = { state: 'posted', irn: null, amount_paid: 0, amount_credited: 0 };
    expect(resetProblem(posted)).toBeNull();
    expect(resetProblem({ ...posted, eims_status: 'ready' })).toBeNull();
    expect(resetProblem({ ...posted, eims_status: 'refused' })).toBeNull();
    expect(resetProblem({ ...posted, irn: 'abc' })).toMatch(/registered with MoR; issue a credit note/);
    expect(resetProblem({ ...posted, eims_status: 'queued' })).toMatch(/being sent to MoR/);
    expect(resetProblem({ ...posted, amount_paid: 10 })).toMatch(/has payments/);
    expect(cancelProblem({ ...posted, state: 'draft' })).toBeNull();
    expect(cancelProblem({ ...posted, irn: 'abc' })).toMatch(/registered with MoR/);
    expect(cancelProblem({ ...posted, state: 'cancel' })).toMatch(/already cancelled/);
  });

  it('credits no more than was invoiced and not yet credited, with a reason', () => {
    const left = creditableQuantities(
      [{ id: 'a', quantity: '10' }, { id: 'b', quantity: '2' }, { id: 's', display_type: 'section', quantity: 0 }],
      [{ reversed_line_id: 'a', quantity: '4' }, { reversed_line_id: 'a', quantity: '1' }],
    );
    expect([...left.entries()]).toEqual([['a', 5], ['b', 2]]);
    const inv = { state: 'posted', document_type: 'INV' };
    expect(creditNoteProblem(inv, undefined, left, 'Damaged goods')).toBeNull();
    expect(creditNoteProblem(inv, [{ line_id: 'a', quantity: 5 }], left, 'Damaged goods')).toBeNull();
    expect(creditNoteProblem(inv, [{ line_id: 'a', quantity: 6 }], left, 'Damaged goods')).toMatch(/At most 5/);
    expect(creditNoteProblem(inv, [{ line_id: 'zz', quantity: 1 }], left, 'Damaged goods')).toMatch(/not on this invoice/);
    expect(creditNoteProblem(inv, undefined, left, ' ')).toMatch(/reason/);
    expect(creditNoteProblem({ ...inv, state: 'draft' }, undefined, left, 'x')).toMatch(/posted invoice/);
    expect(creditNoteProblem({ ...inv, document_type: 'CRE' }, undefined, left, 'x')).toMatch(/Only an invoice/);
    expect(creditNoteProblem(inv, undefined, new Map([['a', 0]]), 'x')).toMatch(/already credited/);
  });

  it('credits by amount within what is left on each line, and "everything" takes what is left', () => {
    const lines = [{ id: 'a', quantity: '10', pre_tax_value: '1000' }, { id: 'b', quantity: '2', pre_tax_value: '300' }, { id: 'h', display_type: 'line_section', quantity: '0' }];
    const credited = [{ reversed_line_id: 'a', quantity: '1', pre_tax_value: '150', price_adjustment: true }, { reversed_line_id: 'b', quantity: '2', pre_tax_value: '300' }];
    const qty = creditableQuantities(lines, credited);
    const amt = creditableAmounts(lines, credited);
    expect(qty.get('a')).toBe(10); // a price adjustment takes no units back
    expect(amt.get('a')).toBe(850);
    expect(amt.get('b')).toBe(0);
    // All 10 units of a are worth 1,000 > 850 left: the rest goes as an amount; b is done.
    expect(creditEverything(lines, qty, amt)).toEqual([{ line_id: 'a', amount: 850 }]);
    // Nothing credited yet: every unit of every line.
    expect(creditEverything(lines, creditableQuantities(lines, []), creditableAmounts(lines, []))).toEqual([{ line_id: 'a', quantity: 10 }, { line_id: 'b', quantity: 2 }]);
  });

  it('takes a line discount as a fixed amount, never with a percent or above the line', () => {
    expect(fixedDiscountProblem(50, 0, 10, 100, 1)).toBeNull();
    expect(fixedDiscountProblem(50, 5, 10, 100, 2)).toBe('Line 2: give the discount as a percent or as an amount, not both');
    expect(fixedDiscountProblem(1000.01, 0, 10, 100, 1)).toBe('Line 1: the discount is more than the line (1000.00)');
    expect(fixedDiscountProblem(-1, 0, 10, 100, 1)).toMatch(/negative/);
    expect(fixedDiscountProblem(undefined, 10, 10, 100, 1)).toBeNull(); // a plain percent
    expect(fixedDiscountValue(49.999)).toBe(50);
    expect(fixedDiscountValue(0)).toBeNull();
    expect(fixedDiscountValue('')).toBeNull();
    expect(discountShare(50, 10, 100)).toBe(5);
    expect(discountShare(33.33, 3, 33.33)).toBe(33.3333);
    expect(discountShare(10, 0, 100)).toBe(0);
  });

  it('posts a debit note only with lines that charge more (MoR gets no zero lines)', () => {
    expect(debitZeroLinesProblem('DEB', [])).toBeNull();
    expect(debitZeroLinesProblem('DEB', ['Teff 50kg'])).toBe('Remove the lines you are not charging more on (no price or quantity): Teff 50kg');
    expect(debitZeroLinesProblem('DEB', ['A', 'B', 'C', 'D', 'E'])).toMatch(/A, B, C and 2 more$/);
    expect(debitZeroLinesProblem('INV', ['A'])).toBeNull();
    expect(debitZeroLinesProblem('CRE', ['A'])).toBeNull();
  });

  it('issues a debit note on a posted invoice at any payment stage, with a reason', () => {
    const inv = { state: 'posted', document_type: 'INV' };
    expect(debitNoteProblem(inv, 'Price corrected')).toBeNull();
    expect(debitNoteProblem(inv, '  ')).toMatch(/reason/);
    expect(debitNoteProblem(inv, 'x'.repeat(201))).toMatch(/200/);
    expect(debitNoteProblem({ ...inv, state: 'draft' }, 'x')).toMatch(/posted invoice/);
    expect(debitNoteProblem({ ...inv, state: 'cancel' }, 'x')).toMatch(/posted invoice/);
    expect(debitNoteProblem({ ...inv, document_type: 'CRE' }, 'x')).toMatch(/Only an invoice/);
    expect(debitNoteProblem({ ...inv, document_type: 'DEB' }, 'x')).toMatch(/Only an invoice/);
  });

  it('snapshots the buyer as MoR wants it', () => {
    const codes = [{ code: '13', name: 'Addis Ababa' }, { code: '2', name: 'Oromia' }];
    expect(regionCode('addis ababa', codes)).toBe('13');
    expect(regionCode('2', codes)).toBe('2');
    expect(regionCode('Mars', codes)).toBeNull();
    const b = buyerSnapshot({ ...CUSTOMER, vat_number: '12345678901234567', legal_name: 'X'.repeat(120), tin: '12AB' }, codes);
    expect(b.customer_name).toHaveLength(100);
    expect(b.customer_vat_number).toHaveLength(13);
    expect(b.customer_tin).toBeNull();
    expect(b.customer_region_code).toBe('13');
    expect(b.customer_wereda).toBe('03');
  });

  it('knows every MoR transaction type and what each needs', () => {
    expect(transactionTypeProblem('B2B', false, '0012345678')).toBeNull();
    expect(transactionTypeProblem('B2B', false, null)).toMatch(/10-digit TIN \(MoR 7008\)/);
    expect(transactionTypeProblem('EXP', false, null)).toMatch(/TIN/);
    expect(transactionTypeProblem('G2B', false, '0012345678')).toMatch(/government sellers/);
    expect(transactionTypeProblem('B2C', true, null)).toMatch(/government seller uses/);
    expect(transactionTypeProblem('G2C', true, null)).toBeNull();
    expect(transactionTypeProblem('G2G', true, null)).toBeNull();
    expect(transactionTypeProblem('EXP', true, '0012345678')).toBeNull();
    expect(transactionTypeProblem('XYZ', false, null)).toMatch(/Unknown/);
    expect(defaultTransactionType({ tin: '0012345678' })).toBe('B2B');
    expect(defaultTransactionType({ tin: null }, true)).toBe('G2C');
    expect(defaultTransactionType({ tin: '0012345678' }, true)).toBe('G2B');
    expect(effectiveTaxCode('VAT15', 'EXP')).toBe('VAT0');
    expect(effectiveTaxCode('TOT2', 'G2C')).toBe('VAT0');
    expect(effectiveTaxCode('VATEX', 'EXP')).toBe('VATEX');
    expect(effectiveTaxCode('VAT15', 'G2G')).toBe('VAT15');
    expect(effectiveTaxCode(null, 'B2B')).toBe('VAT15');
  });

  it('knows what each transaction type needs from the buyer, so the seller can fill it in on the page', () => {
    const none = { customer_tin: null, customer_region_code: null, customer_city: null };
    expect(['B2C', 'G2C', 'G2G'].map((t) => buyerMissing(t, none))).toEqual([[], [], []]);
    expect(buyerMissing('B2B', none)).toEqual(['tin', 'region', 'city']);
    expect(buyerMissing('B2G', { customer_tin: '0012345678', customer_region_code: '13', customer_city: '' })).toEqual(['city']);
    expect(buyerMissing('EXP', { ...none, customer_tin: '12345' })).toEqual(['tin', 'city']);
    expect(buyerProblem('G2B', { ...none, customer_name: 'Ministry of Health' }))
      .toBe("G2B needs the customer's 10-digit TIN, region and city (MoR 7008); add them to Ministry of Health");
    expect(buyerProblem('B2C', none)).toBeNull();
    expect(Object.keys(BUYER_REQUIREMENTS).sort()).toEqual([...TRANSACTION_TYPES].sort());
  });

  it('checks the lines a person types', () => {
    expect(linesProblem([{ product_id: 'p1', quantity: 2, unit_price: 0 }, { display_type: 'note', name: 'Thanks' }])).toBeNull();
    expect(linesProblem([{ product_id: 'p1', quantity: 2 }])).toMatch(/give a price/);
    expect(linesProblem([{ product_id: 'p1', quantity: 0, unit_price: 1 }])).toMatch(/more than zero/);
    expect(linesProblem(Array.from({ length: 1000 }, () => ({ display_type: 'note' as const, name: 'x' })))).toMatch(/999 lines/);
  });

  it('gives salespeople drafts only; posting, resets and payment cancellations stay with billing and admins', () => {
    expect(INVOICING_EMPLOYEE_PERMISSIONS).not.toContain('post_invoices');
    expect(INVOICING_EMPLOYEE_PERMISSIONS).not.toContain('register_invoice_payments');
    for (const p of INVOICING_ADMIN_ONLY_PERMISSIONS) expect(INVOICING_MANAGER_PERMISSIONS).not.toContain(p);
    expect(INVOICING_MANAGER_PERMISSIONS).toContain('post_invoices');
    expect(new Set(ALL_INVOICING_PERMISSIONS).size).toBe(ALL_INVOICING_PERMISSIONS.length);
  });

  it('lists every Invoicing permission in Access Control and in the AI knowledge base, with mobile steps', () => {
    const catalog = new Map(PERMISSION_CATALOG.map((p) => [p.id, p.module]));
    expect(ALL_INVOICING_PERMISSIONS.filter((p) => catalog.get(p) !== 'invoicing')).toEqual([]);
    const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', 'tenant', '20261129000011_ai_knowledge_invoicing.sql'), 'utf8');
    const eims = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', 'tenant', '20261129000015_ai_knowledge_einvoicing.sql'), 'utf8');
    const eimsManual = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', 'tenant', '20261211000204_ai_knowledge_eims_manual_sending.sql'), 'utf8');
    const withholding = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', 'tenant', '20261218000001_ai_knowledge_withholding_certificates.sql'), 'utf8');
    const messages = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', 'tenant', '20261229000202_ai_knowledge_customer_messages.sql'), 'utf8');
    const morBulk = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', 'tenant', '20261230000110_ai_knowledge_mor_bulk_verify.sql'), 'utf8');
    const register = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', 'tenant', '20270109000103_ai_knowledge_eims_register_systems.sql'), 'utf8');
    const cancelApproval = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', 'tenant', '20270116000202_ai_knowledge_eims_cancel_approval.sql'), 'utf8');
    const exportsKb = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', 'tenant', '20270119000101_ai_knowledge_eims_exports.sql'), 'utf8');
    expect(ALL_INVOICING_PERMISSIONS.filter((p) => !(sql + eims + eimsManual + withholding + messages + morBulk + register + cancelApproval + exportsKb).includes(`"${p}"`))).toEqual([]);
    expect(cancelApproval).toContain('"mobile": [');
    expect(register.split('"mobile": [').length - 1).toBe(5);
    expect(morBulk).toContain('"mobile": [');
    expect(messages).toContain('"mobile": [');
    expect(sql.split('"mobile": [').length - 1).toBe(3);
    expect(eims.split('"mobile": [').length - 1).toBe(2);
    expect(eimsManual).toContain('"mobile": [');
  });

  it('writes every AI knowledge migration with the real ai_knowledge_entries columns (a wrong column stops the tenant from opening)', () => {
    const allowed = new Set(['module_key', 'feature_name', 'route_path', 'mobile_screen_name', 'mobile_nav_path', 'platform', 'page_purpose',
      'available_actions', 'button_locations', 'required_permissions', 'step_by_step_instructions']);
    const dir = path.join(__dirname, '..', '..', 'migrations', 'tenant');
    const bad: string[] = [];
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.sql'))) {
      const sql = fs.readFileSync(path.join(dir, f), 'utf8');
      for (const m of sql.matchAll(/INSERT INTO ai_knowledge_entries\s*\(([^)]*)\)/g)) {
        const cols = m[1].split(',').map((c) => c.trim()).filter(Boolean);
        const unknown = cols.filter((c) => !allowed.has(c));
        if (unknown.length) bad.push(`${f}: ${unknown.join(', ')}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('protects registered invoices and payments in the database itself', () => {
    const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', 'tenant', '20261129000009_invoicing.sql'), 'utf8');
    expect(sql).toMatch(/CREATE TRIGGER trg_invoices_guard BEFORE UPDATE OR DELETE ON invoices/);
    expect(sql).toMatch(/CREATE TRIGGER trg_invoice_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON invoice_lines/);
    expect(sql).toMatch(/CREATE TRIGGER trg_invoice_payments_guard BEFORE UPDATE OR DELETE ON invoice_payments/);
    // MoR limits on the snapshot columns.
    expect(sql).toMatch(/customer_tin\s+VARCHAR\(10\)/);
    expect(sql).toMatch(/customer_vat_number\s+VARCHAR\(13\)/);
    expect(sql).toMatch(/item_code\s+VARCHAR\(15\)/);
    expect(sql).toMatch(/invoice_description VARCHAR\(100\)/);
    expect(sql).toMatch(/quantity\s+NUMERIC\(20,4\)/);
  });
});

describe('Invoices service', () => {
  it('drafts an invoice with the buyer and product snapshot, the product price and the engine\'s taxes', async () => {
    const conn = fakeConn(common(invoiceRow()));
    const { service, taxes } = build(conn);
    await service.create(admin, { customer_id: 'k1', invoice_date: '2026-11-29', lines: [{ product_id: 'p1', quantity: 10 }, { display_type: 'note', name: 'Thank you' }] });
    const insert = conn.calls.find((c) => /INSERT INTO invoices/.test(c.sql))!;
    expect(insert.params.slice(0, 12)).toEqual(['B2B', 'k1', 'Abebe Trading PLC', '0012345678', '123456', '13', 'Addis Ababa', 'Bole', '03',
      '0911000000', 'abebe@example.com', '2026-11-29']);
    // Due date from the customer's 30 days; the company's default payment mode and terms.
    expect(insert.params.slice(12, 15)).toEqual(['2026-12-29', 30, 'CASH']);
    expect(insert.params[20]).toBe('Payment within 30 days');
    const lines = conn.calls.filter((c) => /INSERT INTO invoice_lines/.test(c.sql));
    expect(lines).toHaveLength(2);
    // Teff: no price typed -> the product's sales price; MoR snapshot kept.
    expect(lines[0].params.slice(3, 16)).toEqual(['p1', 'Teff 50kg', 'P0000001', 'Teff 50kg', 'kg', 'KLG', 'goods', null, 'VAT15', 0, 10, 100, 0]);
    expect((taxes.calculate as jest.Mock).mock.calls[0][2]).toHaveLength(1);
    const totals = conn.calls.find((c) => /UPDATE invoices SET amount_total_lines/.test(c.sql))!;
    expect(totals.params.slice(4, 9)).toEqual(['150', '1150', '0', '0', '1150.00']);
  });

  it('keeps a draft with stale totals when the engine is down and will not post it', async () => {
    const conn = fakeConn(common(invoiceRow({ totals_stale: true }), [LINE]));
    const { service } = build(conn, { engineDown: true });
    await service.create(admin, { customer_id: 'k1', lines: [{ product_id: 'p1', quantity: 1, unit_price: 100 }] });
    expect(conn.calls.some((c) => /SET totals_stale = true/.test(c.sql))).toBe(true);
    await expect(service.post(admin, 'i1')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('posts with the company\'s next number and announces it', async () => {
    const conn = fakeConn(common(invoiceRow(), [LINE]));
    const { service, hooks } = build(conn);
    const seen: string[] = [];
    hooks.on('invoice.changed', 'test', async (p) => { seen.push(p.change); });
    await service.post(admin, 'i1');
    const seq = conn.calls.find((c) => /INSERT INTO invoice_sequences/.test(c.sql))!;
    expect(seq.params.slice(0, 3)).toEqual(['INV', 2026, 'c1']);
    const upd = conn.calls.find((c) => /SET name = \$1, state = 'posted'/.test(c.sql))!;
    expect(upd.params[0]).toBe('INV/2026/00001');
    expect(conn.calls.some((c) => /SELECT \* FROM invoices WHERE id = \$1 FOR UPDATE/.test(c.sql))).toBe(true);
    expect(seen).toEqual(['posted']);
  });

  it('tells the invoice page whether the tenant has E-invoicing and whether it is on now', async () => {
    const detail = async (eims?: Record<string, unknown>) => {
      const { service } = build(fakeConn(common(invoiceRow(), [LINE])), eims ? { eims } : {});
      return service.get(admin, 'i1') as Promise<Record<string, unknown>>;
    };
    expect(await detail()).toMatchObject({ einvoicing_subscribed: false, einvoicing_active: false });
    expect(await detail({ subscribed: jest.fn(async () => false), active: jest.fn(async () => ({})) })).toMatchObject({ einvoicing_subscribed: false, einvoicing_active: false });
    expect(await detail({ subscribed: jest.fn(async () => true), active: jest.fn(async () => null) })).toMatchObject({ einvoicing_subscribed: true, einvoicing_active: false });
    expect(await detail({ subscribed: jest.fn(async () => true), active: jest.fn(async () => ({ enabled: true })) })).toMatchObject({ einvoicing_subscribed: true, einvoicing_active: true });
  });

  it('with e-invoicing, normal invoices post as ready without calling MoR; POS orders auto-send when enabled and roll back on refusal', async () => {
    // 1. Normal invoice posts as 'ready' and does not call registerNow
    const connNormal = fakeConn(common(invoiceRow({ source_model: 'sale_order' }), [LINE]));
    const readyNormal = { s: { company_id: 'c1', auto_send_pos: true }, c: {} };
    const eimsNormal = { beforePost: jest.fn(async () => []), ready: jest.fn(async () => readyNormal), subscribed: jest.fn(async () => true), active: jest.fn(async () => readyNormal.s), autoSendFor: jest.fn(async (_c: unknown, st: { auto_send_pos?: boolean }, _b: unknown, src: string | null) => shouldAutoSend(st, src)), registerNow: jest.fn() };
    const { service: svcNormal } = build(connNormal, { eims: eimsNormal });
    await svcNormal.post(admin, 'i1');
    expect(eimsNormal.beforePost).toHaveBeenCalled();
    expect(eimsNormal.ready).toHaveBeenCalled();
    expect(eimsNormal.registerNow).not.toHaveBeenCalled();
    expect(connNormal.calls.some((c) => /UPDATE invoices SET eims_status = 'ready'/.test(c.sql))).toBe(true);

    // 2. POS order with auto_send_pos calls registerNow and rolls back on MoR refusal
    const conn = fakeConn(common(invoiceRow({ source_model: 'pos_order' }), [LINE]));
    const ready = { s: { company_id: 'c1', auto_send_pos: true }, c: {} };
    const eims = {
      beforePost: jest.fn(async () => []),
      ready: jest.fn(async () => ready),
      subscribed: jest.fn(async () => true),
      active: jest.fn(async () => ready.s),
      autoSendFor: jest.fn(async (_c: unknown, st: { auto_send_pos?: boolean }, _b: unknown, src: string | null) => shouldAutoSend(st, src)),
      registerNow: jest.fn(async () => { throw new EimsRefusal('7014', 'MoR error 7014: Item code is invalid — A product has no MoR item code.'); }),
    };
    const { service, hooks, timeline } = build(conn, { eims });
    const seen: string[] = [];
    hooks.on('invoice.changed', 'test', async (p) => { seen.push(p.change); });
    const err = await service.post(admin, 'i1').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EimsRefusal);
    expect((err as EimsRefusal).message).toMatch(/^MoR error 7014: Item code is invalid/);
    // Sent inside the posting transaction, so the rollback leaves the draft as it was.
    expect(conn.transaction).toHaveBeenCalled();
    expect((eims.registerNow.mock.calls[0] as unknown[])[2]).toBe(ready);
    expect(seen).toEqual([]);
    expect((timeline.record as jest.Mock).mock.calls.some((c) => /posted/.test(JSON.stringify(c)))).toBe(false);
  });

  it('Store Credit payments lock per customer+company, record note, and cancelPayment reverses the ledger', async () => {
    const conn = fakeConn([
      ...common(invoiceRow({ state: 'posted', name: 'INV/2026/00001', amount_due: '100.00', amount_residual: '100.00', payment_state: 'not_paid', company_id: 'c1' }), [LINE]),
      [/SELECT COALESCE\(SUM\(sc\.amount\), 0\)/, () => [{ balance: 150 }]],
      [/SELECT name, amount, payment_mode FROM invoice_payments WHERE id = \$1/, () => [{ name: 'PAY/2026/00001', amount: '60.00', payment_mode: 'Store Credit' }]],
    ]);
    const { service } = build(conn);
    await service.registerPayment(admin, 'i1', { amount: 60, payment_mode: 'Store Credit' } as never);
    expect(conn.calls.some((c) => /pg_advisory_xact_lock\(hashtext\('store_credit:'/.test(c.sql))).toBe(true);
    const balQuery = conn.calls.find((c) => /COALESCE\(SUM\(sc\.amount\), 0\)/.test(c.sql))!;
    expect(balQuery.sql).toContain('sc.company_id IS NOT DISTINCT FROM $2');
    expect(balQuery.params).toEqual(['k1', 'c1']);
    const payInsert = conn.calls.find((c) => /INSERT INTO invoice_payments/.test(c.sql))!;
    expect(payInsert.params[11]).toBe('applied from store credit; no MoR receipt');

    // cancelPayment writes opposite ledger row (+60 for invoice payment)
    const connCancel = fakeConn([
      [/SELECT \* FROM invoice_payments WHERE id = \$1/, () => [{ id: 'p1', name: 'PAY/2026/00001', invoice_id: 'i1', state: 'posted', payment_mode: 'Store Credit', amount: '60.00', rrn: null, company_id: 'c1', branch_id: null }]],
      [/UPDATE invoice_payments SET state = 'cancelled'/, () => [{ id: 'p1' }]],
      [/SELECT document_type, customer_id, company_id, branch_id FROM invoices WHERE id = \$1/, () => [{ document_type: 'INV', customer_id: 'k1', company_id: 'c1', branch_id: null }]],
      ...common(invoiceRow({ state: 'posted', name: 'INV/2026/00001', company_id: 'c1' }), [LINE]),
    ]);
    const { service: svcCancel } = build(connCancel);
    await svcCancel.cancelPayment(admin, 'p1', { reason: 'mistake' });
    const rev = connCancel.calls.find((c) => /INSERT INTO customer_store_credits/.test(c.sql))!;
    expect(rev.params[1]).toBe(60);
    expect(rev.params[2]).toBe('p1');

    // cancelPayment on a CRE payment refuses if credit was already spent
    const connSpent = fakeConn([
      [/SELECT \* FROM invoice_payments WHERE id = \$1/, () => [{ id: 'p2', name: 'PAY/2026/00002', invoice_id: 'cre1', state: 'posted', payment_mode: 'Store Credit', amount: '60.00', rrn: null, company_id: 'c1', branch_id: null }]],
      [/UPDATE invoice_payments SET state = 'cancelled'/, () => [{ id: 'p2' }]],
      [/SELECT document_type, customer_id, company_id, branch_id FROM invoices WHERE id = \$1/, () => [{ document_type: 'CRE', customer_id: 'k1', company_id: 'c1', branch_id: null }]],
      [/SELECT COALESCE\(SUM\(sc\.amount\), 0\)/, () => [{ balance: 20 }]],
    ]);
    const { service: svcSpent } = build(connSpent);
    await expect(svcSpent.cancelPayment(admin, 'p2', {})).rejects.toThrow(/already spent the credit/);
  });

  it('with e-invoicing not ready, nothing is posted', async () => {
    const conn = fakeConn(common(invoiceRow(), [LINE]));
    const eims = { beforePost: jest.fn(async () => []), ready: jest.fn(async () => { throw new EimsRefusal('CONFIG', 'E-invoicing is on but not ready'); }), autoSendFor: jest.fn(async (_c: unknown, st: { auto_send_pos?: boolean }, _b: unknown, src: string | null) => shouldAutoSend(st, src)), registerNow: jest.fn() };
    const { service } = build(conn, { eims });
    await expect(service.post(admin, 'i1')).rejects.toBeInstanceOf(EimsRefusal);
    expect(eims.registerNow).not.toHaveBeenCalled();
    expect(conn.calls.some((c) => /SET name = \$1, state = 'posted'/.test(c.sql))).toBe(false);
  });

  it('refuses to post a posted invoice or one without product lines', async () => {
    const { service } = build(fakeConn(common(invoiceRow({ state: 'posted', name: 'INV/2026/00001' }), [LINE])));
    await expect(service.post(admin, 'i1')).rejects.toThrow(/Only a draft/);
    const { service: s2 } = build(fakeConn(common(invoiceRow(), [])));
    await expect(s2.post(admin, 'i1')).rejects.toThrow(/at least one product line/);
    // The draft takes the customer's details as they are now: a customer without a TIN cannot be invoiced B2B.
    const noTin: Route[] = [[/FROM contacts WHERE id = \$1/, () => [{ ...CUSTOMER, tin: null }]]];
    const { service: s3 } = build(fakeConn(common(invoiceRow({ customer_tin: null }), [LINE], noTin)));
    await expect(s3.post(admin, 'i1')).rejects.toThrow(/B2B needs the buyer's 10-digit TIN/);
    // …nor one without the region and city a B2B buyer needs; the message names what to add.
    const noAddress: Route[] = [[/FROM contacts WHERE id = \$1/, () => [{ ...CUSTOMER, region: null, city: '' }]]];
    const { service: s4 } = build(fakeConn(common(invoiceRow(), [LINE], noAddress)));
    await expect(s4.post(admin, 'i1')).rejects.toThrow("B2B needs the customer's region and city; add them to Abebe Trading PLC");
  });

  it('saving a draft with the same customer takes their new details but keeps the sales type', async () => {
    const filled: Route[] = [[/FROM contacts WHERE id = \$1/, () => [{ ...CUSTOMER, tin: '0099887766' }]]];
    const conn = fakeConn(common(invoiceRow({ customer_tin: null, transaction_type: 'B2G' }), [LINE], filled));
    const { service } = build(conn);
    await service.update(admin, 'i1', { customer_id: 'k1' } as never);
    const upd = conn.calls.find((c) => /UPDATE invoices SET/.test(c.sql) && c.params.includes('0099887766'))!;
    expect(upd).toBeTruthy();
    expect(upd.sql).not.toMatch(/transaction_type =/);
  });

  it('posts what the seller just filled in on the customer, not the details the draft was made with', async () => {
    const filled: Route[] = [[/FROM contacts WHERE id = \$1/, () => [{ ...CUSTOMER, tin: '0099887766', kebele: '07' }]]];
    const conn = fakeConn(common(invoiceRow({ customer_tin: null, customer_kebele: null }), [LINE], filled));
    const { service } = build(conn);
    await service.post(admin, 'i1');
    const snap = conn.calls.find((c) => /UPDATE invoices SET customer_name = \$1/.test(c.sql))!;
    expect(snap.sql).toMatch(/WHERE id = \$\d+ AND state = 'draft'/);
    expect(snap.params).toEqual(expect.arrayContaining(['0099887766', '07', '13']));
  });

  it('registers a payment as a MoR receipt would state it, and never more than is due', async () => {
    const conn = fakeConn(common(invoiceRow({ state: 'posted', name: 'INV/2026/00001' }), [LINE]));
    const { service } = build(conn);
    await expect(service.registerPayment(admin, 'i1', { amount: 2000 })).rejects.toThrow(/more than the 1150.00 still due/);
    await expect(service.registerPayment(admin, 'i1', { amount: 100, payment_date: '2026-11-01' })).rejects.toThrow(/before its invoice/);
    await service.registerPayment(admin, 'i1', { amount: 500, payment_mode: 'Local Bank Transfer', transaction_number: 'FT2611' });
    const pay = conn.calls.find((c) => /INSERT INTO invoice_payments/.test(c.sql))!;
    // Numbered in the year of the payment date (today when none is given).
    expect(pay.params[0]).toBe(`PAY/${new Date().getFullYear()}/00001`);
    expect(pay.params.slice(3, 7)).toEqual([500, 'ETB', 'Local Bank Transfer', 'FT2611']);
    // Balance before, remaining, coverage.
    expect(pay.params.slice(12, 15)).toEqual([1150, 650, 'PARTIAL']);
    expect(conn.calls.some((c) => /UPDATE invoices SET amount_paid = amount_paid \+ \$1/.test(c.sql))).toBe(true);
    expect(conn.calls.some((c) => /UPDATE invoices SET amount_residual = \$1, payment_state = \$2/.test(c.sql))).toBe(true);
  });

  it('cancels a payment, but never one MoR gave a receipt number', async () => {
    const pay = { id: 'pay1', name: 'PAY/2026/00001', invoice_id: 'i1', amount: '500', state: 'posted', rrn: null, company_id: 'c1', branch_id: null };
    const conn = fakeConn(common(invoiceRow({ state: 'posted', name: 'INV/2026/00001', amount_paid: '500' }), [LINE],
      [
        [/SELECT \* FROM invoice_payments WHERE id = \$1/, () => [pay]],
        [/UPDATE invoice_payments SET state = 'cancelled'/, () => [{ id: 'pay1' }]],
      ]));
    const { service } = build(conn);
    await service.cancelPayment(admin, 'pay1', { reason: 'Bounced cheque' });
    expect(conn.calls.some((c) => /UPDATE invoices SET amount_paid = GREATEST\(0, amount_paid - \$1\)/.test(c.sql))).toBe(true);
    pay.rrn = 'RRN123' as never;
    await expect(service.cancelPayment(admin, 'pay1')).rejects.toThrow(/MoR receipt \(RRN RRN123\)/);
  });

  it('resets to draft only before MoR registration', async () => {
    const { service } = build(fakeConn(common(invoiceRow({ state: 'posted', name: 'INV/2026/00001', irn: 'irn-1', eims_status: 'registered' }), [LINE])));
    await expect(service.resetToDraft(admin, 'i1')).rejects.toThrow(/issue a credit note/);
    const conn = fakeConn(common(invoiceRow({ state: 'posted', name: 'INV/2026/00001' }), [LINE]));
    const { service: ok } = build(conn);
    await ok.resetToDraft(admin, 'i1');
    expect(conn.calls.some((c) => /SET state = 'draft', posted_at = NULL/.test(c.sql))).toBe(true);
  });

  it('a document MoR refused, or never sent, leaves the waiting-for-MoR list when reset or cancelled', async () => {
    const conn = fakeConn(common(invoiceRow({ state: 'posted', name: 'INV/2026/00001', eims_status: 'refused' }), [LINE]));
    await build(conn).service.resetToDraft(admin, 'i1');
    const reset = conn.calls.find((c) => /SET state = 'draft', posted_at = NULL/.test(c.sql))!;
    expect(reset.sql).toContain("eims_status = CASE WHEN eims_status IN ('ready', 'refused') THEN 'not_required'");
    const conn2 = fakeConn(common(invoiceRow({ state: 'posted', name: 'INV/2026/00002', eims_status: 'ready' }), [LINE]));
    await build(conn2).service.cancel(admin, 'i1', { reason: 'Wrong customer' });
    const cancel = conn2.calls.find((c) => /SET state = 'cancel'/.test(c.sql))!;
    expect(cancel.sql).toContain("eims_status = CASE WHEN eims_status IN ('ready', 'refused') THEN 'not_required'");
  });

  it('drafts a credit note for what is still creditable, with the invoice as MoR related document', async () => {
    const conn = fakeConn(common(invoiceRow({ state: 'posted', name: 'INV/2026/00001', irn: 'irn-1' }), [LINE], [
      [/SELECT l.reversed_line_id, l.quantity, l.pre_tax_value, l.line_total, l.price_adjustment/, () => [{ reversed_line_id: 'il1', quantity: '4', pre_tax_value: '400', price_adjustment: false }]],
    ]));
    const { service } = build(conn);
    await expect(service.creditNote(admin, 'i1', { reason: 'Damaged', lines: [{ line_id: 'il1', quantity: 7 }] })).rejects.toThrow(/At most 6/);
    await service.creditNote(admin, 'i1', { reason: 'Damaged bags', invoice_date: '2026-11-30' });
    const insert = conn.calls.find((c) => /INSERT INTO invoices/.test(c.sql))!;
    expect(insert.sql).toMatch(/SELECT 'CRE'/);
    expect(insert.sql).toMatch(/name, id, \$3, irn/);
    expect(insert.params).toEqual(['i1', '2026-11-30', 'Damaged bags', 'u1']);
    const line = conn.calls.find((c) => /INSERT INTO invoice_lines/.test(c.sql))!;
    // 10 invoiced - 4 already credited = 6; it points at the invoice line and keeps the order line.
    expect(line.params[13]).toBe(6);
    // …and is units back, not a price adjustment.
    expect(line.params.slice(22)).toEqual(['sl1', 'il1', false, null]); // no fixed discount
  });

  it('sends a fixed line discount to the tax engine as an amount, with the percent shown', async () => {
    const conn = fakeConn(common(invoiceRow(), [LINE]));
    const { service, taxes } = build(conn);
    await service.create(admin, { customer_id: 'k1', lines: [{ product_id: 'p1', quantity: 10, unit_price: 100, discount_amount: 50 }] });
    const sent = (taxes.calculate as jest.Mock).mock.calls[0][2][0];
    expect(sent).toMatchObject({ discount_percent: 0, discount_amount: 50 });
    const line = conn.calls.find((c) => /INSERT INTO invoice_lines/.test(c.sql))!;
    expect(line.params[15]).toBe(5); // discount_percent: what 50 comes to on 1,000 (shown)
    expect(line.params[25]).toBe(50); // discount_fixed: as typed
    await expect(service.create(admin, { customer_id: 'k1', lines: [{ product_id: 'p1', quantity: 10, unit_price: 100, discount_amount: 50, discount_percent: 5 }] }))
      .rejects.toThrow(/not both/);
  });

  it('a fixed discount follows the units a credit note takes back', async () => {
    const conn = fakeConn(common(invoiceRow({ state: 'posted', name: 'INV/2026/00001', irn: 'irn-1' }), [{ ...LINE, discount_fixed: '50', discount_percent: '5' }], [
      [/SELECT l.reversed_line_id, l.quantity, l.pre_tax_value, l.line_total, l.price_adjustment/, () => []],
    ]));
    const { service, taxes } = build(conn);
    await service.creditNote(admin, 'i1', { reason: 'Returned', lines: [{ line_id: 'il1', quantity: 3 }] });
    expect((taxes.calculate as jest.Mock).mock.calls.at(-1)![2][0]).toMatchObject({ quantity: 3, discount_percent: 0, discount_amount: 15 }); // 3/10 of 50
  });

  it('credits part of a line by amount: one unit at the amount, VAT added, no units back', async () => {
    const conn = fakeConn(common(invoiceRow({ state: 'posted', name: 'INV/2026/00001', irn: 'irn-1' }), [LINE], [
      [/SELECT l.reversed_line_id, l.quantity, l.pre_tax_value, l.line_total, l.price_adjustment/, () => []],
    ]));
    const { service } = build(conn);
    // The line is 10 × 100 = 1,000 before VAT: at most that much can be credited on it.
    await expect(service.creditNote(admin, 'i1', { reason: 'Discount agreed', lines: [{ line_id: 'il1', amount: 1000.01 }] })).rejects.toThrow(/At most 1000.00/);
    await expect(service.creditNote(admin, 'i1', { reason: 'Discount agreed', lines: [{ line_id: 'il1', amount: 150, quantity: 2 }] })).rejects.toThrow(/not both/);
    await service.creditNote(admin, 'i1', { reason: 'Discount agreed', lines: [{ line_id: 'il1', amount: 150 }] });
    const line = conn.calls.find((c) => /INSERT INTO invoice_lines/.test(c.sql))!;
    expect(line.params[4]).toBe('Price adjustment: Teff 50kg');
    expect(line.params[11]).toBe('VAT15'); // the product's VAT, so the tax matches the invoice's
    expect(line.params.slice(13, 16)).toEqual([1, 150, 0]); // quantity 1 at 150, no discount
    expect(line.params.slice(22)).toEqual([null, 'il1', true, null]); // not tied to the order line; a price adjustment; no discount
  });

  it('after a credit by amount, units can only be credited within what is left', async () => {
    const credited = [{ reversed_line_id: 'il1', quantity: '1', pre_tax_value: '150', price_adjustment: true }];
    const conn = fakeConn(common(invoiceRow({ state: 'posted', name: 'INV/2026/00001', irn: 'irn-1' }), [LINE], [
      [/SELECT l.reversed_line_id, l.quantity, l.pre_tax_value, l.line_total, l.price_adjustment/, () => credited],
    ]));
    const { service } = build(conn);
    // 850 left: all 10 units (1,000) no longer fit, 8 units (800) do; the adjustment took no units.
    await expect(service.creditNote(admin, 'i1', { reason: 'Returned', lines: [{ line_id: 'il1', quantity: 10 }] })).rejects.toThrow(/Only 850.00/);
    await service.creditNote(admin, 'i1', { reason: 'Returned', lines: [{ line_id: 'il1', quantity: 8 }] });
    expect(conn.calls.find((c) => /INSERT INTO invoice_lines/.test(c.sql))!.params[13]).toBe(8);
  });

  it('settles the invoice when its credit note is posted', async () => {
    const note = invoiceRow({ id: 'n1', document_type: 'CRE', reversed_invoice_id: 'i1', amount_total: '230', amount_due: '230' });
    const conn = fakeConn(common(note, [{ ...LINE, quantity: '2', reversed_line_id: 'il1' }], [
      [/SELECT id, amount_residual FROM invoices WHERE id = \$1 FOR UPDATE/, () => [{ id: 'i1', amount_residual: '1150' }]],
    ]));
    const { service } = build(conn);
    await service.post(admin, 'n1');
    expect(conn.calls.find((c) => /INSERT INTO invoice_sequences/.test(c.sql))!.params[0]).toBe('CRE');
    const applied = conn.calls.find((c) => /SET amount_credited = amount_credited \+ \$1/.test(c.sql))!;
    expect(applied.params).toEqual([230, 'i1']);
  });

  it('deletes only drafts that never had a number', async () => {
    const { service } = build(fakeConn(common(invoiceRow({ name: 'INV/2026/00001' }))));
    await expect(service.remove(admin, 'i1')).rejects.toBeInstanceOf(BadRequestException);
  });
});

describe('Sales invoicing', () => {
  it('invoices what was ordered or what was delivered, less what is already invoiced', () => {
    const line = { quantity: 10, qty_delivered: 6, qty_invoiced: 4, product_type: 'goods' };
    expect(toInvoice(line, 'order')).toBe(6);
    expect(toInvoice(line, 'delivery')).toBe(2);
    // Services follow the ordered quantity; a return makes it negative (a credit note is due).
    expect(toInvoice({ ...line, product_type: 'service' }, 'delivery')).toBe(6);
    expect(toInvoice({ ...line, qty_delivered: 3 }, 'delivery')).toBe(-1);
    expect(invoiceStatus('sale', 'order', [line])).toBe('to_invoice');
    expect(invoiceStatus('sale', 'delivery', [{ ...line, qty_delivered: 4 }])).toBe('no');
    expect(invoiceStatus('sale', 'order', [{ ...line, qty_invoiced: 10 }])).toBe('invoiced');
    expect(invoiceStatus('draft', 'order', [line])).toBe('no');
    expect(invoiceProblem('draft', [{ qty: 1, left: 1 }])).toMatch(/confirmed sales order/);
    expect(invoiceProblem('sale', [])).toMatch(/nothing to invoice/);
    expect(invoiceProblem('sale', [{ qty: 3, left: 2 }])).toMatch(/At most 2/);
  });

  function sales(conn: ReturnType<typeof fakeConn>) {
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
    const invoices = {
      createFromSource: jest.fn(async () => ({ id: 'i1', amount_total: '690' })),
      cancel: jest.fn(async () => ({})),
    } as unknown as InvoicesService;
    const hooks = new ModuleHooksService();
    const svc = new SalesInvoicingService(db, timeline, invoices, hooks);
    svc.onModuleInit();
    return { svc, invoices, hooks };
  }
  const order = { id: 'o1', name: 'S00001', state: 'sale', invoice_policy: 'delivery', customer_id: 'k1', transaction_type: 'B2B', currency: 'ETB',
    payment_terms_days: 30, customer_reference: 'PO-77', salesperson_id: 'u1', created_by: 'u1', terms: null, company_id: 'c1', branch_id: null };
  const orderLines = [
    { id: 'sl1', display_type: null, product_id: 'p1', name: 'Teff 50kg', item_code: 'P0000001', invoice_description: 'Teff 50kg', uom_id: 'kg',
      unit_code: 'KLG', nature_of_supply: 'goods', harmonization_code: null, tax_code: 'VAT15', excise_rate: '0', quantity: '10',
      qty_delivered: '6', qty_invoiced: '0', unit_price: '100', discount_percent: '5', product_type: 'goods' },
    { id: 'sl2', display_type: 'section', name: 'Extras', quantity: '0', qty_delivered: '0', qty_invoiced: '0', product_type: null },
  ];

  it('drafts the invoice from the order\'s own prices, discounts and snapshot', async () => {
    const conn = fakeConn([...scope,
      [/SELECT \* FROM sales_orders WHERE id = \$1/, () => [order]],
      [/FROM sales_order_lines l LEFT JOIN products p/, () => orderLines]]);
    const { svc, invoices } = sales(conn);
    await svc.createInvoice(admin, 'o1');
    const draft = (invoices.createFromSource as jest.Mock).mock.calls[0][1];
    expect(draft).toMatchObject({ source_model: 'sale_order', source_id: 'o1', origin: 'S00001', customer_reference: 'PO-77', payment_terms_days: 30 });
    // Delivery policy: 6 delivered, nothing invoiced yet -> 6, at the order's price and discount.
    expect(draft.lines).toHaveLength(1);
    expect(draft.lines[0]).toMatchObject({ product_id: 'p1', quantity: 6, unit_price: 100, discount_percent: 5, source_line_id: 'sl1', unit_code: 'KLG' });
    await expect(svc.createInvoice(admin, 'o1', { lines: [{ line_id: 'sl1', quantity: 7 }] })).rejects.toThrow(/At most 6/);
  });

  it('follows its invoices, refuses to cancel an invoiced order and cancels its drafts', async () => {
    const conn = fakeConn([
      [/SELECT name FROM invoices i WHERE i.source_model/, () => [{ name: 'INV/2026/00001' }]],
      [/SELECT id FROM invoices WHERE source_model = \$1 AND source_id = \$2 AND state = 'draft'/, () => [{ id: 'd1' }]],
    ]);
    const { svc, invoices, hooks } = sales(conn);
    expect(hooks.handlers('invoice.changed')).toEqual(['sales']);
    expect(hooks.handlers('sale.cancel')).toEqual(['sales_invoicing']);
    expect(await svc.cancelRefusal(conn as never, 'o1')).toMatch(/INV\/2026\/00001.*credit notes/);
    await svc.onCancelled(admin, conn as never, 'o1');
    expect((invoices.cancel as jest.Mock).mock.calls[0][1]).toBe('d1');
    await hooks.notify('invoice.changed', { tenantId: 't1', ctx: admin, conn: conn as never, invoiceId: 'i1', documentType: 'INV', change: 'posted', sourceModel: 'sale_order', sourceId: 'o1' });
    const refresh = conn.calls.filter((c) => /UPDATE sales_order_lines l SET qty_invoiced/.test(c.sql));
    expect(refresh.length).toBeGreaterThan(0);
    expect(refresh[0].sql).toMatch(/WHEN i.document_type = 'CRE' THEN -il.quantity/);
    expect(refresh[0].sql).toMatch(/i.state <> 'cancel'/);
  });
});

describe('Customer payments list', () => {
  const PAY = { id: 'pay1', name: 'PAY/2026/00001', state: 'posted', payment_date: '2026-12-20', amount: '500', payment_mode: 'Telebirr',
    invoice_id: 'i1', invoice_name: 'INV/2026/00001', customer_name: 'Abebe Trading PLC', eims_status: 'not_required' };
  const routes = (): Route[] => [
    ...scope,
    [/count\(\*\)::int AS total, COALESCE\(sum\(p\.amount\)/, () => [{ total: 1, received: '500.00' }]],
    [/FROM invoice_payments p JOIN invoices i ON i\.id = p\.invoice_id/, () => [PAY]],
    [/AS mor_not_sent/, () => [{ posted: 1, cancelled: 0, mor_not_sent: 0, received_this_month: '500.00' }]],
  ];

  it('lists receipts with their invoice and customer, the amount received and the tab counts', async () => {
    const conn = fakeConn(routes());
    const res = await build(conn).service.listPayments(admin, { search: ' TB-77 ', payment_mode: 'Telebirr', from: '2026-12-01', to: '2026-12-31' });
    expect(res.data).toEqual([PAY]);
    expect(res.meta).toEqual({ page: 1, limit: 40, total: 1 });
    expect(res.received).toBe('500.00');
    expect(res.counts).toMatchObject({ posted: 1, cancelled: 0 });
    const q = conn.calls.find((c) => /ORDER BY p\.payment_date DESC/.test(c.sql))!;
    // Search covers the payment, its invoice, the customer and the transaction / cheque numbers and the MoR RRN.
    expect(q.sql).toMatch(/p\.transaction_number ILIKE \$5/);
    expect(q.sql).toMatch(/p\.rrn ILIKE \$5/);
    expect(q.params.slice(0, 7)).toEqual([null, 'Telebirr', null, null, '%TB-77%', '2026-12-01', '2026-12-31']);
    // Only the companies the person works in.
    expect(q.sql).toMatch(/p\.company_id/);
  });

  it('a cancelled payment is never counted as received', async () => {
    const conn = fakeConn(routes());
    await build(conn).service.listPayments(admin, { mor: 'not_sent' });
    const sum = conn.calls.find((c) => /AS received/.test(c.sql))!;
    expect(sum.sql).toContain(`sum(p.amount) FILTER (WHERE p.state = 'posted')`);
    const list = conn.calls.find((c) => /ORDER BY p\.payment_date DESC/.test(c.sql))!;
    expect(list.sql).toContain(`p.state = 'posted' AND p.payment_mode <> 'Store Credit' AND p.eims_status IN ('ready', 'pending', 'queued', 'refused', 'failed')`);
  });
});

describe('MoR bulk cancel and verify', () => {
  const IRN1 = '1'.repeat(64);
  const IRN2 = '2'.repeat(64);
  const docs: Record<string, Record<string, unknown>> = {
    a: invoiceRow({ id: 'a', name: 'INV/2026/00001', state: 'posted', irn: IRN1, eims_status: 'registered' }),
    b: invoiceRow({ id: 'b', name: 'INV/2026/00002', state: 'posted', irn: IRN2, eims_status: 'registered' }),
    paid: invoiceRow({ id: 'paid', name: 'INV/2026/00003', state: 'posted', irn: '3'.repeat(64), eims_status: 'registered' }),
    draft: invoiceRow({ id: 'draft', name: null, state: 'draft' }),
  };
  const routes = (): Route[] => [
    ...scope,
    [/SELECT \* FROM invoices WHERE id = \$1/, (p) => (docs[p[0] as string] ? [docs[p[0] as string]] : [])],
    [/count\(\*\)::int AS n FROM invoice_payments WHERE invoice_id = \$1/, (p) => [{ n: p[0] === 'paid' ? 1 : 0 }]],
    [/count\(\*\)::int AS n FROM invoices WHERE reversed_invoice_id/, () => [{ n: 0 }]],
  ];

  it('cancels at MoR in one call per company and here only what MoR confirmed; skips what cannot be cancelled', async () => {
    const conn = fakeConn(routes());
    const eims = {
      // The company does not ask for a second person.
      settingsRow: jest.fn(async () => ({ cancel_approval: false })),
      cancelBulkAtMor: jest.fn(async (_t: string, _c: unknown, _co: string | null, irns: string[]) =>
        new Map(irns.map((irn) => [irn, irn === IRN1 ? { ok: true, message: 'Cancelled at MoR' } : { ok: false, message: 'Cancellation period exceeded' }]))),
    };
    const res = await build(conn, { eims }).service.cancelAtMorBulk(admin, ['a', 'b', 'paid', 'draft', 'a'], 2, 'Typed twice');
    expect(eims.cancelBulkAtMor).toHaveBeenCalledTimes(1);
    expect(eims.cancelBulkAtMor.mock.calls[0][3]).toEqual([IRN1, IRN2]);
    expect(res.cancelled).toEqual(['INV/2026/00001']);
    // Checked first: the paid invoice and the draft are skipped with the reason; then MoR's answer per IRN.
    expect(res.failed.map((f) => [f.name, f.message])).toEqual([
      ['INV/2026/00003', expect.stringMatching(/has payments/)],
      ['draft', 'Only a document registered with MoR is cancelled at MoR'],
      ['INV/2026/00002', 'Cancellation period exceeded'],
    ]);
    const updates = conn.calls.filter((c) => /UPDATE invoices SET state = 'cancel', eims_status = 'cancelled'/.test(c.sql));
    expect(updates.map((u) => u.params[4])).toEqual(['a']);
  });

  it('with a second person required, a cancellation becomes a request and nothing goes to MoR', async () => {
    const conn = fakeConn([
      [/FROM eims_cancel_requests WHERE state = 'pending' AND invoice_ids/, () => []],
      [/count\(\*\)::int \+ 1 AS n FROM eims_cancel_requests/, () => [{ n: 7 }]],
      [/INSERT INTO eims_cancel_requests/, (p: unknown[]) => [{ id: 'req-1', number: p[0], invoice_ids: p[1], state: 'pending' }]],
      ...routes(),
    ]);
    const eims = { settingsRow: jest.fn(async () => ({ cancel_approval: true })), cancelBulkAtMor: jest.fn() };
    const res: any = await build(conn, { eims }).service.cancelAtMorBulk(admin, ['a', 'b'], 1);
    expect(eims.cancelBulkAtMor).not.toHaveBeenCalled();
    expect(res.requested).toMatchObject({ id: 'req-1', number: `CXR/${new Date().getFullYear()}/00007` });
    expect(conn.calls.some((c) => /UPDATE invoices SET state = 'cancel'/.test(c.sql))).toBe(false);
  });

  it('needs a remark for reason 4 and refuses nothing silently when MoR is down', async () => {
    const conn = fakeConn(routes());
    await expect(build(conn, { eims: {} }).service.cancelAtMorBulk(admin, ['a'], 4)).rejects.toThrow(/needs a remark/);
    const down = { settingsRow: jest.fn(async () => null), cancelBulkAtMor: jest.fn(async () => { throw new Error('MoR did not answer. Nothing was cancelled'); }) };
    const res = await build(fakeConn(routes()), { eims: down }).service.cancelAtMorBulk(admin, ['a', 'b'], 1);
    expect(res.cancelled).toEqual([]);
    expect(res.failed.every((f) => /Nothing was cancelled/.test(f.message))).toBe(true);
  });

  it('verifies a registered document with MoR and notes the result on its timeline', async () => {
    const conn = fakeConn(routes());
    const eims = { verifyAtMor: jest.fn(async () => ({ registered: true, message: 'Registered with MoR', differences: [{ field: 'Total', ours: '1150.00', mor: '1200.00' }] })) };
    const { service, timeline } = build(conn, { eims });
    const res = await service.verifyAtMor(admin, 'a');
    expect(res.differences[0].field).toBe('Total');
    expect((timeline.record as jest.Mock).mock.calls.at(-1)[1].summary).toMatch(/MoR differs on Total/);
    await expect(service.verifyAtMor(admin, 'draft')).rejects.toThrow(/no IRN yet/);
  });
});
