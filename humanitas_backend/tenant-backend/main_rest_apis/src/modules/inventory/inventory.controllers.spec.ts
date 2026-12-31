import 'reflect-metadata';
import { PERMISSIONS_KEY } from '../auth/decorators/permissions.decorator';
import { MODULE_KEY } from '../auth/guards/module-subscription.guard';
import {
  InventoryLocationsController,
  InventoryStockController,
  InventoryTransfersController,
  InventoryTransitController,
  InventoryWarehousesController,
} from './inventory.controllers';
import { InventoryStocktakesController } from './stocktakes.controller';
import { InventoryLotsController, InventoryTrackingController, InventoryTransferLotsController } from './lots.controller';
import { InventoryReplenishmentController } from './replenishment.controller';
import { InventoryScrapController } from './scrap.controller';
import { InventoryOverviewController, InventorySettingsController } from './settings.controller';
import { InventoryReportsController } from './reports.controller';
import { InventoryOperationsController, InventoryPutawayController, InventoryRoutesController } from './routes.controller';
import { InventoryPackagesController, InventoryTransferPackagesController } from './packages.controller';
import { InventoryBatchesController } from './batches.controller';
import { InventoryForecastController } from './forecast.controller';
import { InventoryStockRequestsController } from './requests.controller';
import { InventoryDeliveryProofsController } from './proofs.controller';
import { InventoryStockRoutesController, InventoryConsignmentController } from './stock-routes.controller';
import { readFileSync } from 'fs';
import { join } from 'path';
import { ALL_INVENTORY_PERMISSIONS } from './inventory.permissions';

/**
 * AGENTS.md rules 4, 27 and 25: every inventory controller is gated by the subscription, each
 * endpoint carries exactly one registered permission, and that permission is one of the
 * module's granular set (one per action, never a bundled `manage_*`).
 */
const controllers = [
  InventoryWarehousesController, InventoryLocationsController, InventoryStockController, InventoryTransfersController, InventoryStocktakesController,
  InventoryLotsController, InventoryTrackingController, InventoryTransferLotsController, InventoryReplenishmentController,
  InventoryScrapController, InventorySettingsController, InventoryOverviewController, InventoryReportsController,
  InventoryRoutesController, InventoryPutawayController, InventoryOperationsController,
  InventoryPackagesController, InventoryTransferPackagesController, InventoryBatchesController, InventoryForecastController, InventoryTransitController, InventoryStockRequestsController,
  InventoryDeliveryProofsController,
  InventoryStockRoutesController, InventoryConsignmentController,
];

function handlers(cls: new (...args: never[]) => object) {
  return Object.getOwnPropertyNames(cls.prototype)
    .filter((n) => n !== 'constructor')
    .map((n) => ({ name: `${cls.name}.${n}`, fn: (cls.prototype as Record<string, unknown>)[n] as object }));
}

describe('Inventory controllers', () => {
  it.each(controllers.map((c) => [c.name, c]))('%s requires the inventory module', (_n, cls) => {
    expect(Reflect.getMetadata(MODULE_KEY, cls)).toBe('inventory');
  });

  const all = controllers.flatMap((c) => handlers(c as never));
  expect(all.length).toBeGreaterThan(0);

  it.each(all.map((h) => [h.name, h.fn]))('%s requires exactly one registered inventory permission', (_n, fn) => {
    const perms: string[] = Reflect.getMetadata(PERMISSIONS_KEY, fn);
    expect(perms).toHaveLength(1);
    expect(ALL_INVENTORY_PERMISSIONS).toContain(perms[0]);
    expect(perms[0]).toMatch(/^(view|create|edit|delete|restore|export|adjust|validate|cancel|count|approve|quarantine|recall|order|reverse|consume)_/);
  });

  it('no endpoint uses a bundled manage_* permission (rule 27)', () => {
    for (const h of all) {
      const perms: string[] = Reflect.getMetadata(PERMISSIONS_KEY, h.fn);
      expect(perms[0]).not.toMatch(/^manage_/);
    }
  });
});

describe('Inventory AI knowledge (rules 20, 24.27)', () => {
  // Each Inventory feature adds its own knowledge migration; together they cover every permission.
  const dir = join(__dirname, '../../migrations/tenant');
  const base = readFileSync(join(dir, '20261127000002_ai_knowledge_inventory.sql'), 'utf8');
  const sql = [base, ...['20261128000004_ai_knowledge_stocktakes.sql', '20261128000006_ai_knowledge_lots.sql', '20261128000008_ai_knowledge_replenishment.sql',
    '20261128000010_ai_knowledge_scrap.sql', '20261128000011_ai_knowledge_inventory_overview.sql',
    '20261129000001_ai_knowledge_inventory_reports.sql',
    '20261129000002_inventory_routes_putaway.sql', '20261129000003_inventory_packages.sql', '20261209000004_inventory_batches.sql', '20261209000007_inventory_stock_requests.sql',
    '20261210000005_inventory_count_approval.sql', '20261210000020_inventory_cost_variances.sql',
    '20261210000060_inventory_dispatch.sql', '20270113000003_ai_knowledge_stock_routes.sql', '20270113000004_stock_on_hand_owner.sql']
    .map((f) => readFileSync(join(dir, f), 'utf8'))].join('\n');
  it.each(ALL_INVENTORY_PERMISSIONS)('mentions the %s permission', (p) => expect(sql).toContain(`"${p}"`));
  it('describes every Inventory page with web and mobile steps', () => {
    for (const r of ['/inventory', '/inventory/warehouses', '/inventory/locations', '/inventory/transfers', '/inventory/movements']) {
      expect(sql).toContain(`'${r}'`);
    }
    expect(sql).toContain("'/inventory/stocktakes'");
    expect(sql).toContain("'/inventory/batches'");
    expect(sql).toContain("'/inventory/replenishment'");
    expect(sql).toContain("'/inventory/scrap'");
    expect(sql).toContain("'/inventory/overview'");
    expect(sql).toContain("'/inventory/settings'");
    expect(sql).toContain("'/inventory/reports'");
    expect(sql).toContain("'/inventory/putaway'");
    expect(sql).toContain("'/inventory/packages'");
    expect(sql).toContain("'/inventory/batch-transfers'");
    expect(sql).toContain("'/inventory/stock-requests'");
    expect(sql).toContain("'/inventory/stock-routes'");
    expect(sql).toContain("'/inventory/consignment'");
    expect(base.match(/"mobile": \[/g)).toHaveLength(6);
    expect(sql.match(/"mobile": \[/g)).toHaveLength(22);
    expect(sql).toContain("'Dispatch: weights, scan verification and proof of delivery'");
  });

  it('uses every permission it grants on some endpoint', () => {
    const used = new Set(controllers.flatMap((c) => handlers(c as never)).map((h) => (Reflect.getMetadata(PERMISSIONS_KEY, h.fn) as string[])[0]));
    // view_stock_valuation is checked inside the stock and transfer endpoints (money columns).
    expect(ALL_INVENTORY_PERMISSIONS.filter((p) => !used.has(p) && p !== 'view_stock_valuation')).toEqual([]);
  });
});
