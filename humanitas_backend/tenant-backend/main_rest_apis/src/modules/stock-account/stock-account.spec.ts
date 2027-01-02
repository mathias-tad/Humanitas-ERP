import { cents } from '../accounting/accounting.rules';
import { DEFAULT_ACCOUNT_KEYS, ET_CHART, ET_JOURNALS } from '../accounting/chart-template';
import { billLines, type Accounts } from '../invoicing-account/invoicing-account.rules';
import {
  counterpartOf, isValuedMove, moveLines, openingLines, priceDifferenceLines, landedCostLines,
  valuationCheck, transitLines, transitDirection, type StockAccounts, type TransitAccounts,
} from './stock-account.rules';

const A = Object.fromEntries(Object.keys(DEFAULT_ACCOUNT_KEYS).map((k) => [k, `acc-${k}`])) as unknown as Accounts;
const S = A as unknown as StockAccounts;
const net = (lines: { account_id: string; debit: number; credit: number }[], key: string) =>
  lines.filter((l) => l.account_id === `acc-${key}`).reduce((s, l) => s + cents(l.debit) - cents(l.credit), 0) / 100;

describe('Stock accounting rules', () => {
  it('finds the account on the other side of the inventory account', () => {
    // A receipt's vendor side is empty; a delivery's customer side is empty.
    expect(counterpartOf({ from_usage: null, to_usage: 'internal', transfer_type: 'receipt', move_type: 'receipt' })).toBe('stock_input');
    expect(counterpartOf({ from_usage: 'internal', to_usage: null, transfer_type: 'delivery', move_type: 'delivery' })).toBe('cogs');
    expect(counterpartOf({ from_usage: 'internal', to_usage: null, transfer_type: 'return_out', move_type: 'return' })).toBe('stock_input');
    expect(counterpartOf({ from_usage: null, to_usage: 'internal', transfer_type: 'return_in', move_type: 'return' })).toBe('cogs');
    // Locations named by their usage.
    expect(counterpartOf({ from_usage: 'supplier', to_usage: 'internal', transfer_type: null, move_type: 'receipt' })).toBe('stock_input');
    expect(counterpartOf({ from_usage: 'internal', to_usage: 'customer', transfer_type: null, move_type: 'delivery' })).toBe('cogs');
    expect(counterpartOf({ from_usage: 'internal', to_usage: 'scrap', transfer_type: null, move_type: 'scrap' })).toBe('stock_adjustment');
    expect(counterpartOf({ from_usage: 'inventory', to_usage: 'internal', transfer_type: null, move_type: 'adjustment' })).toBe('stock_adjustment');
    expect(counterpartOf({ from_usage: 'internal', to_usage: 'production', transfer_type: null, move_type: 'consumption' })).toBe('wip');
    expect(counterpartOf({ from_usage: 'production', to_usage: 'internal', transfer_type: null, move_type: 'production' })).toBe('wip');
    // Inside the stock (and transit, the goods keep their value on the road): nothing to post.
    expect(counterpartOf({ from_usage: 'internal', to_usage: 'internal', transfer_type: 'internal', move_type: 'internal' })).toBeNull();
    expect(counterpartOf({ from_usage: 'internal', to_usage: 'transit', transfer_type: 'internal', move_type: 'internal' })).toBeNull();
    expect(isValuedMove({ from_usage: 'transit', to_usage: 'internal' })).toBe(false);
    expect(isValuedMove({ from_usage: null, to_usage: 'internal' })).toBe(true);
  });

  it('posts a receipt into stock and a delivery to the cost of goods sold, balanced', () => {
    const receipt = moveLines('1000.00', 'stock_input', S, 'WH/IN/00001 Paper', 'vendor');
    expect(net(receipt, 'stock_valuation')).toBe(1000);
    expect(net(receipt, 'stock_input')).toBe(-1000);
    const delivery = moveLines('-650.5', 'cogs', S, 'WH/OUT/00001 Paper', 'customer');
    expect(net(delivery, 'cogs')).toBe(650.5);
    expect(net(delivery, 'stock_valuation')).toBe(-650.5);
    expect(delivery.every((l) => l.partner_id === 'customer')).toBe(true);
    expect(moveLines(0, 'cogs', S, 'x', null)).toEqual([]);
    // A loss on a count or scrap is an expense; a gain the other way.
    expect(net(moveLines(-20, 'stock_adjustment', S, 'Count', null), 'stock_adjustment')).toBe(20);
    expect(net(moveLines(15, 'stock_adjustment', S, 'Count', null), 'stock_adjustment')).toBe(-15);
    // Manufacturing: components out to production debit WIP; finished goods in credit WIP.
    const componentsOut = moveLines('-500', 'wip', S, 'MO00001 consumption', null);
    expect(net(componentsOut, 'wip')).toBe(500);
    expect(net(componentsOut, 'stock_valuation')).toBe(-500);
    const finishedIn = moveLines('750', 'wip', S, 'MO00001 production', null);
    expect(net(finishedIn, 'stock_valuation')).toBe(750);
    expect(net(finishedIn, 'wip')).toBe(-750);
  });

  it('moves a standard-cost price difference out of goods received not yet billed', () => {
    const paidMore = priceDifferenceLines(30, S, 'PPV', 'vendor');
    expect(net(paidMore, 'price_difference')).toBe(30);
    expect(net(paidMore, 'stock_input')).toBe(-30);
    const paidLess = priceDifferenceLines(-12.5, S, 'PPV', 'vendor');
    expect(net(paidLess, 'price_difference')).toBe(-12.5);
    expect(net(paidLess, 'stock_input')).toBe(12.5);
  });

  it('posts the opening stock against the chosen account and checks the ledger against the stock', () => {
    const o = openingLines('5400.25', 'inv', 'suspense', 'Opening stock');
    expect(o).toEqual([
      { account_id: 'inv', debit: 5400.25, credit: 0, label: 'Opening stock', partner_id: null },
      { account_id: 'suspense', debit: 0, credit: 5400.25, label: 'Opening stock', partner_id: null },
    ]);
    expect(valuationCheck('5400.25', 5400.25)).toEqual({ ledger: '5400.25', stock: '5400.25', difference: '0.00', matches: true });
    expect(valuationCheck(100, '99.5').matches).toBe(false);
  });

  it('a vendor bill of storable products clears goods received instead of an expense', () => {
    const bill = { name: 'BILL/1', vendor_id: 'v', amount_due: 2240 + 115, amount_withholding: 60, amount_total: 2415 };
    const lines = billLines(bill, [
      { tax_code: 'VAT15', stock: true, net: 1500, excise: 0, tax: 225 },
      { tax_code: 'VAT15', stock: false, net: 600, excise: 0, tax: 90 },
    ], A);
    expect(net(lines, 'stock_input')).toBe(1500);
    expect(net(lines, 'expense')).toBe(600);
    expect(net(lines, 'vat_input')).toBe(315);
    expect(net(lines, 'payable')).toBe(-2355);
    const d = lines.reduce((s, l) => s + cents(l.debit), 0);
    const c = lines.reduce((s, l) => s + cents(l.credit), 0);
    expect(d).toBe(c);
  });

  it('a vendor credit note is booked the other way round: we owe the vendor less', () => {
    const note = { name: 'BCRE/1', vendor_id: 'v', amount_due: 230, amount_withholding: 0, amount_total: 230, document_type: 'CRE' };
    const lines = billLines(note, [{ tax_code: 'VAT15', stock: false, net: 200, excise: 0, tax: 30 }], A);
    expect(net(lines, 'payable')).toBe(230);
    expect(net(lines, 'expense')).toBe(-200);
    expect(net(lines, 'vat_input')).toBe(-30);
    // A debit note (more to pay) is booked like a bill.
    const deb = billLines({ ...note, name: 'BDEB/1', document_type: 'DEB' }, [{ tax_code: 'VAT15', stock: false, net: 200, excise: 0, tax: 30 }], A);
    expect(net(deb, 'payable')).toBe(-230);
  });

  it('the chart template has the inventory accounts, the STJ journal and their defaults', () => {
    const codes = new Set(ET_CHART.map((a) => a.code));
    for (const k of ['stock_valuation', 'stock_input', 'cogs', 'stock_adjustment', 'price_difference', 'wip', 'production_cost_absorbed', 'production_variance'] as const) {
      expect(codes.has(DEFAULT_ACCOUNT_KEYS[k])).toBe(true);
    }
    expect(ET_JOURNALS.find((j) => j.code === 'STJ')?.account).toBe('1200');
  });

  describe('goods in transit', () => {
    const T: TransitAccounts = { stock_valuation: 'acc-stock_valuation', goods_in_transit: 'acc-goods_in_transit' };

    it('detects the transit direction from location usages', () => {
      expect(transitDirection({ from_usage: 'internal', to_usage: 'transit' })).toBe('ship');
      expect(transitDirection({ from_usage: 'transit', to_usage: 'internal' })).toBe('receive');
      expect(transitDirection({ from_usage: 'internal', to_usage: 'internal' })).toBeNull();
      expect(transitDirection({ from_usage: 'transit', to_usage: 'transit' })).toBeNull();
      expect(transitDirection({ from_usage: 'supplier', to_usage: 'internal' })).toBeNull();
      // An import shipped by the vendor sits in transit; goods leaving transit to a customer come out of it.
      expect(transitDirection({ from_usage: null, to_usage: 'transit' })).toBe('ship');
      expect(transitDirection({ from_usage: 'transit', to_usage: 'customer' })).toBe('receive');
    });

    it('ships goods: Dr Goods in transit, Cr Inventory', () => {
      const lines = transitLines('1500.00', 'ship', T, 'Transfer to warehouse B');
      expect(lines).toHaveLength(2);
      expect(net(lines, 'goods_in_transit')).toBe(1500);
      expect(net(lines, 'stock_valuation')).toBe(-1500);
    });

    it('receives goods: Dr Inventory, Cr Goods in transit', () => {
      const lines = transitLines('1500.00', 'receive', T, 'Receive at warehouse B');
      expect(lines).toHaveLength(2);
      expect(net(lines, 'stock_valuation')).toBe(1500);
      expect(net(lines, 'goods_in_transit')).toBe(-1500);
    });

    it('skips zero-value transit moves', () => {
      expect(transitLines(0, 'ship', T, 'x')).toEqual([]);
      expect(transitLines('0.00', 'receive', T, 'x')).toEqual([]);
    });

    it('the goods_in_transit default key and account are in the template', () => {
      const codes = new Set(ET_CHART.map((a) => a.code));
      expect(codes.has(DEFAULT_ACCOUNT_KEYS.goods_in_transit)).toBe(true);
    });
  });

  describe('landed-cost variances', () => {
    it('posts landed cost: Dr stock_valuation, Cr the vendor bill account', () => {
      const lines = landedCostLines(250, 'acc-expense', S, 'Freight on PO-001', 'carrier');
      expect(lines).toHaveLength(2);
      expect(net(lines, 'stock_valuation')).toBe(250);
      expect(lines[1].account_id).toBe('acc-expense');
      expect(lines[1].credit).toBe(250);
      expect(lines[0].partner_id).toBe('carrier');
    });

    it('falls back to stock_input when no vendor bill account', () => {
      const lines = landedCostLines(300, S.stock_input, S, 'Customs PO-002', null);
      expect(net(lines, 'stock_valuation')).toBe(300);
      expect(net(lines, 'stock_input')).toBe(-300);
    });

    it('handles negative adjustments (reversed landed cost)', () => {
      const lines = landedCostLines(-100, 'acc-expense', S, 'Credit note on freight', 'carrier');
      expect(net(lines, 'stock_valuation')).toBe(-100);
      expect(lines[1].debit).toBe(100);
    });

    it('returns empty for zero amount', () => {
      expect(landedCostLines(0, 'acc-expense', S, 'x', null)).toEqual([]);
    });
  });
});
