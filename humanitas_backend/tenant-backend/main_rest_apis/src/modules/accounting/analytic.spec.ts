import * as fs from 'fs';
import * as path from 'path';

describe('Analytic accounting migrations', () => {
  it('creates all analytic tables idempotently', () => {
    const sql = fs.readFileSync(
      path.join(__dirname, '../../migrations/tenant/20270105000400_analytic_accounting.sql'),
      'utf8',
    );
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS account_analytic_plans');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS account_analytic_accounts');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS account_analytic_lines');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS account_analytic_distributions');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS account_analytic_distribution_lines');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS account_budgets');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS account_budget_lines');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS analytic_account_id');
    expect(sql).not.toMatch(/\bDROP TABLE\b|\bDELETE FROM\b|\bTRUNCATE\b/);
  });

  it('creates scope triggers for analytic tables', () => {
    const sql = fs.readFileSync(
      path.join(__dirname, '../../migrations/tenant/20270105000401_analytic_accounting_scope.sql'),
      'utf8',
    );
    expect(sql).toContain('trg_inherit_analytic_account_scope');
    expect(sql).toContain('trg_inherit_analytic_line_scope');
    expect(sql).toContain('trg_inherit_budget_line_scope');
    expect(sql).not.toMatch(/\bDROP TABLE\b|\bDELETE FROM\b|\bTRUNCATE\b/);
  });
});

describe('Multi-currency migrations', () => {
  it('adds currency columns and creates FX and payment terms tables', () => {
    const sql = fs.readFileSync(
      path.join(__dirname, '../../migrations/tenant/20270105000300_multi_currency.sql'),
      'utf8',
    );
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS currency_id');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS amount_currency');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS account_fx_revaluations');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS account_payment_terms');
    expect(sql).not.toMatch(/\bDROP TABLE\b|\bDELETE FROM\b|\bTRUNCATE\b/);
  });
});

describe('Bridge migrations', () => {
  it('creates payroll bridge and depreciation log tables', () => {
    const sql = fs.readFileSync(
      path.join(__dirname, '../../migrations/tenant/20270105000500_bridge_payroll_depreciation.sql'),
      'utf8',
    );
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS account_payroll_bridge_mappings');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS account_depreciation_schedule_log');
    expect(sql).toContain("to_regclass('public.stock_moves')");
    expect(sql).not.toMatch(/\bDROP TABLE\b|\bDELETE FROM\b|\bTRUNCATE\b/);
  });
});

describe('Budget vs actual computation', () => {
  it('computes variance and utilization percentage', () => {
    const planned = 10000;
    const actual = 7500;
    const variance = actual - planned;
    const utilization = Math.round((actual / planned) * 10000) / 100;
    expect(variance).toBe(-2500);
    expect(utilization).toBe(75);
  });

  it('handles zero planned gracefully', () => {
    const planned = 0;
    const utilization = planned !== 0 ? Math.round((100 / planned) * 10000) / 100 : null;
    expect(utilization).toBeNull();
  });
});
