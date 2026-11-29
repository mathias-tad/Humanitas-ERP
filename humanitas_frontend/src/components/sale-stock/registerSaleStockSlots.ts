import { registerSlot } from '@/lib/moduleSlots';
import { SaleDeliveriesPanel } from './SaleDeliveriesPanel';

/**
 * The Sales <-> Inventory bridge on the web (featureslist §28, rule 30): a Delivery panel on a
 * confirmed order. Shown only when the tenant has both Sales and Inventory and the person may see
 * transfers; neither module imports the other.
 */
registerSlot('sales.order.panels', {
  id: 'sale_stock.deliveries',
  module: 'sales',
  requires: ['inventory'],
  permission: 'view_transfers',
  label: 'Delivery',
  order: 10,
  when: (p) => p.state === 'sale' || p.state === 'done' || p.state === 'cancel',
  Component: SaleDeliveriesPanel,
});
