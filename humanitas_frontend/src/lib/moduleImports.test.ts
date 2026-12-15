import { describe, expect, it } from 'vitest';

const invoicingFiles = {
  ...import.meta.glob('../components/invoicing/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../pages/invoicing/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../hooks/useInvoicing.ts', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../hooks/useVendorBills.ts', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;

const inventoryFiles = {
  ...import.meta.glob('../components/inventory/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../pages/inventory/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../hooks/useInventory*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;

const salesFiles = {
  ...import.meta.glob('../components/sales/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../pages/sales/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../hooks/useSales.ts', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;

const purchasingFiles = {
  ...import.meta.glob('../components/purchasing/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../pages/purchasing/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../hooks/usePurchasing.ts', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;

const fleetFiles = {
  ...import.meta.glob('../pages/fleet/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('../hooks/useFleet.ts', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;

const IMPORT_RE = /^\s*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/gm;

function findDisallowedImports(files: Record<string, string>, forbidden: RegExp): string[] {
  const violations: string[] = [];
  for (const [file, source] of Object.entries(files)) {
    if (file.endsWith('.test.ts') || file.endsWith('.test.tsx')) continue;
    for (const match of source.matchAll(IMPORT_RE)) {
      const specifier = match[1];
      if (forbidden.test(specifier)) {
        violations.push(`${file} -> ${specifier}`);
      }
    }
  }
  return violations;
}

describe('module import boundaries (AGENTS.md rule 30)', () => {
  it('invoicing never imports sales', () => {
    expect(findDisallowedImports(invoicingFiles, /(?:^|\/)(?:useSales|sales)(?:\/|$)/i)).toEqual([]);
  });

  it('inventory never imports sales or invoicing', () => {
    expect(
      findDisallowedImports(inventoryFiles, /(?:^|\/)(?:useSales|sales|useInvoicing|invoicing)(?:\/|$)/i),
    ).toEqual([]);
  });

  it('purchasing never imports inventory, sales or invoicing', () => {
    expect(
      findDisallowedImports(purchasingFiles, /(?:^|\/)(?:useInventory|inventory|useSales|sales|useInvoicing|invoicing)(?:\/|$)/i),
    ).toEqual([]);
  });

  it('inventory never imports purchasing', () => {
    expect(findDisallowedImports(inventoryFiles, /(?:^|\/)(?:usePurchasing|purchasing|purchase-stock)(?:\/|$)/i)).toEqual([]);
  });

  it('invoicing never imports purchasing (the bridge plugs in through slots)', () => {
    expect(findDisallowedImports(invoicingFiles, /(?:^|\/)(?:usePurchasing|purchasing|purchase-invoicing|usePurchaseBills)(?:\/|$)/i)).toEqual([]);
  });

  it('purchasing never imports the vendor bills', () => {
    expect(findDisallowedImports(purchasingFiles, /useVendorBills|purchase-invoicing/i)).toEqual([]);
  });

  it('sales never imports inventory', () => {
    expect(findDisallowedImports(salesFiles, /(?:^|\/)(?:useInventory|inventory)(?:\/|$)/i)).toEqual([]);
  });

  it('fleet never imports hrms, sales, invoicing, inventory or purchasing', () => {
    expect(
      findDisallowedImports(
        fleetFiles,
        /(?:^|\/)(?:useAttendance|useLeave|usePayroll|useScheduling|useSales|sales|useInvoicing|invoicing|useInventory|inventory|usePurchasing|purchasing|hrms|employees)(?:\/|$)/i,
      ),
    ).toEqual([]);
  });
});
