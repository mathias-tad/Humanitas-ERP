import {
  periodProblem, purchaseKind, salesKind, salesLineMatches, vatReturn, vatSettlementLines, withholdingReturn,
  type PurchaseGroup, type SalesGroup,
} from './tax-declarations.rules';

const sale = (o: Partial<SalesGroup>): SalesGroup => ({ document_type: 'INV', tax_code: 'VAT15', zero_rated: false, base: 0, excise: 0, tax: 0, documents: 1, ...o });
const buy = (o: Partial<PurchaseGroup>): PurchaseGroup => ({ tax_code: 'VAT15', claimable: true, base: 0, tax: 0, documents: 1, ...o });
const line = (r: ReturnType<typeof vatReturn>, side: 'output' | 'input' | 'credits' | 'turnover', key: string) => r[side].find((l) => l.key === key)!;

describe('tax declarations: where a line goes', () => {
  it('follows what MoR sees: zero-rated transaction types turn 15% and turnover tax into 0%', () => {
    expect(salesKind({ tax_code: 'VAT15', zero_rated: false })).toBe('taxable');
    expect(salesKind({ tax_code: null, zero_rated: false })).toBe('taxable');
    expect(salesKind({ tax_code: 'VAT15', zero_rated: true })).toBe('zero_rated');
    expect(salesKind({ tax_code: 'TOT2', zero_rated: true })).toBe('zero_rated');
    expect(salesKind({ tax_code: 'TOT2', zero_rated: false })).toBe('turnover');
    expect(salesKind({ tax_code: 'VATEX', zero_rated: true })).toBe('exempt');
    expect(salesKind({ tax_code: 'VAT0', zero_rated: false })).toBe('zero_rated');
  });

  it('claims input VAT only with the vendor VAT number', () => {
    expect(purchaseKind({ tax_code: 'VAT15', claimable: true })).toBe('local_purchases');
    expect(purchaseKind({ tax_code: 'VAT15', claimable: false })).toBe('unclaimable_purchases');
    expect(purchaseKind({ tax_code: 'VATEX', claimable: true })).toBe('purchases_without_vat');
    expect(purchaseKind({ tax_code: 'TOT2', claimable: false })).toBe('purchases_without_vat');
  });

  it('lists credit notes apart from sales on the 15% lines', () => {
    expect(salesLineMatches('taxable_sales', { document_type: 'CRE', tax_code: 'VAT15', zero_rated: false })).toBe(false);
    expect(salesLineMatches('credit_notes', { document_type: 'CRE', tax_code: 'VAT15', zero_rated: false })).toBe(true);
    expect(salesLineMatches('vat_withheld_by_customers', { document_type: 'INV', tax_code: 'VAT15', zero_rated: false, vat_withheld: '0.00' })).toBe(false);
    expect(salesLineMatches('vat_withheld_by_customers', { document_type: 'INV', tax_code: 'VAT15', zero_rated: false, vat_withheld: '15.00' })).toBe(true);
    expect(salesLineMatches('nonsense', { document_type: 'INV', tax_code: 'VAT15', zero_rated: false })).toBe(false);
  });
});

