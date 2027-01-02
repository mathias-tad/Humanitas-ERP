import { cents } from '../accounting/accounting.rules';
import { DEFAULT_ACCOUNT_KEYS } from '../accounting/chart-template';
import { fleetCostLines, type FleetDefaults, type FleetMapping } from './fleet-account.rules';

const D: FleetDefaults = {
  fleet_expense: 'acc-fleet_expense',
  payable: 'acc-payable',
};
const net = (lines: { account_id: string; debit: number; credit: number }[], id: string) =>
  lines.filter((l) => l.account_id === id).reduce((s, l) => s + cents(l.debit) - cents(l.credit), 0) / 100;

describe('Fleet accounting rules', () => {
  it('posts a fleet cost with a custom mapping', () => {
    const mapping: FleetMapping = { debit_account_id: 'fuel-expense', credit_account_id: 'fuel-payable' };
    const lines = fleetCostLines({ amount: 2500, description: 'Diesel', vehicle_name: 'Toyota Hilux' }, mapping, D);
    expect(lines).toHaveLength(2);
    expect(net(lines, 'fuel-expense')).toBe(2500);
    expect(net(lines, 'fuel-payable')).toBe(-2500);
    expect(lines[0].label).toContain('Toyota Hilux');
  });

  it('uses defaults when no mapping exists', () => {
    const lines = fleetCostLines({ amount: 800, description: 'Parking fine' }, null, D);
    expect(lines).toHaveLength(2);
    expect(net(lines, 'acc-fleet_expense')).toBe(800);
    expect(net(lines, 'acc-payable')).toBe(-800);
  });

  it('produces no lines for zero amount', () => {
    expect(fleetCostLines({ amount: 0, description: 'Zero' }, null, D)).toEqual([]);
  });

  it('handles fractional amounts with cents precision', () => {
    const lines = fleetCostLines({ amount: 123.45, description: 'Toll fee' }, null, D);
    expect(net(lines, 'acc-fleet_expense')).toBeCloseTo(123.45, 2);
    expect(net(lines, 'acc-payable')).toBeCloseTo(-123.45, 2);
  });

  it('the template has fleet_expense and payable default keys', () => {
    expect(DEFAULT_ACCOUNT_KEYS).toHaveProperty('fleet_expense');
    expect(DEFAULT_ACCOUNT_KEYS).toHaveProperty('payable');
  });

  it('passes analytic_account_id on the debit line only', () => {
    const lines = fleetCostLines(
      { amount: 1000, description: 'Diesel', analytic_account_id: 'ana-123' },
      null, D,
    );
    expect(lines[0].analytic_account_id).toBe('ana-123');
    expect(lines[1].analytic_account_id).toBeUndefined();
  });

});
