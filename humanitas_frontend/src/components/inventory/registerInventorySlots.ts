import { registerSlot } from '@/lib/moduleSlots';
import { ProductStockTab } from './ProductStockTab';
import { SalesLineStockPopover } from './SalesLineStockPopover';

/**
 * Where Inventory plugs into the modules it builds on (rule 30): a Stock tab on the product form,
 * and an in-context stock popover on Sales order lines. Shown only when the tenant has Inventory
 * and the person may see stock.
 */
registerSlot('product.tabs', {
  id: 'inventory.stock',
  module: 'inventory',
  permission: 'view_stock',
  label: 'Stock',
  order: 40,
  when: (p) => !p.isParent && p.productType !== 'service',
  Component: ProductStockTab,
});

registerSlot('sales.order.line.stock', {
  id: 'inventory.salesLineStock',
  module: 'inventory',
  permission: 'view_stock',
  label: 'Stock',
  order: 10,
  when: (p) => !!p.productId && p.productType !== 'service',
  Component: SalesLineStockPopover,
});