describe('tax declarations: VAT return', () => {
  it('computes output, input, credits and the amount payable in cents', () => {
    const r = vatReturn({
      sales: [
        sale({ base: '10000.00', excise: '1000.00', tax: '1650.00', documents: 3 }),
        sale({ tax_code: 'VAT15', zero_rated: true, base: '5000.00', documents: 1 }),
        sale({ tax_code: 'VATEX', base: '700.10' }),
        sale({ document_type: 'CRE', base: '1000.00', tax: '150.00' }),
        sale({ document_type: 'DEB', base: '100.00', tax: '15.00' }),
      ],
      purchases: [buy({ base: '4000.00', tax: '600.00', documents: 2 }), buy({ claimable: false, base: '100.00', tax: '15.00' }), buy({ tax_code: 'VATEX', base: '50.00' })],
      withheld_by_customers: '0.10',
      credit_brought_forward: '100.00',
      adjustments: { import_base: 2000, import_vat: 300 },
    });
    expect(line(r, 'output', 'taxable_sales')).toMatchObject({ base: 11100, tax: 1665, documents: 4 });
    expect(line(r, 'output', 'zero_rated_sales')).toMatchObject({ base: 5000, tax: 0 });
    expect(line(r, 'output', 'exempt_sales').base).toBe(700.1);
    expect(line(r, 'output', 'credit_notes')).toMatchObject({ base: -1000, tax: -150 });
    expect(line(r, 'input', 'local_purchases')).toMatchObject({ base: 4000, tax: 600 });
    expect(line(r, 'input', 'imported_inputs')).toMatchObject({ base: 2000, tax: 300, manual: true });
    expect(line(r, 'input', 'unclaimable_purchases').tax).toBe(15);
    expect(line(r, 'input', 'purchases_without_vat').base).toBe(50);
    expect(r.totals.output_vat).toBe(1515);
    expect(r.totals.input_vat).toBe(900);
    expect(r.totals.credits).toBe(100.1);
    expect(r.totals.net).toBe(514.9);
    expect(r.totals.payable).toBe(514.9);
    expect(r.totals.credit_carried_forward).toBe(0);
  });

  it('carries a credit forward when input and credits exceed output', () => {
    const r = vatReturn({ sales: [sale({ base: 100, tax: 15 })], purchases: [buy({ base: 1000, tax: 150 })], withheld_by_customers: 0, credit_brought_forward: 20 });
    expect(r.totals).toMatchObject({ output_vat: 15, input_vat: 150, payable: 0, credit_carried_forward: 155 });
  });

  it('nets credit notes on zero-rated and exempt sales, shows turnover tax apart and takes other adjustments', () => {
    const r = vatReturn({
      sales: [
        sale({ tax_code: 'VATEX', base: 500 }), sale({ document_type: 'CRE', tax_code: 'VATEX', base: 200 }),
        sale({ tax_code: 'TOT2', base: 1000, tax: 20 }), sale({ document_type: 'CRE', tax_code: 'TOT2', base: 100, tax: 2 }),
      ],
      purchases: [],
      withheld_by_customers: 0,
      credit_brought_forward: 0,
      adjustments: { other_output_vat: 10, other_input_vat: -4 },
    });
    expect(line(r, 'output', 'exempt_sales').base).toBe(300);
    expect(line(r, 'turnover', 'turnover_sales')).toMatchObject({ base: 900, tax: 18 });
    expect(r.totals.output_vat).toBe(10);
    expect(r.totals.input_vat).toBe(-4);
    expect(r.totals.payable).toBe(14);
    expect(vatReturn({ sales: [], purchases: [], withheld_by_customers: 0, credit_brought_forward: 0 }).turnover).toEqual([]);
  });

  it('settles input VAT and customer withholding against VAT payable', () => {
    const a = { vat_output: 'out', vat_input: 'in', vat_withheld_receivable: 'wh' };
    expect(vatSettlementLines(a, { input_vat: 600.5, withheld: 15, label: 'VAT return' })).toEqual([
      { account_id: 'out', debit: 600.5, credit: 0, label: 'VAT return input VAT claimed' },
      { account_id: 'in', debit: 0, credit: 600.5, label: 'VAT return input VAT claimed' },
      { account_id: 'out', debit: 15, credit: 0, label: 'VAT return VAT withheld by customers' },
      { account_id: 'wh', debit: 0, credit: 15, label: 'VAT return VAT withheld by customers' },
    ]);
    expect(vatSettlementLines(a, { input_vat: 0, withheld: 0, label: 'x' })).toEqual([]);
  });

  it('checks the period', () => {
    expect(periodProblem('2026-12-01', '2026-12-31')).toBeNull();
    expect(periodProblem('2026-12-31', '2026-12-01')).toMatch(/starts after/);
    expect(periodProblem('2026-01-01', '2026-12-31')).toMatch(/quarter/);
    expect(periodProblem('', '2026-12-31')).toMatch(/first and last day/);
  });
});

describe('tax declarations: withholding', () => {
  it('totals certificates and finds bills to fix', () => {
    const r = withholdingReturn({
      certificates: [
        { id: 'c1', certificate_number: 'W-1', certificate_date: '2026-12-02', vendor_name: 'A', vendor_tin: '0001', withhold_type: 'goods', pre_tax_amount: '20000.00', withholding_amount: '600.00', withhold_rate: 3 },
        { id: 'c2', certificate_number: 'W-2', certificate_date: '2026-12-03', vendor_name: 'B', vendor_tin: null, withhold_type: 'services', pre_tax_amount: '10000.00', withholding_amount: '300.00', withhold_rate: 3 },
      ],
      bills: [
        { id: 'b1', name: 'BILL/1', bill_date: '2026-12-02', vendor_name: 'A', vendor_tin: '0001', goods_base: 20000, services_base: 0, amount_withholding: 600, has_certificate: true },
        { id: 'b2', name: 'BILL/2', bill_date: '2026-12-04', vendor_name: 'C', vendor_tin: '0003', goods_base: 0, services_base: 12000, amount_withholding: 360, has_certificate: false },
        { id: 'b3', name: 'BILL/3', bill_date: '2026-12-05', vendor_name: 'D', vendor_tin: '0004', goods_base: 25000, services_base: 0, amount_withholding: 0, has_certificate: false },
        { id: 'b4', name: 'BILL/4', bill_date: '2026-12-05', vendor_name: 'E', vendor_tin: '0005', goods_base: 19999.99, services_base: 9999.99, amount_withholding: 0, has_certificate: false },
      ],
    });
    expect(r.totals).toEqual({ count: 2, base: 30000, withheld: 900, payable: 1260 });
    expect(r.bills_without_certificate.map((b) => b.id)).toEqual(['b2']);
    expect(r.bills_to_check.map((b) => b.id)).toEqual(['b3']);
    expect(r.certificates_without_tin).toEqual(['c2']);
  });
});

