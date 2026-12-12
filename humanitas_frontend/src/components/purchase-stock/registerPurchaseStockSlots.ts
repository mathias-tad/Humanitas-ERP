import { registerSlot } from '@/lib/moduleSlots';
import { PurchaseReceiptsPanel } from './PurchaseReceiptsPanel';
import { ReplenishmentRfqButton } from './ReplenishmentRfqButton';

/**
 * The Purchasing <-> Inventory bridge on the web (featureslist §28, rule 30): a Receipts panel on a
 * confirmed purchase order, and "Create requests for quotation" on the Replenishment page for the
 * selected products. Shown only when the tenant has both modules; neither imports the other.
 */
registerSlot('purchasing.order.panels', {
  id: 'purchase_stock.receipts',
  module: 'purchasing',
  requires: ['inventory'],
  permission: 'view_transfers',
  label: 'Receipts',
  order: 10,
  when: (p) => p.state === 'purchase' || p.state === 'done' || p.state === 'cancel',
  Component: PurchaseReceiptsPanel,
});

registerSlot('inventory.replenishment.actions', {
  id: 'purchase_stock.rfqs',
  module: 'purchasing',
  requires: ['inventory'],
  permission: 'create_purchase_orders',
  label: 'Create requests for quotation',
  order: 10,
  Component: ReplenishmentRfqButton,
});
