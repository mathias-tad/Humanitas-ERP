import { describe, expect, it } from 'vitest';
import { sharedPageModule } from './ModuleContext';

const has = (...mods: string[]) => (m: string) => mods.includes(m);

describe('the module of a page that several modules share', () => {
  it('keeps invoices in the module the user came from (a refresh opened HRMS before)', () => {
    expect(sharedPageModule('/invoicing/invoices/abc', 'accounting', has('hrms', 'sales', 'accounting'))).toBe('accounting');
    expect(sharedPageModule('/invoicing/invoices', 'sales', has('hrms', 'sales', 'accounting'))).toBe('sales');
    expect(sharedPageModule('/invoicing/invoices', 'pos', has('pos'))).toBe('pos');
  });

  it('opens them in Accounting, else Sales, else POS when coming from elsewhere', () => {
    expect(sharedPageModule('/invoicing/invoices', 'hrms', has('hrms', 'sales', 'accounting'))).toBe('accounting');
    expect(sharedPageModule('/customers', 'hrms', has('hrms', 'sales'))).toBe('sales');
    expect(sharedPageModule('/invoicing', 'inventory', has('inventory', 'pos'))).toBe('pos');
  });

  it('vendors belong to Purchasing and Accounting', () => {
    expect(sharedPageModule('/vendors/1', 'accounting', has('purchasing', 'accounting'))).toBe('accounting');
    expect(sharedPageModule('/vendors', 'hrms', has('hrms', 'purchasing'))).toBe('purchasing');
  });

  it('products stay in Manufacturing or Accounting when opened from there, else open in Products', () => {
    expect(sharedPageModule('/products', 'manufacturing', has('products', 'manufacturing'))).toBe('manufacturing');
    expect(sharedPageModule('/products/12', 'accounting', has('products', 'accounting'))).toBe('accounting');
    expect(sharedPageModule('/products', 'hrms', has('hrms', 'products', 'manufacturing'))).toBe('products');
    // Inventory has Products in its menu too (as in Odoo).
    expect(sharedPageModule('/products/7', 'inventory', has('products', 'inventory'))).toBe('inventory');
  });

  it('leaves every other page to the usual rules', () => {
    expect(sharedPageModule('/hr/employees', 'accounting', has('hrms', 'accounting'))).toBeNull();
    expect(sharedPageModule('/settings', 'accounting', has('accounting'))).toBeNull();
    expect(sharedPageModule('/invoicing', 'hrms', has('hrms'))).toBeNull();
  });
});