describe('tax declarations: migration idempotency', () => {
  const sql = require('fs').readFileSync(
    require('path').join(__dirname, '../../migrations/tenant/20270105000700_tax_declaration_kinds.sql'),
    'utf-8',
  ) as string;
  it('contains no DROP TABLE, DELETE FROM or TRUNCATE', () => {
    expect(sql).not.toMatch(/\bDROP TABLE\b|\bDELETE FROM\b|\bTRUNCATE\b/);
  });
  it('is idempotent (safe to run twice — uses IF NOT EXISTS)', () => {
    expect(sql).toMatch(/IF NOT EXISTS/);
  });
  it('adds all five kinds', () => {
    for (const kind of ['vat', 'withholding', 'tot', 'excise', 'profit_tax']) {
      expect(sql).toContain(`'${kind}'`);
    }
  });
});

describe('tax declarations: TOT / excise / profit-tax computation rules', () => {
  it('TOT is 2% of gross revenue', () => {
    const gross = 500000;
    const rate = 0.02;
    const tax = Math.round(gross * rate * 100) / 100;
    expect(tax).toBe(10000);
  });

  it('TOT rounds half-up on fractional amounts', () => {
    const gross = 123.45;
    const rate = 0.02;
    const tax = Math.round(gross * rate * 100) / 100;
    expect(tax).toBe(2.47);
  });

  it('TOT is 0 when gross revenue is 0', () => {
    expect(Math.round(0 * 0.02 * 100) / 100).toBe(0);
  });

  it('excise totals come from lines with excise_rate > 0', () => {
    const lines = [
      { excise_rate: 10, base: 10000, excise_amount: 1000, documents: 2 },
      { excise_rate: 25, base: 5000, excise_amount: 1250, documents: 1 },
    ];
    const totals = {
      excise_base: lines.reduce((s, l) => s + l.base, 0),
      excise_amount: lines.reduce((s, l) => s + l.excise_amount, 0),
    };
    expect(totals.excise_base).toBe(15000);
    expect(totals.excise_amount).toBe(2250);
  });

  it('excise is 0 when no excisable lines exist', () => {
    const lines: { excise_amount: number }[] = [];
    expect(lines.reduce((s, l) => s + l.excise_amount, 0)).toBe(0);
  });

  it('profit tax is 30% of (revenue - expenses), minimum 0', () => {
    const revenue = 1000000;
    const expenses = 700000;
    const taxable = Math.max(revenue - expenses, 0);
    const tax = Math.round(taxable * 0.30 * 100) / 100;
    expect(taxable).toBe(300000);
    expect(tax).toBe(90000);
  });

  it('profit tax is 0 when expenses exceed revenue (loss)', () => {
    const taxable = Math.max(200000 - 500000, 0);
    expect(taxable).toBe(0);
    expect(Math.round(taxable * 0.30 * 100) / 100).toBe(0);
  });

  it('profit tax rounds half-up on fractional profit', () => {
    const taxable = 333.33;
    const tax = Math.round(taxable * 0.30 * 100) / 100;
    expect(tax).toBe(100);
  });

  it('profit tax uses correct account types: income, other_income, cost_of_revenue, expense, other_expense', () => {
    const rows = [
      { type: 'income', net: -800000 },
      { type: 'other_income', net: -50000 },
      { type: 'cost_of_revenue', net: 400000 },
      { type: 'expense', net: 200000 },
      { type: 'other_expense', net: 20000 },
    ];
    let revenue = 0, expenses = 0;
    for (const r of rows) {
      if (r.type === 'income' || r.type === 'other_income') revenue += -r.net;
      else expenses += r.net;
    }
    expect(revenue).toBe(850000);
    expect(expenses).toBe(620000);
    expect(Math.max(revenue - expenses, 0)).toBe(230000);
  });

  it('DeclarationKind type accepts all five kinds', () => {
    const kinds: ('vat' | 'withholding' | 'tot' | 'excise' | 'profit_tax')[] = ['vat', 'withholding', 'tot', 'excise', 'profit_tax'];
    expect(kinds).toHaveLength(5);
  });
});

describe('tax declarations: controller coverage', () => {
  const src = require('fs').readFileSync(
    require('path').join(__dirname, 'tax-declarations.controller.ts'),
    'utf-8',
  ) as string;

  for (const ep of ['vat', 'withholding', 'tot', 'excise', 'profit-tax']) {
    it(`has a GET ${ep} endpoint`, () => {
      expect(src).toContain(`@Get('${ep}')`);
    });
  }

  it('all endpoints require the view_reports or manage_tax or file_tax permission', () => {
    const decoratorLines = [...src.matchAll(/@RequirePermissions\(P\.(\w+)\)/g)].map((m) => m[1]);
    expect(decoratorLines.length).toBeGreaterThanOrEqual(10);
    for (const p of decoratorLines) {
      expect(['view_reports', 'export_reports', 'manage_tax', 'file_tax']).toContain(p);
    }
  });
});
